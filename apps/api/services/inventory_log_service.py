from datetime import datetime
from typing import Optional
from sqlalchemy.orm import Session
from models.entities import InventoryLog, Product, Store, User


def record_inventory_log(
    db: Session,
    *,
    action_type: str,
    actor: Optional[User] = None,
    product: Optional[Product] = None,
    product_sku: Optional[str] = None,
    product_title: Optional[str] = None,
    store: Optional[Store] = None,
    quantity_delta: int = 0,
    prev_central_stock: Optional[int] = None,
    new_central_stock: Optional[int] = None,
    prev_price: Optional[int] = None,
    new_price: Optional[int] = None,
    note: Optional[str] = None,
) -> InventoryLog:
    row = InventoryLog(
        action_type=action_type,
        actor_id=actor.id if actor else None,
        actor_name=(actor.full_name or actor.email) if actor else "Hệ thống",
        actor_email=actor.email if actor else None,
        product_id=product.id if product else None,
        product_sku=product_sku or (product.sku if product else None),
        product_title=(product_title or (product.title if product else None) or "")[:512] or None,
        store_id=store.id if store else None,
        store_code=store.code if store else None,
        store_name=store.name if store else None,
        quantity_delta=int(quantity_delta or 0),
        prev_central_stock=prev_central_stock,
        new_central_stock=new_central_stock,
        prev_price=prev_price,
        new_price=new_price,
        note=note,
        created_at=datetime.utcnow(),
    )
    db.add(row)
    return row
