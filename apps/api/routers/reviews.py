from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, Header, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload

from core.database import get_db
from core.envelope import ApiResponse, MetaPagination
from core.exceptions import AppException
from core.security import (
    ADMIN_ROLES,
    ROLE_MANAGER,
    current_user as get_current_user,
    decode_access_token,
    require_manager,
)
from models.entities import Order, OrderItem, Product, Review, Store, User

router = APIRouter(prefix="/reviews", tags=["Reviews & Q&A"])


def _optional_user(
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> Optional[User]:
    if not authorization or not authorization.startswith("Bearer "):
        return None
    try:
        payload = decode_access_token(authorization[7:].strip())
        sub = payload.get("sub")
        if not sub:
            return None
        user = db.query(User).filter(User.id == sub).first()
        if user and user.is_active:
            return user
    except Exception:
        return None
    return None


def _resolve_manager_store(db: Session, user: User) -> Optional[Store]:
    if not user.store_id:
        return None
    return db.query(Store).filter(Store.id == user.store_id).first()


def _user_purchased_store_ids(db: Session, user: User, product_id: str) -> list[str]:
    rows = (
        db.query(Order.store_id, func.max(Order.created_at).label("last_ordered"))
        .join(OrderItem, OrderItem.order_id == Order.id)
        .filter(
            OrderItem.product_id == product_id,
            Order.order_status == "DELIVERED",
            Order.store_id != None,  # noqa: E711
            or_(Order.user_id == user.id, Order.customer_email == user.email),
        )
        .group_by(Order.store_id)
        .order_by(func.max(Order.created_at).desc())
        .all()
    )
    return [r[0] for r in rows if r[0]]


def _has_delivered_at_store(db: Session, user: User, product_id: str, store_id: str) -> bool:
    return (
        db.query(OrderItem.id)
        .join(Order, Order.id == OrderItem.order_id)
        .filter(
            OrderItem.product_id == product_id,
            Order.store_id == store_id,
            Order.order_status == "DELIVERED",
            or_(Order.user_id == user.id, Order.customer_email == user.email),
        )
        .first()
        is not None
    )


def _has_in_progress_order_at_store(db: Session, user: User, product_id: str, store_id: str) -> bool:
    return (
        db.query(OrderItem.id)
        .join(Order, Order.id == OrderItem.order_id)
        .filter(
            OrderItem.product_id == product_id,
            Order.store_id == store_id,
            Order.order_status.in_(["PENDING", "PROCESSING", "SHIPPED"]),
            or_(Order.user_id == user.id, Order.customer_email == user.email),
        )
        .first()
        is not None
    )


def _sync_product_global_rating(db: Session, product: Product) -> None:
    stats = (
        db.query(func.count(Review.id), func.avg(Review.rating))
        .filter(Review.product_id == product.id, Review.rating != None)  # noqa: E711
        .first()
    )
    cnt = int(stats[0] or 0) if stats else 0
    avg = round(float(stats[1]), 1) if stats and stats[1] is not None else 0.0
    product.review_count = cnt
    product.rating = avg


def _serialize_review(r: Review, store_map: dict[str, Store], product_map: Optional[dict[str, Product]] = None) -> dict:
    st = store_map.get(r.store_id) if r.store_id else None
    prod = product_map.get(r.product_id) if (product_map is not None and r.product_id) else None
    is_star = r.rating is not None
    data = {
        "id": r.id,
        "product_id": r.product_id,
        "store_id": r.store_id,
        "store_code": st.code if st else None,
        "store_name": st.name if st else "Toàn hệ thống",
        "author_name": r.author_name,
        "review_type": "REVIEW" if is_star else "QA",
        "rating": int(r.rating) if r.rating is not None else None,
        "comment": None if r.is_comment_deleted else r.comment,
        "media_urls": [] if r.is_comment_deleted else list(r.media_urls or []),
        "is_comment_deleted": bool(r.is_comment_deleted),
        "comment_deleted_by": r.comment_deleted_by,
        "comment_deleted_at": r.comment_deleted_at.strftime("%d/%m/%Y %H:%M") if r.comment_deleted_at else None,
        "verified_purchase": bool(r.verified_purchase),
        "reply_content": r.reply_content,
        "replied_by_name": r.replied_by_name,
        "replied_by_role": r.replied_by_role,
        "replied_at": r.replied_at.strftime("%d/%m/%Y %H:%M") if r.replied_at else None,
        "created_at": r.created_at.strftime("%d/%m/%Y %H:%M") if r.created_at else "",
    }
    if prod is not None:
        data["product_title"] = prod.title
        data["product_sku"] = prod.sku
        data["product_slug"] = prod.slug
        data["product_thumbnail"] = prod.thumbnail
    return data


class CreateReviewOrQAInput(BaseModel):
    store_id: str = Field(..., min_length=1)
    rating: Optional[int] = Field(default=None, ge=1, le=5)
    comment: str = Field(..., min_length=3, max_length=2000)
    media_urls: list[str] = Field(default_factory=list)


class ReplyReviewInput(BaseModel):
    reply_content: str = Field(..., min_length=2, max_length=1500)


@router.get("/product/{product_id}")
def list_product_reviews_and_qa(
    product_id: str,
    store_id: Optional[str] = Query(default=None, description="Lọc đánh giá & hỏi đáp theo chi nhánh"),
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(_optional_user),
):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise AppException(code="ERR_NOT_FOUND", message="Không tìm thấy sản phẩm", status_code=404)

    stores = db.query(Store).filter(Store.is_active == True).order_by(Store.name.asc()).all()  # noqa: E712
    store_map = {s.id: s for s in stores}
    # Also include inactive stores if historical reviews reference them
    all_reviews = (
        db.query(Review)
        .filter(Review.product_id == product_id)
        .order_by(Review.created_at.desc())
        .all()
    )
    missing_store_ids = {r.store_id for r in all_reviews if r.store_id and r.store_id not in store_map}
    if missing_store_ids:
        for s in db.query(Store).filter(Store.id.in_(missing_store_ids)).all():
            store_map[s.id] = s

    # Per-store rating summary across all active branches
    per_store_stars: dict[str, list[int]] = {s.id: [] for s in stores}
    per_store_qa: dict[str, int] = {s.id: 0 for s in stores}
    for r in all_reviews:
        sid = r.store_id
        if not sid:
            continue
        if sid not in per_store_stars:
            per_store_stars[sid] = []
            per_store_qa[sid] = 0
        if r.rating is not None:
            per_store_stars[sid].append(int(r.rating))
        else:
            per_store_qa[sid] += 1

    store_ratings = []
    for s in stores:
        stars = per_store_stars.get(s.id, [])
        avg = round(sum(stars) / len(stars), 1) if stars else 0.0
        store_ratings.append({
            "store_id": s.id,
            "store_code": s.code,
            "store_name": s.name,
            "avg_rating": avg,
            "rating_count": len(stars),
            "qa_count": per_store_qa.get(s.id, 0),
        })

    # Filter items for the requested branch (or all branches if store_id is omitted)
    scoped_reviews = [r for r in all_reviews if not store_id or r.store_id == store_id]
    dist = {"5": 0, "4": 0, "3": 0, "2": 0, "1": 0}
    star_values: list[int] = []
    qa_count = 0
    for r in scoped_reviews:
        if r.rating is not None:
            v = max(1, min(5, int(r.rating)))
            star_values.append(v)
            dist[str(v)] += 1
        else:
            qa_count += 1

    avg_rating = round(sum(star_values) / len(star_values), 1) if star_values else 0.0
    purchased_store_ids = _user_purchased_store_ids(db, user, product_id) if user else []

    return ApiResponse.ok(data={
        "product_id": product.id,
        "store_id": store_id,
        "summary": {
            "avg_rating": avg_rating,
            "rating_count": len(star_values),
            "qa_count": qa_count,
            "total_count": len(scoped_reviews),
            "distribution": dist,
        },
        "store_ratings": store_ratings,
        "purchased_store_ids": purchased_store_ids,
        "items": [_serialize_review(r, store_map) for r in scoped_reviews],
    })


@router.post("/product/{product_id}", status_code=201)
def create_review_or_qa(
    product_id: str,
    payload: CreateReviewOrQAInput,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise AppException(code="ERR_NOT_FOUND", message="Không tìm thấy sản phẩm", status_code=404)

    store = db.query(Store).filter(Store.id == payload.store_id).first()
    if not store:
        raise AppException(code="ERR_STORE_NOT_FOUND", message="Vui lòng chọn chi nhánh hợp lệ", status_code=404)

    comment_text = payload.comment.strip()
    if len(comment_text) < 3:
        raise AppException(code="ERR_VAL_001", message="Nội dung bình luận tối thiểu 3 ký tự", status_code=422)

    has_delivered = _has_delivered_at_store(db, user, product_id, store.id)

    if payload.rating is not None:
        if not has_delivered:
            if _has_in_progress_order_at_store(db, user, product_id, store.id):
                msg = (
                    f"Đơn hàng sản phẩm này tại {store.name} chưa giao hàng thành công. "
                    "Bạn chỉ có thể đánh giá sao vàng sau khi đơn hàng được xác nhận Đã giao hàng (DELIVERED). "
                    "Trong lúc chờ giao, bạn vẫn có thể gửi bình luận hỏi đáp (không chấm sao)."
                )
            else:
                msg = (
                    f"Chỉ khách hàng đã mua và nhận hàng thành công tại {store.name} mới được đánh giá sao vàng. "
                    "Bạn vẫn có thể gửi bình luận hỏi đáp (không chấm sao) để cửa hàng tư vấn."
                )
            raise AppException(
                code="ERR_REVIEW_DELIVERY_REQUIRED",
                message=msg,
                status_code=403,
            )
        # Lock user row to serialize concurrent duplicate star-rating checks (safe on MySQL, PG & SQLite)
        db.query(User).filter(User.id == user.id).with_for_update().first()
        existing_star_review = (
            db.query(Review)
            .filter(
                Review.product_id == product.id,
                Review.store_id == store.id,
                Review.user_id == user.id,
                Review.rating.isnot(None),
            )
            .first()
        )
        if existing_star_review:
            raise AppException(
                code="ERR_REVIEW_DUP",
                message=f"Bạn đã đánh giá sao cho sản phẩm này tại {store.name} rồi. Bạn vẫn có thể gửi thêm bình luận hỏi đáp (không chấm sao).",
                status_code=409,
            )
        review_type = "REVIEW"
        final_rating: Optional[int] = int(payload.rating)
    else:
        review_type = "QA"
        final_rating = None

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
        store_id=store.id,
        user_id=user.id,
        author_name=user.full_name or user.email,
        review_type=review_type,
        rating=final_rating,
        comment=comment_text,
        media_urls=safe_media_urls,
        is_comment_deleted=False,
        verified_purchase=has_delivered,
    )
    db.add(review)
    db.flush()

    _sync_product_global_rating(db, product)
    db.commit()
    db.refresh(review)

    return ApiResponse.ok(data=_serialize_review(review, {store.id: store}))


@router.get("/my")
def list_my_reviews_and_qa(
    filter_mode: str = Query(default="ALL", description="ALL | REPLIED | PENDING | REVIEW | QA"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    all_mine = (
        db.query(Review)
        .filter(Review.user_id == user.id)
        .order_by(Review.replied_at.desc(), Review.created_at.desc())
        .all()
    )

    replied_count = sum(1 for r in all_mine if r.reply_content and r.reply_content.strip())
    reviews_count = sum(1 for r in all_mine if r.rating is not None)
    qa_count = len(all_mine) - reviews_count
    summary = {
        "total": len(all_mine),
        "replied_count": replied_count,
        "pending_count": len(all_mine) - replied_count,
        "reviews_count": reviews_count,
        "qa_count": qa_count,
    }

    fm = (filter_mode or "ALL").upper()
    if fm == "REPLIED":
        filtered = [r for r in all_mine if r.reply_content and r.reply_content.strip()]
    elif fm == "PENDING":
        filtered = [r for r in all_mine if not (r.reply_content and r.reply_content.strip())]
    elif fm == "REVIEW":
        filtered = [r for r in all_mine if r.rating is not None]
    elif fm == "QA":
        filtered = [r for r in all_mine if r.rating is None]
    else:
        filtered = all_mine

    store_ids = list({r.store_id for r in filtered if r.store_id})
    store_map = (
        {s.id: s for s in db.query(Store).filter(Store.id.in_(store_ids)).all()}
        if store_ids
        else {}
    )
    prod_ids = list({r.product_id for r in filtered if r.product_id})
    prod_map = (
        {p.id: p for p in db.query(Product).filter(Product.id.in_(prod_ids)).all()}
        if prod_ids
        else {}
    )

    return ApiResponse.ok(data={
        "summary": summary,
        "items": [_serialize_review(r, store_map, prod_map) for r in filtered],
    })


@router.get("/manage")
def list_reviews_for_management(
    store_id: Optional[str] = Query(default=None, description="Lọc theo chi nhánh (Admin tự chọn; Manager bị khóa theo chi nhánh phụ trách)"),
    review_type: str = Query(default="ALL", description="ALL | REVIEW | QA"),
    reply_status: str = Query(default="ALL", description="ALL | UNREPLIED | REPLIED"),
    search: Optional[str] = Query(default=None, description="Tìm theo tên sản phẩm, SKU, người gửi, nội dung"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    user: User = Depends(require_manager),
):
    is_admin = user.role in ADMIN_ROLES
    effective_store_id: Optional[str] = None
    if is_admin:
        effective_store_id = store_id or None
    else:
        mgr_store = _resolve_manager_store(db, user)
        if not mgr_store:
            raise AppException(code="ERR_MANAGER_NO_STORE", message="Tài khoản Manager chưa được gán chi nhánh nào", status_code=403)
        if store_id and store_id != mgr_store.id:
            raise AppException(code="ERR_AUTH_003", message="Manager chỉ được xem đánh giá và hỏi đáp của chi nhánh mình quản lý", status_code=403)
        effective_store_id = mgr_store.id

    base_q = db.query(Review)
    if effective_store_id:
        base_q = base_q.filter(Review.store_id == effective_store_id)

    # Summary stats within scope (before type/reply/search filters)
    all_scoped = base_q.all()
    star_vals = [int(r.rating) for r in all_scoped if r.rating is not None]
    summary = {
        "total": len(all_scoped),
        "reviews_count": len(star_vals),
        "qa_count": len(all_scoped) - len(star_vals),
        "unreplied_count": sum(1 for r in all_scoped if not (r.reply_content and r.reply_content.strip())),
        "avg_rating": round(sum(star_vals) / len(star_vals), 1) if star_vals else 0.0,
    }

    q = base_q
    rt = (review_type or "ALL").upper()
    if rt == "REVIEW":
        q = q.filter(Review.rating != None)  # noqa: E711
    elif rt == "QA":
        q = q.filter(Review.rating == None)  # noqa: E711

    rs = (reply_status or "ALL").upper()
    if rs == "UNREPLIED":
        q = q.filter(or_(Review.reply_content == None, Review.reply_content == ""))  # noqa: E711
    elif rs == "REPLIED":
        q = q.filter(Review.reply_content != None, Review.reply_content != "")  # noqa: E711

    if search and search.strip():
        kw = f"%{search.strip()}%"
        q = q.outerjoin(Product, Product.id == Review.product_id).filter(
            or_(
                Review.author_name.ilike(kw),
                Review.comment.ilike(kw),
                Review.reply_content.ilike(kw),
                Product.title.ilike(kw),
                Product.sku.ilike(kw),
            )
        )

    total = q.count()
    items = (
        q.order_by(Review.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    stores = db.query(Store).order_by(Store.name.asc()).all()
    store_map = {s.id: s for s in stores}
    prod_ids = list({r.product_id for r in items if r.product_id})
    prods = db.query(Product).filter(Product.id.in_(prod_ids)).all() if prod_ids else []
    prod_map = {p.id: p for p in prods}

    return ApiResponse.ok(
        data={
            "scope_store_id": effective_store_id,
            "is_admin": is_admin,
            "summary": summary,
            "stores": [{"id": s.id, "code": s.code, "name": s.name} for s in stores] if is_admin else [],
            "items": [_serialize_review(r, store_map, prod_map) for r in items],
        },
        meta=MetaPagination(total=total, page=page, page_size=page_size),
    )


@router.post("/{review_id}/reply")
def reply_to_review(
    review_id: str,
    payload: ReplyReviewInput,
    db: Session = Depends(get_db),
    user: User = Depends(require_manager),
):
    review = db.query(Review).filter(Review.id == review_id).first()
    if not review:
        raise AppException(code="ERR_NOT_FOUND", message="Không tìm thấy đánh giá hoặc bình luận", status_code=404)

    if user.role not in ADMIN_ROLES:
        mgr_store = _resolve_manager_store(db, user)
        if not mgr_store or review.store_id != mgr_store.id:
            raise AppException(
                code="ERR_AUTH_003",
                message="Manager chỉ được trả lời đánh giá/hỏi đáp thuộc chi nhánh mình quản lý",
                status_code=403,
            )

    reply_text = payload.reply_content.strip()
    if len(reply_text) < 2:
        raise AppException(code="ERR_VAL_001", message="Nội dung trả lời tối thiểu 2 ký tự", status_code=422)

    review.reply_content = reply_text
    review.replied_by_id = user.id
    review.replied_by_name = user.full_name or user.email
    review.replied_by_role = "ADMIN" if user.role in ADMIN_ROLES else ROLE_MANAGER
    review.replied_at = datetime.utcnow()
    db.commit()
    db.refresh(review)

    store_map = {}
    if review.store_id:
        st = db.query(Store).filter(Store.id == review.store_id).first()
        if st:
            store_map[st.id] = st
    prod = db.query(Product).filter(Product.id == review.product_id).first()
    prod_map = {prod.id: prod} if prod else {}

    return ApiResponse.ok(data=_serialize_review(review, store_map, prod_map))


@router.delete("/{review_id}/comment")
def delete_review_comment_preserve_stars(
    review_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(require_manager),
):
    """
    Manager / Admin moderation rule:
    - If the record has a star rating (verified buyer REVIEW): ONLY remove the comment text,
      NEVER delete the record or modify/clear the star rating!
    - If the record is a Q&A comment (rating is NULL): delete the Q&A record cleanly.
    """
    review = db.query(Review).filter(Review.id == review_id).first()
    if not review:
        raise AppException(code="ERR_NOT_FOUND", message="Không tìm thấy bình luận", status_code=404)

    if user.role not in ADMIN_ROLES:
        mgr_store = _resolve_manager_store(db, user)
        if not mgr_store or review.store_id != mgr_store.id:
            raise AppException(
                code="ERR_AUTH_003",
                message="Manager chỉ được xử lý bình luận thuộc chi nhánh mình quản lý",
                status_code=403,
            )

    if review.rating is not None:
        # Preserve star rating strictly — only strip comment content
        role_label = "Admin" if user.role in ADMIN_ROLES else "Manager"
        review.comment = None
        review.is_comment_deleted = True
        review.comment_deleted_by = f"{user.full_name or user.email} ({role_label})"
        review.comment_deleted_at = datetime.utcnow()
        db.commit()
        db.refresh(review)

        store_map = {}
        if review.store_id:
            st = db.query(Store).filter(Store.id == review.store_id).first()
            if st:
                store_map[st.id] = st
        prod = db.query(Product).filter(Product.id == review.product_id).first()
        prod_map = {prod.id: prod} if prod else {}

        return ApiResponse.ok(data={
            "action": "COMMENT_REMOVED_STARS_PRESERVED",
            "message": "Đã gỡ nội dung bình luận. Số sao đánh giá của khách hàng được giữ nguyên.",
            "review": _serialize_review(review, store_map, prod_map),
        })

    # Q&A entry has no star rating -> safe to delete the comment entry completely
    db.delete(review)
    db.commit()
    return ApiResponse.ok(data={
        "action": "QA_DELETED",
        "review_id": review_id,
        "message": "Đã xóa bình luận hỏi đáp.",
    })
