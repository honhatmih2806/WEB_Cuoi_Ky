import os
import random
import re
import uuid
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, File, Query, Request, UploadFile
from pydantic import BaseModel, EmailStr, Field, field_validator
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from core.database import get_db
from core.envelope import ApiResponse
from core.exceptions import AppException
from core.security import (
    ADMIN_ROLES,
    ROLE_MANAGER,
    ROLE_SHIPPER,
    get_password_hash,
    require_manager,
    require_shipper,
)
from core.validators import validate_vietnamese_address, validate_vietnamese_phone
from models.entities import Order, OrderItem, ShipperApplication, Store, User
from routers.auth import MAX_AVATAR_BYTES, _detect_image_ext
from routers.orders import format_order_dto
from services.email_service import send_shipper_application_decision

router = APIRouter(prefix="/shipper", tags=["Shipper"])

SHIPPER_UPLOAD_DIR = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "uploads",
    "shippers",
)


class ShipperStatusInput(BaseModel):
    order_status: str = Field(..., pattern="^(SHIPPED|DELIVERED|RETURNED)$")
    note: Optional[str] = Field(default=None, max_length=300)


class ShipperApplicationInput(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    email: EmailStr
    phone: str
    password: str = Field(..., min_length=8, max_length=128)
    date_of_birth: Optional[str] = Field(default=None, max_length=20)
    permanent_address: str
    national_id: str = Field(..., min_length=9, max_length=20)
    vehicle_type: str = Field(default="MOTORBIKE", pattern="^(MOTORBIKE|TRUCK)$")
    vehicle_plate: str = Field(..., min_length=5, max_length=30)
    work_shift: str = Field(default="FULL_TIME", pattern="^(FULL_TIME|PART_TIME)$")
    experience_note: Optional[str] = Field(default=None, max_length=1000)
    store_id: str = Field(..., min_length=1)
    portrait_url: str = Field(..., min_length=5, max_length=500)

    @field_validator("phone")
    @classmethod
    def check_phone(cls, v: str) -> str:
        return validate_vietnamese_phone(v)

    @field_validator("permanent_address")
    @classmethod
    def check_address(cls, v: str) -> str:
        return validate_vietnamese_address(v)

    @field_validator("national_id")
    @classmethod
    def check_national_id(cls, v: str) -> str:
        digits = re.sub(r"\s+", "", v or "")
        if not re.fullmatch(r"\d{12}", digits):
            raise ValueError("Số CCCD phải gồm đúng 12 chữ số (không chứa chữ cái hay ký tự đặc biệt)")
        return digits

    @field_validator("vehicle_plate")
    @classmethod
    def check_vehicle_plate(cls, v: str) -> str:
        clean = re.sub(r"\s+", " ", (v or "").strip().upper())
        if len(re.sub(r"[^A-Z0-9]", "", clean)) < 6:
            raise ValueError("Biển số xe không hợp lệ (VD: 59X3-123.45 hoặc 51A-123.45)")
        return clean


class ShipperReviewDecisionInput(BaseModel):
    decision: str = Field(..., pattern="^(APPROVED|REJECTED)$")
    review_note: Optional[str] = Field(default=None, max_length=500)


def _serialize_application(app: ShipperApplication) -> dict:
    st = app.store
    u = app.user
    return {
        "id": app.id,
        "user_id": app.user_id,
        "store_id": app.store_id,
        "store_code": st.code if st else None,
        "store_name": st.name if st else None,
        "store_address": st.address if st else None,
        "full_name": app.full_name,
        "email": app.email,
        "phone": app.phone,
        "date_of_birth": app.date_of_birth,
        "permanent_address": app.permanent_address,
        "national_id": app.national_id,
        "vehicle_type": app.vehicle_type,
        "vehicle_plate": app.vehicle_plate,
        "work_shift": app.work_shift,
        "experience_note": app.experience_note,
        "portrait_url": app.portrait_url or (u.avatar_url if u else None),
        "status": app.status,
        "review_note": app.review_note,
        "reviewed_by_name": app.reviewed_by_name,
        "reviewed_by_role": app.reviewed_by_role,
        "reviewed_at": app.reviewed_at.strftime("%d/%m/%Y %H:%M") if app.reviewed_at else None,
        "user_is_active": bool(u.is_active) if u else False,
        "created_at": app.created_at.strftime("%d/%m/%Y %H:%M") if app.created_at else None,
    }


_PORTRAIT_UPLOAD_RATE: dict[str, list[float]] = {}
PORTRAIT_RATE_MAX = 10
PORTRAIT_RATE_WINDOW = 600  # 10 minutes


@router.post("/upload-portrait")
async def upload_shipper_portrait(request: Request, file: UploadFile = File(...)):
    import time
    client_ip = (request.client.host if request.client else "unknown") or "unknown"
    now = time.time()
    recent = [ts for ts in _PORTRAIT_UPLOAD_RATE.get(client_ip, []) if now - ts < PORTRAIT_RATE_WINDOW]
    if len(recent) >= PORTRAIT_RATE_MAX:
        raise AppException(
            code="ERR_PORTRAIT_RATE_LIMIT",
            message="Bạn tải ảnh lên quá nhiều lần trong thời gian ngắn. Vui lòng thử lại sau ít phút.",
            status_code=429,
        )
    recent.append(now)
    _PORTRAIT_UPLOAD_RATE[client_ip] = recent

    content = await file.read()
    if not content:
        raise AppException(code="ERR_PORTRAIT_EMPTY", message="Vui lòng chọn ảnh chân dung hợp lệ", status_code=400)
    if len(content) > MAX_AVATAR_BYTES:
        raise AppException(code="ERR_PORTRAIT_SIZE", message="Ảnh chân dung tối đa 5MB. Vui lòng chọn ảnh nhẹ hơn.", status_code=400)
    ext = _detect_image_ext(content)
    if not ext:
        raise AppException(
            code="ERR_PORTRAIT_FORMAT",
            message="Ảnh chân dung chỉ hỗ trợ định dạng JPG, PNG, WEBP hoặc GIF",
            status_code=400,
        )
    os.makedirs(SHIPPER_UPLOAD_DIR, exist_ok=True)
    fname = f"portrait_{uuid.uuid4().hex[:14]}{ext}"
    with open(os.path.join(SHIPPER_UPLOAD_DIR, fname), "wb") as out:
        out.write(content)
    return ApiResponse.ok(data={"url": f"/uploads/shippers/{fname}"})


@router.post("/apply", status_code=201)
def apply_as_shipper(payload: ShipperApplicationInput, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    phone = payload.phone.strip()

    store = db.query(Store).filter(Store.id == payload.store_id, Store.is_active == True).first()
    if not store:
        raise AppException(
            code="ERR_STORE_001",
            message="Cửa hàng / chi nhánh bạn chọn không tồn tại hoặc đang tạm ngưng hoạt động",
            status_code=400,
        )

    clean_portrait = (payload.portrait_url or "").strip()
    if (
        not clean_portrait.startswith("/uploads/shippers/")
        or ".." in clean_portrait
        or "/" in clean_portrait[len("/uploads/shippers/"):]
    ):
        raise AppException(
            code="ERR_PORTRAIT_REQUIRED",
            message="Vui lòng tải lên ảnh chân dung hợp lệ trước khi nộp hồ sơ",
            status_code=400,
        )

    existing_user = db.query(User).filter(func.lower(User.email) == email).first()
    existing_app_by_user = (
        db.query(ShipperApplication).filter(ShipperApplication.user_id == existing_user.id).first()
        if existing_user
        else None
    )
    can_reapply = bool(
        existing_user
        and existing_app_by_user
        and existing_app_by_user.status == "REJECTED"
        and existing_user.role == ROLE_SHIPPER
        and not existing_user.is_active
        and not existing_user.is_verified
    )

    if existing_user and not can_reapply:
        raise AppException(
            code="ERR_AUTH_004",
            message="Email này đã tồn tại trong hệ thống. Mỗi email chỉ được đăng ký 1 tài khoản.",
            status_code=409,
        )

    phone_owner = db.query(User).filter(User.phone == phone).first()
    if phone_owner and (not can_reapply or phone_owner.id != existing_user.id):
        raise AppException(
            code="ERR_AUTH_PHONE_EXISTS",
            message="Số điện thoại này đã được đăng ký cho một tài khoản khác. Mỗi số điện thoại chỉ được đăng ký 1 tài khoản.",
            status_code=409,
        )

    cccd_owner = db.query(ShipperApplication).filter(ShipperApplication.national_id == payload.national_id).first()
    if cccd_owner and (not can_reapply or cccd_owner.id != existing_app_by_user.id):
        raise AppException(
            code="ERR_CCCD_EXISTS",
            message="Số CCCD này đã có hồ sơ ứng tuyển trong hệ thống.",
            status_code=409,
        )

    if can_reapply and existing_user and existing_app_by_user:
        applicant_user = existing_user
        applicant_user.hashed_password = get_password_hash(payload.password)
        applicant_user.full_name = payload.full_name.strip()
        applicant_user.phone = phone
        applicant_user.avatar_url = payload.portrait_url
        applicant_user.store_id = store.id
        applicant_user.is_verified = False
        applicant_user.is_active = False

        application = existing_app_by_user
        application.store_id = store.id
        application.full_name = payload.full_name.strip()
        application.email = email
        application.phone = phone
        application.date_of_birth = (payload.date_of_birth or "").strip() or None
        application.permanent_address = payload.permanent_address.strip()
        application.national_id = payload.national_id
        application.vehicle_type = payload.vehicle_type
        application.vehicle_plate = payload.vehicle_plate
        application.work_shift = payload.work_shift
        application.experience_note = (payload.experience_note or "").strip() or None
        application.portrait_url = payload.portrait_url
        application.status = "PENDING"
        application.review_note = None
        application.reviewed_by_id = None
        application.reviewed_by_name = None
        application.reviewed_by_role = None
        application.reviewed_at = None
        application.created_at = datetime.utcnow()
        db.commit()
        db.refresh(application)
        return ApiResponse.ok(
            data={
                "application": _serialize_application(application),
                "message": (
                    f"Đã nộp lại hồ sơ ứng tuyển Shipper cho {store.name} ({store.code}) thành công! "
                    "Vui lòng chờ Admin hoặc Quản lý cửa hàng xét duyệt."
                ),
            }
        )

    base_username = email.split("@")[0]
    username = base_username
    if db.query(User).filter(func.lower(User.username) == username.lower()).first():
        username = f"{base_username}_{random.randint(1000, 9999)}"

    applicant_user = User(
        email=email,
        username=username,
        hashed_password=get_password_hash(payload.password),
        full_name=payload.full_name.strip(),
        phone=phone,
        avatar_url=payload.portrait_url,
        role=ROLE_SHIPPER,
        store_id=store.id,
        is_verified=False,  # Verified only upon Admin/Manager approval
        is_active=False,  # Pending Admin or Branch Manager approval
    )
    db.add(applicant_user)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise AppException(
            code="ERR_AUTH_DUPLICATE",
            message="Email hoặc số điện thoại này đã tồn tại trong hệ thống.",
            status_code=409,
        )

    application = ShipperApplication(
        user_id=applicant_user.id,
        store_id=store.id,
        full_name=payload.full_name.strip(),
        email=email,
        phone=phone,
        date_of_birth=(payload.date_of_birth or "").strip() or None,
        permanent_address=payload.permanent_address.strip(),
        national_id=payload.national_id,
        vehicle_type=payload.vehicle_type,
        vehicle_plate=payload.vehicle_plate,
        work_shift=payload.work_shift,
        experience_note=(payload.experience_note or "").strip() or None,
        portrait_url=payload.portrait_url,
        status="PENDING",
    )
    db.add(application)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise AppException(
            code="ERR_APPLY_DUPLICATE",
            message="Thông tin Email, SĐT hoặc CCCD đã tồn tại trong hệ thống.",
            status_code=409,
        )

    application = (
        db.query(ShipperApplication)
        .options(joinedload(ShipperApplication.store), joinedload(ShipperApplication.user))
        .filter(ShipperApplication.id == application.id)
        .first()
    )
    return ApiResponse.ok(
        data={
            "application": _serialize_application(application),
            "message": f"Đã nộp hồ sơ ứng tuyển Shipper tại {store.name} ({store.code}) thành công! Vui lòng chờ Admin hoặc Quản lý chi nhánh xét duyệt.",
        }
    )


@router.get("/me")
def shipper_profile(db: Session = Depends(get_db), user: User = Depends(require_shipper)):
    u = db.query(User).options(joinedload(User.store)).filter(User.id == user.id).first()
    app = (
        db.query(ShipperApplication)
        .options(joinedload(ShipperApplication.store))
        .filter(ShipperApplication.user_id == user.id)
        .first()
    )
    assigned_store = u.store if u else None
    return ApiResponse.ok(
        data={
            "user_id": u.id,
            "username": u.username,
            "full_name": u.full_name,
            "email": u.email,
            "phone": u.phone,
            "role": u.role,
            "avatar_url": u.avatar_url,
            "is_active": u.is_active,
            "created_at": u.created_at.strftime("%d/%m/%Y %H:%M") if u.created_at else None,
            "store_id": u.store_id,
            "store_code": assigned_store.code if assigned_store else None,
            "store_name": assigned_store.name if assigned_store else None,
            "store_address": assigned_store.address if assigned_store else None,
            "store_phone": assigned_store.phone if assigned_store else None,
            "application": _serialize_application(app) if app else None,
            "can_edit_store": False,  # Only Admin can reassign Shipper's store
        }
    )


@router.get("/applications")
def list_shipper_applications(
    status: Optional[str] = Query(default=None, description="ALL | PENDING | APPROVED | REJECTED"),
    store_id: Optional[str] = Query(default=None, description="Lọc theo chi nhánh (Manager bị khóa theo chi nhánh phụ trách)"),
    db: Session = Depends(get_db),
    user: User = Depends(require_manager),
):
    is_admin = user.role in ADMIN_ROLES
    effective_store_id: Optional[str] = None
    if is_admin:
        effective_store_id = (store_id or "").strip() or None
    else:
        if not user.store_id:
            raise AppException(code="ERR_STORE_002", message="Manager chưa được gán chi nhánh", status_code=403)
        if store_id and store_id.strip() != user.store_id:
            raise AppException(
                code="ERR_AUTH_003",
                message="Manager chỉ được xem và duyệt hồ sơ Shipper đăng ký vào chi nhánh mình phụ trách",
                status_code=403,
            )
        effective_store_id = user.store_id

    base_q = db.query(ShipperApplication).options(
        joinedload(ShipperApplication.store),
        joinedload(ShipperApplication.user),
    )
    if effective_store_id:
        base_q = base_q.filter(ShipperApplication.store_id == effective_store_id)

    all_scoped = base_q.order_by(ShipperApplication.created_at.desc()).all()
    summary = {
        "total": len(all_scoped),
        "pending": sum(1 for a in all_scoped if a.status == "PENDING"),
        "approved": sum(1 for a in all_scoped if a.status == "APPROVED"),
        "rejected": sum(1 for a in all_scoped if a.status == "REJECTED"),
    }

    st_filter = (status or "ALL").upper()
    if st_filter in {"PENDING", "APPROVED", "REJECTED"}:
        filtered = [a for a in all_scoped if a.status == st_filter]
    else:
        filtered = all_scoped

    return ApiResponse.ok(
        data={
            "is_admin": is_admin,
            "scope_store_id": effective_store_id,
            "summary": summary,
            "items": [_serialize_application(a) for a in filtered],
        }
    )


@router.patch("/applications/{app_id}/review")
def review_shipper_application(
    app_id: str,
    payload: ShipperReviewDecisionInput,
    db: Session = Depends(get_db),
    user: User = Depends(require_manager),
):
    # Lock ShipperApplication cleanly without OUTER JOIN (PostgreSQL-safe)
    app = (
        db.query(ShipperApplication)
        .filter(ShipperApplication.id == app_id)
        .with_for_update()
        .first()
    )
    if not app:
        raise AppException(code="ERR_APP_404", message="Không tìm thấy hồ sơ ứng tuyển Shipper", status_code=404)

    if user.role not in ADMIN_ROLES:
        if not user.store_id or app.store_id != user.store_id:
            raise AppException(
                code="ERR_AUTH_003",
                message="Manager chỉ được duyệt hồ sơ Shipper thuộc chi nhánh mình quản lý",
                status_code=403,
            )

    if app.status != "PENDING":
        raise AppException(
            code="ERR_APP_DECIDED",
            message=f"Hồ sơ này đã được xử lý trước đó ({app.status})",
            status_code=400,
        )

    applicant_user = db.query(User).filter(User.id == app.user_id).with_for_update().first()
    if not applicant_user:
        raise AppException(code="ERR_AUTH_007", message="Không tìm thấy tài khoản ứng viên", status_code=404)

    # Guard against race/desync if Admin already promoted/reassigned this user to another role
    if applicant_user.role in ADMIN_ROLES or applicant_user.role != ROLE_SHIPPER:
        raise AppException(
            code="ERR_APP_ROLE_CHANGED",
            message=f"Tài khoản ứng viên đã được Admin điều chuyển sang vai trò {applicant_user.role}. Không thể duyệt/từ chối hồ sơ Shipper này nữa.",
            status_code=409,
        )

    note = (payload.review_note or "").strip() or None
    app.status = payload.decision
    app.review_note = note
    app.reviewed_by_id = user.id
    app.reviewed_by_name = user.full_name or user.email
    app.reviewed_by_role = "ADMIN" if user.role in ADMIN_ROLES else ROLE_MANAGER
    app.reviewed_at = datetime.utcnow()

    if payload.decision == "APPROVED":
        applicant_user.role = ROLE_SHIPPER
        applicant_user.store_id = app.store_id
        applicant_user.is_active = True
        applicant_user.is_verified = True
        if app.portrait_url and not applicant_user.avatar_url:
            applicant_user.avatar_url = app.portrait_url
    else:
        applicant_user.is_active = False
        applicant_user.is_verified = False
        # Release phone on rejected unverified applicant so phone isn't permanently squatted/locked
        applicant_user.phone = None

    store_obj = db.query(Store).filter(Store.id == app.store_id).first() if app.store_id else None
    store_label = f"{store_obj.name} ({store_obj.code})" if store_obj else "ProtechStore"
    db.commit()
    db.refresh(app)

    send_shipper_application_decision(
        to_email=app.email,
        full_name=app.full_name,
        store_name=store_label,
        approved=(payload.decision == "APPROVED"),
        reason=note,
    )

    return ApiResponse.ok(
        data={
            "application": _serialize_application(app),
            "message": (
                f"Đã DUYỆT hồ sơ Shipper {app.full_name} vào {store_label}!"
                if payload.decision == "APPROVED"
                else f"Đã TỪ CHỐI hồ sơ Shipper {app.full_name}."
            ),
        }
    )


@router.get("/orders")
def shipper_orders(
    status: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    user: User = Depends(require_shipper),
):
    q = db.query(Order).options(
        joinedload(Order.items).joinedload(OrderItem.product),
        joinedload(Order.store),
        joinedload(Order.shipper),
    )
    if user.role in ADMIN_ROLES:
        q = q.filter(
            (Order.shipper_id.isnot(None))
            | (Order.order_status.in_(["SHIPPED", "DELIVERED", "RETURN_REQUESTED", "RETURNED"]))
        )
    elif user.role == ROLE_MANAGER:
        if not user.store_id:
            raise AppException(
                code="ERR_AUTH_003",
                message="Tài khoản Manager chưa được gán chi nhánh quản lý",
                status_code=403,
            )
        q = q.filter(
            Order.store_id == user.store_id,
            (Order.shipper_id.isnot(None))
            | (Order.order_status.in_(["SHIPPED", "DELIVERED", "RETURN_REQUESTED", "RETURNED"])),
        )
    else:
        q = q.filter(Order.shipper_id == user.id)
        if user.store_id:
            q = q.filter(Order.store_id == user.store_id)
    if status:
        q = q.filter(Order.order_status == status.upper())
    rows = q.order_by(Order.created_at.desc()).all()
    return ApiResponse.ok(data=[format_order_dto(o).model_dump() for o in rows])


@router.patch("/orders/{order_id}/status")
def shipper_update_status(
    order_id: str,
    payload: ShipperStatusInput,
    db: Session = Depends(get_db),
    user: User = Depends(require_shipper),
):
    from services.order_state import (
        atomic_transition_order_status,
        restore_order_inventory,
        validate_order_transition,
    )

    # Lock Order row cleanly without OUTER JOIN (PostgreSQL-safe)
    order = (
        db.query(Order)
        .filter(Order.id == order_id)
        .with_for_update()
        .first()
    )
    if not order:
        raise AppException(code="ERR_ORD_404", message="Không tìm thấy đơn hàng", status_code=404)

    if user.role == ROLE_MANAGER:
        if not user.store_id or order.store_id != user.store_id:
            raise AppException(
                code="ERR_AUTH_003",
                message="Manager chỉ được cập nhật đơn hàng thuộc chi nhánh mình quản lý",
                status_code=403,
            )
    elif user.role not in ADMIN_ROLES:
        if order.shipper_id != user.id:
            raise AppException(code="ERR_AUTH_003", message="Đơn hàng này không được phân công cho bạn", status_code=403)
        if user.store_id and order.store_id and order.store_id != user.store_id:
            raise AppException(code="ERR_AUTH_003", message="Đơn hàng này không thuộc chi nhánh của bạn", status_code=403)

    prev_status = order.order_status
    next_status = payload.order_status
    actor = "staff" if user.role in {ROLE_MANAGER, *ADMIN_ROLES} else "shipper"
    validate_order_transition(prev_status, next_status, actor=actor)

    next_notes = (
        f"{order.notes + ' | ' if order.notes else ''}[Shipper]: {payload.note.strip()}"
        if payload.note
        else order.notes
    )

    if prev_status != next_status:
        extra_updates = {Order.notes: next_notes} if payload.note else None
        atomic_transition_order_status(
            db,
            order.id,
            prev_status,
            next_status,
            extra_updates=extra_updates,
        )
        if next_status == "RETURNED":
            restore_order_inventory(db, order)
    elif payload.note:
        order.notes = next_notes

    db.commit()
    order = (
        db.query(Order)
        .options(
            joinedload(Order.items).joinedload(OrderItem.product),
            joinedload(Order.store),
            joinedload(Order.shipper),
        )
        .filter(Order.id == order_id)
        .first()
    )
    return ApiResponse.ok(data=format_order_dto(order).model_dump())


@router.get("/stats")
def shipper_stats(db: Session = Depends(get_db), user: User = Depends(require_shipper)):
    q = db.query(Order)
    if user.role in ADMIN_ROLES:
        q = q.filter(
            (Order.shipper_id.isnot(None))
            | (Order.order_status.in_(["SHIPPED", "DELIVERED", "RETURN_REQUESTED", "RETURNED"]))
        )
    elif user.role == ROLE_MANAGER:
        if not user.store_id:
            raise AppException(
                code="ERR_AUTH_003",
                message="Tài khoản Manager chưa được gán chi nhánh quản lý",
                status_code=403,
            )
        q = q.filter(
            Order.store_id == user.store_id,
            (Order.shipper_id.isnot(None))
            | (Order.order_status.in_(["SHIPPED", "DELIVERED", "RETURN_REQUESTED", "RETURNED"])),
        )
    else:
        q = q.filter(Order.shipper_id == user.id)
        if user.store_id:
            q = q.filter(Order.store_id == user.store_id)
    rows = q.all()
    total = len(rows)
    waiting_pickup = sum(1 for o in rows if o.order_status in {"PENDING", "PROCESSING"})
    delivering = sum(1 for o in rows if o.order_status == "SHIPPED")
    delivered = sum(1 for o in rows if o.order_status == "DELIVERED")
    returned = sum(1 for o in rows if o.order_status in {"RETURN_REQUESTED", "RETURNED", "CANCELLED"})
    cod_collected = sum(
        int(o.final_amount or 0)
        for o in rows
        if o.order_status == "DELIVERED" and (o.payment_method or "").upper() == "COD"
    )
    success_rate = round((delivered / total) * 100, 1) if total > 0 else 0.0
    return ApiResponse.ok(
        data={
            "total_assigned": total,
            "waiting_pickup": waiting_pickup,
            "delivering": delivering,
            "delivered": delivered,
            "returned": returned,
            "success_rate": success_rate,
            "cod_collected": cod_collected,
        }
    )
