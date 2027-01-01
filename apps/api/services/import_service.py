import json
import os
import uuid
from datetime import datetime
from sqlalchemy.orm import Session

from core.database import SessionLocal
from models.entities import Category, Product, ImportBatch, ImportItem


def _resolve_import_dataset_path() -> tuple[str, str]:
    """
    Prefer normalized processed dataset (`data/processed/products_processed.json`)
    per TEAM_TASKS.md; fall back to raw `data/products_dataset.json` only if processed is missing.
    """
    root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
    candidates = [
        (os.path.join(root, "data", "processed", "products_processed.json"), "products_processed.json (Chuẩn hóa)"),
        ("/data/processed/products_processed.json", "products_processed.json (Chuẩn hóa)"),
        (os.path.join(root, "data", "products_dataset.json"), "products_dataset.json (Fallback thô)"),
        ("/data/products_dataset.json", "products_dataset.json (Fallback thô)"),
    ]
    for path, label in candidates:
        if os.path.isfile(path):
            return path, label
    raise FileNotFoundError("Không tìm thấy file dữ liệu products_processed.json hoặc products_dataset.json")


def run_import() -> str:
    db: Session = SessionLocal()
    try:
        path, source_label = _resolve_import_dataset_path()
        with open(path, "r", encoding="utf-8") as f:
            dataset = json.load(f)

        raw_products = dataset.get("products", []) if isinstance(dataset, dict) else dataset
        raw_by_sku: dict[str, dict] = {}
        for raw in raw_products:
            if not isinstance(raw, dict):
                continue
            sku = (raw.get("sku") or "").strip()
            if sku:
                raw_by_sku[sku] = raw

        # Load category names separately so Product lock avoids OUTER JOIN + FOR UPDATE (PostgreSQL-safe)
        category_map: dict[str, str] = {c.id: c.name for c in db.query(Category).all()}

        # Lock only matched Product rows in deterministic ID order to avoid deadlocks and lost updates
        existing_products = (
            db.query(Product)
            .filter(Product.sku.in_(list(raw_by_sku.keys())))
            .order_by(Product.id.asc())
            .with_for_update()
            .all()
            if raw_by_sku
            else []
        )

        batch = ImportBatch(
            batch_code=f"IMP-{datetime.utcnow():%Y%m%d%H%M%S}-{uuid.uuid4().hex[:4]}",
            source_name=f"Auto-Import / {source_label}",
            status="COMPLETED",
        )

        summary: dict[str, int] = {}
        count = 0
        for product in existing_products:
            raw = raw_by_sku.get(product.sku)
            if not raw:
                continue

            previous = int(product.price) if product.price is not None else None
            raw_price = raw.get("price", previous or 0)
            try:
                new_price = max(0, int(raw_price))
            except (TypeError, ValueError):
                new_price = max(0, previous or 0)

            raw_qty = raw.get("stock", 0)
            try:
                qty_added = max(0, int(raw_qty))
            except (TypeError, ValueError):
                qty_added = 0

            # Additive stock import: never overwrite real central warehouse stock movements
            product.stock = int(product.stock or 0) + qty_added
            product.price = new_price

            # Keep original_price and discount_percent consistent with the new price
            raw_orig = raw.get("original_price")
            parsed_orig: int | None = None
            if raw_orig is not None:
                try:
                    parsed_orig = max(0, int(raw_orig))
                except (TypeError, ValueError):
                    parsed_orig = None

            base_orig = parsed_orig if parsed_orig is not None else int(product.original_price or 0)
            product.original_price = max(base_orig, new_price)
            if product.original_price > new_price > 0:
                product.discount_percent = int(
                    round((product.original_price - new_price) / product.original_price * 100)
                )
            else:
                product.discount_percent = 0

            category = (
                category_map.get(product.category_id)
                if product.category_id
                else None
            ) or raw.get("category_slug", "other")

            diff = (new_price - previous) if previous is not None else None
            pct = round((diff / previous) * 100, 2) if (previous and diff is not None) else None

            summary[category] = summary.get(category, 0) + 1
            batch.items.append(
                ImportItem(
                    product_id=product.id,
                    sku=product.sku,
                    product_title=product.title,
                    category_name=category,
                    previous_price=previous,
                    new_price=new_price,
                    price_diff=diff,
                    price_diff_percent=pct,
                    quantity_added=qty_added,
                )
            )
            count += 1

        batch.total_items = count
        batch.category_summary = summary
        db.add(batch)
        db.commit()
        return batch.id
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
