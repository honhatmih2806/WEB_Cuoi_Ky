import random
from typing import Optional
from fastapi import APIRouter, Depends, BackgroundTasks
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload
from core.database import get_db
from core.envelope import ApiResponse
from core.exceptions import AppException
from core.security import ADMIN_ROLES, get_password_hash, require_admin
from models.entities import Store, Order, ImportBatch, ImportItem, RestockRequest, StoreInventory, User, Product
from services.import_service import run_import

router = APIRouter(prefix="/admin", tags=["Admin Chain"])


class StoreInput(BaseModel):
    code: str = Field(..., min_length=2)
    name: str = Field(..., min_length=2)
    address: str = ""
    phone: Optional[str] = None
    is_active: bool = True
    manager_id: Optional[str] = None


class StoreUpdateInput(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2)
    address: Optional[str] = None
    phone: Optional[str] = None
    is_active: Optional[bool] = None


class AssignStoreManagerInput(BaseModel):
    manager_id: Optional[str] = None
    auto_promote: bool = True


class AdminCreateUserInput(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    full_name: str = Field(..., min_length=2, max_length=150)
    phone: Optional[str] = Field(default=None, max_length=30)
    role: str = Field(default="MANAGER", pattern="^(USER|MANAGER|ADMIN)$")
    store_id: Optional[str] = None


class AdminUpdateUserRoleInput(BaseModel):
    role: Optional[str] = Field(default=None, pattern="^(USER|MANAGER|ADMIN)$")
    store_id: Optional[str] = None
    clear_store: bool = False
    is_active: Optional[bool] = None


class RestockDecision(BaseModel):
    status: str


def _serialize_user(u: User) -> dict:
    return {
        "id": u.id,
        "username": u.username,
        "email": u.email,
        "full_name": u.full_name,
        "phone": u.phone,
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
    if role and role.upper() in {"USER", "MANAGER", "ADMIN", "SUPERADMIN"}:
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
    role_rank = {"SUPERADMIN": 0, "ADMIN": 1, "MANAGER": 2, "USER": 3}
    users.sort(key=lambda u: role_rank.get(u.role, 9))
    return ApiResponse.ok(data=[_serialize_user(u) for u in users], meta={"total": len(users)})


@router.post("/users", status_code=201)
def create_user(
    payload: AdminCreateUserInput,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    email = payload.email.strip().lower()
    if db.query(User).filter(func.lower(User.email) == email).first():
        raise AppException(code="ERR_AUTH_004", message="Email này đã tồn tại trong hệ thống", status_code=409)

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
        phone=payload.phone.strip() if payload.phone else None,
        role=target_role,
        store_id=None,
        is_verified=True,
        is_active=True,
    )
    db.add(user)
    db.flush()

    displaced = None
    if target_role == "MANAGER" and payload.store_id:
        displaced = _assign_manager_to_store(db, user, payload.store_id)

    db.commit()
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

    next_role = payload.role.upper() if payload.role else target.role
    target.role = next_role

    displaced = None
    if next_role == "MANAGER":
        if payload.clear_store:
            target.store_id = None
        elif payload.store_id is not None:
            displaced = _assign_manager_to_store(db, target, payload.store_id or None)
    else:
        # USER / ADMIN does not hold a branch manager slot
        target.store_id = None

    db.commit()
    target = db.query(User).options(joinedload(User.store)).filter(User.id == target.id).first()
    res = _serialize_user(target)
    if displaced:
        res["note"] = f"Đã chuyển quyền quản lý chi nhánh từ {displaced} sang {target.email}"
    return ApiResponse.ok(data=res)


@router.get("/stores")
def stores(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    rows = db.query(Store).options(joinedload(Store.users)).order_by(Store.name.asc()).all()
    data = []
    for s in rows:
        orders = db.query(Order).filter(Order.store_id == s.id, Order.order_status != "CANCELLED").all()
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
            "total_revenue": sum(o.final_amount for o in orders),
        })
    return ApiResponse.ok(data=data)


@router.post("/stores", status_code=201)
def create_store(payload: StoreInput, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    code = payload.code.strip().upper()
    if db.query(Store).filter(Store.code == code).first():
        raise AppException(code="ERR_STORE_DUP", message=f"Mã chi nhánh '{code}' đã tồn tại", status_code=409)
    row = Store(
        code=code,
        name=payload.name.strip(),
        address=payload.address.strip(),
        phone=payload.phone.strip() if payload.phone else None,
        is_active=payload.is_active,
    )
    db.add(row)
    db.flush()

    if payload.manager_id:
        mgr = db.query(User).filter(User.id == payload.manager_id).first()
        if mgr and mgr.role not in ADMIN_ROLES:
            mgr.role = "MANAGER"
            _assign_manager_to_store(db, mgr, row.id)

    db.commit()
    db.refresh(row)
    return ApiResponse.ok(data={"id": row.id, "code": row.code, "name": row.name})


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

    promoted = False
    if target.role == "USER":
        if not payload.auto_promote:
            raise AppException(code="ERR_AUTH_012", message="Tài khoản này chưa có quyền MANAGER", status_code=400)
        target.role = "MANAGER"
        promoted = True

    displaced = _assign_manager_to_store(db, target, store.id)
    db.commit()

    msg = f"Đã gán {target.full_name} ({target.email}) quản lý {store.name}"
    if promoted:
        msg += " (đã tự động nâng quyền USER → MANAGER)"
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
def auto_import(background_tasks: BackgroundTasks, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    background_tasks.add_task(run_import)
    return ApiResponse.ok(data={"status": "QUEUED", "message": "Đã xếp hàng tiến trình nhập tự động"})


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
                "requested_qty": r.requested_qty,
                "status": r.status,
                "note": r.note,
                "created_at": r.created_at.isoformat(),
            }
            for r, st_code, st_name, p_sku, p_title, p_stock in rows
        ]
    )


@router.patch("/restock-requests/{request_id}")
def decide_restock(request_id: str, payload: RestockDecision, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    row = db.query(RestockRequest).filter(RestockRequest.id == request_id).first()
    if not row or payload.status not in {"APPROVED", "REJECTED"}:
        return ApiResponse.ok(data={"updated": False})
    row.status = payload.status
    if payload.status == "APPROVED":
        inv = db.query(StoreInventory).filter(StoreInventory.store_id == row.store_id, StoreInventory.product_id == row.product_id).first()
        if inv:
            inv.stock += row.requested_qty
    db.commit()
    return ApiResponse.ok(data={"updated": True, "status": row.status})
