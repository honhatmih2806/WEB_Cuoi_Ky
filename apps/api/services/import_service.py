import json, os, uuid
from datetime import datetime
from sqlalchemy.orm import Session
from core.database import SessionLocal
from models.entities import Product, ImportBatch, ImportItem, Category

def run_import() -> str:
    db: Session = SessionLocal()
    try:
        root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
        path = os.path.join(root, "data", "products_dataset.json")
        with open(path, "r", encoding="utf-8") as f: dataset = json.load(f)
        batch = ImportBatch(batch_code=f"IMP-{datetime.utcnow():%Y%m%d%H%M%S}-{uuid.uuid4().hex[:4]}", source_name="crawl_full.py / products_dataset.json", status="COMPLETED")
        summary = {}; count = 0
        for raw in dataset.get("products", []):
            product = db.query(Product).filter(Product.sku == raw.get("sku")).first()
            previous = product.price if product else None; new = int(raw.get("price", previous or 0)); qty = int(raw.get("stock", 0))
            if product:
                product.price = new; product.stock = qty
                category = product.category.name if product.category else raw.get("category_slug", "other")
            else: continue
            diff = new - previous if previous is not None else None; pct = (diff / previous * 100) if previous else None
            summary[category] = summary.get(category, 0) + 1
            batch.items.append(ImportItem(product_id=product.id, sku=product.sku, product_title=product.title, category_name=category, previous_price=previous, new_price=new, price_diff=diff, price_diff_percent=pct, quantity_added=qty)); count += 1
        batch.total_items=count; batch.category_summary=summary; db.add(batch); db.commit(); return batch.id
    except Exception:
        db.rollback(); raise
    finally: db.close()
