import json
import os
import uuid
from datetime import datetime
from sqlalchemy.orm import Session, joinedload

from core.database import SessionLocal
from models.entities import Product, ImportBatch, ImportItem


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

        # Pre-load existing products + categories in 1 query (eliminates 14,610+ N+1 queries)
        existing_products = db.query(Product).options(joinedload(Product.category)).all()
        sku_map: dict[str, Product] = {p.sku: p for p in existing_products if p.sku}

        batch = ImportBatch(
            batch_code=f"IMP-{datetime.utcnow():%Y%m%d%H%M%S}-{uuid.uuid4().hex[:4]}",
            source_name=f"Auto-Import / {source_label}",
            status="COMPLETED",
        )

        summary: dict[str, int] = {}
        count = 0
        for raw in raw_products:
            sku = raw.get("sku")
            product = sku_map.get(sku) if sku else None
            if not product:
                continue

            previous = int(product.price) if product.price is not None else None
            new_price = int(raw.get("price", previous or 0))
            qty = int(raw.get("stock", product.stock or 0))

            product.price = new_price
            product.stock = qty
            category = product.category.name if product.category else raw.get("category_slug", "other")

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
                    quantity_added=qty,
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
