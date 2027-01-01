import os
import unicodedata
import uuid
from typing import Optional, List, Tuple, Dict
from fastapi import APIRouter, Depends, Query, UploadFile, File
from sqlalchemy.orm import Session, aliased
from sqlalchemy import func, or_

from core.database import get_db
from core.envelope import ApiResponse, MetaPagination
from core.exceptions import AppException
from models.entities import Product, Brand, Category, ProductSpecification, StoreInventory, Store, Review, Wishlist
from schemas.dtos import ProductListItemDTO, ProductDetailDTO, SpecificationDTO, ReviewDTO
from services.preorder_reservation import get_reserved_stock_map

router = APIRouter(prefix="/products", tags=["Products"])


def _get_rating_stats_map(
    db: Session,
    product_ids: List[str],
    store_id: Optional[str] = None,
) -> Dict[str, Tuple[float, int]]:
    if not product_ids:
        return {}
    q = db.query(Review.product_id, func.avg(Review.rating), func.count(Review.id)).filter(
        Review.product_id.in_(product_ids),
        Review.rating != None,  # noqa: E711
    )
    if store_id:
        q = q.filter(Review.store_id == store_id)
    rows = q.group_by(Review.product_id).all()
    return {
        pid: (round(float(avg_val), 1) if avg_val is not None else 0.0, int(cnt or 0))
        for pid, avg_val, cnt in rows
    }


def _get_branch_inventory_summary_map(
    db: Session,
    product_ids: List[str],
    store_id: Optional[str] = None,
) -> Dict[str, Tuple[int, Optional[str]]]:
    """
    Compute effective (stock, effective_status) per product strictly from active branch inventories:
    - Unassigned from ALL active branches (or unassigned from the selected branch) -> (0, "PAUSED")
    - Assigned & ACTIVE at >=1 branch, but ALL selling branches have stock == 0 -> (0, "ACTIVE") ("Hết hàng")
    - Assigned & ACTIVE with total stock > 0 -> (stock, "ACTIVE")
    - Assigned only as PAUSED / DISCONTINUED -> (0, "PAUSED" | "DISCONTINUED")
    """
    if not product_ids:
        return {}

    q = (
        db.query(StoreInventory.store_id, StoreInventory.product_id, StoreInventory.stock, StoreInventory.business_status)
        .join(Store, Store.id == StoreInventory.store_id)
        .filter(
            StoreInventory.product_id.in_(product_ids),
            Store.is_active == True,  # noqa: E712
        )
    )
    if store_id:
        q = q.filter(StoreInventory.store_id == store_id)

    reserved_map = get_reserved_stock_map(db, product_ids, store_id=store_id)

    grouped: Dict[str, List[Tuple[int, str]]] = {pid: [] for pid in product_ids}
    for sid, pid, stk, bstat in q.all():
        avail_stk = max(0, int(stk or 0) - reserved_map.get((sid, pid), 0))
        grouped.setdefault(pid, []).append((avail_stk, (bstat or "ACTIVE").upper()))

    result: Dict[str, Tuple[int, Optional[str]]] = {}
    for pid in product_ids:
        rows = grouped.get(pid, [])
        if not rows:
            # Removed/unassigned from all active branches (or selected branch) -> Tạm ngưng bán
            result[pid] = (0, "PAUSED")
            continue

        active_rows = [r for r in rows if r[1] == "ACTIVE"]
        if active_rows:
            total_stock = sum(r[0] for r in active_rows)
            # Note: if total_stock == 0, status stays ACTIVE so UI displays "Hết hàng" (NOT "Tạm ngưng bán")
            result[pid] = (total_stock, "ACTIVE")
        elif all(r[1] == "DISCONTINUED" for r in rows):
            result[pid] = (0, "DISCONTINUED")
        else:
            result[pid] = (0, "PAUSED")
    return result


def format_product_list_item(
    p: Product,
    store_inv: Optional[StoreInventory] = None,
    rating_override: Optional[Tuple[float, int]] = None,
    inventory_override: Optional[Tuple[int, Optional[str]]] = None,
    chain_stock_override: Optional[int] = None,
) -> ProductListItemDTO:
    # Extract 2-3 key specs for fast badge display
    key_specs = {}
    if p.specifications:
        for spec in p.specifications[:4]:
            key_specs[spec.spec_key] = spec.spec_value

    if inventory_override is not None:
        effective_stock = inventory_override[0]
        effective_status = (
            "DISCONTINUED"
            if p.business_status == "DISCONTINUED"
            else (inventory_override[1] or p.business_status)
        )
    else:
        effective_stock = store_inv.stock if store_inv is not None else p.stock
        effective_status = (
            "DISCONTINUED"
            if p.business_status == "DISCONTINUED"
            else (store_inv.business_status if store_inv is not None else p.business_status)
        )
    eff_rating, eff_review_count = rating_override if rating_override is not None else (0.0, 0)
    eff_chain_stock = chain_stock_override if chain_stock_override is not None else effective_stock

    return ProductListItemDTO(
        id=p.id,
        title=p.title,
        slug=p.slug,
        sku=p.sku,
        price=p.price,
        original_price=p.original_price,
        discount_percent=p.discount_percent,
        thumbnail=p.thumbnail,
        brief_desc=p.brief_desc,
        stock=effective_stock,
        chain_stock=eff_chain_stock,
        sold_count=int(p.sold_count or 0),
        rating=eff_rating,
        review_count=eff_review_count,
        is_featured=p.is_featured,
        is_bundle=p.is_bundle,
        badge=p.badge,
        brand_name=p.brand.name if p.brand else None,
        category_name=p.category.name if p.category else None,
        key_specs=key_specs,
        seller_name=p.seller_name,
        source_url=p.source_url,
        source_type=p.source_type,
        source_note=p.source_note,
        availability=p.availability,
        observed_at=p.observed_at.isoformat() if p.observed_at else None,
        business_status=effective_status,
    )


def format_products_with_chain_state(
    db: Session,
    products: List[Product],
    store_id: Optional[str] = None,
) -> List[ProductListItemDTO]:
    """Serialize products using live active-branch inventory (minus reserved pre-orders) & live ratings."""
    valid = [p for p in products if p is not None]
    if not valid:
        return []
    pids = [p.id for p in valid]
    inv_map = _get_branch_inventory_summary_map(db, pids, store_id=store_id)
    chain_map = _get_branch_inventory_summary_map(db, pids, store_id=None) if store_id else inv_map
    rating_map = _get_rating_stats_map(db, pids, store_id=store_id)
    return [
        format_product_list_item(
            p,
            rating_override=rating_map.get(p.id, (0.0, 0)),
            inventory_override=inv_map.get(p.id, (0, "PAUSED")),
            chain_stock_override=chain_map.get(p.id, (0, "PAUSED"))[0],
        )
        for p in valid
    ]

def _fold_vi(text: Optional[str]) -> str:
    if not text:
        return ""
    s = text.replace("đ", "d").replace("Đ", "d").lower()
    s = unicodedata.normalize("NFD", s)
    return "".join(ch for ch in s if unicodedata.category(ch) != "Mn")


@router.get("", response_model=ApiResponse[List[ProductListItemDTO]])
def get_products(
    brand_slug: Optional[str] = Query(None, description="Filter by brand: apple, nvidia, titan-synergy"),
    category_slug: Optional[str] = Query(None, description="Filter by category slug"),
    store_id: Optional[str] = Query(None, description="Filter stock & status by store branch ID"),
    query: Optional[str] = Query(None, description="Search keyword in title or sku"),
    is_featured: Optional[bool] = Query(None, description="Filter featured products"),
    is_bundle: Optional[bool] = Query(None, description="Filter synergy bundles"),
    min_price: Optional[int] = Query(None, description="Minimum price VND"),
    max_price: Optional[int] = Query(None, description="Maximum price VND"),
    min_sold: Optional[int] = Query(None, description="Filter products with sold_count > min_sold"),
    sort_by: str = Query("price_desc", description="Sort: price_asc, price_desc, rating, newest, bestseller, most_liked"),
    page: int = Query(1, ge=1),
    page_size: int = Query(24, ge=1, le=100),
    db: Session = Depends(get_db)
):
    q = db.query(Product)

    if brand_slug:
        q = q.join(Product.brand).filter(Brand.slug == brand_slug)
    
    if category_slug:
        q = q.join(Product.category).filter(Category.slug == category_slug)

    if is_featured is not None:
        q = q.filter(Product.is_featured == is_featured)

    if is_bundle is not None:
        q = q.filter(Product.is_bundle == is_bundle)

    if min_price is not None:
        q = q.filter(Product.price >= min_price)

    if max_price is not None:
        q = q.filter(Product.price <= max_price)

    if min_sold is not None and not query:
        q = q.filter(Product.sold_count > min_sold)

    # Sorting
    if sort_by == "price_asc":
        q = q.order_by(Product.price.asc(), Product.id.asc())
    elif sort_by == "price_desc":
        q = q.order_by(Product.price.desc(), Product.id.desc())
    elif sort_by == "rating":
        from sqlalchemy import case
        effective_rating = case((Product.review_count > 0, Product.rating), else_=0.0)
        q = q.order_by(effective_rating.desc(), Product.review_count.desc(), Product.sold_count.desc())
    elif sort_by == "bestseller":
        if not query:
            q = q.filter(Product.sold_count > 10)
        q = q.order_by(Product.sold_count.desc(), Product.rating.desc())
    elif sort_by == "most_liked":
        wish_sub = (
            db.query(Wishlist.product_id, func.count(Wishlist.id).label("w_cnt"))
            .group_by(Wishlist.product_id)
            .subquery()
        )
        q = q.outerjoin(wish_sub, Product.id == wish_sub.c.product_id).order_by(
            func.coalesce(wish_sub.c.w_cnt, 0).desc(),
            Product.rating.desc(),
            Product.sold_count.desc(),
        )
    else:
        q = q.order_by(Product.created_at.desc())

    # Fast accent-insensitive & Vietnamese (đ/d) case-insensitive search without loading 14k heavy ORM objects
    if query and query.strip():
        tokens = [_fold_vi(w) for w in query.strip().split() if w.strip()]
        # Lightweight tuple projection (single SQL query, 0 lazy loads, preserves exact ORDER BY)
        BrandSearch = aliased(Brand)
        CategorySearch = aliased(Category)
        light_q = (
            q.outerjoin(BrandSearch, Product.brand_id == BrandSearch.id)
            .outerjoin(CategorySearch, Product.category_id == CategorySearch.id)
            .with_entities(Product.id, Product.title, Product.sku, Product.brief_desc, BrandSearch.name, CategorySearch.name)
        )
        matched_ids: List[str] = []
        for pid, title, sku, brief_desc, bname, cname in light_q.all():
            haystack = _fold_vi(f"{title or ''} {sku or ''} {brief_desc or ''} {bname or ''} {cname or ''}")
            if all(tok in haystack for tok in tokens):
                matched_ids.append(pid)
        total = len(matched_ids)
        page_ids = matched_ids[(page - 1) * page_size : page * page_size]
        if page_ids:
            fetched_map = {
                p.id: p
                for p in db.query(Product).filter(Product.id.in_(page_ids)).all()
            }
            items = [fetched_map[pid] for pid in page_ids if pid in fetched_map]
        else:
            items = []
    else:
        total = q.order_by(None).count()
        items = q.offset((page - 1) * page_size).limit(page_size).all()

    item_ids = [p.id for p in items]
    inv_summary_map = _get_branch_inventory_summary_map(db, item_ids, store_id=store_id)
    chain_summary_map = (
        _get_branch_inventory_summary_map(db, item_ids, store_id=None)
        if store_id
        else inv_summary_map
    )
    rating_map = _get_rating_stats_map(db, item_ids, store_id=store_id)
    dto_list = [
        format_product_list_item(
            p,
            None,
            rating_map.get(p.id, (0.0, 0)),
            inv_summary_map.get(p.id),
            chain_stock_override=(chain_summary_map.get(p.id) or (0, None))[0],
        )
        for p in items
    ]
    return ApiResponse.ok(
        data=dto_list,
        meta=MetaPagination(total=total, page=page, page_size=page_size)
    )

@router.get("/featured", response_model=ApiResponse[List[ProductListItemDTO]])
def get_featured_products(limit: int = 8, db: Session = Depends(get_db)):
    products = db.query(Product).filter(Product.is_featured == True).order_by(Product.rating.desc()).limit(limit).all()
    pids = [p.id for p in products]
    inv_summary_map = _get_branch_inventory_summary_map(db, pids)
    rating_map = _get_rating_stats_map(db, pids)
    dto_list = [
        format_product_list_item(
            p,
            None,
            rating_map.get(p.id, (0.0, 0)),
            inv_summary_map.get(p.id),
            chain_stock_override=(inv_summary_map.get(p.id) or (0, None))[0],
        )
        for p in products
    ]
    return ApiResponse.ok(data=dto_list)

@router.get("/{slug}", response_model=ApiResponse[ProductDetailDTO])
def get_product_by_slug(
    slug: str,
    store_id: Optional[str] = Query(None, description="Optional store branch ID for branch stock/status"),
    db: Session = Depends(get_db),
):
    p = db.query(Product).filter(Product.slug == slug).first()
    if not p:
        raise AppException(code="ERR_PROD_001", message="Không tìm thấy sản phẩm yêu cầu", status_code=404, details={"slug": slug})

    inv_summary = _get_branch_inventory_summary_map(db, [p.id], store_id=store_id).get(p.id, (0, "PAUSED"))
    chain_summary = (
        _get_branch_inventory_summary_map(db, [p.id], store_id=None).get(p.id, (0, "PAUSED"))
        if store_id
        else inv_summary
    )
    effective_stock = inv_summary[0]
    effective_chain_stock = chain_summary[0]
    effective_status = (
        "DISCONTINUED"
        if p.business_status == "DISCONTINUED"
        else (inv_summary[1] or p.business_status)
    )

    specs_dto = [
        SpecificationDTO(
            id=s.id,
            spec_group=s.spec_group,
            spec_key=s.spec_key,
            spec_value=s.spec_value,
            order_index=s.order_index
        ) for s in p.specifications
    ]

    rev_q = db.query(Review).filter(Review.product_id == p.id)
    if store_id:
        rev_q = rev_q.filter(Review.store_id == store_id)
    scoped_reviews = rev_q.order_by(Review.created_at.desc()).all()

    store_ids_in_revs = list({r.store_id for r in scoped_reviews if r.store_id})
    store_lookup = (
        {s.id: s for s in db.query(Store).filter(Store.id.in_(store_ids_in_revs)).all()}
        if store_ids_in_revs
        else {}
    )
    star_values = [int(r.rating) for r in scoped_reviews if r.rating is not None]
    eff_rating = round(sum(star_values) / len(star_values), 1) if star_values else 0.0
    eff_review_count = len(star_values)

    reviews_dto = [
        ReviewDTO(
            id=r.id,
            product_id=r.product_id,
            store_id=r.store_id,
            store_code=store_lookup[r.store_id].code if r.store_id in store_lookup else None,
            store_name=store_lookup[r.store_id].name if r.store_id in store_lookup else None,
            author_name=r.author_name,
            review_type="REVIEW" if r.rating is not None else "QA",
            rating=int(r.rating) if r.rating is not None else None,
            comment=None if r.is_comment_deleted else r.comment,
            media_urls=[] if r.is_comment_deleted else list(r.media_urls or []),
            is_comment_deleted=bool(r.is_comment_deleted),
            comment_deleted_by=r.comment_deleted_by,
            comment_deleted_at=r.comment_deleted_at.strftime("%d/%m/%Y %H:%M") if r.comment_deleted_at else None,
            verified_purchase=bool(r.verified_purchase),
            reply_content=r.reply_content,
            replied_by_name=r.replied_by_name,
            replied_by_role=r.replied_by_role,
            replied_at=r.replied_at.strftime("%d/%m/%Y %H:%M") if r.replied_at else None,
            created_at=r.created_at.strftime("%d/%m/%Y %H:%M") if r.created_at else "",
        )
        for r in scoped_reviews
    ]

    components_dto = []
    if p.is_bundle and p.bundle_items:
        comp_prods = [b_item.item for b_item in p.bundle_items if b_item.item]
        components_dto = format_products_with_chain_state(db, comp_prods, store_id=store_id)

    key_specs = {s.spec_key: s.spec_value for s in p.specifications[:5]}

    detail = ProductDetailDTO(
        id=p.id,
        title=p.title,
        slug=p.slug,
        sku=p.sku,
        price=p.price,
        original_price=p.original_price,
        discount_percent=p.discount_percent,
        thumbnail=p.thumbnail,
        gallery=p.gallery or [p.thumbnail],
        brief_desc=p.brief_desc,
        full_desc=p.full_desc,
        stock=effective_stock,
        chain_stock=effective_chain_stock,
        sold_count=int(p.sold_count or 0),
        rating=eff_rating,
        review_count=eff_review_count,
        is_featured=p.is_featured,
        is_bundle=p.is_bundle,
        badge=p.badge,
        brand_name=p.brand.name if p.brand else None,
        category_name=p.category.name if p.category else None,
        key_specs=key_specs,
        specifications=specs_dto,
        reviews=reviews_dto,
        bundle_components=components_dto,
        seller_name=p.seller_name,
        source_url=p.source_url,
        source_type=p.source_type,
        source_note=p.source_note,
        availability=p.availability,
        observed_at=p.observed_at.isoformat() if p.observed_at else None,
        business_status=effective_status,
    )
    return ApiResponse.ok(data=detail)


from pydantic import BaseModel, Field
from core.security import current_user as get_current_user
from models.entities import Order, OrderItem, User


class ProductReviewInput(BaseModel):
    store_id: Optional[str] = None
    rating: Optional[int] = Field(default=None, ge=1, le=5)
    comment: str = Field(..., min_length=3, max_length=2000)
    media_urls: List[str] = Field(default_factory=list)


UPLOAD_MEDIA_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "static", "review_media")
os.makedirs(UPLOAD_MEDIA_DIR, exist_ok=True)


ALLOWED_REVIEW_IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
ALLOWED_REVIEW_VIDEO_EXTS = {".mp4", ".webm", ".mov"}


def _detect_review_media_ext(content: bytes, is_vid: bool) -> Optional[str]:
    """Validate uploaded review image/video magic bytes (never trust client Content-Type/filename alone)."""
    if not is_vid:
        if content.startswith(b"\xff\xd8\xff"):
            return ".jpg"
        if content.startswith(b"\x89PNG\r\n\x1a\n"):
            return ".png"
        if content.startswith(b"GIF87a") or content.startswith(b"GIF89a"):
            return ".gif"
        if len(content) >= 12 and content[:4] == b"RIFF" and content[8:12] == b"WEBP":
            return ".webp"
        return None
    # Video magic bytes: MP4/MOV ISO Base Media ('ftyp' at offset 4) or WebM/EBML (0x1A45DFA3)
    if len(content) >= 12 and content[4:8] == b"ftyp":
        brand = content[8:12]
        return ".mov" if brand == b"qt  " else ".mp4"
    if content.startswith(b"\x1a\x45\xdf\xa3"):
        return ".webm"
    return None


@router.post("/reviews/upload-media")
async def upload_review_media(
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
):
    ctype = (file.content_type or "").lower()
    is_img = ctype.startswith("image/")
    is_vid = ctype.startswith("video/")
    if not (is_img or is_vid):
        raise AppException(code="ERR_MEDIA_TYPE", message="Chỉ hỗ trợ tải lên tệp hình ảnh hoặc video", status_code=400)
    raw_ext = os.path.splitext(file.filename or "")[1].lower()
    allowed_exts = ALLOWED_REVIEW_VIDEO_EXTS if is_vid else ALLOWED_REVIEW_IMAGE_EXTS
    if raw_ext and raw_ext not in allowed_exts:
        raise AppException(
            code="ERR_MEDIA_TYPE",
            message=f"Định dạng tệp '{raw_ext}' không được phép. Chỉ hỗ trợ ảnh (jpg, png, webp, gif) và video (mp4, webm, mov).",
            status_code=400,
        )
    content = await file.read()
    if not content:
        raise AppException(code="ERR_MEDIA_EMPTY", message="Tệp tải lên rỗng hoặc không hợp lệ", status_code=400)
    if len(content) > 15 * 1024 * 1024:
        raise AppException(code="ERR_MEDIA_SIZE", message="Dung lượng tệp tối đa 15MB", status_code=400)
    detected_ext = _detect_review_media_ext(content, is_vid=is_vid)
    if not detected_ext:
        raise AppException(
            code="ERR_MEDIA_TYPE",
            message="Nội dung tệp không khớp định dạng ảnh (JPG, PNG, WEBP, GIF) hoặc video (MP4, WEBM, MOV) hợp lệ.",
            status_code=400,
        )
    fname = f"{uuid.uuid4().hex}{detected_ext}"
    fpath = os.path.join(UPLOAD_MEDIA_DIR, fname)
    with open(fpath, "wb") as f:
        f.write(content)
    return ApiResponse.ok(data={"url": f"/static/review_media/{fname}", "content_type": ctype})


@router.post("/{product_id}/reviews", status_code=201)
def create_product_review(
    product_id: str,
    payload: ProductReviewInput,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise AppException(code="ERR_NOT_FOUND", message="Không tìm thấy sản phẩm để đánh giá", status_code=404)

    if payload.store_id:
        store_exists = db.query(Store.id).filter(Store.id == payload.store_id).first()
        if not store_exists:
            raise AppException(code="ERR_STORE_001", message="Không tìm thấy cửa hàng/chi nhánh để đánh giá", status_code=404)

    clean_comment = payload.comment.strip()
    if len(clean_comment) < 3:
        raise AppException(code="ERR_REVIEW_LEN", message="Nội dung đánh giá/hỏi đáp phải có tối thiểu 3 ký tự", status_code=422)

    order_q = (
        db.query(OrderItem, Order.store_id)
        .join(Order, Order.id == OrderItem.order_id)
        .filter(
            OrderItem.product_id == product_id,
            Order.order_status == "DELIVERED",
            or_(Order.user_id == user.id, func.lower(Order.customer_email) == user.email.lower()),
        )
        .order_by(Order.created_at.desc())
    )
    if payload.store_id:
        order_q = order_q.filter(Order.store_id == payload.store_id)
    delivered_row = order_q.first()
    has_delivered = delivered_row is not None

    if payload.rating is not None and not has_delivered:
        raise AppException(
            code="ERR_REVIEW_DELIVERY_REQUIRED",
            message="Chỉ khách hàng có đơn hàng đã giao thành công mới được đánh giá sao vàng. Bạn vẫn có thể gửi bình luận hỏi đáp (không chấm sao).",
            status_code=403,
        )

    resolved_store_id = payload.store_id or (delivered_row[1] if delivered_row else None)
    if payload.rating is not None:
        # Lock user row to serialize concurrent duplicate star-rating checks
        db.query(User).filter(User.id == user.id).with_for_update().first()
        dup_q = db.query(Review).filter(
            Review.product_id == product.id,
            Review.user_id == user.id,
            Review.rating.isnot(None),
        )
        if resolved_store_id:
            dup_q = dup_q.filter(Review.store_id == resolved_store_id)
        if dup_q.first():
            raise AppException(
                code="ERR_REVIEW_DUP",
                message="Bạn đã đánh giá sao cho sản phẩm này tại chi nhánh này rồi.",
                status_code=409,
            )

    safe_media_urls = [
        u.strip()
        for u in (payload.media_urls or [])
        if isinstance(u, str)
        and u.strip()
        and ".." not in u
        and (u.strip().startswith("/static/review_media/") or u.strip().startswith("/uploads/") or u.strip().startswith("http://") or u.strip().startswith("https://"))
    ][:5]

    review = Review(
        product_id=product.id,
        store_id=resolved_store_id,
        user_id=user.id,
        author_name=user.full_name or user.email,
        review_type="REVIEW" if payload.rating is not None else "QA",
        rating=int(payload.rating) if payload.rating is not None else None,
        comment=clean_comment,
        media_urls=safe_media_urls,
        is_comment_deleted=False,
        verified_purchase=has_delivered,
    )
    db.add(review)
    db.flush()

    all_ratings = [
        int(r.rating)
        for r in db.query(Review).filter(Review.product_id == product.id, Review.rating != None).all()  # noqa: E711
    ]
    product.review_count = len(all_ratings)
    product.rating = round(sum(all_ratings) / len(all_ratings), 1) if all_ratings else 0.0
    db.commit()
    db.refresh(review)

    return ApiResponse.ok(
        data={
            "id": review.id,
            "product_id": product.id,
            "store_id": review.store_id,
            "author_name": review.author_name,
            "review_type": review.review_type,
            "rating": review.rating,
            "comment": review.comment,
            "media_urls": list(review.media_urls or []),
            "verified_purchase": review.verified_purchase,
            "created_at": review.created_at.isoformat() if review.created_at else None,
            "product_rating": product.rating,
            "product_review_count": product.review_count,
        }
    )
