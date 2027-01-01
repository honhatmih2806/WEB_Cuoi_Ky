import random
from datetime import datetime, timedelta
from typing import List, Optional
from fastapi import APIRouter, Depends, BackgroundTasks, Query
from pydantic import BaseModel, EmailStr, Field, field_validator
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload
from core.database import get_db
from core.envelope import ApiResponse
from core.exceptions import AppException
from core.security import ADMIN_ROLES, get_password_hash, require_admin
from core.geo import generate_unique_store_code, infer_store_coords, resolve_location_coords
from core.validators import validate_vietnamese_address, validate_vietnamese_phone
from models.entities import (
    CartItem,
    InventoryLog,
    Notification,
    PreOrder,
    RecentlyViewed,
    Review,
    Store,
    Order,
    ImportBatch,
    ImportItem,
    RestockRequest,
    ShipperApplication,
    StoreInventory,
    User,
    UserAddress,
    Product,
    Wishlist,
)
from services.import_service import run_import
from services.inventory_log_service import record_inventory_log
from services.notification_service import notify_store_managers

router = APIRouter(prefix="/admin", tags=["Admin Chain"])


class StoreInput(BaseModel):
    code: Optional[str] = None
    name: str = Field(..., min_length=2)
    address: str
    province_name: Optional[str] = None
    district_name: Optional[str] = None
    phone: Optional[str] = None
    is_active: bool = True
    manager_id: Optional[str] = None

    @field_validator("address")
    @classmethod
    def check_store_address(cls, v: str) -> str:
        return validate_vietnamese_address(v)

    @field_validator("phone")
    @classmethod
    def check_store_phone(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not v.strip():
            return None
        return validate_vietnamese_phone(v)


class StoreUpdateInput(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2)
    address: Optional[str] = None
    phone: Optional[str] = None
    is_active: Optional[bool] = None

    @field_validator("address")
    @classmethod
    def check_update_store_address(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        return validate_vietnamese_address(v)

    @field_validator("phone")
    @classmethod
    def check_update_store_phone(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not v.strip():
            return None
        return validate_vietnamese_phone(v)


class AssignStoreManagerInput(BaseModel):
    manager_id: Optional[str] = None
    auto_promote: bool = True


class AdminCreateUserInput(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    full_name: str = Field(..., min_length=2, max_length=150)
    phone: Optional[str] = Field(default=None, max_length=30)
    role: str = Field(default="MANAGER", pattern="^(USER|MANAGER|ADMIN|SHIPPER)$")
    store_id: Optional[str] = None

    @field_validator("phone")
    @classmethod
    def check_optional_user_phone(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not v.strip():
            return None
        return validate_vietnamese_phone(v)


class AdminUpdateUserRoleInput(BaseModel):
    role: Optional[str] = Field(default=None, pattern="^(USER|MANAGER|ADMIN|SHIPPER)$")
    store_id: Optional[str] = None
    clear_store: bool = False
    is_active: Optional[bool] = None


class RestockDecision(BaseModel):
    status: str  # IN_TRANSIT | APPROVED | REJECTED
    estimated_days: Optional[int] = Field(default=None, ge=1, le=90)
    admin_note: Optional[str] = Field(default=None, max_length=500)


class StoreAllocationItem(BaseModel):
    store_id: str
    assigned: bool = True
    stock: int = Field(default=0, ge=0)
    business_status: str = Field(default="ACTIVE", pattern="^(ACTIVE|PAUSED|DISCONTINUED)$")


class ProductStoreAllocationInput(BaseModel):
    allocations: List[StoreAllocationItem] = Field(default_factory=list)
    deduct_from_central: bool = True


class BulkAssignStoreProductsInput(BaseModel):
    product_ids: List[str] = Field(..., min_length=1)
    stock: int = Field(default=5, ge=0)
    business_status: str = Field(default="ACTIVE", pattern="^(ACTIVE|PAUSED|DISCONTINUED)$")
    mode: str = Field(default="set", pattern="^(set|add)$")
    deduct_from_central: bool = True


class BulkUnassignStoreProductsInput(BaseModel):
    product_ids: List[str] = Field(..., min_length=1)
    store_id: Optional[str] = None


def _serialize_user(u: User) -> dict:
    return {
        "id": u.id,
        "username": u.username,
        "email": u.email,
        "full_name": u.full_name,
        "phone": u.phone,
        "avatar_url": u.avatar_url,
        "role": u.role,
        "store_id": u.store_id,
        "store_code": u.store.code if u.store else None,
        "store_name": u.store.name if u.store else None,
        "is_active": u.is_active,
        "is_verified": u.is_verified,
        "created_at": u.created_at.strftime("%d/%m/%Y %H:%M") if u.created_at else None,
    }


def _assign_manager_to_store(db: Session, manager: User, store_id: Optional[str]) -> Optional[str]:
    """Assign a MANAGER to a store enforcing 1 Store <-> 1 Manager. Returns displaced manager email if any."""
    displaced_email: Optional[str] = None
    if not store_id:
        manager.store_id = None
        return None

    store = db.query(Store).filter(Store.id == store_id).first()
    if not store:
        raise AppException(code="ERR_STORE_001", message="Không tìm thấy chi nhánh/kho hàng", status_code=404)

    # Free the target store from any previous manager so each store has at most 1 manager
    previous_managers = (
        db.query(User)
        .filter(User.store_id == store.id, User.role == "MANAGER", User.id != manager.id)
        .all()
    )
    for prev in previous_managers:
        displaced_email = prev.email
        prev.store_id = None

    manager.store_id = store.id
    return displaced_email


@router.get("/users")
def list_users(
    role: Optional[str] = None,
    query: Optional[str] = None,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    q = db.query(User).options(joinedload(User.store))
    if role and role.upper() in {"USER", "MANAGER", "ADMIN", "SUPERADMIN", "SHIPPER"}:
        q = q.filter(User.role == role.upper())
    term = (query or "").strip().lower()
    if term:
        like = f"%{term}%"
        q = q.filter(
            or_(
                func.lower(User.email).like(like),
                func.lower(User.full_name).like(like),
                func.lower(func.coalesce(User.username, "")).like(like),
                func.lower(func.coalesce(User.phone, "")).like(like),
            )
        )
    users = q.order_by(User.created_at.desc()).all()
    role_rank = {"SUPERADMIN": 0, "ADMIN": 1, "MANAGER": 2, "SHIPPER": 3, "USER": 4}
    users.sort(key=lambda u: role_rank.get(u.role, 9))
    return ApiResponse.ok(data=[_serialize_user(u) for u in users], meta={"total": len(users)})


def _check_can_delete_user(db: Session, target: User, current_admin: User) -> tuple[bool, Optional[str]]:
    if target.id == current_admin.id:
        return False, "Không thể tự xóa tài khoản đang đăng nhập."
    if target.role == "SUPERADMIN" and current_admin.role != "SUPERADMIN":
        return False, "Chỉ SUPERADMIN mới có quyền xóa tài khoản SUPERADMIN."
    if target.role in ADMIN_ROLES and target.is_active:
        other_active_admins = (
            db.query(func.count(User.id))
            .filter(User.role.in_(list(ADMIN_ROLES)), User.is_active == True, User.id != target.id)
            .scalar()
            or 0
        )
        if int(other_active_admins) == 0:
            return False, "Không thể xóa tài khoản Admin đang hoạt động cuối cùng trong hệ thống."
    active_ship_orders = (
        db.query(func.count(Order.id))
        .filter(
            Order.shipper_id == target.id,
            Order.order_status.in_(["PROCESSING", "SHIPPED", "RETURN_REQUESTED"]),
        )
        .scalar()
        or 0
    )
    if int(active_ship_orders) > 0:
        return (
            False,
            f"Tài khoản này đang phụ trách giao {int(active_ship_orders)} đơn hàng chưa hoàn tất (Đang xử lý/Đang giao/Yêu cầu trả). Vui lòng điều phối lại cho Shipper khác trước khi xóa.",
        )
    return True, None


@router.get("/users/{user_id}")
def get_user_detail(
    user_id: str,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    target = db.query(User).options(joinedload(User.store)).filter(User.id == user_id).first()
    if not target:
        raise AppException(code="ERR_AUTH_007", message="Không tìm thấy tài khoản", status_code=404)

    can_delete, delete_block_reason = _check_can_delete_user(db, target, current_admin)

    # Customer shopping activity (applicable to USER and any staff who also placed personal orders)
    my_orders = (
        db.query(Order)
        .options(joinedload(Order.store))
        .filter(or_(Order.user_id == target.id, func.lower(Order.customer_email) == (target.email or "").lower()))
        .order_by(Order.created_at.desc())
        .all()
    )
    order_count = len(my_orders)
    delivered_count = sum(1 for o in my_orders if o.order_status == "DELIVERED")
    cancelled_count = sum(1 for o in my_orders if o.order_status == "CANCELLED")
    total_spent = sum(int(o.final_amount or 0) for o in my_orders if o.order_status not in {"CANCELLED", "RETURNED"})
    recent_orders = [
        {
            "id": o.id,
            "order_code": o.order_code,
            "order_status": o.order_status,
            "final_amount": int(o.final_amount or 0),
            "store_name": o.store.name if o.store else None,
            "payment_method": o.payment_method,
            "created_at": o.created_at.strftime("%d/%m/%Y %H:%M") if o.created_at else None,
        }
        for o in my_orders[:5]
    ]

    my_preorders = (
        db.query(PreOrder)
        .filter(PreOrder.user_id == target.id)
        .order_by(PreOrder.created_at.desc())
        .all()
    )
    preorder_count = len(my_preorders)
    active_preorder_count = sum(
        1 for p in my_preorders if p.status not in {"COMPLETED", "CANCELLED", "REJECTED"}
    )

    addresses = (
        db.query(UserAddress)
        .filter(UserAddress.user_id == target.id)
        .order_by(UserAddress.is_default.desc(), UserAddress.created_at.desc())
        .all()
    )
    address_list = [
        {
            "id": a.id,
            "recipient_name": a.recipient_name,
            "phone": a.phone,
            "full_address": a.full_address,
            "is_default": bool(a.is_default),
        }
        for a in addresses
    ]

    review_count = (
        db.query(func.count(Review.id))
        .filter(Review.user_id == target.id, Review.rating.isnot(None))
        .scalar()
        or 0
    )
    qa_count = (
        db.query(func.count(Review.id))
        .filter(Review.user_id == target.id, Review.rating.is_(None))
        .scalar()
        or 0
    )
    wishlist_count = (
        db.query(func.count(Wishlist.id))
        .filter(Wishlist.user_id == target.id)
        .scalar()
        or 0
    )

    # Role-specific details: Manager
    manager_stats = None
    if target.role == "MANAGER":
        st_obj = target.store
        branch_prod_cnt = 0
        branch_orders_cnt = 0
        branch_pending_cnt = 0
        branch_revenue = 0
        if st_obj:
            branch_prod_cnt = (
                db.query(func.count(StoreInventory.id))
                .filter(StoreInventory.store_id == st_obj.id)
                .scalar()
                or 0
            )
            from services.order_state import compute_order_merchandise_revenue

            br_orders = db.query(Order).filter(Order.store_id == st_obj.id).all()
            branch_orders_cnt = len(br_orders)
            branch_pending_cnt = sum(1 for o in br_orders if o.order_status == "PENDING")
            branch_revenue = sum(
                compute_order_merchandise_revenue(o)[0]
                for o in br_orders
                if o.order_status not in {"CANCELLED", "RETURNED"}
            )
        restock_cnt = (
            db.query(func.count(RestockRequest.id))
            .filter(RestockRequest.manager_id == target.id)
            .scalar()
            or 0
        )
        manager_stats = {
            "store_code": st_obj.code if st_obj else None,
            "store_name": st_obj.name if st_obj else None,
            "store_address": st_obj.address if st_obj else None,
            "store_phone": st_obj.phone if st_obj else None,
            "branch_product_count": int(branch_prod_cnt),
            "branch_total_orders": int(branch_orders_cnt),
            "branch_pending_orders": int(branch_pending_cnt),
            "branch_revenue": int(branch_revenue),
            "restock_requests_count": int(restock_cnt),
        }

    # Role-specific details: Admin / SuperAdmin
    admin_stats = None
    if target.role in ADMIN_ROLES:
        actions_cnt = (
            db.query(func.count(InventoryLog.id))
            .filter(InventoryLog.actor_id == target.id)
            .scalar()
            or 0
        )
        shipper_reviews_cnt = (
            db.query(func.count(ShipperApplication.id))
            .filter(ShipperApplication.reviewed_by_id == target.id)
            .scalar()
            or 0
        )
        reply_cnt = (
            db.query(func.count(Review.id))
            .filter(Review.replied_by_id == target.id)
            .scalar()
            or 0
        )
        admin_stats = {
            "inventory_actions_count": int(actions_cnt),
            "shipper_reviews_count": int(shipper_reviews_cnt),
            "review_replies_count": int(reply_cnt),
        }

    # Role-specific details: Shipper
    shipper_info = None
    if target.role == "SHIPPER":
        app_row = db.query(ShipperApplication).filter(ShipperApplication.user_id == target.id).first()
        ship_orders = (
            db.query(Order)
            .options(joinedload(Order.store))
            .filter(Order.shipper_id == target.id)
            .order_by(Order.created_at.desc())
            .all()
        )
        shipper_info = {
            "application": (
                {
                    "id": app_row.id,
                    "cccd_number": app_row.national_id,
                    "vehicle_plate": app_row.vehicle_plate,
                    "portrait_url": app_row.portrait_url,
                    "status": app_row.status,
                    "note": app_row.experience_note,
                    "review_note": app_row.review_note,
                    "reviewed_by_name": app_row.reviewed_by_name,
                    "reviewed_at": app_row.reviewed_at.strftime("%d/%m/%Y %H:%M") if app_row.reviewed_at else None,
                }
                if app_row
                else None
            ),
            "total_assigned": len(ship_orders),
            "delivering": sum(1 for o in ship_orders if o.order_status == "SHIPPED"),
            "delivered": sum(1 for o in ship_orders if o.order_status == "DELIVERED"),
            "returned": sum(1 for o in ship_orders if o.order_status in {"RETURN_REQUESTED", "RETURNED"}),
            "cod_collected": sum(
                int(o.final_amount or 0)
                for o in ship_orders
                if o.order_status == "DELIVERED" and (o.payment_method or "").upper() == "COD"
            ),
        }

    # Recent audit/inventory actions performed by this staff account
    recent_logs = []
    if target.role in {"MANAGER", *ADMIN_ROLES}:
        logs = (
            db.query(InventoryLog)
            .filter(InventoryLog.actor_id == target.id)
            .order_by(InventoryLog.created_at.desc())
            .limit(5)
            .all()
        )
        recent_logs = [
            {
                "id": l.id,
                "action_type": l.action_type,
                "product_sku": l.product_sku,
                "store_name": l.store_name,
                "quantity_delta": int(l.quantity_delta or 0),
                "note": l.note,
                "created_at": l.created_at.strftime("%d/%m/%Y %H:%M") if l.created_at else None,
            }
            for l in logs
        ]

    base = _serialize_user(target)
    base["store_address"] = target.store.address if target.store else None
    base["can_delete"] = can_delete
    base["delete_block_reason"] = delete_block_reason
    base["customer_stats"] = {
        "order_count": order_count,
        "delivered_count": delivered_count,
        "cancelled_count": cancelled_count,
        "total_spent": total_spent,
        "preorder_count": preorder_count,
        "active_preorder_count": active_preorder_count,
        "review_count": int(review_count),
        "qa_count": int(qa_count),
        "wishlist_count": int(wishlist_count),
        "addresses": address_list,
        "recent_orders": recent_orders,
    }
    base["manager_stats"] = manager_stats
    base["admin_stats"] = admin_stats
    base["shipper_info"] = shipper_info
    base["recent_logs"] = recent_logs
    return ApiResponse.ok(data=base)


@router.delete("/users/{user_id}")
def delete_user_account(
    user_id: str,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    target = db.query(User).options(joinedload(User.store)).filter(User.id == user_id).first()
    if not target:
        raise AppException(code="ERR_AUTH_007", message="Không tìm thấy tài khoản cần xóa", status_code=404)

    can_delete, reason = _check_can_delete_user(db, target, current_admin)
    if not can_delete:
        status_code = 403 if target.role == "SUPERADMIN" and current_admin.role != "SUPERADMIN" else 400
        raise AppException(code="ERR_AUTH_DELETE_BLOCKED", message=reason or "Không thể xóa tài khoản này", status_code=status_code)

    deleted_summary = {
        "id": target.id,
        "email": target.email,
        "full_name": target.full_name,
        "role": target.role,
    }

    # Preserve historical orders/reviews/logs/restock requests by nullifying references before deleting the user
    db.query(Order).filter(Order.user_id == target.id).update({Order.user_id: None}, synchronize_session=False)
    db.query(Order).filter(Order.shipper_id == target.id).update({Order.shipper_id: None}, synchronize_session=False)
    db.query(Review).filter(Review.user_id == target.id).update({Review.user_id: None}, synchronize_session=False)
    db.query(Review).filter(Review.replied_by_id == target.id).update({Review.replied_by_id: None}, synchronize_session=False)
    db.query(InventoryLog).filter(InventoryLog.actor_id == target.id).update({InventoryLog.actor_id: None}, synchronize_session=False)
    db.query(ShipperApplication).filter(ShipperApplication.reviewed_by_id == target.id).update(
        {ShipperApplication.reviewed_by_id: None}, synchronize_session=False
    )
    db.query(RestockRequest).filter(RestockRequest.manager_id == target.id).update(
        {RestockRequest.manager_id: None}, synchronize_session=False
    )

    # Remove user-owned personal records cleanly (also releases any reserved pre-order stock)
    db.query(Notification).filter(Notification.user_id == target.id).delete(synchronize_session=False)
    db.query(PreOrder).filter(PreOrder.user_id == target.id).delete(synchronize_session=False)
    db.query(UserAddress).filter(UserAddress.user_id == target.id).delete(synchronize_session=False)
    db.query(CartItem).filter(CartItem.user_id == target.id).delete(synchronize_session=False)
    db.query(Wishlist).filter(Wishlist.user_id == target.id).delete(synchronize_session=False)
    db.query(RecentlyViewed).filter(RecentlyViewed.user_id == target.id).delete(synchronize_session=False)
    db.query(ShipperApplication).filter(ShipperApplication.user_id == target.id).delete(synchronize_session=False)

    db.delete(target)
    db.commit()
    return ApiResponse.ok(data={"deleted": deleted_summary})


@router.post("/users", status_code=201)
def create_user(
    payload: AdminCreateUserInput,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    email = payload.email.strip().lower()
    if db.query(User).filter(func.lower(User.email) == email).first():
        raise AppException(
            code="ERR_AUTH_004",
            message="Email này đã tồn tại trong hệ thống. Mỗi email chỉ được tạo 1 tài khoản.",
            status_code=409,
        )

    clean_phone = payload.phone.strip() if payload.phone else None
    if clean_phone and db.query(User).filter(User.phone == clean_phone).first():
        raise AppException(
            code="ERR_AUTH_PHONE_EXISTS",
            message="Số điện thoại này đã được đăng ký cho một tài khoản khác. Mỗi số điện thoại chỉ được tạo 1 tài khoản.",
            status_code=409,
        )

    base_username = email.split("@")[0]
    username = base_username
    if db.query(User).filter(func.lower(User.username) == username.lower()).first():
        username = f"{base_username}_{random.randint(1000, 9999)}"

    target_role = payload.role.upper()
    user = User(
        email=email,
        username=username,
        hashed_password=get_password_hash(payload.password),
        full_name=payload.full_name.strip(),
        phone=clean_phone,
        role=target_role,
        store_id=None,
        is_verified=True,
        is_active=True,
    )
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise AppException(
            code="ERR_AUTH_DUPLICATE",
            message="Email hoặc số điện thoại này đã tồn tại trong hệ thống.",
            status_code=409,
        )

    displaced = None
    if target_role == "MANAGER" and payload.store_id:
        displaced = _assign_manager_to_store(db, user, payload.store_id)
    elif target_role == "SHIPPER" and payload.store_id:
        st = db.query(Store).filter(Store.id == payload.store_id).first()
        if not st:
            db.rollback()
            raise AppException(code="ERR_STORE_001", message="Không tìm thấy chi nhánh/kho hàng", status_code=404)
        user.store_id = st.id

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise AppException(
            code="ERR_AUTH_DUPLICATE",
            message="Email hoặc số điện thoại này đã tồn tại trong hệ thống.",
            status_code=409,
        )
    user = db.query(User).options(joinedload(User.store)).filter(User.id == user.id).first()
    res = _serialize_user(user)
    if displaced:
        res["note"] = f"Đã chuyển quyền quản lý chi nhánh từ {displaced} sang {user.email}"
    return ApiResponse.ok(data=res)


@router.patch("/users/{user_id}/role")
def update_user_role_and_store(
    user_id: str,
    payload: AdminUpdateUserRoleInput,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    target = db.query(User).options(joinedload(User.store)).filter(User.id == user_id).first()
    if not target:
        raise AppException(code="ERR_AUTH_007", message="Không tìm thấy tài khoản", status_code=404)

    if target.id == current_admin.id:
        if payload.is_active is False:
            raise AppException(code="ERR_AUTH_010", message="Không thể tự khóa tài khoản đang đăng nhập", status_code=400)
        if payload.role and payload.role.upper() != target.role:
            raise AppException(code="ERR_AUTH_010", message="Không thể tự hạ quyền tài khoản đang đăng nhập", status_code=400)

    if target.role == "SUPERADMIN" and current_admin.role != "SUPERADMIN":
        raise AppException(code="ERR_AUTH_003", message="Không có quyền chỉnh sửa tài khoản SUPERADMIN", status_code=403)

    if payload.is_active is not None:
        target.is_active = payload.is_active

    prev_role = target.role
    prev_store_id = target.store_id
    next_role = payload.role.upper() if payload.role else target.role

    # Determine next_store_id if SHIPPER so we can guard active delivery orders before reassigning
    proposed_shipper_store_id = prev_store_id
    if next_role == "SHIPPER":
        if payload.clear_store or payload.store_id == "":
            proposed_shipper_store_id = None
        elif payload.store_id is not None:
            proposed_shipper_store_id = payload.store_id

    if prev_role == "SHIPPER" and (next_role != "SHIPPER" or (proposed_shipper_store_id != prev_store_id and proposed_shipper_store_id is not None)):
        active_ship_orders = (
            db.query(func.count(Order.id))
            .filter(
                Order.shipper_id == target.id,
                Order.order_status.in_(["PROCESSING", "SHIPPED", "RETURN_REQUESTED"]),
            )
            .scalar()
            or 0
        )
        if int(active_ship_orders) > 0:
            raise AppException(
                code="ERR_SHIPPER_ACTIVE_ORDERS",
                message=f"Shipper đang phụ trách {int(active_ship_orders)} đơn hàng chưa hoàn tất tại chi nhánh cũ. Vui lòng điều phối lại đơn trước khi đổi vai trò hoặc chuyển chi nhánh.",
                status_code=409,
            )

    target.role = next_role

    displaced = None
    if next_role == "MANAGER":
        if payload.clear_store:
            target.store_id = None
        elif payload.store_id is not None:
            displaced = _assign_manager_to_store(db, target, payload.store_id or None)
    elif next_role == "SHIPPER":
        # Only Admin can assign or reassign a Shipper's store branch (multiple shippers allowed per store)
        if payload.clear_store or payload.store_id == "":
            target.store_id = None
            app_row = db.query(ShipperApplication).filter(ShipperApplication.user_id == target.id).first()
            if app_row:
                app_row.store_id = None
        elif payload.store_id is not None:
            st = db.query(Store).filter(Store.id == payload.store_id).first()
            if not st:
                raise AppException(code="ERR_STORE_001", message="Không tìm thấy chi nhánh/kho hàng", status_code=404)
            target.store_id = st.id
            # Sync ShipperApplication.store_id so Shipper profile always reflects Admin's latest assignment
            app_row = db.query(ShipperApplication).filter(ShipperApplication.user_id == target.id).first()
            if app_row:
                app_row.store_id = st.id
    else:
        # USER / ADMIN does not hold a branch slot
        target.store_id = None

    # Close any stale PENDING shipper application if Admin changed this account away from SHIPPER
    if next_role != "SHIPPER":
        pending_app = (
            db.query(ShipperApplication)
            .filter(ShipperApplication.user_id == target.id, ShipperApplication.status == "PENDING")
            .first()
        )
        if pending_app:
            pending_app.status = "REJECTED"
            pending_app.review_note = f"Admin đã chuyển tài khoản sang vai trò {next_role}."
            pending_app.reviewed_by_id = current_admin.id
            pending_app.reviewed_by_name = current_admin.full_name or current_admin.email
            pending_app.reviewed_by_role = "ADMIN"
            pending_app.reviewed_at = datetime.utcnow()

    db.commit()
    target = db.query(User).options(joinedload(User.store)).filter(User.id == target.id).first()
    res = _serialize_user(target)
    if displaced:
        res["note"] = f"Đã chuyển quyền quản lý chi nhánh từ {displaced} sang {target.email}"
    return ApiResponse.ok(data=res)


@router.get("/stores")
def stores(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    from services.order_state import compute_order_merchandise_revenue

    rows = db.query(Store).options(joinedload(Store.users)).order_by(Store.name.asc()).all()
    data = []
    for s in rows:
        orders = db.query(Order).filter(Order.store_id == s.id, ~Order.order_status.in_(["CANCELLED", "RETURNED"])).all()
        mgr = next((u for u in s.users if u.role == "MANAGER" and u.is_active), None) or next(
            (u for u in s.users if u.role == "MANAGER"), None
        )
        data.append({
            "id": s.id,
            "code": s.code,
            "name": s.name,
            "address": s.address,
            "phone": s.phone,
            "is_active": s.is_active,
            "manager_id": mgr.id if mgr else None,
            "manager_name": mgr.full_name if mgr else None,
            "manager_email": mgr.email if mgr else None,
            "total_orders": len(orders),
            "total_revenue": sum(compute_order_merchandise_revenue(o)[0] for o in orders),
        })
    return ApiResponse.ok(data=data)


@router.post("/stores", status_code=201)
def create_store(payload: StoreInput, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    existing_codes = {row[0] for row in db.query(Store.code).all() if row[0]}
    raw_code = (payload.code or "").strip().upper()
    if raw_code:
        if raw_code in {c.upper() for c in existing_codes}:
            raise AppException(code="ERR_STORE_DUP", message=f"Mã chi nhánh '{raw_code}' đã tồn tại", status_code=409)
        code = raw_code
    else:
        code = generate_unique_store_code(existing_codes, payload.province_name, payload.district_name)

    coords = resolve_location_coords(payload.province_name, payload.district_name) or infer_store_coords(
        code, payload.name, payload.address
    )
    row = Store(
        code=code,
        name=payload.name.strip(),
        address=payload.address.strip(),
        phone=payload.phone.strip() if payload.phone else None,
        latitude=coords[0] if coords else None,
        longitude=coords[1] if coords else None,
        is_active=payload.is_active,
    )
    db.add(row)
    db.flush()

    if payload.manager_id:
        mgr = db.query(User).filter(User.id == payload.manager_id).first()
        if not mgr:
            raise AppException(code="ERR_AUTH_007", message="Không tìm thấy tài khoản quản lý được chọn", status_code=404)
        if not mgr.is_active:
            raise AppException(code="ERR_AUTH_005", message="Tài khoản quản lý đang bị khóa hoặc chờ duyệt, không thể gán cho chi nhánh mới", status_code=400)
        if mgr.role in ADMIN_ROLES:
            raise AppException(code="ERR_AUTH_011", message="Không thể gán tài khoản ADMIN làm Manager chi nhánh", status_code=400)
        if mgr.role == "SHIPPER":
            active_ship = (
                db.query(func.count(Order.id))
                .filter(Order.shipper_id == mgr.id, Order.order_status.in_(["PROCESSING", "SHIPPED", "RETURN_REQUESTED"]))
                .scalar()
                or 0
            )
            if int(active_ship) > 0:
                raise AppException(
                    code="ERR_SHIPPER_ACTIVE_ORDERS",
                    message=f"Tài khoản Shipper này đang phụ trách {int(active_ship)} đơn chưa hoàn tất. Vui lòng điều phối lại trước khi chuyển làm Manager.",
                    status_code=409,
                )
        mgr.role = "MANAGER"
        _assign_manager_to_store(db, mgr, row.id)

    db.commit()
    db.refresh(row)
    return ApiResponse.ok(
        data={
            "id": row.id,
            "code": row.code,
            "name": row.name,
            "address": row.address,
            "latitude": row.latitude,
            "longitude": row.longitude,
        }
    )


@router.patch("/stores/{store_id}")
def update_store(store_id: str, payload: StoreUpdateInput, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    row = db.query(Store).filter(Store.id == store_id).first()
    if not row:
        raise AppException(code="ERR_STORE_001", message="Không tìm thấy chi nhánh/kho hàng", status_code=404)
    if payload.name is not None:
        row.name = payload.name.strip()
    if payload.address is not None:
        row.address = payload.address.strip()
    if payload.phone is not None:
        row.phone = payload.phone.strip() or None
    if payload.is_active is not None:
        row.is_active = payload.is_active
    db.commit()
    return ApiResponse.ok(data={"id": row.id, "code": row.code, "name": row.name, "is_active": row.is_active})


@router.patch("/stores/{store_id}/assign-manager")
def assign_store_manager(
    store_id: str,
    payload: AssignStoreManagerInput,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    store = db.query(Store).filter(Store.id == store_id).first()
    if not store:
        raise AppException(code="ERR_STORE_001", message="Không tìm thấy chi nhánh/kho hàng", status_code=404)

    if not payload.manager_id:
        for prev in db.query(User).filter(User.store_id == store.id, User.role == "MANAGER").all():
            prev.store_id = None
        db.commit()
        return ApiResponse.ok(data={"store_id": store.id, "store_name": store.name, "manager_id": None, "message": f"Đã gỡ Manager khỏi {store.name}"})

    target = db.query(User).filter(User.id == payload.manager_id).first()
    if not target:
        raise AppException(code="ERR_AUTH_007", message="Không tìm thấy tài khoản được chọn", status_code=404)
    if not target.is_active:
        raise AppException(code="ERR_AUTH_005", message="Tài khoản này đang bị khóa, không thể gán quản lý kho", status_code=400)
    if target.role in ADMIN_ROLES:
        raise AppException(code="ERR_AUTH_011", message="Không thể gán tài khoản ADMIN làm Manager chi nhánh", status_code=400)

    prev_role = target.role
    promoted = False
    if target.role != "MANAGER":
        if not payload.auto_promote:
            raise AppException(code="ERR_AUTH_012", message="Tài khoản này chưa có quyền MANAGER", status_code=400)
        if target.role == "SHIPPER":
            active_ship = (
                db.query(func.count(Order.id))
                .filter(Order.shipper_id == target.id, Order.order_status.in_(["PROCESSING", "SHIPPED", "RETURN_REQUESTED"]))
                .scalar()
                or 0
            )
            if int(active_ship) > 0:
                raise AppException(
                    code="ERR_SHIPPER_ACTIVE_ORDERS",
                    message=f"Tài khoản Shipper này đang phụ trách {int(active_ship)} đơn chưa hoàn tất. Vui lòng điều phối lại trước khi chuyển sang Manager.",
                    status_code=409,
                )
        target.role = "MANAGER"
        promoted = True

    displaced = _assign_manager_to_store(db, target, store.id)
    db.commit()

    msg = f"Đã gán {target.full_name} ({target.email}) quản lý {store.name}"
    if promoted:
        msg += f" (đã tự động chuyển quyền {prev_role} → MANAGER)"
    if displaced:
        msg += f" · đã gỡ khỏi {displaced}"
    return ApiResponse.ok(
        data={
            "store_id": store.id,
            "store_name": store.name,
            "manager_id": target.id,
            "manager_name": target.full_name,
            "manager_email": target.email,
            "promoted": promoted,
            "message": msg,
        }
    )


@router.get("/imports")
def imports(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return ApiResponse.ok(data=[{"id": b.id, "batch_code": b.batch_code, "source_name": b.source_name, "total_items": b.total_items, "category_summary": b.category_summary, "status": b.status, "created_at": b.created_at.isoformat(), "alerts": sum(1 for i in b.items if (i.price_diff_percent or 0) > 10)} for b in db.query(ImportBatch).order_by(ImportBatch.created_at.desc()).all()])


@router.get("/imports/{batch_id}")
def import_detail(batch_id: str, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    b = db.query(ImportBatch).filter(ImportBatch.id == batch_id).first()
    if not b:
        return ApiResponse.ok(data=[])
    return ApiResponse.ok(data=[{"sku": i.sku, "product_title": i.product_title, "category_name": i.category_name, "previous_price": i.previous_price, "new_price": i.new_price, "price_diff": i.price_diff, "price_diff_percent": i.price_diff_percent, "alert": (i.price_diff_percent or 0) > 10, "quantity_added": i.quantity_added} for i in b.items])


@router.post("/imports/auto")
def auto_import(background_tasks: BackgroundTasks, db: Session = Depends(get_db), current_admin: User = Depends(require_admin)):
    record_inventory_log(
        db,
        action_type="AUTO_IMPORT",
        actor=current_admin,
        note="Kích hoạt tiến trình nhập hàng tự động từ nguồn dữ liệu sản phẩm",
    )
    db.commit()
    background_tasks.add_task(run_import)
    return ApiResponse.ok(data={"status": "QUEUED", "message": "Đã xếp hàng tiến trình nhập tự động"})


@router.get("/inventory-logs")
def list_inventory_logs(
    action_type: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=30, ge=1, le=100),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    all_count = db.query(func.count(InventoryLog.id)).scalar() or 0
    stock_in_count = (
        db.query(func.count(InventoryLog.id))
        .filter(InventoryLog.action_type.in_(["CREATE_PRODUCT", "STOCK_IN", "AUTO_IMPORT"]))
        .scalar()
        or 0
    )
    restock_approve_count = (
        db.query(func.count(InventoryLog.id))
        .filter(InventoryLog.action_type.in_(["RESTOCK_APPROVE", "PREORDER_ARRIVED"]))
        .scalar()
        or 0
    )
    allocate_count = (
        db.query(func.count(InventoryLog.id))
        .filter(InventoryLog.action_type.in_(["STORE_ALLOCATE", "STORE_UNASSIGN"]))
        .scalar()
        or 0
    )

    q = db.query(InventoryLog)
    act = (action_type or "").strip().upper()
    if act and act != "ALL":
        q = q.filter(InventoryLog.action_type == act)
    term = (search or "").strip()
    if term:
        like = f"%{term}%"
        q = q.filter(
            or_(
                InventoryLog.product_sku.ilike(like),
                InventoryLog.product_title.ilike(like),
                InventoryLog.store_name.ilike(like),
                InventoryLog.store_code.ilike(like),
                InventoryLog.actor_name.ilike(like),
                InventoryLog.note.ilike(like),
            )
        )

    total = q.count()
    rows = (
        q.order_by(InventoryLog.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    return ApiResponse.ok(
        data=[
            {
                "id": r.id,
                "action_type": r.action_type,
                "actor_name": r.actor_name,
                "actor_email": r.actor_email,
                "product_id": r.product_id,
                "product_sku": r.product_sku,
                "product_title": r.product_title,
                "store_id": r.store_id,
                "store_code": r.store_code,
                "store_name": r.store_name,
                "quantity_delta": r.quantity_delta,
                "prev_central_stock": r.prev_central_stock,
                "new_central_stock": r.new_central_stock,
                "prev_price": r.prev_price,
                "new_price": r.new_price,
                "note": r.note,
                "created_at": r.created_at.strftime("%d/%m/%Y %H:%M:%S") if r.created_at else None,
            }
            for r in rows
        ],
        meta={
            "total": total,
            "page": page,
            "page_size": page_size,
            "summary": {
                "total": int(all_count),
                "stock_in_count": int(stock_in_count),
                "restock_approve_count": int(restock_approve_count),
                "allocate_count": int(allocate_count),
            },
        },
    )


@router.get("/restock-requests")
def restocks(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    rows = (
        db.query(RestockRequest, Store.code, Store.name, Product.sku, Product.title, Product.stock)
        .outerjoin(Store, RestockRequest.store_id == Store.id)
        .outerjoin(Product, RestockRequest.product_id == Product.id)
        .order_by(RestockRequest.created_at.desc())
        .all()
    )
    return ApiResponse.ok(
        data=[
            {
                "id": r.id,
                "store_id": r.store_id,
                "store_code": st_code,
                "store_name": st_name,
                "product_id": r.product_id,
                "product_sku": p_sku,
                "product_title": p_title,
                "warehouse_stock": p_stock,
                "suggested_eta_days": 3 if int(p_stock or 0) >= int(r.requested_qty or 1) else 10,
                "requested_qty": r.requested_qty,
                "status": r.status,
                "estimated_days": r.estimated_days,
                "expected_arrival_at": r.expected_arrival_at.strftime("%d/%m/%Y") if r.expected_arrival_at else None,
                "arrived_at": r.arrived_at.strftime("%d/%m/%Y %H:%M") if r.arrived_at else None,
                "admin_note": r.admin_note,
                "note": r.note,
                "created_at": r.created_at.isoformat(),
            }
            for r, st_code, st_name, p_sku, p_title, p_stock in rows
        ]
    )


@router.patch("/restock-requests/{request_id}")
def decide_restock(request_id: str, payload: RestockDecision, db: Session = Depends(get_db), current_admin: User = Depends(require_admin)):
    if payload.status not in {"IN_TRANSIT", "APPROVED", "REJECTED"}:
        raise AppException(code="ERR_RESTOCK_001", message="Trạng thái duyệt không hợp lệ", status_code=400)
    row = db.query(RestockRequest).filter(RestockRequest.id == request_id).with_for_update().first()
    if not row:
        raise AppException(code="ERR_RESTOCK_002", message="Không tìm thấy phiếu yêu cầu nhập hàng", status_code=404)
    if payload.status == "IN_TRANSIT" and row.status != "PENDING":
        raise AppException(code="ERR_RESTOCK_003", message=f"Phiếu yêu cầu này đã được xử lý ({row.status})", status_code=400)
    if payload.status == "APPROVED" and row.status not in {"PENDING", "IN_TRANSIT"}:
        raise AppException(code="ERR_RESTOCK_003", message=f"Phiếu yêu cầu này đã được xử lý ({row.status})", status_code=400)
    if payload.status == "REJECTED" and row.status not in {"PENDING", "IN_TRANSIT"}:
        raise AppException(code="ERR_RESTOCK_003", message=f"Phiếu yêu cầu này đã được xử lý ({row.status})", status_code=400)

    target_store = db.query(Store).filter(Store.id == row.store_id).first()
    product = db.query(Product).filter(Product.id == row.product_id).with_for_update().first()

    if payload.status == "IN_TRANSIT":
        if not product:
            db.rollback()
            raise AppException(code="ERR_PROD_001", message="Không tìm thấy sản phẩm trong Kho Tổng", status_code=404)
        c_stock = int(product.stock or 0)
        from_central = c_stock >= row.requested_qty
        source_tag = "[NGUỒN: KHO TỔNG]" if from_central else "[NGUỒN: NHÀ CUNG CẤP]"
        row.stock_source = "CENTRAL" if from_central else "SUPPLIER"
        eta_days = payload.estimated_days if payload.estimated_days else (3 if from_central else 10)
        expected_dt = datetime.utcnow() + timedelta(days=eta_days)
        row.estimated_days = eta_days
        row.expected_arrival_at = expected_dt
        base_note = (payload.admin_note or "").strip() or (
            f"Kho Tổng còn {c_stock} máy — vận chuyển nội bộ dự kiến {eta_days} ngày"
            if from_central
            else f"Kho Tổng hiện thiếu ({c_stock}/{row.requested_qty}) — nhập từ nhà cung cấp dự kiến {eta_days} ngày"
        )
        row.admin_note = f"{source_tag} {base_note}" if source_tag not in base_note else base_note
        row.status = "IN_TRANSIT"
        record_inventory_log(
            db,
            action_type="RESTOCK_ETA",
            actor=current_admin,
            product=product,
            store=target_store,
            quantity_delta=int(row.requested_qty),
            prev_central_stock=c_stock,
            new_central_stock=c_stock,
            note=(
                f"Admin duyệt phiếu nhập +{row.requested_qty} máy về {target_store.name if target_store else row.store_id} — "
                f"dự kiến {eta_days} ngày ({expected_dt.strftime('%d/%m/%Y')}). {row.admin_note}"
            ),
        )
        notify_store_managers(
            db,
            store_id=row.store_id,
            notif_type="RESTOCK_ETA",
            title=f"Phiếu nhập {row.requested_qty} × {product.sku} đã được Admin duyệt — Dự kiến {eta_days} ngày",
            message=(
                f"Admin đã duyệt yêu cầu nhập {row.requested_qty} × {product.title}. "
                f"Hàng dự kiến về chi nhánh ngày {expected_dt.strftime('%d/%m/%Y')} ({eta_days} ngày). {row.admin_note}"
            ),
            action_url="/manager?tab=restocks",
            action_label="Xem phiếu nhập hàng",
            related_id=row.id,
        )
    elif payload.status == "APPROVED":
        if not product:
            db.rollback()
            raise AppException(code="ERR_PROD_001", message="Không tìm thấy sản phẩm trong Kho Tổng", status_code=404)
        prev_central = int(product.stock or 0)
        note_upper = (row.admin_note or "").upper()
        if row.stock_source in {"CENTRAL", "SUPPLIER"}:
            is_supplier_source = row.stock_source == "SUPPLIER"
        else:
            is_supplier_source = "[NGUỒN: NHÀ CUNG CẤP]" in note_upper
        if not is_supplier_source and row.stock_source is None:
            row.stock_source = "CENTRAL"
        if payload.admin_note and payload.admin_note.strip():
            extra_note = payload.admin_note.strip()
            row.admin_note = f"{row.admin_note} · {extra_note}" if row.admin_note else extra_note
        # If transferring from central warehouse (PENDING direct approve or IN_TRANSIT marked central), enforce real stock
        if not is_supplier_source and prev_central < row.requested_qty:
            db.rollback()
            raise AppException(
                code="ERR_WAREHOUSE_STOCK",
                message=f"Kho tổng hiện chỉ còn {prev_central}/{row.requested_qty}. Vui lòng nhập thêm Kho Tổng trước khi xác nhận xuất hàng (hoặc duyệt nguồn nhập hãng).",
                status_code=409,
            )
        inv = (
            db.query(StoreInventory)
            .filter(StoreInventory.store_id == row.store_id, StoreInventory.product_id == row.product_id)
            .with_for_update()
            .first()
        )
        now = datetime.utcnow()
        if inv:
            inv.stock += row.requested_qty
            inv.updated_at = now
        else:
            db.add(
                StoreInventory(
                    store_id=row.store_id,
                    product_id=row.product_id,
                    stock=row.requested_qty,
                    business_status="ACTIVE",
                    updated_at=now,
                )
            )
        if not is_supplier_source:
            product.stock = prev_central - row.requested_qty
            delta_central = -row.requested_qty
            log_note = f"Xác nhận hàng về {target_store.name if target_store else row.store_id}: xuất {row.requested_qty} máy từ Kho Tổng ({prev_central} → {product.stock})"
        else:
            delta_central = 0
            log_note = f"Xác nhận hàng nhập từ Nhà cung cấp (+{row.requested_qty} máy) đã về thẳng kho {target_store.name if target_store else row.store_id} (không trừ Kho Tổng)"

        row.arrived_at = now
        row.status = "APPROVED"
        record_inventory_log(
            db,
            action_type="RESTOCK_APPROVE",
            actor=current_admin,
            product=product,
            store=target_store,
            quantity_delta=int(row.requested_qty),
            prev_central_stock=prev_central,
            new_central_stock=int(product.stock or 0),
            note=log_note + (f" (Ghi chú: {row.note})" if row.note else ""),
        )
        notify_store_managers(
            db,
            store_id=row.store_id,
            notif_type="RESTOCK_ARRIVED",
            title=f"Hàng nhập +{row.requested_qty} × {product.sku} đã về kho chi nhánh!",
            message=f"Admin xác nhận đã giao +{row.requested_qty} × {product.title} vào tồn kho {target_store.name if target_store else 'chi nhánh'}.",
            action_url="/manager?tab=restocks",
            action_label="Kiểm tra kho chi nhánh",
            related_id=row.id,
        )
    else:
        row.status = "REJECTED"
        if payload.admin_note:
            row.admin_note = payload.admin_note.strip()
        record_inventory_log(
            db,
            action_type="RESTOCK_REJECT",
            actor=current_admin,
            product=product,
            store=target_store,
            quantity_delta=0,
            prev_central_stock=product.stock if product else None,
            new_central_stock=product.stock if product else None,
            note=f"Từ chối phiếu xin nhập {row.requested_qty} máy của {target_store.name if target_store else row.store_id}",
        )
        notify_store_managers(
            db,
            store_id=row.store_id,
            notif_type="RESTOCK_REJECTED",
            title=f"Phiếu nhập {row.requested_qty} × {product.sku if product else ''} bị từ chối",
            message=f"Admin đã từ chối phiếu yêu cầu nhập {row.requested_qty} × {product.title if product else ''}. {row.admin_note or ''}",
            action_url="/manager?tab=restocks",
            action_label="Xem phiếu nhập hàng",
            related_id=row.id,
        )

    db.commit()
    return ApiResponse.ok(
        data={
            "updated": True,
            "status": row.status,
            "estimated_days": row.estimated_days,
            "expected_arrival_at": row.expected_arrival_at.strftime("%d/%m/%Y") if row.expected_arrival_at else None,
        }
    )


@router.get("/products/{product_id}/stores")
def get_product_store_allocations(
    product_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise AppException(code="ERR_PROD_001", message="Không tìm thấy sản phẩm", status_code=404)

    all_stores = db.query(Store).options(joinedload(Store.users)).order_by(Store.name.asc()).all()
    invs = db.query(StoreInventory).filter(StoreInventory.product_id == product_id).all()
    inv_by_store = {inv.store_id: inv for inv in invs}

    store_rows = []
    for s in all_stores:
        mgr = next((u for u in s.users if u.role == "MANAGER" and u.is_active), None) or next(
            (u for u in s.users if u.role == "MANAGER"), None
        )
        inv = inv_by_store.get(s.id)
        store_rows.append(
            {
                "store_id": s.id,
                "store_code": s.code,
                "store_name": s.name,
                "address": s.address,
                "is_active": s.is_active,
                "manager_name": mgr.full_name if mgr else None,
                "manager_email": mgr.email if mgr else None,
                "assigned": inv is not None,
                "stock": inv.stock if inv else 0,
                "business_status": inv.business_status if inv else "ACTIVE",
            }
        )

    return ApiResponse.ok(
        data={
            "product": {
                "id": product.id,
                "sku": product.sku,
                "title": product.title,
                "price": product.price,
                "central_stock": product.stock,
            },
            "stores": store_rows,
        }
    )


@router.put("/products/{product_id}/stores")
def save_product_store_allocations(
    product_id: str,
    payload: ProductStoreAllocationInput,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    product = db.query(Product).filter(Product.id == product_id).with_for_update().first()
    if not product:
        raise AppException(code="ERR_PROD_001", message="Không tìm thấy sản phẩm", status_code=404)
    prev_central = int(product.stock or 0)

    valid_stores = {s.id: s for s in db.query(Store).all()}
    existing_invs = (
        db.query(StoreInventory)
        .filter(StoreInventory.product_id == product_id)
        .with_for_update()
        .all()
    )
    inv_by_store = {inv.store_id: inv for inv in existing_invs}

    from services.preorder_reservation import get_reserved_qty_for_store_product, get_reserved_stock_map

    # Deduplicate store_id entries (reject duplicates to prevent phantom stock math)
    seen_store_ids: set[str] = set()
    dedup_allocs = []
    for alloc in payload.allocations:
        if alloc.store_id not in valid_stores:
            continue
        if alloc.store_id in seen_store_ids:
            db.rollback()
            raise AppException(
                code="ERR_ALLOC_DUP_STORE",
                message="Danh sách phân bổ chứa chi nhánh bị trùng lặp. Vui lòng kiểm tra lại.",
                status_code=400,
            )
        seen_store_ids.add(alloc.store_id)
        dedup_allocs.append(alloc)

    total_delta = 0
    for alloc in dedup_allocs:
        st_obj = valid_stores[alloc.store_id]
        reserved_qty = get_reserved_qty_for_store_product(db, alloc.store_id, product_id)
        if reserved_qty > 0:
            if not alloc.assigned or alloc.stock < reserved_qty or alloc.business_status != "ACTIVE":
                db.rollback()
                raise AppException(
                    code="ERR_PREORDER_RESERVED",
                    message=(
                        f"Chi nhánh {st_obj.name} ({st_obj.code}) đang giữ {reserved_qty} máy cho khách Đặt trước "
                        f"chờ thanh toán. Không thể gỡ gán, tắt bán hoặc giảm tồn xuống dưới {reserved_qty} máy."
                    ),
                    status_code=409,
                )
        inv = inv_by_store.get(alloc.store_id)
        old_stock = int(inv.stock or 0) if inv else 0
        if alloc.assigned:
            total_delta += alloc.stock - old_stock
        else:
            total_delta -= old_stock

    if payload.deduct_from_central and total_delta > int(product.stock or 0):
        db.rollback()
        raise AppException(
            code="ERR_WAREHOUSE_STOCK",
            message=f"Kho tổng không đủ tồn kho để phân bổ (kho tổng còn {int(product.stock or 0)}, cần trích thêm {total_delta})",
            status_code=409,
        )

    now = datetime.utcnow()
    branch_changes: list[tuple[Store, str, int, int, str]] = []
    for alloc in dedup_allocs:
        st_obj = valid_stores[alloc.store_id]
        inv = inv_by_store.get(alloc.store_id)
        old_stock = int(inv.stock or 0) if inv else 0
        old_status = inv.business_status if inv else None
        if alloc.assigned:
            if inv:
                inv.stock = alloc.stock
                inv.business_status = alloc.business_status
                inv.updated_at = now
                if alloc.stock != old_stock or alloc.business_status != old_status:
                    branch_changes.append((st_obj, "STORE_ALLOCATE", old_stock, alloc.stock, alloc.business_status))
            else:
                db.add(
                    StoreInventory(
                        store_id=alloc.store_id,
                        product_id=product_id,
                        stock=alloc.stock,
                        business_status=alloc.business_status,
                        updated_at=now,
                    )
                )
                branch_changes.append((st_obj, "STORE_ALLOCATE", 0, alloc.stock, alloc.business_status))
        else:
            if inv:
                db.delete(inv)
                branch_changes.append((st_obj, "STORE_UNASSIGN", old_stock, 0, "UNASSIGNED"))

    if payload.deduct_from_central:
        product.stock = max(0, int(product.stock or 0) - total_delta)

    db.flush()
    assigned_count = (
        db.query(func.count(StoreInventory.id))
        .filter(StoreInventory.product_id == product_id)
        .scalar()
        or 0
    )

    if branch_changes:
        for st_obj, act_type, old_s, new_s, b_stat in branch_changes:
            b_delta = new_s - old_s
            note_txt = (
                f"Admin gỡ sản phẩm khỏi {st_obj.name} ({st_obj.code}) (tồn cơ sở {old_s} → 0)"
                if act_type == "STORE_UNASSIGN"
                else f"Admin phân bổ cho {st_obj.name} ({st_obj.code}): tồn cơ sở {old_s} → {new_s} ({b_stat})"
            )
            record_inventory_log(
                db,
                action_type=act_type,
                actor=current_admin,
                product=product,
                store=st_obj,
                quantity_delta=b_delta,
                prev_central_stock=prev_central,
                new_central_stock=product.stock,
                note=note_txt,
            )
    else:
        record_inventory_log(
            db,
            action_type="STORE_UNASSIGN" if assigned_count == 0 else "STORE_ALLOCATE",
            actor=current_admin,
            product=product,
            quantity_delta=(-total_delta if payload.deduct_from_central else 0),
            prev_central_stock=prev_central,
            new_central_stock=product.stock,
            note=f"Cập nhật phân bổ cho {assigned_count} cơ sở (biến động Kho Tổng: {-total_delta if payload.deduct_from_central else 0:+d})",
        )

    db.commit()
    return ApiResponse.ok(
        data={
            "product_id": product.id,
            "central_stock": product.stock,
            "assigned_store_count": assigned_count,
            "delta_from_central": total_delta if payload.deduct_from_central else 0,
        }
    )


@router.post("/stores/{store_id}/assign-products")
def bulk_assign_products_to_store(
    store_id: str,
    payload: BulkAssignStoreProductsInput,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    from services.preorder_reservation import get_reserved_stock_map

    store = db.query(Store).filter(Store.id == store_id).first()
    if not store:
        raise AppException(code="ERR_STORE_001", message="Không tìm thấy chi nhánh/cơ sở", status_code=404)

    pids = sorted(set(payload.product_ids))
    products = (
        db.query(Product)
        .filter(Product.id.in_(pids))
        .order_by(Product.id.asc())
        .with_for_update()
        .all()
    )
    if not products:
        raise AppException(code="ERR_PROD_001", message="Không tìm thấy sản phẩm hợp lệ để gán", status_code=404)
    product_map = {p.id: p for p in products}

    existing_invs = (
        db.query(StoreInventory)
        .filter(StoreInventory.store_id == store_id, StoreInventory.product_id.in_(list(product_map.keys())))
        .with_for_update()
        .all()
    )
    inv_map = {inv.product_id: inv for inv in existing_invs}
    reserved_map = get_reserved_stock_map(db, list(product_map.keys()), store_id=store_id)

    now = datetime.utcnow()
    created_count = 0
    updated_count = 0
    for pid, product in product_map.items():
        inv = inv_map.get(pid)
        old_stock = int(inv.stock or 0) if inv else 0
        target_stock = (old_stock + payload.stock) if (payload.mode == "add" and inv) else payload.stock
        reserved_qty = reserved_map.get((store_id, pid), 0)
        if reserved_qty > 0 and (target_stock < reserved_qty or payload.business_status != "ACTIVE"):
            db.rollback()
            raise AppException(
                code="ERR_PREORDER_RESERVED",
                message=f"Sản phẩm '{product.sku}' đang giữ {reserved_qty} máy cho khách Đặt trước tại {store.name}. Không thể giảm tồn dưới {reserved_qty} hoặc tắt bán.",
                status_code=409,
            )
        delta = target_stock - old_stock

        if payload.deduct_from_central and delta > int(product.stock or 0):
            db.rollback()
            raise AppException(
                code="ERR_WAREHOUSE_STOCK",
                message=f"Kho tổng không đủ tồn kho cho '{product.sku}' (còn {int(product.stock or 0)}, cần trích thêm {delta})",
                status_code=409,
            )

        if inv:
            inv.stock = target_stock
            inv.business_status = payload.business_status
            inv.updated_at = now
            updated_count += 1
        else:
            db.add(
                StoreInventory(
                    store_id=store_id,
                    product_id=pid,
                    stock=target_stock,
                    business_status=payload.business_status,
                    updated_at=now,
                )
            )
            created_count += 1

        prev_c = int(product.stock or 0)
        if payload.deduct_from_central:
            product.stock = max(0, prev_c - delta)
        if len(product_map) <= 15:
            record_inventory_log(
                db,
                action_type="STORE_ALLOCATE",
                actor=current_admin,
                product=product,
                store=store,
                quantity_delta=delta,
                prev_central_stock=prev_c if payload.deduct_from_central else None,
                new_central_stock=product.stock if payload.deduct_from_central else None,
                note=f"Gán sản phẩm cho {store.name} ({store.code}): tồn cơ sở {old_stock} → {target_stock}",
            )

    if len(product_map) > 15:
        record_inventory_log(
            db,
            action_type="STORE_ALLOCATE",
            actor=current_admin,
            store=store,
            quantity_delta=0,
            note=f"Gán hàng loạt {created_count + updated_count} sản phẩm cho {store.name} ({store.code})",
        )

    db.commit()
    return ApiResponse.ok(
        data={
            "store_id": store.id,
            "store_code": store.code,
            "store_name": store.name,
            "created_count": created_count,
            "updated_count": updated_count,
            "total_processed": created_count + updated_count,
        }
    )


@router.post("/stores/unassign-products")
def bulk_unassign_products_from_stores(
    payload: BulkUnassignStoreProductsInput,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    from services.preorder_reservation import get_reserved_stock_map

    target_store = None
    if payload.store_id:
        target_store = db.query(Store).filter(Store.id == payload.store_id).first()
        if not target_store:
            raise AppException(code="ERR_STORE_001", message="Không tìm thấy chi nhánh/cơ sở", status_code=404)

    pids = sorted(set(payload.product_ids))
    products = (
        db.query(Product)
        .filter(Product.id.in_(pids))
        .order_by(Product.id.asc())
        .with_for_update()
        .all()
    )
    if not products:
        raise AppException(code="ERR_PROD_001", message="Không tìm thấy sản phẩm hợp lệ", status_code=404)
    product_map = {p.id: p for p in products}

    inv_q = db.query(StoreInventory).filter(StoreInventory.product_id.in_(list(product_map.keys())))
    if target_store:
        inv_q = inv_q.filter(StoreInventory.store_id == target_store.id)
    invs = inv_q.with_for_update().all()

    reserved_map = get_reserved_stock_map(
        db,
        list(product_map.keys()),
        store_id=target_store.id if target_store else None,
    )
    for inv in invs:
        r_qty = reserved_map.get((inv.store_id, inv.product_id), 0)
        if r_qty > 0:
            p_sku = product_map[inv.product_id].sku if inv.product_id in product_map else inv.product_id
            db.rollback()
            raise AppException(
                code="ERR_PREORDER_RESERVED",
                message=f"Không thể bỏ gán sản phẩm '{p_sku}' vì chi nhánh đang giữ {r_qty} máy cho khách Đặt trước chờ thanh toán.",
                status_code=409,
            )

    removed_rows = 0
    refunded_units = 0
    affected_products: set[str] = set()
    for inv in invs:
        qty = max(0, int(inv.stock or 0))
        if inv.product_id in product_map:
            product_map[inv.product_id].stock += qty
            refunded_units += qty
            affected_products.add(inv.product_id)
        db.delete(inv)
        removed_rows += 1

    scope_label = f"{target_store.name} ({target_store.code})" if target_store else "toàn bộ cơ sở"
    record_inventory_log(
        db,
        action_type="STORE_UNASSIGN",
        actor=current_admin,
        product=next(iter(product_map.values())) if len(product_map) == 1 else None,
        store=target_store,
        quantity_delta=refunded_units,
        note=f"Bỏ gán {len(affected_products)} sản phẩm khỏi {scope_label} (hoàn +{refunded_units} máy về Kho Tổng)",
    )

    db.commit()
    return ApiResponse.ok(
        data={
            "scope": f"{target_store.name} ({target_store.code})" if target_store else "toàn bộ cơ sở",
            "removed_rows": removed_rows,
            "affected_products": len(affected_products),
            "refunded_units": refunded_units,
        }
    )
