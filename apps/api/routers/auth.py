from fastapi import APIRouter, Depends, Header, status
from datetime import datetime, timedelta
import random
from sqlalchemy.orm import Session
from core.database import get_db
from core.envelope import ApiResponse
from core.exceptions import AppException
from core.security import ROLE_USER, create_access_token, decode_access_token, get_password_hash, verify_password
from models.entities import User
from schemas.dtos import LoginRequest, RegisterRequest, TokenResponse, VerifyOtpRequest
from services.email_service import send_otp, smtp_configured

router = APIRouter(prefix="/auth", tags=["Authentication"])

def _token_for(user: User) -> TokenResponse:
    token = create_access_token({"sub": str(user.id), "role": user.role, "email": user.email})
    return TokenResponse(access_token=token, user_id=str(user.id), email=user.email, role=user.role, full_name=user.full_name, store_id=user.store_id)

@router.post("/register", response_model=ApiResponse[TokenResponse], status_code=status.HTTP_201_CREATED)
def register(req: RegisterRequest, db: Session = Depends(get_db)):
    email = req.email.lower()
    if db.query(User).filter(User.email == email).first():
        raise AppException(code="ERR_AUTH_004", message="Email đã được đăng ký", status_code=409)
    otp = f"{random.randint(0, 999999):06d}"
    user = User(email=email, username=email.split("@")[0], hashed_password=get_password_hash(req.password), full_name=req.full_name.strip(), phone=req.phone, role=ROLE_USER, otp_code=otp, otp_expires_at=datetime.utcnow() + timedelta(minutes=10), is_verified=False)
    db.add(user); db.commit(); db.refresh(user)
    send_otp(user.email, otp)
    return ApiResponse.ok(TokenResponse(access_token="", user_id=str(user.id), email=user.email, role=user.role, full_name=user.full_name, requires_verification=True, dev_otp=None if smtp_configured() else otp))

@router.post("/verify-otp", response_model=ApiResponse[TokenResponse])
def verify_otp(req: VerifyOtpRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == req.email.lower()).first()
    if not user or user.otp_code != req.otp_code or not user.otp_expires_at or user.otp_expires_at < datetime.utcnow():
        raise AppException(code="ERR_AUTH_006", message="Mã OTP không hợp lệ hoặc đã hết hạn", status_code=400)
    user.is_verified = True; user.otp_code = None; user.otp_expires_at = None
    db.commit(); db.refresh(user)
    return ApiResponse.ok(_token_for(user))

@router.post("/login", response_model=ApiResponse[TokenResponse])
def login(req: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == req.email.lower()).first()
    if not user or not verify_password(req.password, user.hashed_password):
        raise AppException(code="ERR_AUTH_002", message="Email hoặc mật khẩu không chính xác", status_code=401)
    if not user.is_active:
        raise AppException(code="ERR_AUTH_005", message="Tài khoản đã bị vô hiệu hóa", status_code=403)
    return ApiResponse.ok(_token_for(user))

@router.get("/me")
def me(authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
    if not authorization or not authorization.startswith("Bearer "):
        raise AppException(code="ERR_AUTH_001", message="Vui lòng đăng nhập", status_code=401)
    payload = decode_access_token(authorization[7:].strip())
    user = db.query(User).filter(User.id == payload.get("sub")).first()
    if not user or not user.is_active:
        raise AppException(code="ERR_AUTH_005", message="Tài khoản không còn hoạt động", status_code=403)
    return ApiResponse.ok(data={"id": user.id, "email": user.email, "full_name": user.full_name, "role": user.role})
