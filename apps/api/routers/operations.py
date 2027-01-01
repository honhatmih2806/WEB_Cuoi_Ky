import re
from typing import Optional
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload

from core.database import get_db
from core.envelope import ApiResponse
from core.exceptions import AppException
from core.security import ADMIN_ROLES, ROLE_SHIPPER, require_admin, require_manager
from models.entities import Category, Order, Product, Promotion, ShippingCarrier, Store, User

router = APIRouter(tags=["Operations"])


def _slugify(text: str) -> str:
    s = re.sub(r"[^a-zA-Z0-9]+", "-", (text or "").strip().lower()).strip("-")
    return s or "item"


# ---------------- PUBLIC ACTIVE PROMOS & CARRIERS ----------------

@router.get("/promotions/active")
def public_active_promotions(db: Session = Depends(get_db)):
    rows = db.query(Promotion).filter(Promotion.is_active == True).order_by(Promotion.created_at.desc()).all()
    return ApiResponse.ok(
        data=[
            {
                "id": p.id,
                "code": p.code,
                "name": p.name,
                "discount_type": p.discount_type,
                "discount_value": p.discount_value,
                "app_commission_rate": p.app_commission_rate,
                "min_order_amount": p.min_order_amount,
                "max_discount": p.max_discount,
                "store_id": p.store_id,
            }
            for p in rows
        ]
    )


@router.get("/carriers/active")
def public_active_carriers(db: Session = Depends(get_db)):
    rows = db.query(ShippingCarrier).filter(ShippingCarrier.is_active == True).order_by(ShippingCarrier.base_fee.asc()).all()
    return ApiResponse.ok(
        data=[
            {
                "id": c.id,
                "code": c.code,
                "name": c.name,
                "base_fee": c.base_fee,
                "express_fee": c.express_fee,
                "estimated_days": c.estimated_days,
            }
            for c in rows
        ]
    )


# ---------------- CATEGORIES CRUD (ADMIN / MANAGER) ----------------

class CategoryInput(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    slug: Optional[str] = None
    description: Optional[str] = None
    icon: Optional[str] = None


class CategoryUpdateInput(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=100)
    description: Optional[str] = None
    icon: Optional[str] = None


@router.get("/ops/categories")
def ops_list_categories(db: Session = Depends(get_db), _: User = Depends(require_manager)):
    cats = db.query(Category).order_by(Category.name.asc()).all()
    counts = dict(db.query(Product.category_id, func.count(Product.id)).group_by(Product.category_id).all())
    return ApiResponse.ok(
        data=[
            {
                "id": c.id,
                "name": c.name,
                "slug": c.slug,
                "description": c.description,
                "icon": c.icon,
                "product_count": int(counts.get(c.id, 0)),
            }
            for c in cats
        ]
    )


@router.post("/ops/categories", status_code=201)
def ops_create_category(payload: CategoryInput, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    slug = _slugify(payload.slug or payload.name)
    if db.query(Category).filter(Category.slug == slug).first():
        raise AppException(code="ERR_CAT_DUP", message=f"Slug danh mục '{slug}' đã tồn tại", status_code=409)
    cat = Category(
        name=payload.name.strip(),
        slug=slug,
        description=(payload.description or "").strip() or None,
        icon=(payload.icon or "").strip() or None,
    )
    db.add(cat)
    db.commit()
    db.refresh(cat)
    return ApiResponse.ok(data={"id": cat.id, "name": cat.name, "slug": cat.slug, "description": cat.description, "icon": cat.icon, "product_count": 0})


@router.patch("/ops/categories/{category_id}")
def ops_update_category(category_id: str, payload: CategoryUpdateInput, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    cat = db.query(Category).filter(Category.id == category_id).first()
    if not cat:
        raise AppException(code="ERR_CAT_404", message="Không tìm thấy danh mục", status_code=404)
    if payload.name is not None:
        cat.name = payload.name.strip()
    if payload.description is not None:
        cat.description = payload.description.strip()
    if payload.icon is not None:
        cat.icon = payload.icon.strip()
    db.commit()
    return ApiResponse.ok(data={"id": cat.id, "name": cat.name, "slug": cat.slug, "description": cat.description, "icon": cat.icon})


@router.delete("/ops/categories/{category_id}")
def ops_delete_category(category_id: str, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    cat = db.query(Category).filter(Category.id == category_id).first()
    if not cat:
        raise AppException(code="ERR_CAT_404", message="Không tìm thấy danh mục", status_code=404)
    prod_cnt = db.query(Product).filter(Product.category_id == cat.id).count()
    if prod_cnt > 0:
        raise AppException(code="ERR_CAT_IN_USE", message=f"Không thể xóa danh mục đang có {prod_cnt} sản phẩm", status_code=400)
    db.delete(cat)
    db.commit()
    return ApiResponse.ok(data={"deleted": category_id})


# ---------------- PROMOTIONS & APP COMMISSION CRUD ----------------

class PromotionInput(BaseModel):
    code: str = Field(..., min_length=2, max_length=50)
    name: str = Field(..., min_length=2, max_length=200)
    discount_type: str = Field(default="PRODUCT_PERCENT", pattern="^(PRODUCT_PERCENT|SHIPPING_PERCENT|FIXED_AMOUNT)$")
    discount_value: float = Field(..., gt=0)
    app_commission_rate: float = Field(default=5.0, ge=0, le=50)
    min_order_amount: int = Field(default=0, ge=0)
    max_discount: int = Field(default=2000000, gt=0)
    store_id: Optional[str] = None
    is_active: bool = True


class PromotionUpdateInput(BaseModel):
    name: Optional[str] = None
    discount_type: Optional[str] = Field(default=None, pattern="^(PRODUCT_PERCENT|SHIPPING_PERCENT|FIXED_AMOUNT)$")
    discount_value: Optional[float] = Field(default=None, gt=0)
    app_commission_rate: Optional[float] = Field(default=None, ge=0, le=50)
    min_order_amount: Optional[int] = Field(default=None, ge=0)
    max_discount: Optional[int] = Field(default=None, gt=0)
    is_active: Optional[bool] = None


def _validate_promo_values(discount_type: str, discount_value: float, max_discount: Optional[int]) -> None:
    if discount_type in ("PRODUCT_PERCENT", "SHIPPING_PERCENT") and discount_value > 100:
        raise AppException(
            code="ERR_PROMO_INVALID",
            message="Phần trăm giảm giá không được vượt quá 100%",
            status_code=400,
        )
    if max_discount is not None and max_discount <= 0:
        raise AppException(
            code="ERR_PROMO_INVALID",
            message="Mức giảm tối đa phải lớn hơn 0đ",
            status_code=400,
        )


def _fmt_promo(p: Promotion) -> dict:
    return {
        "id": p.id,
        "code": p.code,
        "name": p.name,
        "discount_type": p.discount_type,
        "discount_value": p.discount_value,
        "app_commission_rate": p.app_commission_rate,
        "min_order_amount": p.min_order_amount,
        "max_discount": p.max_discount,
        "store_id": p.store_id,
        "is_active": p.is_active,
        "created_at": p.created_at.strftime("%d/%m/%Y %H:%M") if p.created_at else None,
    }


@router.get("/ops/promotions")
def ops_list_promotions(db: Session = Depends(get_db), user: User = Depends(require_manager)):
    q = db.query(Promotion)
    if user.role not in ADMIN_ROLES:
        if not user.store_id:
            raise AppException(code="ERR_AUTH_003", message="Tài khoản Manager chưa được gán chi nhánh quản lý", status_code=403)
        q = q.filter(or_(Promotion.store_id == user.store_id, Promotion.store_id.is_(None)))
    rows = q.order_by(Promotion.created_at.desc()).all()
    return ApiResponse.ok(data=[_fmt_promo(p) for p in rows])


@router.post("/ops/promotions", status_code=201)
def ops_create_promotion(payload: PromotionInput, db: Session = Depends(get_db), user: User = Depends(require_manager)):
    _validate_promo_values(payload.discount_type, payload.discount_value, payload.max_discount)
    if user.role not in ADMIN_ROLES:
        if not user.store_id:
            raise AppException(code="ERR_AUTH_003", message="Tài khoản Manager chưa được gán chi nhánh quản lý", status_code=403)
        effective_store_id = user.store_id
    else:
        effective_store_id = payload.store_id or None
        if effective_store_id and not db.query(Store.id).filter(Store.id == effective_store_id).first():
            raise AppException(code="ERR_STORE_001", message="Chi nhánh áp dụng khuyến mãi không tồn tại", status_code=404)

    code = payload.code.strip().upper()
    if db.query(Promotion).filter(Promotion.code == code).first():
        raise AppException(code="ERR_PROMO_DUP", message=f"Mã khuyến mãi '{code}' đã tồn tại", status_code=409)
    promo = Promotion(
        code=code,
        name=payload.name.strip(),
        discount_type=payload.discount_type,
        discount_value=payload.discount_value,
        app_commission_rate=payload.app_commission_rate,
        min_order_amount=payload.min_order_amount,
        max_discount=payload.max_discount,
        store_id=effective_store_id,
        is_active=payload.is_active,
    )
    db.add(promo)
    db.commit()
    db.refresh(promo)
    return ApiResponse.ok(data=_fmt_promo(promo))


@router.patch("/ops/promotions/{promo_id}")
def ops_update_promotion(promo_id: str, payload: PromotionUpdateInput, db: Session = Depends(get_db), user: User = Depends(require_manager)):
    promo = db.query(Promotion).filter(Promotion.id == promo_id).first()
    if not promo:
        raise AppException(code="ERR_PROMO_404", message="Không tìm thấy chương trình khuyến mãi", status_code=404)
    if user.role not in ADMIN_ROLES:
        if not user.store_id or promo.store_id != user.store_id:
            raise AppException(
                code="ERR_AUTH_003",
                message="Manager chỉ được chỉnh sửa khuyến mãi do chi nhánh mình tạo (khuyến mãi toàn chuỗi thuộc quyền Admin)",
                status_code=403,
            )
    next_type = payload.discount_type or promo.discount_type
    next_val = payload.discount_value if payload.discount_value is not None else promo.discount_value
    next_max = payload.max_discount if payload.max_discount is not None else promo.max_discount
    _validate_promo_values(next_type, next_val, next_max)
    for field in ("name", "discount_type", "discount_value", "app_commission_rate", "min_order_amount", "max_discount", "is_active"):
        val = getattr(payload, field)
        if val is not None:
            setattr(promo, field, val.strip() if isinstance(val, str) else val)
    db.commit()
    return ApiResponse.ok(data=_fmt_promo(promo))


@router.delete("/ops/promotions/{promo_id}")
def ops_delete_promotion(promo_id: str, db: Session = Depends(get_db), user: User = Depends(require_manager)):
    promo = db.query(Promotion).filter(Promotion.id == promo_id).first()
    if not promo:
        raise AppException(code="ERR_PROMO_404", message="Không tìm thấy chương trình khuyến mãi", status_code=404)
    if user.role not in ADMIN_ROLES:
        if not user.store_id or promo.store_id != user.store_id:
            raise AppException(
                code="ERR_AUTH_003",
                message="Manager chỉ được xóa khuyến mãi của riêng chi nhánh mình (khuyến mãi toàn chuỗi thuộc quyền Admin)",
                status_code=403,
            )
    db.delete(promo)
    db.commit()
    return ApiResponse.ok(data={"deleted": promo_id})


# ---------------- SHIPPING CARRIERS CRUD ----------------

class CarrierInput(BaseModel):
    code: str = Field(..., min_length=2, max_length=40)
    name: str = Field(..., min_length=2, max_length=150)
    base_fee: int = Field(default=30000, ge=0)
    express_fee: int = Field(default=60000, ge=0)
    estimated_days: str = Field(default="2-3 ngày", max_length=60)
    is_active: bool = True


class CarrierUpdateInput(BaseModel):
    name: Optional[str] = None
    base_fee: Optional[int] = Field(default=None, ge=0)
    express_fee: Optional[int] = Field(default=None, ge=0)
    estimated_days: Optional[str] = None
    is_active: Optional[bool] = None


def _fmt_carrier(c: ShippingCarrier) -> dict:
    return {
        "id": c.id,
        "code": c.code,
        "name": c.name,
        "base_fee": c.base_fee,
        "express_fee": c.express_fee,
        "estimated_days": c.estimated_days,
        "is_active": c.is_active,
    }


@router.get("/ops/carriers")
def ops_list_carriers(db: Session = Depends(get_db), _: User = Depends(require_manager)):
    rows = db.query(ShippingCarrier).order_by(ShippingCarrier.base_fee.asc()).all()
    return ApiResponse.ok(data=[_fmt_carrier(c) for c in rows])


@router.post("/ops/carriers", status_code=201)
def ops_create_carrier(payload: CarrierInput, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    code = payload.code.strip().upper()
    if db.query(ShippingCarrier).filter(ShippingCarrier.code == code).first():
        raise AppException(code="ERR_CARRIER_DUP", message=f"Mã nhà vận chuyển '{code}' đã tồn tại", status_code=409)
    c = ShippingCarrier(
        code=code,
        name=payload.name.strip(),
        base_fee=payload.base_fee,
        express_fee=payload.express_fee,
        estimated_days=payload.estimated_days.strip(),
        is_active=payload.is_active,
    )
    db.add(c)
    db.commit()
    db.refresh(c)
    return ApiResponse.ok(data=_fmt_carrier(c))


@router.patch("/ops/carriers/{carrier_id}")
def ops_update_carrier(carrier_id: str, payload: CarrierUpdateInput, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    c = db.query(ShippingCarrier).filter(ShippingCarrier.id == carrier_id).first()
    if not c:
        raise AppException(code="ERR_CARRIER_404", message="Không tìm thấy nhà vận chuyển", status_code=404)
    for field in ("name", "base_fee", "express_fee", "estimated_days", "is_active"):
        val = getattr(payload, field)
        if val is not None:
            setattr(c, field, val.strip() if isinstance(val, str) else val)
    db.commit()
    return ApiResponse.ok(data=_fmt_carrier(c))


@router.delete("/ops/carriers/{carrier_id}")
def ops_delete_carrier(carrier_id: str, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    c = db.query(ShippingCarrier).filter(ShippingCarrier.id == carrier_id).first()
    if not c:
        raise AppException(code="ERR_CARRIER_404", message="Không tìm thấy nhà vận chuyển", status_code=404)
    db.delete(c)
    db.commit()
    return ApiResponse.ok(data={"deleted": carrier_id})


# ---------------- SHIPPER LIST & ASSIGNMENT ----------------

class AssignShipperInput(BaseModel):
    shipper_id: Optional[str] = None


@router.get("/ops/shippers")
def ops_list_shippers(
    store_id: Optional[str] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_manager),
):
    q = (
        db.query(User)
        .options(joinedload(User.store))
        .filter(User.role == ROLE_SHIPPER, User.is_active == True)
    )
    if user.role not in ADMIN_ROLES:
        if not user.store_id:
            raise AppException(code="ERR_AUTH_003", message="Tài khoản Manager chưa được gán chi nhánh quản lý", status_code=403)
        q = q.filter(or_(User.store_id == user.store_id, User.store_id.is_(None)))
    elif store_id:
        q = q.filter(or_(User.store_id == store_id, User.store_id.is_(None)))

    rows = q.order_by(User.full_name.asc()).all()
    return ApiResponse.ok(
        data=[
            {
                "id": u.id,
                "full_name": u.full_name,
                "email": u.email,
                "phone": u.phone,
                "store_id": u.store_id,
                "store_code": u.store.code if u.store else None,
                "store_name": u.store.name if u.store else None,
            }
            for u in rows
        ]
    )


@router.patch("/ops/orders/{order_id}/assign-shipper")
def ops_assign_shipper(
    order_id: str,
    payload: AssignShipperInput,
    db: Session = Depends(get_db),
    user: User = Depends(require_manager),
):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise AppException(code="ERR_ORD_404", message="Không tìm thấy đơn hàng", status_code=404)
    if user.role not in ADMIN_ROLES:
        if not user.store_id or order.store_id != user.store_id:
            raise AppException(
                code="ERR_AUTH_003",
                message="Manager chỉ được phân công Shipper cho đơn hàng thuộc chi nhánh mình quản lý",
                status_code=403,
            )
    if order.order_status in {"CANCELLED", "DELIVERED", "RETURNED"}:
        raise AppException(
            code="ERR_ORD_STATE",
            message="Không thể phân công hoặc đổi Shipper cho đơn hàng đã giao, đã hủy hoặc đã hoàn trả",
            status_code=400,
        )
    shipper_name = None
    if payload.shipper_id:
        shipper = db.query(User).filter(User.id == payload.shipper_id, User.role == ROLE_SHIPPER, User.is_active == True).first()
        if not shipper:
            raise AppException(code="ERR_SHIPPER_404", message="Không tìm thấy tài khoản Shipper đang hoạt động", status_code=404)
        if shipper.store_id and order.store_id and shipper.store_id != order.store_id:
            raise AppException(
                code="ERR_SHIPPER_STORE_MISMATCH",
                message="Shipper này trực thuộc chi nhánh khác. Vui lòng chọn Shipper của cùng chi nhánh đơn hàng (hoặc nhờ Admin điều chuyển kho).",
                status_code=400,
            )
        order.shipper_id = shipper.id
        shipper_name = shipper.full_name
    else:
        if order.order_status in {"SHIPPED", "RETURN_REQUESTED"}:
            raise AppException(
                code="ERR_ORD_STATE",
                message="Không thể gỡ trắng Shipper khi đơn hàng đang giao (SHIPPED) hoặc đang chờ thu hồi trả hàng. Vui lòng chuyển sang Shipper khác nếu cần điều phối lại.",
                status_code=400,
            )
        order.shipper_id = None
    db.commit()
    return ApiResponse.ok(data={"order_id": order.id, "shipper_id": order.shipper_id, "shipper_name": shipper_name})
