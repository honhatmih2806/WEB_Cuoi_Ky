import logging
import os
from pathlib import Path
from pydantic_settings import BaseSettings

_DEFAULT_DEV_JWT_SECRET = "utetechstore-super-secret-key-2026"

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
REPO_ROOT = PROJECT_ROOT.parent

# Locate database file reliably across different working directories
if (REPO_ROOT / "titan_silicon.db").exists():
    _DB_FILE = (REPO_ROOT / "titan_silicon.db").as_posix()
elif (PROJECT_ROOT / "titan_silicon.db").exists():
    _DB_FILE = (PROJECT_ROOT / "titan_silicon.db").as_posix()
else:
    _DB_FILE = (REPO_ROOT / "titan_silicon.db").as_posix()

class Settings(BaseSettings):
    PROJECT_NAME: str = "UteTechStore — Siêu Thị Điện Tử & Công Nghệ Cao Cấp"
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api/v1"
    
    # Database: Local SQLite default (override DATABASE_URL in .env for MySQL/PostgreSQL)
    DATABASE_URL: str = os.getenv(
        "DATABASE_URL", 
        f"sqlite:///{_DB_FILE}"
    )
    REDIS_URL: str = os.getenv("REDIS_URL", "redis://localhost:6379/0")
    
    # Security
    JWT_SECRET: str = os.getenv("JWT_SECRET", "utetechstore-super-secret-key-2026")
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440
    SMTP_HOST: str = os.getenv("SMTP_HOST", "")
    SMTP_PORT: int = int(os.getenv("SMTP_PORT", "587"))
    SMTP_USER: str = os.getenv("SMTP_USER", "")
    SMTP_PASSWORD: str = os.getenv("SMTP_PASSWORD", "")
    SMTP_FROM: str = os.getenv("SMTP_FROM", "")
    SMTP_TLS: bool = os.getenv("SMTP_TLS", "true").lower() == "true"

    class Config:
        env_file = str(REPO_ROOT / ".env")
        extra = "allow"

settings = Settings()
if settings.JWT_SECRET == _DEFAULT_DEV_JWT_SECRET:
    logging.getLogger("utetech.security").warning(
        "[SECURITY WARNING] JWT_SECRET đang dùng giá trị mặc định cho môi trường dev. Hãy đặt JWT_SECRET mạnh trong .env trước khi triển khai online!"
    )
