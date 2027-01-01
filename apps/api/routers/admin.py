import os
import json
import math
import uuid
import re
from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, File, Query, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from core.database import get_db
from core.envelope import ApiResponse
from core.exceptions import AppException
from core.security import require_admin
from models.entities import (
    Brand,
    Category,
    Order,
    OrderItem,
    Product,
    ProductSpecification,
    RestockRequest,
    Store,
    StoreInventory,
    User,
)
from services.inventory_log_service import record_inventory_log
from sqlalchemy import func, or_
from sqlalchemy.orm import joinedload

router = APIRouter(prefix="/admin", tags=["Admin & Warehouse"])

ALLOWED_IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
ALLOWED_VIDEO_EXTS = {".mp4", ".webm", ".mov", ".m4v", ".ogg"}
MAX_IMAGE_BYTES = 15 * 1024 * 1024
MAX_VIDEO_BYTES = 80 * 1024 * 1024
DEFAULT_PRODUCT_THUMB = "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=800&auto=format&fit=crop&q=80"


def _is_video_url(url: str) -> bool:
    clean = (url or "").split("?")[0].split("#")[0].lower().strip()
    return any(clean.endswith(ext) for ext in ALLOWED_VIDEO_EXTS)


def _normalize_media_gallery(thumbnail: Optional[str], gallery: Optional[List[str]]) -> tuple[str, List[str]]:
    clean_gallery: List[str] = []
    seen: set[str] = set()
    for item in (gallery or []):
        u = (item or "").strip()
        if u and u not in seen:
            seen.add(u)
            clean_gallery.append(u)

    thumb = (thumbnail or "").strip()
    # Never use a video URL as the main thumbnail if an image exists
    if thumb and _is_video_url(thumb):
        thumb = ""
    if not thumb:
        first_image = next((u for u in clean_gallery if not _is_video_url(u)), "")
        thumb = first_image or DEFAULT_PRODUCT_THUMB
    if thumb and thumb not in seen:
        clean_gallery.insert(0, thumb)
    return thumb, clean_gallery


class ProductInitialStoreAllocation(BaseModel):
    store_id: str
    stock: int = Field(default=5, ge=0)
    business_status: str = Field(default="ACTIVE", pattern="^(ACTIVE|PAUSED|DISCONTINUED)$")


class ProductSpecInput(BaseModel):
    spec_group: str = Field(default="Cấu hình chính", max_length=100)
    spec_key: str = Field(..., min_length=1, max_length=150)
    spec_value: str = Field(..., min_length=1, max_length=500)
    order_index: Optional[int] = None


class ProductCreateInput(BaseModel):
    title: str = Field(..., min_length=3)
    sku: str = Field(..., min_length=2)
    brand_slug: str = "apple"
    category_slug: str = "laptops"
    price: int = Field(..., gt=0)
    original_price: Optional[int] = None
    stock: int = Field(default=10, ge=0)
    thumbnail: Optional[str] = None
    gallery: Optional[List[str]] = None
    brief_desc: Optional[str] = ""
    full_desc: Optional[str] = ""
    badge: Optional[str] = "MỚI VỀ"
    specifications: Optional[List[ProductSpecInput]] = None
    store_allocations: Optional[List[ProductInitialStoreAllocation]] = None


class ProductDetailsUpdateInput(BaseModel):
    title: Optional[str] = Field(default=None, min_length=3)
    brand_slug: Optional[str] = None
    category_slug: Optional[str] = None
    price: Optional[int] = Field(default=None, gt=0)
    original_price: Optional[int] = Field(default=None, gt=0)
    badge: Optional[str] = None
    thumbnail: Optional[str] = None
    gallery: Optional[List[str]] = None
    brief_desc: Optional[str] = None
    full_desc: Optional[str] = None
    specifications: Optional[List[ProductSpecInput]] = None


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

    from services.order_state import compute_order_merchandise_revenue

    total_revenue = sum(
        compute_order_merchandise_revenue(o)[0]
        for o in orders
        if o.order_status not in {"CANCELLED", "RETURNED"}
    )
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

    # Aggregate PENDING & IN_TRANSIT restock requests from branch Managers to detect central warehouse shortages
    pending_rows = (
        db.query(
            RestockRequest.product_id,
            RestockRequest.requested_qty,
            Store.code,
            Store.name,
        )
        .outerjoin(Store, RestockRequest.store_id == Store.id)
        .filter(RestockRequest.status.in_(["PENDING", "IN_TRANSIT"]))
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
        suggested_import_qty = int(math.ceil(shortage_qty / 10.0) * 10) if shortage_qty > 0 else 0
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


@router.post("/products/upload-media", status_code=201)
async def upload_product_media(
    files: List[UploadFile] = File(...),
    _: User = Depends(require_admin),
):
    if not files:
        raise AppException(code="ERR_MEDIA_001", message="Vui lòng chọn ít nhất 1 tệp ảnh hoặc video", status_code=400)
    if len(files) > 15:
        raise AppException(code="ERR_MEDIA_002", message="Chỉ hỗ trợ tải lên tối đa 15 tệp mỗi lần", status_code=400)

    uploads_dir = os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
        "uploads",
        "products",
    )
    os.makedirs(uploads_dir, exist_ok=True)

    uploaded_items = []
    for f in files:
        orig_name = (f.filename or "file").strip()
        ext = os.path.splitext(orig_name)[1].lower()
        is_image = ext in ALLOWED_IMAGE_EXTS
        is_video = ext in ALLOWED_VIDEO_EXTS
        if not is_image and not is_video:
            raise AppException(
                code="ERR_MEDIA_TYPE",
                message=f"Tệp '{orig_name}' không hỗ trợ. Chỉ chấp nhận ảnh (JPG, PNG, WEBP, GIF) và video (MP4, WEBM, MOV).",
                status_code=400,
            )

        content = await f.read()
        size = len(content)
        max_bytes = MAX_VIDEO_BYTES if is_video else MAX_IMAGE_BYTES
        if size == 0:
            raise AppException(code="ERR_MEDIA_EMPTY", message=f"Tệp '{orig_name}' rỗng", status_code=400)
        if size > max_bytes:
            limit_mb = max_bytes // (1024 * 1024)
            raise AppException(
                code="ERR_MEDIA_SIZE",
                message=f"Tệp '{orig_name}' vượt quá giới hạn {limit_mb}MB",
                status_code=400,
            )

        safe_filename = f"{uuid.uuid4().hex}{ext}"
        dest_path = os.path.join(uploads_dir, safe_filename)
        with open(dest_path, "wb") as out:
            out.write(content)

        uploaded_items.append(
            {
                "url": f"/uploads/products/{safe_filename}",
                "media_type": "video" if is_video else "image",
                "filename": orig_name,
                "size": size,
            }
        )

    return ApiResponse.ok(data={"items": uploaded_items})


@router.post("/products", status_code=201)
def create_product(payload: ProductCreateInput, db: Session = Depends(get_db), current_admin: User = Depends(require_admin)):
    if db.query(Product).filter(Product.sku == payload.sku.strip().upper()).first():
        raise AppException(code="ERR_PROD_DUP", message=f"Mã SKU '{payload.sku}' đã tồn tại trong kho", status_code=400)

    brand = db.query(Brand).filter(Brand.slug == payload.brand_slug).first()
    category = db.query(Category).filter(Category.slug == payload.category_slug).first()

    orig_price = payload.original_price if payload.original_price and payload.original_price >= payload.price else payload.price
    discount = int(round((orig_price - payload.price) / orig_price * 100)) if orig_price > payload.price else 0
    thumb_url, gallery_urls = _normalize_media_gallery(payload.thumbnail, payload.gallery)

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
        thumbnail=thumb_url,
        gallery=gallery_urls,
        brief_desc=(payload.brief_desc or "").strip(),
        full_desc=(payload.full_desc or "").strip() or (payload.brief_desc or "").strip(),
        stock=payload.stock,
        rating=0.0,
        review_count=0,
        is_featured=False,
        is_bundle=False,
        badge=payload.badge,
        created_at=datetime.utcnow(),
    )
    db.add(new_p)
    db.flush()

    specs_saved = 0
    if payload.specifications:
        for idx, sp in enumerate(payload.specifications):
            key_clean = (sp.spec_key or "").strip()
            val_clean = (sp.spec_value or "").strip()
            if not key_clean or not val_clean:
                continue
            grp_clean = (sp.spec_group or "Cấu hình chính").strip() or "Cấu hình chính"
            db.add(
                ProductSpecification(
                    product_id=new_p.id,
                    spec_group=grp_clean[:100],
                    spec_key=key_clean[:150],
                    spec_value=val_clean[:500],
                    order_index=sp.order_index if sp.order_index is not None else idx,
                )
            )
            specs_saved += 1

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
            "slug": new_p.slug,
            "title": new_p.title,
            "stock": new_p.stock,
            "price": new_p.price,
            "thumbnail": new_p.thumbnail,
            "gallery": new_p.gallery or [],
            "specs_count": specs_saved,
            "assigned_store_count": assigned_stores,
        }
    )


@router.get("/products/{product_id}/details")
def get_admin_product_details(
    product_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    p = (
        db.query(Product)
        .options(joinedload(Product.brand), joinedload(Product.category), joinedload(Product.specifications))
        .filter(Product.id == product_id)
        .first()
    )
    if not p:
        raise AppException(code="ERR_PROD_001", message="Không tìm thấy sản phẩm trong kho", status_code=404)

    gallery_list = list(p.gallery or [])
    if p.thumbnail and p.thumbnail not in gallery_list:
        gallery_list.insert(0, p.thumbnail)

    return ApiResponse.ok(
        data={
            "id": p.id,
            "sku": p.sku,
            "slug": p.slug,
            "title": p.title,
            "brand_slug": p.brand.slug if p.brand else "apple",
            "category_slug": p.category.slug if p.category else "laptops",
            "price": p.price,
            "original_price": p.original_price,
            "stock": p.stock,
            "badge": p.badge or "",
            "thumbnail": p.thumbnail,
            "gallery": gallery_list,
            "brief_desc": p.brief_desc or "",
            "full_desc": p.full_desc or "",
            "specifications": [
                {
                    "spec_group": s.spec_group,
                    "spec_key": s.spec_key,
                    "spec_value": s.spec_value,
                    "order_index": s.order_index,
                }
                for s in (p.specifications or [])
            ],
        }
    )


@router.put("/products/{product_id}/details")
def update_admin_product_details(
    product_id: str,
    payload: ProductDetailsUpdateInput,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    p = db.query(Product).filter(Product.id == product_id).first()
    if not p:
        raise AppException(code="ERR_PROD_001", message="Không tìm thấy sản phẩm trong kho", status_code=404)

    if payload.title is not None:
        p.title = payload.title.strip()
    if payload.brand_slug is not None:
        brand = db.query(Brand).filter(Brand.slug == payload.brand_slug).first()
        if brand:
            p.brand_id = brand.id
    if payload.category_slug is not None:
        category = db.query(Category).filter(Category.slug == payload.category_slug).first()
        if category:
            p.category_id = category.id
    if payload.price is not None:
        p.price = payload.price
    if payload.original_price is not None:
        p.original_price = max(payload.original_price, p.price)
    elif p.original_price < p.price:
        p.original_price = p.price
    p.discount_percent = (
        int(round((p.original_price - p.price) / p.original_price * 100))
        if p.original_price > p.price
        else 0
    )
    if payload.badge is not None:
        p.badge = payload.badge.strip() or None
    if payload.brief_desc is not None:
        p.brief_desc = payload.brief_desc.strip()
    if payload.full_desc is not None:
        p.full_desc = payload.full_desc.strip()

    if payload.gallery is not None or payload.thumbnail is not None:
        thumb_url, gallery_urls = _normalize_media_gallery(
            payload.thumbnail if payload.thumbnail is not None else p.thumbnail,
            payload.gallery if payload.gallery is not None else list(p.gallery or []),
        )
        p.thumbnail = thumb_url
        p.gallery = gallery_urls

    specs_saved = None
    if payload.specifications is not None:
        db.query(ProductSpecification).filter(ProductSpecification.product_id == p.id).delete()
        specs_saved = 0
        for idx, sp in enumerate(payload.specifications):
            key_clean = (sp.spec_key or "").strip()
            val_clean = (sp.spec_value or "").strip()
            if not key_clean or not val_clean:
                continue
            grp_clean = (sp.spec_group or "Cấu hình chính").strip() or "Cấu hình chính"
            db.add(
                ProductSpecification(
                    product_id=p.id,
                    spec_group=grp_clean[:100],
                    spec_key=key_clean[:150],
                    spec_value=val_clean[:500],
                    order_index=sp.order_index if sp.order_index is not None else idx,
                )
            )
            specs_saved += 1

    record_inventory_log(
        db,
        action_type="STOCK_ADJUST",
        actor=current_admin,
        product=p,
        quantity_delta=0,
        prev_central_stock=int(p.stock or 0),
        new_central_stock=int(p.stock or 0),
        note=(
            f"Cập nhật nội dung chi tiết sản phẩm (media: {len(p.gallery or [])} tệp"
            + (f", thông số: {specs_saved} dòng" if specs_saved is not None else "")
            + ")"
        ),
    )
    db.commit()
    db.refresh(p)
    return ApiResponse.ok(
        data={
            "id": p.id,
            "sku": p.sku,
            "slug": p.slug,
            "title": p.title,
            "thumbnail": p.thumbnail,
            "gallery": p.gallery or [],
            "specs_count": specs_saved,
        }
    )


@router.patch("/products/{product_id}/stock")
def update_product_stock_price(
    product_id: str,
    payload: ProductStockPriceUpdate,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    product = db.query(Product).filter(Product.id == product_id).with_for_update().first()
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
    from models.entities import PreOrder, RestockRequest

    product = db.query(Product).filter(Product.id == product_id).with_for_update().first()
    if not product:
        raise AppException(code="ERR_PROD_001", message="Không tìm thấy sản phẩm", status_code=404)

    open_preorders = (
        db.query(func.count(PreOrder.id))
        .filter(
            PreOrder.product_id == product_id,
            PreOrder.status.in_([
                "PENDING_MANAGER",
                "FORWARDED_TO_ADMIN",
                "ADMIN_APPROVED_ETA",
                "CUSTOMER_NOTIFIED_ETA",
                "ARRIVED_AT_BRANCH",
                "READY_TO_PAY",
            ]),
        )
        .scalar()
        or 0
    )
    if int(open_preorders) > 0:
        raise AppException(
            code="ERR_PROD_IN_USE",
            message=f"Sản phẩm đang có {int(open_preorders)} đơn Đặt trước chưa hoàn tất. Vui lòng xử lý hết trước khi xóa.",
            status_code=409,
        )

    open_restocks = (
        db.query(func.count(RestockRequest.id))
        .filter(
            RestockRequest.product_id == product_id,
            RestockRequest.status.in_(["PENDING", "IN_TRANSIT"]),
        )
        .scalar()
        or 0
    )
    if int(open_restocks) > 0:
        raise AppException(
            code="ERR_PROD_IN_USE",
            message=f"Sản phẩm đang có {int(open_restocks)} phiếu yêu cầu nhập hàng chờ duyệt/đang vận chuyển. Vui lòng xử lý hết trước khi xóa.",
            status_code=409,
        )

    branch_stock_sum = (
        db.query(func.coalesce(func.sum(StoreInventory.stock), 0))
        .filter(StoreInventory.product_id == product_id, StoreInventory.stock > 0)
        .scalar()
        or 0
    )
    if int(branch_stock_sum) > 0:
        raise AppException(
            code="ERR_PROD_IN_USE",
            message=f"Sản phẩm hiện vẫn còn tổng cộng {int(branch_stock_sum)} máy tại các chi nhánh. Vui lòng thu hồi tồn chi nhánh về Kho Tổng trước khi xóa.",
            status_code=409,
        )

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
    # Lock Order row cleanly without OUTER JOIN (PostgreSQL-safe)
    order = (
        db.query(Order)
        .filter(Order.id == order_id)
        .with_for_update()
        .first()
    )
    if not order:
        raise AppException(code="ERR_ORD_001", message="Không tìm thấy đơn hàng", status_code=404)

    from services.order_state import (
        atomic_transition_order_status,
        restore_order_inventory,
        validate_order_transition,
    )

    prev_status = order.order_status
    next_status = payload.order_status
    validate_order_transition(prev_status, next_status, actor="admin")

    if prev_status != next_status:
        extra_updates = {}
        if next_status == "CANCELLED":
            extra_updates[Order.cancelled_at] = datetime.utcnow()
            extra_updates[Order.cancel_reason] = order.cancel_reason or "Quản trị viên hủy đơn"

        atomic_transition_order_status(
            db,
            order.id,
            prev_status,
            next_status,
            extra_updates=extra_updates,
        )
        if next_status in {"CANCELLED", "RETURNED"}:
            restore_order_inventory(db, order)

    db.commit()
    db.refresh(order)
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
