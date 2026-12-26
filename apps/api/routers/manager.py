from datetime import datetime
from typing import Optional
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy import or_
from sqlalchemy.orm import Session
from core.database import get_db
from core.envelope import ApiResponse
from core.exceptions import AppException
from core.security import require_manager
from models.entities import Product, RestockRequest, Store, StoreInventory, User, Order

router = APIRouter(prefix="/manager", tags=["Manager"])

class InventoryUpdate(BaseModel):
    stock: Optional[int] = Field(None, ge=0)
    business_status: Optional[str] = None
class RestockInput(BaseModel):
    product_id: str
    requested_qty: int = Field(..., gt=0)
    note: Optional[str] = None

@router.get("/inventory")
def inventory(
    status: Optional[str] = None,
    query: Optional[str] = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    user: User = Depends(require_manager),
):
    if not user.store_id and user.role == "MANAGER":
        raise AppException(code="ERR_STORE_002", message="Manager chưa được gán chi nhánh", status_code=400)
    store = db.query(Store).filter(Store.id == user.store_id).first() if user.store_id else None
    q = (
        db.query(
            StoreInventory.product_id,
            Product.sku,
            Product.title,
            StoreInventory.stock,
            StoreInventory.business_status,
            Product.price,
        )
        .join(Product, StoreInventory.product_id == Product.id)
        .filter(StoreInventory.store_id == user.store_id)
    )
    if status:
        q = q.filter(StoreInventory.business_status == status)
    term = (query or "").strip()
    if term:
        like = f"%{term}%"
        q = q.filter(or_(Product.title.ilike(like), Product.sku.ilike(like)))

    total = q.count()
    rows = q.order_by(Product.price.desc(), Product.sku.asc()).offset((page - 1) * page_size).limit(page_size).all()
    return ApiResponse.ok(
        data=[
            {
                "product_id": r.product_id,
                "sku": r.sku,
                "title": r.title,
                "stock": r.stock,
                "business_status": r.business_status,
                "price": r.price,
            }
            for r in rows
        ],
        meta={
            "total": total,
            "page": page,
            "page_size": page_size,
            "store_code": store.code if store else None,
            "store_name": store.name if store else None,
        },
    )

@router.patch("/inventory/{product_id}")
def update_inventory(product_id: str, payload: InventoryUpdate, db: Session = Depends(get_db), user: User = Depends(require_manager)):
    inv = db.query(StoreInventory).filter(StoreInventory.store_id == user.store_id, StoreInventory.product_id == product_id).first()
    if not inv: raise AppException(code="ERR_STOCK_001", message="Sản phẩm chưa có tại chi nhánh", status_code=404)
    if payload.stock is not None: inv.stock = payload.stock
    if payload.business_status is not None:
        if payload.business_status not in {"ACTIVE", "PAUSED", "DISCONTINUED"}: raise AppException(code="ERR_STOCK_002", message="Trạng thái không hợp lệ", status_code=400)
        inv.business_status = payload.business_status
        if payload.business_status == "DISCONTINUED": inv.product.business_status = "DISCONTINUED"
    inv.updated_at = datetime.utcnow(); db.commit()
    return ApiResponse.ok(data={"product_id": product_id, "stock": inv.stock, "business_status": inv.business_status})

@router.get("/restock-requests")
def list_restock(db: Session = Depends(get_db), user: User = Depends(require_manager)):
    rows = (
        db.query(RestockRequest, Product.sku, Product.title)
        .outerjoin(Product, RestockRequest.product_id == Product.id)
        .filter(RestockRequest.store_id == user.store_id)
        .order_by(RestockRequest.created_at.desc())
        .all()
    )
    return ApiResponse.ok(
        data=[
            {
                "id": r.id,
                "product_id": r.product_id,
                "product_sku": sku,
                "product_title": title,
                "requested_qty": r.requested_qty,
                "status": r.status,
                "note": r.note,
                "created_at": r.created_at.isoformat(),
            }
            for r, sku, title in rows
        ]
    )

@router.get("/customers")
def customers(db: Session = Depends(get_db), user: User = Depends(require_manager)):
    """Temporary customer workspace for the Manager's assigned branch."""
    if not user.store_id:
        raise AppException(code="ERR_STORE_002", message="Manager chưa được gán chi nhánh", status_code=400)
    orders = db.query(Order).filter(Order.store_id == user.store_id).order_by(Order.created_at.desc()).all()
    by_user = {}
    for order in orders:
        key = order.user_id or order.customer_email.lower()
        row = by_user.setdefault(key, {
            "user_id": order.user_id,
            "full_name": order.customer_name,
            "email": order.customer_email,
            "phone": order.customer_phone,
            "order_count": 0,
            "total_spent": 0,
            "last_order_code": order.order_code,
            "last_order_at": order.created_at.isoformat(),
            "order_status": order.order_status,
        })
        row["order_count"] += 1
        if order.order_status != "CANCELLED":
            row["total_spent"] += order.final_amount
    registered = db.query(User).filter(User.store_id == user.store_id, User.role == "USER").all()
    for customer in registered:
        row = by_user.setdefault(customer.id, {
            "user_id": customer.id,
            "full_name": customer.full_name,
            "email": customer.email,
            "phone": customer.phone,
            "order_count": 0,
            "total_spent": 0,
            "last_order_code": None,
            "last_order_at": None,
            "order_status": None,
        })
        row["is_verified"] = customer.is_verified
    return ApiResponse.ok(data=list(by_user.values()))

@router.post("/restock-requests", status_code=201)
def create_restock(payload: RestockInput, db: Session = Depends(get_db), user: User = Depends(require_manager)):
    if not db.query(Product).filter(Product.id == payload.product_id).first(): raise AppException(code="ERR_PROD_001", message="Không tìm thấy sản phẩm", status_code=404)
    row = RestockRequest(store_id=user.store_id, manager_id=user.id, product_id=payload.product_id, requested_qty=payload.requested_qty, note=payload.note)
    db.add(row); db.commit(); db.refresh(row)
    return ApiResponse.ok(data={"id": row.id, "status": row.status})
