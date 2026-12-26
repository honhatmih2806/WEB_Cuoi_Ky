from fastapi import APIRouter, Depends, status
from datetime import datetime, timedelta
import random
from sqlalchemy import func, or_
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
from models.entities import User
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
from services.email_service import send_otp, send_password_reset_otp

router = APIRouter(prefix="/auth", tags=["Authentication"])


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


def _token_for(user: User) -> TokenResponse:
    token = create_access_token({"sub": str(user.id), "role": user.role, "email": user.email})
    return TokenResponse(
        access_token=token,
        user_id=str(user.id),
        email=user.email,
        role=user.role,
        full_name=user.full_name,
        store_id=user.store_id,
    )


@router.post("/register", response_model=ApiResponse[TokenResponse], status_code=status.HTTP_201_CREATED)
def register(req: RegisterRequest, db: Session = Depends(get_db)):
    email = req.email.strip().lower()
    existing = db.query(User).filter(User.email == email).first()
    if existing and existing.is_verified:
        raise AppException(code="ERR_AUTH_004", message="Email đã được đăng ký", status_code=409)

    otp = f"{random.randint(0, 999999):06d}"
    expires = datetime.utcnow() + timedelta(minutes=10)

    if existing and not existing.is_verified:
        existing.hashed_password = get_password_hash(req.password)
        existing.full_name = req.full_name.strip()
        existing.phone = req.phone
        existing.otp_code = otp
        existing.otp_expires_at = expires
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
            phone=req.phone,
            role=ROLE_USER,
            otp_code=otp,
            otp_expires_at=expires,
            is_verified=False,
        )
        db.add(user)

    db.commit()
    db.refresh(user)
    sent = send_otp(user.email, otp)
    return ApiResponse.ok(
        TokenResponse(
            access_token="",
            user_id=str(user.id),
            email=user.email,
            role=user.role,
            full_name=user.full_name,
            requires_verification=True,
            email_sent=sent,
            dev_otp=None if sent else otp,
        )
    )


@router.post("/resend-otp")
def resend_otp(req: ResendOtpRequest, db: Session = Depends(get_db)):
    email = req.email.strip().lower()
    user = db.query(User).filter(User.email == email).first()
    if not user:
        raise AppException(code="ERR_AUTH_007", message="Không tìm thấy tài khoản với email này", status_code=404)
    if user.is_verified:
        raise AppException(code="ERR_AUTH_008", message="Tài khoản này đã xác thực email rồi, bạn có thể đăng nhập ngay", status_code=400)

    otp = f"{random.randint(0, 999999):06d}"
    user.otp_code = otp
    user.otp_expires_at = datetime.utcnow() + timedelta(minutes=10)
    db.commit()

    sent = send_otp(user.email, otp)
    return ApiResponse.ok(
        data={
            "email": user.email,
            "email_sent": sent,
            "dev_otp": None if sent else otp,
            "message": "Đã gửi lại mã OTP tới email của bạn" if sent else "SMTP chưa cấu hình; đã tạo mã OTP mới ở chế độ test",
        }
    )


@router.post("/verify-otp", response_model=ApiResponse[TokenResponse])
def verify_otp(req: VerifyOtpRequest, db: Session = Depends(get_db)):
    email = req.email.strip().lower()
    user = db.query(User).filter(User.email == email).first()
    if not user or user.otp_code != req.otp_code.strip() or not user.otp_expires_at or user.otp_expires_at < datetime.utcnow():
        raise AppException(code="ERR_AUTH_006", message="Mã OTP không hợp lệ hoặc đã hết hạn", status_code=400)
    user.is_verified = True
    user.otp_code = None
    user.otp_expires_at = None
    db.commit()
    db.refresh(user)
    return ApiResponse.ok(_token_for(user))


@router.post("/login", response_model=ApiResponse[TokenResponse])
def login(req: LoginRequest, db: Session = Depends(get_db)):
    email = req.email.strip().lower()
    user = db.query(User).filter(User.email == email).first()
    if not user or not verify_password(req.password, user.hashed_password):
        raise AppException(code="ERR_AUTH_002", message="Email hoặc mật khẩu không chính xác", status_code=401)
    if not user.is_active:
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
        raise AppException(code="ERR_AUTH_005", message="Tài khoản đã bị vô hiệu hóa", status_code=403)

    otp = f"{random.randint(0, 999999):06d}"
    user.otp_code = otp
    user.otp_expires_at = datetime.utcnow() + timedelta(minutes=10)
    db.commit()

    sent = send_password_reset_otp(user.email, otp)
    masked = _mask_email(user.email)
    return ApiResponse.ok(
        data={
            "masked_email": masked,
            "email_sent": sent,
            "dev_otp": None if sent else otp,
            "message": (
                f"Mã OTP đặt lại mật khẩu đã được gửi tới {masked}. Vui lòng kiểm tra hộp thư (kể cả mục Spam)."
                if sent
                else f"SMTP chưa cấu hình; mã OTP test cho {masked} đã được tạo."
            ),
        }
    )


@router.post("/reset-password")
def reset_password(req: ResetPasswordRequest, db: Session = Depends(get_db)):
    user = _find_user_by_identifier(db, req.identifier)
    if not user or user.otp_code != req.otp_code.strip() or not user.otp_expires_at or user.otp_expires_at < datetime.utcnow():
        raise AppException(code="ERR_AUTH_006", message="Mã OTP không hợp lệ hoặc đã hết hạn", status_code=400)
    if not user.is_active:
        raise AppException(code="ERR_AUTH_005", message="Tài khoản đã bị vô hiệu hóa", status_code=403)

    user.hashed_password = get_password_hash(req.new_password)
    user.is_verified = True
    user.otp_code = None
    user.otp_expires_at = None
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
            "role": user.role,
            "store_id": user.store_id,
            "is_verified": user.is_verified,
            "created_at": user.created_at.strftime("%d/%m/%Y %H:%M") if user.created_at else None,
        }
    )


@router.patch("/profile")
def update_profile(req: UpdateProfileRequest, db: Session = Depends(get_db), user: User = Depends(current_user)):
    user.full_name = req.full_name.strip()
    user.phone = req.phone.strip() if req.phone else None
    db.commit()
    db.refresh(user)
    return ApiResponse.ok(
        data={
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "full_name": user.full_name,
            "phone": user.phone,
            "role": user.role,
            "store_id": user.store_id,
            "is_verified": user.is_verified,
            "created_at": user.created_at.strftime("%d/%m/%Y %H:%M") if user.created_at else None,
        }
    )


@router.post("/change-password")
def change_password(req: ChangePasswordRequest, db: Session = Depends(get_db), user: User = Depends(current_user)):
    if not verify_password(req.current_password, user.hashed_password):
        raise AppException(code="ERR_AUTH_002", message="Mật khẩu hiện tại không chính xác", status_code=400)
    if req.current_password == req.new_password:
        raise AppException(code="ERR_AUTH_009", message="Mật khẩu mới phải khác mật khẩu hiện tại", status_code=400)
    user.hashed_password = get_password_hash(req.new_password)
    db.commit()
    return ApiResponse.ok(data={"message": "Đổi mật khẩu thành công"})
