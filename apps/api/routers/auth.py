import os
import secrets
import uuid
from fastapi import APIRouter, Depends, File, UploadFile, status
from datetime import datetime, timedelta
import random
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from core.database import get_db
from core.envelope import ApiResponse
from core.exceptions import AppException
from core.security import (
    ROLE_USER,
    create_access_token,
    current_user,
    get_password_hash,
    verify_password,
)
from models.entities import ShipperApplication, Store, User
from schemas.dtos import (
    ChangePasswordRequest,
    ForgotPasswordRequest,
    LoginRequest,
    RegisterRequest,
    ResendOtpRequest,
    ResetPasswordRequest,
    TokenResponse,
    UpdateProfileRequest,
    VerifyOtpRequest,
)
from services.email_service import send_otp, send_password_reset_otp, smtp_configured

router = APIRouter(prefix="/auth", tags=["Authentication"])


OTP_MAX_ATTEMPTS = 5
OTP_RESEND_COOLDOWN_SECONDS = 60


def _generate_otp() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def _enforce_otp_cooldown(user: User) -> None:
    if user.otp_sent_at:
        elapsed = (datetime.utcnow() - user.otp_sent_at).total_seconds()
        if elapsed < OTP_RESEND_COOLDOWN_SECONDS:
            wait_sec = max(1, int(OTP_RESEND_COOLDOWN_SECONDS - elapsed))
            raise AppException(
                code="ERR_OTP_COOLDOWN",
                message=f"Vui lòng đợi {wait_sec} giây trước khi yêu cầu gửi lại mã OTP mới.",
                status_code=429,
            )


def _record_failed_otp_attempt(db: Session, user: User) -> None:
    attempts = int(user.otp_attempts or 0) + 1
    if attempts >= OTP_MAX_ATTEMPTS:
        user.otp_code = None
        user.otp_purpose = None
        user.otp_expires_at = None
        user.otp_attempts = 0
        db.commit()
        raise AppException(
            code="ERR_OTP_LOCKED",
            message="Bạn đã nhập sai mã OTP quá 5 lần. Mã OTP hiện tại đã bị hủy — vui lòng yêu cầu gửi lại mã mới.",
            status_code=429,
        )
    user.otp_attempts = attempts
    db.commit()
    remaining = OTP_MAX_ATTEMPTS - attempts
    raise AppException(
        code="ERR_AUTH_006",
        message=f"Mã OTP không chính xác (còn {remaining} lần thử trước khi mã bị hủy).",
        status_code=400,
    )


def _resolve_dev_otp(sent: bool, otp: str) -> str | None:
    """
    Never leak OTPs on transient SMTP failures.
    Only expose dev_otp when SMTP is unconfigured AND ALLOW_DEV_OTP=true is explicitly enabled.
    """
    if sent:
        return None
    if smtp_configured():
        raise AppException(
            code="ERR_EMAIL_SEND_FAILED",
            message="Hệ thống gửi email OTP đang gặp sự cố tạm thời. Vui lòng thử lại sau ít phút.",
            status_code=503,
        )
    if os.getenv("ALLOW_DEV_OTP", "false").strip().lower() == "true":
        return otp
    return None


def _find_user_by_identifier(db: Session, identifier: str) -> User | None:
    ident = identifier.strip().lower()
    if not ident:
        return None
    return (
        db.query(User)
        .filter(or_(func.lower(User.email) == ident, func.lower(User.username) == ident))
        .first()
    )


def _mask_email(email: str) -> str:
    local, _, domain = email.partition("@")
    if len(local) <= 2:
        masked_local = local[:1] + "***"
    else:
        masked_local = f"{local[:2]}***{local[-2:]}"
    return f"{masked_local}@{domain}" if domain else masked_local


_LOGIN_FAIL_TRACKER: dict[str, list[float]] = {}
_LOGIN_LOCK_UNTIL: dict[str, float] = {}
LOGIN_MAX_FAILS = 5
LOGIN_WINDOW_SECONDS = 900  # 15 minutes
LOGIN_LOCK_SECONDS = 300    # 5 minutes


def _check_login_rate_limit(email: str) -> None:
    import time
    now = time.time()
    locked_until = _LOGIN_LOCK_UNTIL.get(email, 0.0)
    if locked_until > now:
        wait_min = max(1, int((locked_until - now + 59) // 60))
        raise AppException(
            code="ERR_AUTH_LOCKED",
            message=f"Bạn đã nhập sai mật khẩu quá nhiều lần. Vui lòng thử lại sau khoảng {wait_min} phút.",
            status_code=429,
        )


def _record_login_failure(email: str) -> None:
    import time
    now = time.time()
    recent = [ts for ts in _LOGIN_FAIL_TRACKER.get(email, []) if now - ts < LOGIN_WINDOW_SECONDS]
    recent.append(now)
    _LOGIN_FAIL_TRACKER[email] = recent
    if len(recent) >= LOGIN_MAX_FAILS:
        _LOGIN_LOCK_UNTIL[email] = now + LOGIN_LOCK_SECONDS
        _LOGIN_FAIL_TRACKER.pop(email, None)


def _clear_login_failures(email: str) -> None:
    _LOGIN_FAIL_TRACKER.pop(email, None)
    _LOGIN_LOCK_UNTIL.pop(email, None)


def _token_for(user: User) -> TokenResponse:
    token = create_access_token({
        "sub": str(user.id),
        "role": user.role,
        "email": user.email,
        "tv": int(getattr(user, "token_version", 1) or 1),
    })
    return TokenResponse(
        access_token=token,
        user_id=str(user.id),
        email=user.email,
        role=user.role,
        full_name=user.full_name,
        store_id=user.store_id,
        avatar_url=user.avatar_url,
    )


@router.post("/register", response_model=ApiResponse[TokenResponse], status_code=status.HTTP_201_CREATED)
def register(req: RegisterRequest, db: Session = Depends(get_db)):
    email = req.email.strip().lower()
    phone = req.phone.strip()

    existing = db.query(User).filter(func.lower(User.email) == email).first()
    if existing and existing.is_verified:
        raise AppException(
            code="ERR_AUTH_004",
            message="Email này đã được đăng ký cho một tài khoản khác. Mỗi email chỉ được tạo 1 tài khoản.",
            status_code=409,
        )

    # If existing unverified account belongs to a Shipper application, check its state carefully
    if existing and not existing.is_verified and existing.role == ROLE_SHIPPER:
        from models.entities import ShipperApplication
        app_row = db.query(ShipperApplication).filter(ShipperApplication.user_id == existing.id).first()
        if app_row and app_row.status == "PENDING":
            raise AppException(
                code="ERR_AUTH_004",
                message="Email này đang có hồ sơ ứng tuyển Shipper chờ duyệt. Vui lòng chờ kết quả hoặc dùng email khác.",
                status_code=409,
            )
    elif existing and not existing.is_verified and not existing.is_active:
        raise AppException(
            code="ERR_AUTH_005",
            message="Tài khoản với email này đang bị khóa. Vui lòng liên hệ quản trị viên.",
            status_code=403,
        )

    existing_phone = db.query(User).filter(User.phone == phone).first()
    if existing_phone and (not existing or existing_phone.id != existing.id):
        msg = (
            "Số điện thoại này đã được đăng ký cho một tài khoản khác. Mỗi số điện thoại chỉ được tạo 1 tài khoản."
            if existing_phone.is_verified
            else "Số điện thoại này đã được sử dụng cho một tài khoản đang chờ xác thực OTP. Vui lòng dùng số khác."
        )
        raise AppException(code="ERR_AUTH_PHONE_EXISTS", message=msg, status_code=409)

    now_utc = datetime.utcnow()
    if existing and not existing.is_verified:
        # Enforce OTP resend cooldown to prevent infinite OTP spam & attempt reset
        _enforce_otp_cooldown(existing)

    otp = _generate_otp()
    expires = now_utc + timedelta(minutes=10)

    if existing and not existing.is_verified:
        if existing.role == ROLE_SHIPPER:
            # Rejected shipper applicant reclaiming their email to register as a normal customer
            existing.role = ROLE_USER
            existing.store_id = None
            existing.is_active = True
        existing.hashed_password = get_password_hash(req.password)
        existing.full_name = req.full_name.strip()
        existing.phone = phone
        existing.otp_code = otp
        existing.otp_purpose = "REGISTER"
        existing.otp_expires_at = expires
        existing.otp_attempts = 0
        existing.otp_sent_at = now_utc
        user = existing
    else:
        base_username = email.split("@")[0]
        username = base_username
        if db.query(User).filter(User.username == username).first():
            username = f"{base_username}_{random.randint(1000, 9999)}"
        user = User(
            email=email,
            username=username,
            hashed_password=get_password_hash(req.password),
            full_name=req.full_name.strip(),
            phone=phone,
            role=ROLE_USER,
            otp_code=otp,
            otp_purpose="REGISTER",
            otp_expires_at=expires,
            otp_attempts=0,
            otp_sent_at=now_utc,
            is_verified=False,
        )
        db.add(user)

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise AppException(
            code="ERR_AUTH_DUPLICATE",
            message="Email hoặc số điện thoại này đã tồn tại trong hệ thống. Mỗi email và số điện thoại chỉ được tạo 1 tài khoản.",
            status_code=409,
        )
    db.refresh(user)
    sent = send_otp(user.email, otp)
    dev_otp = _resolve_dev_otp(sent, otp)
    return ApiResponse.ok(
        TokenResponse(
            access_token="",
            user_id=str(user.id),
            email=user.email,
            role=user.role,
            full_name=user.full_name,
            requires_verification=True,
            email_sent=sent,
            dev_otp=dev_otp,
        )
    )


@router.post("/resend-otp")
def resend_otp(req: ResendOtpRequest, db: Session = Depends(get_db)):
    email = req.email.strip().lower()
    user = db.query(User).filter(func.lower(User.email) == email).first()
    if not user:
        raise AppException(code="ERR_AUTH_007", message="Không tìm thấy tài khoản với email này", status_code=404)
    if user.is_verified:
        raise AppException(code="ERR_AUTH_008", message="Tài khoản này đã xác thực email rồi, bạn có thể đăng nhập ngay", status_code=400)
    _enforce_otp_cooldown(user)

    now_utc = datetime.utcnow()
    otp = _generate_otp()
    user.otp_code = otp
    user.otp_purpose = "REGISTER"
    user.otp_expires_at = now_utc + timedelta(minutes=10)
    user.otp_attempts = 0
    user.otp_sent_at = now_utc
    db.commit()

    sent = send_otp(user.email, otp)
    dev_otp = _resolve_dev_otp(sent, otp)
    return ApiResponse.ok(
        data={
            "email": user.email,
            "email_sent": sent,
            "dev_otp": dev_otp,
            "message": "Đã gửi lại mã OTP tới email của bạn" if sent else "SMTP chưa cấu hình; vui lòng xem mã OTP trên log máy chủ",
        }
    )


@router.post("/verify-otp", response_model=ApiResponse[TokenResponse])
def verify_otp(req: VerifyOtpRequest, db: Session = Depends(get_db)):
    email = req.email.strip().lower()
    user = db.query(User).filter(func.lower(User.email) == email).first()
    if not user or not user.is_active:
        raise AppException(code="ERR_AUTH_006", message="Mã OTP không hợp lệ hoặc đã hết hạn", status_code=400)
    if user.is_verified:
        raise AppException(
            code="ERR_AUTH_008",
            message="Tài khoản này đã xác thực email. Vui lòng đăng nhập bằng mật khẩu.",
            status_code=400,
        )
    if user.otp_purpose != "REGISTER" or not user.otp_code or not user.otp_expires_at or user.otp_expires_at < datetime.utcnow():
        raise AppException(code="ERR_AUTH_006", message="Mã OTP không hợp lệ hoặc đã hết hạn", status_code=400)
    if user.otp_code != req.otp_code.strip():
        _record_failed_otp_attempt(db, user)
    user.is_verified = True
    user.otp_code = None
    user.otp_purpose = None
    user.otp_expires_at = None
    user.otp_attempts = 0
    db.commit()
    db.refresh(user)
    return ApiResponse.ok(_token_for(user))


@router.post("/login", response_model=ApiResponse[TokenResponse])
def login(req: LoginRequest, db: Session = Depends(get_db)):
    email = req.email.strip().lower()
    _check_login_rate_limit(email)
    user = db.query(User).filter(func.lower(User.email) == email).first()
    if not user or not verify_password(req.password, user.hashed_password):
        _record_login_failure(email)
        raise AppException(code="ERR_AUTH_002", message="Email hoặc mật khẩu không chính xác", status_code=401)
    _clear_login_failures(email)
    if not user.is_active:
        if user.role == "SHIPPER":
            app = db.query(ShipperApplication).filter(ShipperApplication.user_id == user.id).first()
            if app:
                st = db.query(Store).filter(Store.id == app.store_id).first() if app.store_id else None
                st_label = f"{st.name} ({st.code})" if st else "chi nhánh đã đăng ký"
                if app.status == "PENDING":
                    raise AppException(
                        code="ERR_SHIPPER_PENDING",
                        message=f"Hồ sơ ứng tuyển Shipper của bạn tại {st_label} đang chờ Admin hoặc Quản lý chi nhánh xét duyệt.",
                        status_code=403,
                    )
                if app.status == "REJECTED":
                    reason = (app.review_note or "").strip() or "Hồ sơ chưa đáp ứng tiêu chí tuyển dụng."
                    raise AppException(
                        code="ERR_SHIPPER_REJECTED",
                        message=f"Hồ sơ ứng tuyển Shipper tại {st_label} đã bị từ chối. Lý do: {reason}",
                        status_code=403,
                    )
        raise AppException(code="ERR_AUTH_005", message="Tài khoản đã bị vô hiệu hóa", status_code=403)
    if not user.is_verified:
        raise AppException(
            code="ERR_AUTH_UNVERIFIED",
            message="Tài khoản chưa xác thực Email OTP. Vui lòng nhập mã OTP hoặc bấm Gửi lại mã.",
            status_code=403,
        )
    return ApiResponse.ok(_token_for(user))


@router.post("/forgot-password")
def forgot_password(req: ForgotPasswordRequest, db: Session = Depends(get_db)):
    user = _find_user_by_identifier(db, req.identifier)
    if not user:
        raise AppException(
            code="ERR_AUTH_007",
            message="Không tìm thấy tài khoản với tên đăng nhập hoặc email này",
            status_code=404,
        )
    if not user.is_active:
        # Never leak internal Shipper application status/store/review_note on unauthenticated forgot-password
        raise AppException(
            code="ERR_AUTH_005",
            message="Tài khoản hiện chưa được kích hoạt hoặc đang bị vô hiệu hóa. Vui lòng liên hệ quản trị viên.",
            status_code=403,
        )
    _enforce_otp_cooldown(user)

    now_utc = datetime.utcnow()
    otp = _generate_otp()
    user.otp_code = otp
    user.otp_purpose = "RESET_PASSWORD"
    user.otp_expires_at = now_utc + timedelta(minutes=10)
    user.otp_attempts = 0
    user.otp_sent_at = now_utc
    db.commit()

    sent = send_password_reset_otp(user.email, otp)
    dev_otp = _resolve_dev_otp(sent, otp)
    masked = _mask_email(user.email)
    return ApiResponse.ok(
        data={
            "masked_email": masked,
            "email_sent": sent,
            "dev_otp": dev_otp,
            "message": (
                f"Mã OTP đặt lại mật khẩu đã được gửi tới {masked}. Vui lòng kiểm tra hộp thư (kể cả mục Spam)."
                if sent
                else f"SMTP chưa cấu hình; mã OTP đặt lại mật khẩu cho {masked} đã được ghi trên log máy chủ."
            ),
        }
    )


@router.post("/reset-password")
def reset_password(req: ResetPasswordRequest, db: Session = Depends(get_db)):
    user = _find_user_by_identifier(db, req.identifier)
    if (
        not user
        or user.otp_purpose != "RESET_PASSWORD"
        or not user.otp_code
        or not user.otp_expires_at
        or user.otp_expires_at < datetime.utcnow()
    ):
        raise AppException(code="ERR_AUTH_006", message="Mã OTP không hợp lệ hoặc đã hết hạn", status_code=400)
    if user.otp_code != req.otp_code.strip():
        _record_failed_otp_attempt(db, user)
    if not user.is_active:
        if user.role == "SHIPPER":
            app = db.query(ShipperApplication).filter(ShipperApplication.user_id == user.id).first()
            if app:
                st = db.query(Store).filter(Store.id == app.store_id).first() if app.store_id else None
                st_label = f"{st.name} ({st.code})" if st else "chi nhánh đã đăng ký"
                if app.status == "PENDING":
                    raise AppException(
                        code="ERR_SHIPPER_PENDING",
                        message=f"Hồ sơ ứng tuyển Shipper của bạn tại {st_label} đang chờ Admin hoặc Quản lý chi nhánh xét duyệt.",
                        status_code=403,
                    )
                if app.status == "REJECTED":
                    reason = (app.review_note or "").strip() or "Hồ sơ chưa đáp ứng tiêu chí tuyển dụng."
                    raise AppException(
                        code="ERR_SHIPPER_REJECTED",
                        message=f"Hồ sơ ứng tuyển Shipper tại {st_label} đã bị từ chối. Lý do: {reason}",
                        status_code=403,
                    )
        raise AppException(code="ERR_AUTH_005", message="Tài khoản đã bị vô hiệu hóa", status_code=403)

    user.hashed_password = get_password_hash(req.new_password)
    user.token_version = int(getattr(user, "token_version", 1) or 1) + 1
    user.is_verified = True
    user.otp_code = None
    user.otp_purpose = None
    user.otp_expires_at = None
    user.otp_attempts = 0
    _clear_login_failures(user.email.strip().lower())
    db.commit()

    return ApiResponse.ok(
        data={
            "email": user.email,
            "message": "Đặt lại mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới.",
        }
    )


@router.get("/me")
def me(user: User = Depends(current_user)):
    return ApiResponse.ok(
        data={
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "full_name": user.full_name,
            "phone": user.phone,
            "avatar_url": user.avatar_url,
            "role": user.role,
            "store_id": user.store_id,
            "is_verified": user.is_verified,
            "created_at": user.created_at.strftime("%d/%m/%Y %H:%M") if user.created_at else None,
        }
    )


@router.patch("/profile")
def update_profile(req: UpdateProfileRequest, db: Session = Depends(get_db), user: User = Depends(current_user)):
    clean_phone = req.phone.strip() if req.phone else None
    if user.phone and not clean_phone:
        raise AppException(
            code="ERR_PHONE_REQUIRED",
            message="Không thể xóa trắng số điện thoại của tài khoản đã đăng ký SĐT. Vui lòng giữ nguyên hoặc cập nhật số hợp lệ mới.",
            status_code=400,
        )
    if clean_phone:
        dup_phone = db.query(User).filter(User.phone == clean_phone, User.id != user.id).first()
        if dup_phone:
            raise AppException(
                code="ERR_AUTH_PHONE_EXISTS",
                message="Số điện thoại này đã được đăng ký cho một tài khoản khác. Mỗi số điện thoại chỉ được gắn với 1 tài khoản.",
                status_code=409,
            )

    user.full_name = req.full_name.strip()
    user.phone = clean_phone
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise AppException(
            code="ERR_AUTH_PHONE_EXISTS",
            message="Số điện thoại này đã được sử dụng cho một tài khoản khác.",
            status_code=409,
        )
    db.refresh(user)
    return ApiResponse.ok(
        data={
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "full_name": user.full_name,
            "phone": user.phone,
            "avatar_url": user.avatar_url,
            "role": user.role,
            "store_id": user.store_id,
            "is_verified": user.is_verified,
            "created_at": user.created_at.strftime("%d/%m/%Y %H:%M") if user.created_at else None,
        }
    )


AVATAR_UPLOAD_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "uploads", "avatars")
MAX_AVATAR_BYTES = 5 * 1024 * 1024  # 5 MB


def _detect_image_ext(content: bytes) -> str | None:
    if content.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if content.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if content.startswith((b"GIF87a", b"GIF89a")):
        return ".gif"
    if len(content) >= 12 and content[:4] == b"RIFF" and content[8:12] == b"WEBP":
        return ".webp"
    return None


def _remove_old_avatar_file(avatar_url: str | None) -> None:
    if not avatar_url or not avatar_url.startswith("/uploads/avatars/"):
        return
    fname = os.path.basename(avatar_url)
    fpath = os.path.join(AVATAR_UPLOAD_DIR, fname)
    try:
        if os.path.isfile(fpath):
            os.remove(fpath)
    except OSError:
        pass


@router.post("/avatar")
async def upload_avatar(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    content = await file.read()
    if not content:
        raise AppException(code="ERR_AVATAR_EMPTY", message="Vui lòng chọn tệp ảnh hợp lệ", status_code=400)
    if len(content) > MAX_AVATAR_BYTES:
        raise AppException(code="ERR_AVATAR_SIZE", message="Ảnh đại diện tối đa 5MB. Vui lòng chọn ảnh nhẹ hơn.", status_code=400)

    ext = _detect_image_ext(content)
    if not ext:
        raise AppException(
            code="ERR_AVATAR_FORMAT",
            message="Chỉ hỗ trợ định dạng ảnh JPG, PNG, WEBP hoặc GIF",
            status_code=400,
        )

    os.makedirs(AVATAR_UPLOAD_DIR, exist_ok=True)
    old_url = user.avatar_url
    filename = f"{user.id}_{uuid.uuid4().hex[:10]}{ext}"
    target_path = os.path.join(AVATAR_UPLOAD_DIR, filename)
    with open(target_path, "wb") as out:
        out.write(content)

    user.avatar_url = f"/uploads/avatars/{filename}"
    db.commit()
    db.refresh(user)
    _remove_old_avatar_file(old_url)

    return ApiResponse.ok(
        data={
            "avatar_url": user.avatar_url,
            "message": "Đã cập nhật ảnh đại diện thành công!",
        }
    )


@router.delete("/avatar")
def delete_avatar(db: Session = Depends(get_db), user: User = Depends(current_user)):
    old_url = user.avatar_url
    user.avatar_url = None
    db.commit()
    _remove_old_avatar_file(old_url)
    return ApiResponse.ok(
        data={
            "avatar_url": None,
            "message": "Đã gỡ ảnh đại diện.",
        }
    )


@router.post("/change-password")
def change_password(req: ChangePasswordRequest, db: Session = Depends(get_db), user: User = Depends(current_user)):
    if not verify_password(req.current_password, user.hashed_password):
        raise AppException(code="ERR_AUTH_002", message="Mật khẩu hiện tại không chính xác", status_code=400)
    if req.current_password == req.new_password:
        raise AppException(code="ERR_AUTH_009", message="Mật khẩu mới phải khác mật khẩu hiện tại", status_code=400)
    user.hashed_password = get_password_hash(req.new_password)
    user.token_version = int(getattr(user, "token_version", 1) or 1) + 1
    db.commit()
    db.refresh(user)
    fresh = _token_for(user)
    return ApiResponse.ok(
        data={
            "message": "Đổi mật khẩu thành công. Các phiên đăng nhập cũ trên thiết bị khác đã được đăng xuất.",
            "access_token": fresh.access_token,
        }
    )
