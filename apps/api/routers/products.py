import os
import uuid
from typing import Optional, List
from fastapi import APIRouter, Depends, Query, UploadFile, File
from sqlalchemy.orm import Session
from sqlalchemy import or_, func

from core.database import get_db
from core.envelope import ApiResponse, MetaPagination
from core.exceptions import AppException
from models.entities import Product, Brand, Category, ProductSpecification, StoreInventory, Wishlist
from schemas.dtos import ProductListItemDTO, ProductDetailDTO, SpecificationDTO, ReviewDTO

router = APIRouter(prefix="/products", tags=["Products"])

def format_product_list_item(p: Product, store_inv: Optional[StoreInventory] = None) -> ProductListItemDTO:
    # Extract 2-3 key specs for fast badge display
    key_specs = {}
    if p.specifications:
        for spec in p.specifications[:4]:
            key_specs[spec.spec_key] = spec.spec_value

    effective_stock = store_inv.stock if store_inv is not None else p.stock
    effective_status = (
        "DISCONTINUED"
        if p.business_status == "DISCONTINUED"
        else (store_inv.business_status if store_inv is not None else p.business_status)
    )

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
        sold_count=int(p.sold_count or 0),
        rating=p.rating,
        review_count=p.review_count,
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

    if min_sold is not None:
        q = q.filter(Product.sold_count > min_sold)

    if query:
        for word in query.strip().split():
            search = f"%{word}%"
            q = q.filter(or_(Product.title.ilike(search), Product.brief_desc.ilike(search)))

    # Sorting
    if sort_by == "price_asc":
        q = q.order_by(Product.price.asc(), Product.id.asc())
    elif sort_by == "price_desc":
        q = q.order_by(Product.price.desc(), Product.id.desc())
    elif sort_by == "rating":
        q = q.order_by(Product.rating.desc(), Product.review_count.desc())
    elif sort_by == "bestseller":
        q = q.filter(Product.sold_count > 10).order_by(Product.sold_count.desc(), Product.rating.desc())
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

    total = q.order_by(None).count()
    items = q.offset((page - 1) * page_size).limit(page_size).all()

    inv_map = {}
    if store_id and items:
        invs = (
            db.query(StoreInventory)
            .filter(StoreInventory.store_id == store_id, StoreInventory.product_id.in_([p.id for p in items]))
            .all()
        )
        inv_map = {inv.product_id: inv for inv in invs}

    dto_list = [format_product_list_item(p, inv_map.get(p.id)) for p in items]
    return ApiResponse.ok(
        data=dto_list,
        meta=MetaPagination(total=total, page=page, page_size=page_size)
    )

@router.get("/featured", response_model=ApiResponse[List[ProductListItemDTO]])
def get_featured_products(limit: int = 8, db: Session = Depends(get_db)):
    products = db.query(Product).filter(Product.is_featured == True).order_by(Product.rating.desc()).limit(limit).all()
    dto_list = [format_product_list_item(p) for p in products]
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

    store_inv = None
    if store_id:
        store_inv = db.query(StoreInventory).filter(StoreInventory.store_id == store_id, StoreInventory.product_id == p.id).first()

    effective_stock = store_inv.stock if store_inv is not None else p.stock
    effective_status = (
        "DISCONTINUED"
        if p.business_status == "DISCONTINUED"
        else (store_inv.business_status if store_inv is not None else p.business_status)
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

    reviews_dto = [
        ReviewDTO(
            id=r.id,
            author_name=r.author_name,
            rating=r.rating,
            comment=r.comment,
            media_urls=list(r.media_urls or []),
            verified_purchase=r.verified_purchase,
            created_at=r.created_at.strftime("%d/%m/%Y")
        ) for r in p.reviews
    ]

    components_dto = []
    if p.is_bundle and p.bundle_items:
        for b_item in p.bundle_items:
            if b_item.item:
                components_dto.append(format_product_list_item(b_item.item))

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
        sold_count=int(p.sold_count or 0),
        rating=p.rating,
        review_count=p.review_count,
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
from models.entities import Order, OrderItem, Review, User


class ProductReviewInput(BaseModel):
    rating: int = Field(..., ge=1, le=5)
    comment: str = Field(..., min_length=50, max_length=2000)
    media_urls: List[str] = Field(default_factory=list)


UPLOAD_MEDIA_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "static", "review_media")
os.makedirs(UPLOAD_MEDIA_DIR, exist_ok=True)


@router.post("/reviews/upload-media")
async def upload_review_media(
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
):
    allowed_prefixes = ("image/", "video/")
    ctype = (file.content_type or "").lower()
    if not any(ctype.startswith(p) for p in allowed_prefixes):
        raise AppException(code="ERR_MEDIA_TYPE", message="Chỉ hỗ trợ tải lên tệp hình ảnh hoặc video", status_code=400)
    content = await file.read()
    if len(content) > 15 * 1024 * 1024:
        raise AppException(code="ERR_MEDIA_SIZE", message="Dung lượng tệp tối đa 15MB", status_code=400)
    ext = os.path.splitext(file.filename or "")[1].lower() or (".mp4" if ctype.startswith("video/") else ".jpg")
    fname = f"{uuid.uuid4().hex}{ext}"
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

    clean_comment = payload.comment.strip()
    if len(clean_comment) < 50:
        raise AppException(code="ERR_REVIEW_LEN", message="Bình luận đánh giá phải có tối thiểu 50 ký tự", status_code=422)

    has_purchased = (
        db.query(OrderItem)
        .join(Order, Order.id == OrderItem.order_id)
        .filter(
            OrderItem.product_id == product_id,
            Order.order_status != "CANCELLED",
            or_(Order.user_id == user.id, Order.customer_email == user.email),
        )
        .first()
        is not None
    )

    review = Review(
        product_id=product.id,
        author_name=user.full_name or user.email,
        rating=int(payload.rating),
        comment=clean_comment,
        media_urls=[u for u in payload.media_urls if u][:5],
        verified_purchase=has_purchased,
    )
    db.add(review)
    db.flush()

    all_ratings = [r.rating for r in db.query(Review).filter(Review.product_id == product.id).all()]
    product.review_count = len(all_ratings)
    product.rating = round(sum(all_ratings) / len(all_ratings), 1) if all_ratings else 5.0
    db.commit()
    db.refresh(review)

    return ApiResponse.ok(
        data={
            "id": review.id,
            "product_id": product.id,
            "author_name": review.author_name,
            "rating": review.rating,
            "comment": review.comment,
            "verified_purchase": review.verified_purchase,
            "created_at": review.created_at.isoformat() if review.created_at else None,
            "product_rating": product.rating,
            "product_review_count": product.review_count,
        }
    )
