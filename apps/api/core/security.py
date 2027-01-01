from datetime import datetime, timedelta
from jose import jwt, JWTError
from passlib.context import CryptContext
from fastapi import Depends, Header
from sqlalchemy.orm import Session
from core.config import settings
from core.exceptions import AppException
from core.database import get_db
from models.entities import User

ROLE_USER = "USER"
ROLE_ADMIN = "ADMIN"
ROLE_SUPERADMIN = "SUPERADMIN"
ROLE_MANAGER = "MANAGER"
ROLE_SHIPPER = "SHIPPER"
ADMIN_ROLES = {ROLE_ADMIN, ROLE_SUPERADMIN}
pwd_context = CryptContext(schemes=["pbkdf2_sha256"], deprecated="auto")

def verify_password(plain_password: str, hashed_password: str) -> bool: return pwd_context.verify(plain_password, hashed_password)
def get_password_hash(password: str) -> str: return pwd_context.hash(password)
def create_access_token(data: dict, expires_delta: timedelta | None = None) -> str:
    payload = data.copy(); payload["exp"] = datetime.utcnow() + (expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES))
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)
def decode_access_token(token: str) -> dict:
    try: return jwt.decode(token, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])
    except JWTError: raise AppException(code="ERR_AUTH_001", message="Token không hợp lệ hoặc đã hết hạn", status_code=401)
def current_user(authorization: str | None = Header(default=None), db: Session = Depends(get_db)) -> User:
    if not authorization or not authorization.startswith("Bearer "):
        raise AppException(code="ERR_AUTH_001", message="Vui lòng đăng nhập", status_code=401)
    payload = decode_access_token(authorization[7:].strip())
    user = db.query(User).filter(User.id == payload.get("sub")).first()
    if not user or not user.is_active:
        raise AppException(code="ERR_AUTH_005", message="Tài khoản không còn hoạt động", status_code=403)
    token_ver = int(payload.get("tv", 1) or 1)
    current_ver = int(getattr(user, "token_version", 1) or 1)
    if token_ver != current_ver:
        raise AppException(
            code="ERR_AUTH_REVOKED",
            message="Phiên đăng nhập đã hết hiệu lực do mật khẩu vừa được thay đổi. Vui lòng đăng nhập lại.",
            status_code=401,
        )
    return user
def require_user(user: User = Depends(current_user)) -> User:
    if user.role not in {ROLE_USER, ROLE_MANAGER, ROLE_SHIPPER, *ADMIN_ROLES}: raise AppException(code="ERR_AUTH_003", message="Không có quyền truy cập", status_code=403)
    return user
def require_shipper(user: User = Depends(current_user)) -> User:
    if user.role not in {ROLE_SHIPPER, ROLE_MANAGER, *ADMIN_ROLES}: raise AppException(code="ERR_AUTH_003", message="Chỉ Shipper, Manager hoặc Admin được phép", status_code=403)
    return user
def require_manager(user: User = Depends(current_user)) -> User:
    if user.role not in {ROLE_MANAGER, *ADMIN_ROLES}: raise AppException(code="ERR_AUTH_003", message="Chỉ Manager hoặc Admin được phép", status_code=403)
    return user
def require_admin(user: User = Depends(current_user)) -> User:
    if user.role not in ADMIN_ROLES: raise AppException(code="ERR_AUTH_003", message="Chỉ Admin được phép", status_code=403)
    return user
