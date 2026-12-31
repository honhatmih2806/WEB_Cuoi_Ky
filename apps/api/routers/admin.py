import os
import json
import math
import uuid
import re
from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from core.database import get_db
from core.envelope import ApiResponse
from core.exceptions import AppException
from core.security import require_admin
from models.entities import Product, Brand, Category, Order, OrderItem, RestockRequest, Store, StoreInventory, User
from services.inventory_log_service import record_inventory_log
from sqlalchemy import func, or_
from sqlalchemy.orm import joinedload

router = APIRouter(prefix="/admin", tags=["Admin & Warehouse"])


class ProductInitialStoreAllocation(BaseModel):
    store_id: str
    stock: int = Field(default=5, ge=0)
    business_status: str = Field(default="ACTIVE", pattern="^(ACTIVE|PAUSED|DISCONTINUED)$")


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
    store_allocations: Optional[List[ProductInitialStoreAllocation]] = None


class ProductStockPriceUpdate(BaseModel):
    stock: Optional[int] = Field(None, ge=0)
    price: Optional[int] = Field(None, gt=0)
    original_price: Optional[int] = Field(None, gt=0)


class OrderStatusUpdate(BaseModel):
    order_status: str = Field(..., pattern="^(PENDING|PROCESSING|SHIPPED|DELIVERED|CANCELLED|RETURN_REQUESTED|RETURNED)$")


def _slugify(text: str) -> str:
    s = re.sub(r"[^a-zA-Z0-9]+", "-", text.lower()).strip("-")
    return f"{s}-{uuid.uuid4().hex[:6]}"


@router.get("/dashboard")
def get_admin_dashboard(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    products = db.query(Product).all()
    orders = db.query(Order).all()

    total_revenue = sum(o.final_amount for o in orders if o.order_status != "CANCELLED")
    pending_orders = sum(1 for o in orders if o.order_status == "PENDING")
    total_stock_units = sum(p.stock for p in products)
    total_inventory_value = sum(p.stock * p.price for p in products)

    low_stock = db.query(Product).options(joinedload(Product.category)).filter(
        Product.stock <= 12
    ).order_by(Product.stock, Product.sku).limit(10)
    alerts = []
    for p in low_stock:
        alerts.append({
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
        "low_stock_alerts": alerts,
        "dsa_engine": "SQL indexed queries"
    })


@router.get("/warehouse")
def get_warehouse_inventory(
    query: Optional[str] = None,
    sort_by: str = "stock_asc",
    stock_filter: Optional[str] = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    out_of_stock_count = db.query(func.count(Product.id)).filter(Product.stock <= 0).scalar() or 0
    low_stock_count = (
        db.query(func.count(Product.id))
        .filter(Product.stock > 0, Product.stock <= 10)
        .scalar()
        or 0
    )
    alert_count = int(out_of_stock_count) + int(low_stock_count)

    # Aggregate PENDING restock requests from branch Managers to detect central warehouse shortages
    pending_rows = (
        db.query(
            RestockRequest.product_id,
            RestockRequest.requested_qty,
            Store.code,
            Store.name,
        )
        .outerjoin(Store, RestockRequest.store_id == Store.id)
        .filter(RestockRequest.status == "PENDING")
        .all()
    )
    pending_qty_map: dict[str, int] = {}
    pending_stores_map: dict[str, list[str]] = {}
    for pid, req_qty, st_code, st_name in pending_rows:
        if not pid:
            continue
        q_val = max(0, int(req_qty or 0))
        pending_qty_map[pid] = pending_qty_map.get(pid, 0) + q_val
        label = st_code or st_name or "Chi nhánh"
        pending_stores_map.setdefault(pid, []).append(f"{label} ({q_val})")

    shortage_product_ids: list[str] = []
    if pending_qty_map:
        prod_stocks = (
            db.query(Product.id, Product.stock)
            .filter(Product.id.in_(list(pending_qty_map.keys())))
            .all()
        )
        for pid, st_val in prod_stocks:
            if pending_qty_map.get(pid, 0) > int(st_val or 0):
                shortage_product_ids.append(pid)
    restock_shortage_count = len(shortage_product_ids)

    products = db.query(Product).options(joinedload(Product.brand), joinedload(Product.category))
    sf = (stock_filter or "").strip().upper()
    if sf == "OUT_OF_STOCK":
        products = products.filter(Product.stock <= 0)
    elif sf == "LOW_STOCK":
        products = products.filter(Product.stock > 0, Product.stock <= 10)
    elif sf == "ALERT":
        products = products.filter(Product.stock <= 10)
    elif sf == "RESTOCK_SHORTAGE":
        if shortage_product_ids:
            products = products.filter(Product.id.in_(shortage_product_ids))
        else:
            products = products.filter(Product.id == "__NO_SHORTAGE__")

    term = (query or "").strip()
    if term:
        exact = db.query(Product).filter(Product.sku == term.upper()).first()
        if exact:
            products = products.filter(Product.id == exact.id)
        else:
            products = products.filter(or_(
                Product.title.icontains(term, autoescape=True),
                Product.sku.icontains(term, autoescape=True),
                Product.brand.has(Brand.name.icontains(term, autoescape=True)),
            ))
    ordering = {
        "stock_asc": (Product.stock.asc(), Product.price.desc()),
        "stock_desc": (Product.stock.desc(), Product.price.desc()),
        "value_desc": ((Product.stock * Product.price).desc(),),
        "price_asc": (Product.price.asc(),),
        "price_desc": (Product.price.desc(),),
        "sku_asc": (Product.sku.asc(),),
    }
    total = products.order_by(None).count()
    order_cols = ordering.get(sort_by, (Product.stock.asc(), Product.price.desc()))
    products = products.order_by(*order_cols).offset((page - 1) * page_size).limit(page_size).all()
    pids = [p.id for p in products]
    store_counts = {}
    if pids:
        rows_cnt = (
            db.query(StoreInventory.product_id, func.count(StoreInventory.id))
            .filter(StoreInventory.product_id.in_(pids))
            .group_by(StoreInventory.product_id)
            .all()
        )
        store_counts = {pid: int(cnt) for pid, cnt in rows_cnt}
    items = []
    for p in products:
        pend_qty = pending_qty_map.get(p.id, 0)
        shortage_qty = max(0, pend_qty - int(p.stock or 0))
        suggested_import_qty = int(math.ceil(pend_qty / 10.0) * 10) if shortage_qty > 0 else 0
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
            "assigned_store_count": store_counts.get(p.id, 0),
            "pending_restock_qty": pend_qty,
            "shortage_qty": shortage_qty,
            "suggested_import_qty": suggested_import_qty,
            "pending_restock_stores": pending_stores_map.get(p.id, []),
        })

    return ApiResponse.ok(
        data=items,
        meta={
            "total": total,
            "page": page,
            "page_size": page_size,
            "out_of_stock_count": int(out_of_stock_count),
            "low_stock_count": int(low_stock_count),
            "alert_count": int(alert_count),
            "restock_shortage_count": int(restock_shortage_count),
        },
    )


@router.post("/products", status_code=201)
def create_product(payload: ProductCreateInput, db: Session = Depends(get_db), current_admin: User = Depends(require_admin)):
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
    db.flush()

    assigned_stores = 0
    total_allocated = 0
    if payload.store_allocations:
        valid_store_ids = {s.id for s in db.query(Store.id).all()}
        seen: set[str] = set()
        valid_allocs = []
        for alloc in payload.store_allocations:
            if alloc.store_id in valid_store_ids and alloc.store_id not in seen:
                seen.add(alloc.store_id)
                valid_allocs.append(alloc)
                total_allocated += alloc.stock
        if total_allocated > new_p.stock:
            db.rollback()
            raise AppException(
                code="ERR_WAREHOUSE_STOCK",
                message=f"Tổng số lượng phân bổ cho các cơ sở ({total_allocated}) vượt quá tồn Kho Tổng nhập vào ({new_p.stock})",
                status_code=409,
            )
        for alloc in valid_allocs:
            db.add(
                StoreInventory(
                    store_id=alloc.store_id,
                    product_id=new_p.id,
                    stock=alloc.stock,
                    business_status=alloc.business_status,
                    updated_at=datetime.utcnow(),
                )
            )
            assigned_stores += 1
        new_p.stock -= total_allocated

    record_inventory_log(
        db,
        action_type="CREATE_PRODUCT",
        actor=current_admin,
        product=new_p,
        quantity_delta=payload.stock,
        prev_central_stock=0,
        new_central_stock=new_p.stock,
        prev_price=None,
        new_price=new_p.price,
        note=(
            f"Nhập mới vào Kho Tổng (+{payload.stock}) và gán ngay {total_allocated} máy cho {assigned_stores} cơ sở"
            if assigned_stores > 0
            else f"Nhập mới sản phẩm vào Kho Tổng (+{payload.stock})"
        ),
    )

    db.commit()
    db.refresh(new_p)
    return ApiResponse.ok(
        data={
            "id": new_p.id,
            "sku": new_p.sku,
            "title": new_p.title,
            "stock": new_p.stock,
            "price": new_p.price,
            "assigned_store_count": assigned_stores,
        }
    )


@router.patch("/products/{product_id}/stock")
def update_product_stock_price(
    product_id: str,
    payload: ProductStockPriceUpdate,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise AppException(code="ERR_PROD_001", message="Không tìm thấy sản phẩm trong kho", status_code=404)

    prev_stock = int(product.stock or 0)
    prev_price = int(product.price or 0)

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

    delta = int(product.stock or 0) - prev_stock
    price_changed = int(product.price or 0) != prev_price
    if delta != 0 or price_changed:
        parts = []
        if delta > 0:
            parts.append(f"Nhập thêm +{delta} máy vào Kho Tổng ({prev_stock} → {product.stock})")
        elif delta < 0:
            parts.append(f"Điều chỉnh giảm {delta} máy tại Kho Tổng ({prev_stock} → {product.stock})")
        if price_changed:
            parts.append(f"Đổi giá bán {prev_price:,}đ → {product.price:,}đ")
        record_inventory_log(
            db,
            action_type="STOCK_IN" if delta > 0 else "STOCK_ADJUST",
            actor=current_admin,
            product=product,
            quantity_delta=delta,
            prev_central_stock=prev_stock,
            new_central_stock=product.stock,
            prev_price=prev_price if price_changed else None,
            new_price=product.price if price_changed else None,
            note=" · ".join(parts),
        )

    db.commit()
    return ApiResponse.ok(data={"id": product.id, "sku": product.sku, "stock": product.stock, "price": product.price})


@router.delete("/products/{product_id}")
def delete_product(product_id: str, db: Session = Depends(get_db), current_admin: User = Depends(require_admin)):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise AppException(code="ERR_PROD_001", message="Không tìm thấy sản phẩm", status_code=404)
    prev_stock = int(product.stock or 0)
    sku_snap, title_snap, price_snap = product.sku, product.title, product.price
    record_inventory_log(
        db,
        action_type="DELETE_PRODUCT",
        actor=current_admin,
        product_sku=sku_snap,
        product_title=title_snap,
        quantity_delta=-prev_stock,
        prev_central_stock=prev_stock,
        new_central_stock=0,
        prev_price=price_snap,
        note=f"Xóa sản phẩm {sku_snap} khỏi hệ thống Kho Tổng",
    )
    db.delete(product)
    db.commit()
    return ApiResponse.ok(data={"deleted": True, "id": product_id})


@router.get("/orders")
def list_all_orders(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    orders = (
        db.query(Order)
        .options(joinedload(Order.items), joinedload(Order.store))
        .order_by(Order.created_at.desc())
        .all()
    )
    data = []
    for o in orders:
        data.append({
            "id": o.id,
            "order_code": o.order_code,
            "store_id": o.store_id,
            "store_name": o.store.name if o.store else None,
            "customer_name": o.customer_name,
            "customer_email": o.customer_email,
            "customer_phone": o.customer_phone,
            "shipping_address": o.shipping_address,
            "payment_method": o.payment_method,
            "order_status": o.order_status,
            "shipping_priority": o.shipping_priority or "NORMAL",
            "total_amount": o.total_amount,
            "discount_amount": o.discount_amount,
            "shipping_fee": int(o.shipping_fee or 0),
            "final_amount": o.final_amount,
            "app_commission_amount": int(o.app_commission_amount or 0),
            "voucher_code": o.voucher_code,
            "carrier_name": o.carrier_name,
            "shipper_id": o.shipper_id,
            "shipper_name": o.shipper.full_name if o.shipper else None,
            "return_reason": o.return_reason,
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
    _: User = Depends(require_admin),
):
    order = (
        db.query(Order)
        .options(joinedload(Order.items))
        .filter(Order.id == order_id)
        .with_for_update()
        .first()
    )
    if not order:
        raise AppException(code="ERR_ORD_001", message="Không tìm thấy đơn hàng", status_code=404)

    prev_status = order.order_status
    if prev_status != "CANCELLED" and payload.order_status == "CANCELLED":
        if order.store_id and order.items:
            pids = sorted({i.product_id for i in order.items if i.product_id})
            if pids:
                invs = (
                    db.query(StoreInventory)
                    .filter(StoreInventory.store_id == order.store_id, StoreInventory.product_id.in_(pids))
                    .order_by(StoreInventory.product_id.asc())
                    .with_for_update()
                    .all()
                )
                inv_map = {inv.product_id: inv for inv in invs}
                for item in order.items:
                    if item.product_id and item.product_id in inv_map:
                        inv_map[item.product_id].stock += item.quantity
                        inv_map[item.product_id].updated_at = datetime.utcnow()
        order.cancelled_at = datetime.utcnow()
        order.cancel_reason = order.cancel_reason or "Quản trị viên hủy đơn"

    order.order_status = payload.order_status
    db.commit()
    return ApiResponse.ok(data={"id": order.id, "order_code": order.order_code, "order_status": order.order_status})


@router.get("/crawl-status")
def get_crawl_status(_: User = Depends(require_admin)):
    status_file = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "data", "crawl_status.json")
    if not os.path.exists(status_file):
        # Fallback check repo root
        alt = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))), "data", "crawl_status.json")
        if os.path.exists(alt):
            status_file = alt
    if not os.path.exists(status_file):
        return ApiResponse.ok(data={"status": "IDLE", "total_crawled_session": 0, "total_in_dataset": 0, "sites": {}, "recent_items": []})
    with open(status_file, "r", encoding="utf-8") as f:
        return ApiResponse.ok(data=json.load(f))
