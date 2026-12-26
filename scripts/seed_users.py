"""Create the three local accounts used by the role-based access model."""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "apps" / "api"))

from core.database import Base, SessionLocal, engine
from core.security import get_password_hash
from models.entities import User

ACCOUNTS = [
    ("SUPERADMIN_EMAIL", "superadmin@utetechstore.com", "SuperAdmin@2026", "SUPERADMIN", "System Superadmin"),
    ("ADMIN_EMAIL", "admin@utetechstore.com", "Admin@2026", "ADMIN", "Store Administrator"),
    ("USER_EMAIL", "user@utetechstore.com", "User@2026", "USER", "Demo Customer"),
]

Base.metadata.create_all(bind=engine)
db = SessionLocal()
try:
    for env_name, default_email, default_password, role, full_name in ACCOUNTS:
        email = os.getenv(env_name, default_email).lower()
        user = db.query(User).filter(User.email == email).first()
        if not user:
            user = User(email=email, full_name=full_name, role=role, is_active=True, hashed_password=get_password_hash(os.getenv(env_name + "_PASSWORD", default_password)))
            db.add(user)
        else:
            user.role = role
            user.is_active = True
    db.commit()
    print("Seeded role accounts: SUPERADMIN, ADMIN, USER")
finally:
    db.close()
