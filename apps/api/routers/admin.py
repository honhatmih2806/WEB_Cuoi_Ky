import os
import uuid
import re
from datetime import datetime, timedelta
from typing import Optional, List
from fastapi import APIRouter, Depends, Header
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from jose import jwt, JWTError

from core.config import settings
from core.database import get_db
from core.envelope import ApiResponse
from core.exceptions import AppException
from models.entities import Product, Brand, Category, Order, OrderItem
from services.warehouse_dsa import merge_sort_inventory, binary_search_by_sku, MinStockHeap

router = APIRouter(prefix="/admin", tags=["Admin & Warehouse"])

ADMIN_USERNAME = os.getenv("ADMIN_USERNAME", "admin")
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "utetech2026")


class AdminLoginInput(BaseModel):
    username: str
    password: str


class ProductCreateInput(BaseModel):
    title: str = Field(..., min_length=3)
    sku: str = Field(..., min_length=2)
    brand_slug: str = "apple"
    category_slug: str = "laptops"
    price: int = Field(..., gt=0)
    original_price: Optional[int] = None
    stock: int = Field(default=10, ge=0)
    thumbnail: str = "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=800&auto=format&fit=crop&q=80"
    brief_desc: Optional[str] = ""
    full_desc: Optional[str] = ""
    badge: Optional[str] = "MỚI VỀ"


class ProductStockPriceUpdate(BaseModel):
    stock: Optional[int] = Field(None, ge=0)
    price: Optional[int] = Field(None, gt=0)
    original_price: Optional[int] = Field(None, gt=0)


class OrderStatusUpdate(BaseModel):
    order_status: str = Field(..., pattern="^(PENDING|PROCESSING|SHIPPED|DELIVERED|CANCELLED)$")


def verify_admin_token(authorization: Optional[str] = Header(None)) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise AppException(code="ERR_AUTH_001", message="Yêu cầu đăng nhập quyền Quản trị viên", status_code=401)
    token = authorization.replace("Bearer ", "").strip()
    try:
        payload = jwt.decode(token, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])
        if payload.get("role") != "ADMIN":
            raise AppException(code="ERR_AUTH_003", message="Không có quyền truy cập", status_code=403)
        return payload.get("sub", "admin")
    except JWTError:
        raise AppException(code="ERR_AUTH_002", message="Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại", status_code=401)


def _slugify(text: str) -> str:
    s = re.sub(r"[^a-zA-Z0-9]+", "-", text.lower()).strip("-")
    return f"{s}-{uuid.uuid4().hex[:6]}"


@router.post("/login")
def admin_login(payload: AdminLoginInput):
    if payload.username.strip() != ADMIN_USERNAME or payload.password != ADMIN_PASSWORD:
        raise AppException(code="ERR_AUTH_004", message="Sai tài khoản hoặc mật khẩu quản trị", status_code=401)
    exp = datetime.utcnow() + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    token = jwt.encode({"sub": ADMIN_USERNAME, "role": "ADMIN", "exp": exp}, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)
    return ApiResponse.ok(data={"access_token": token, "username": ADMIN_USERNAME, "role": "ADMIN"})


@router.get("/dashboard")
def get_admin_dashboard(db: Session = Depends(get_db), _: str = Depends(verify_admin_token)):
    products = db.query(Product).all()
    orders = db.query(Order).all()

    total_revenue = sum(o.final_amount for o in orders if o.order_status != "CANCELLED")
    pending_orders = sum(1 for o in orders if o.order_status == "PENDING")
    total_stock_units = sum(p.stock for p in products)
    total_inventory_value = sum(p.stock * p.price for p in products)

    heap = MinStockHeap()
    for p in products:
        if p.stock <= 12:
            heap.push({
                "id": p.id,
                "sku": p.sku,
                "title": p.title,
                "stock": p.stock,
                "price": p.price,
                "category_name": p.category.name if p.category else "Khác",
                "status_label": "HẾT HÀNG" if p.stock == 0 else ("SẮP HẾT" if p.stock <= 5 else "CẦN NHẬP THÊM"),
            })

    return ApiResponse.ok(data={
        "total_revenue": total_revenue,
        "total_orders": len(orders),
        "pending_orders": pending_orders,
        "total_products": len(products),
        "total_stock_units": total_stock_units,
        "total_inventory_value": total_inventory_value,
        "low_stock_alerts": heap.top_k(10),
        "dsa_engine": "MinStockHeap (O(log n)) + MergeSort (O(n log n)) + BinarySearch SKU (O(log n))"
    })


@router.get("/warehouse")
def get_warehouse_inventory(
    query: Optional[str] = None,
    sort_by: str = "stock_asc",
    db: Session = Depends(get_db),
    _: str = Depends(verify_admin_token),
):
    products = db.query(Product).all()
    items = []
    for p in products:
        items.append({
            "id": p.id,
            "sku": p.sku,
            "title": p.title,
            "brand_name": p.brand.name if p.brand else None,
            "category_name": p.category.name if p.category else None,
            "price": p.price,
            "original_price": p.original_price,
            "stock": p.stock,
            "inventory_value": p.stock * p.price,
            "thumbnail": p.thumbnail,
            "badge": p.badge,
        })

    if query and query.strip():
        q_clean = query.strip()
        exact = binary_search_by_sku(items, q_clean)
        if exact:
            items = [exact]
        else:
            q_low = q_clean.lower()
            items = [
                it for it in items
                if q_low in it["title"].lower()
                or q_low in it["sku"].lower()
                or (it["brand_name"] or "").lower().find(q_low) != -1
            ]

    sorted_items = merge_sort_inventory(items, sort_by=sort_by)
    return ApiResponse.ok(data=sorted_items, meta={"total": len(sorted_items), "sort_algorithm": "MergeSort O(n log n)"})


@router.post("/products", status_code=201)
def create_product(payload: ProductCreateInput, db: Session = Depends(get_db), _: str = Depends(verify_admin_token)):
    if db.query(Product).filter(Product.sku == payload.sku.strip()).first():
        raise AppException(code="ERR_PROD_DUP", message=f"Mã SKU '{payload.sku}' đã tồn tại trong kho", status_code=400)

    brand = db.query(Brand).filter(Brand.slug == payload.brand_slug).first()
    category = db.query(Category).filter(Category.slug == payload.category_slug).first()

    orig_price = payload.original_price if payload.original_price and payload.original_price >= payload.price else payload.price
    discount = int(round((orig_price - payload.price) / orig_price * 100)) if orig_price > payload.price else 0

    new_p = Product(
        id=str(uuid.uuid4()),
        brand_id=brand.id if brand else None,
        category_id=category.id if category else None,
        title=payload.title.strip(),
        slug=_slugify(payload.title),
        sku=payload.sku.strip().upper(),
        price=payload.price,
        original_price=orig_price,
        discount_percent=discount,
        thumbnail=payload.thumbnail,
        gallery=[payload.thumbnail],
        brief_desc=payload.brief_desc,
        full_desc=payload.full_desc or payload.brief_desc,
        stock=payload.stock,
        rating=5.0,
        review_count=0,
        is_featured=False,
        is_bundle=False,
        badge=payload.badge,
        created_at=datetime.utcnow(),
    )
    db.add(new_p)
    db.commit()
    db.refresh(new_p)
    return ApiResponse.ok(data={"id": new_p.id, "sku": new_p.sku, "title": new_p.title, "stock": new_p.stock, "price": new_p.price})


@router.patch("/products/{product_id}/stock")
def update_product_stock_price(
    product_id: str,
    payload: ProductStockPriceUpdate,
    db: Session = Depends(get_db),
    _: str = Depends(verify_admin_token),
):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise AppException(code="ERR_PROD_001", message="Không tìm thấy sản phẩm trong kho", status_code=404)

    if payload.stock is not None:
        product.stock = payload.stock
    if payload.price is not None:
        product.price = payload.price
    if payload.original_price is not None:
        product.original_price = payload.original_price
    elif product.original_price < product.price:
        product.original_price = product.price

    if product.original_price > product.price:
        product.discount_percent = int(round((product.original_price - product.price) / product.original_price * 100))
    else:
        product.discount_percent = 0

    db.commit()
    return ApiResponse.ok(data={"id": product.id, "sku": product.sku, "stock": product.stock, "price": product.price})


@router.delete("/products/{product_id}")
def delete_product(product_id: str, db: Session = Depends(get_db), _: str = Depends(verify_admin_token)):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise AppException(code="ERR_PROD_001", message="Không tìm thấy sản phẩm", status_code=404)
    db.delete(product)
    db.commit()
    return ApiResponse.ok(data={"deleted": True, "id": product_id})


@router.get("/orders")
def list_all_orders(db: Session = Depends(get_db), _: str = Depends(verify_admin_token)):
    orders = db.query(Order).order_by(Order.created_at.desc()).all()
    data = []
    for o in orders:
        data.append({
            "id": o.id,
            "order_code": o.order_code,
            "customer_name": o.customer_name,
            "customer_email": o.customer_email,
            "customer_phone": o.customer_phone,
            "shipping_address": o.shipping_address,
            "payment_method": o.payment_method,
            "order_status": o.order_status,
            "total_amount": o.total_amount,
            "discount_amount": o.discount_amount,
            "final_amount": o.final_amount,
            "voucher_code": o.voucher_code,
            "created_at": o.created_at.strftime("%d/%m/%Y %H:%M"),
            "items": [
                {
                    "product_title": i.product_title,
                    "product_sku": i.product_sku,
                    "quantity": i.quantity,
                    "unit_price": i.unit_price,
                    "subtotal": i.subtotal,
                }
                for i in o.items
            ],
        })
    return ApiResponse.ok(data=data, meta={"total": len(data)})


@router.patch("/orders/{order_id}/status")
def update_order_status(
    order_id: str,
    payload: OrderStatusUpdate,
    db: Session = Depends(get_db),
    _: str = Depends(verify_admin_token),
):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise AppException(code="ERR_ORD_001", message="Không tìm thấy đơn hàng", status_code=404)
    order.order_status = payload.order_status
    db.commit()
    return ApiResponse.ok(data={"id": order.id, "order_code": order.order_code, "order_status": order.order_status})
