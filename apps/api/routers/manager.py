from datetime import datetime
from typing import Optional
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy import case, func, or_
from sqlalchemy.orm import Session, joinedload
from core.database import get_db
from core.envelope import ApiResponse
from core.exceptions import AppException
from core.security import ADMIN_ROLES, require_manager
from models.entities import InventoryLog, Product, RestockRequest, Store, StoreInventory, User, Order
from services.inventory_log_service import record_inventory_log
from services.notification_service import notify_admins

router = APIRouter(prefix="/manager", tags=["Manager"])


def _resolve_target_store_id(db: Session, user: User, requested_store_id: Optional[str]) -> str:
    """Resolve the active branch for Manager APIs.
    - ADMIN / SUPERADMIN can manage any branch by passing ?store_id=<id>.
    - MANAGER is strictly isolated to their own assigned user.store_id (403 on mismatch).
    """
    if user.role in ADMIN_ROLES:
        target_id = (requested_store_id or "").strip() or user.store_id
        if not target_id:
            raise AppException(
                code="ERR_STORE_002",
                message="Admin vui lòng chọn cửa hàng/chi nhánh cần quản lý",
                status_code=400,
            )
        store = db.query(Store).filter(Store.id == target_id).first()
        if not store:
            raise AppException(code="ERR_STORE_001", message="Không tìm thấy chi nhánh/cửa hàng", status_code=404)
        return store.id

    if not user.store_id:
        raise AppException(code="ERR_STORE_002", message="Manager chưa được gán chi nhánh", status_code=400)
    if requested_store_id and requested_store_id.strip() != user.store_id:
        raise AppException(
            code="ERR_AUTH_003",
            message="Manager chỉ được phép thao tác trên chi nhánh được phân công",
            status_code=403,
        )
    return user.store_id

class InventoryUpdate(BaseModel):
    stock: Optional[int] = Field(None, ge=0)
    business_status: Optional[str] = None
class RestockInput(BaseModel):
    product_id: str
    requested_qty: int = Field(..., gt=0)
    note: Optional[str] = None
class ManagerOrderStatusUpdate(BaseModel):
    order_status: str = Field(..., pattern="^(PENDING|PROCESSING|SHIPPED|DELIVERED|CANCELLED|RETURN_REQUESTED|RETURNED)$")
    cancel_reason: Optional[str] = Field(default=None, max_length=300)

@router.get("/inventory")
def inventory(
    status: Optional[str] = None,
    query: Optional[str] = None,
    store_id: Optional[str] = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    user: User = Depends(require_manager),
):
    target_store_id = _resolve_target_store_id(db, user, store_id)
    store = db.query(Store).filter(Store.id == target_store_id).first()
    q = (
        db.query(
            StoreInventory.product_id,
            Product.sku,
            Product.title,
            StoreInventory.stock,
            StoreInventory.business_status,
            Product.price,
        )
        .join(Product, StoreInventory.product_id == Product.id)
        .filter(StoreInventory.store_id == target_store_id)
    )
    out_of_stock_count = (
        db.query(StoreInventory)
        .filter(StoreInventory.store_id == target_store_id, StoreInventory.stock <= 0)
        .count()
    )

    if status == "OUT_OF_STOCK":
        q = q.filter(StoreInventory.stock <= 0)
    elif status:
        q = q.filter(StoreInventory.business_status == status)
    term = (query or "").strip()
    if term:
        like = f"%{term}%"
        q = q.filter(or_(Product.title.ilike(like), Product.sku.ilike(like)))

    total = q.count()
    rows = q.order_by(Product.price.desc(), Product.sku.asc()).offset((page - 1) * page_size).limit(page_size).all()
    return ApiResponse.ok(
        data=[
            {
                "product_id": r.product_id,
                "sku": r.sku,
                "title": r.title,
                "stock": r.stock,
                "business_status": r.business_status,
                "price": r.price,
            }
            for r in rows
        ],
        meta={
            "total": total,
            "out_of_stock_count": out_of_stock_count,
            "page": page,
            "page_size": page_size,
            "store_id": store.id if store else target_store_id,
            "store_code": store.code if store else None,
            "store_name": store.name if store else None,
        },
    )

@router.patch("/inventory/{product_id}")
def update_inventory(
    product_id: str,
    payload: InventoryUpdate,
    store_id: Optional[str] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_manager),
):
    from services.preorder_reservation import get_reserved_qty_for_store_product

    target_store_id = _resolve_target_store_id(db, user, store_id)
    # Canonical lock order: Product -> StoreInventory (prevents deadlocks with admin/preorder flows)
    prod_obj = (
        db.query(Product)
        .filter(Product.id == product_id)
        .with_for_update()
        .first()
    )
    if not prod_obj:
        raise AppException(code="ERR_PROD_001", message="Không tìm thấy sản phẩm", status_code=404)

    inv = (
        db.query(StoreInventory)
        .filter(StoreInventory.store_id == target_store_id, StoreInventory.product_id == product_id)
        .with_for_update()
        .first()
    )
    if not inv:
        raise AppException(code="ERR_STOCK_001", message="Sản phẩm chưa có tại chi nhánh", status_code=404)

    prev_stock = int(inv.stock or 0)
    prev_central = int(prod_obj.stock or 0)
    prev_status = inv.business_status
    reserved_qty = get_reserved_qty_for_store_product(db, target_store_id, product_id)
    central_synced = False

    if payload.stock is not None:
        delta = int(payload.stock) - prev_stock
        if user.role not in ADMIN_ROLES and delta > 0:
            raise AppException(
                code="ERR_STOCK_RESTOCK_REQUIRED",
                message="Manager không thể tự tăng tồn kho trực tiếp. Vui lòng gửi Phiếu yêu cầu nhập hàng để Admin duyệt xuất từ Kho Tổng.",
                status_code=403,
            )
        if reserved_qty > 0 and payload.stock < reserved_qty:
            raise AppException(
                code="ERR_PREORDER_RESERVED",
                message=f"Chi nhánh đang giữ {reserved_qty} máy cho khách Đặt trước chờ thanh toán. Không thể giảm tồn xuống dưới {reserved_qty} máy.",
                status_code=409,
            )
        if user.role in ADMIN_ROLES and delta != 0:
            if delta > 0 and prev_central < delta:
                db.rollback()
                raise AppException(
                    code="ERR_WAREHOUSE_STOCK",
                    message=f"Kho Tổng hiện chỉ còn {prev_central} máy, không đủ để bổ sung thêm +{delta} máy cho chi nhánh. Vui lòng nhập thêm vào Kho Tổng trước.",
                    status_code=409,
                )
            # Conserve total chain inventory: deduct from Central when increasing branch stock, return to Central when decreasing
            prod_obj.stock = prev_central - delta
            central_synced = True
        inv.stock = payload.stock

    if payload.business_status is not None:
        if payload.business_status not in {"ACTIVE", "PAUSED", "DISCONTINUED"}:
            raise AppException(code="ERR_STOCK_002", message="Trạng thái không hợp lệ", status_code=400)
        if reserved_qty > 0 and payload.business_status != "ACTIVE":
            raise AppException(
                code="ERR_PREORDER_RESERVED",
                message=f"Chi nhánh đang giữ {reserved_qty} máy cho khách Đặt trước chờ thanh toán. Không thể tạm ngưng hoặc dừng bán sản phẩm này.",
                status_code=409,
            )
        # Branch-scoped only: never overwrite global Product.business_status across other branches
        inv.business_status = payload.business_status
    inv.updated_at = datetime.utcnow()

    if inv.business_status != prev_status or int(inv.stock or 0) != prev_stock:
        store_obj = db.query(Store).filter(Store.id == target_store_id).first()
        notes_parts = []
        if inv.business_status != prev_status:
            notes_parts.append(f"Trạng thái KD: {prev_status} → {inv.business_status}")
        if int(inv.stock or 0) != prev_stock:
            notes_parts.append(f"Tồn cơ sở: {prev_stock} → {int(inv.stock or 0)}")
        if central_synced:
            notes_parts.append(f"Kho Tổng: {prev_central} → {int(prod_obj.stock or 0)}")
        record_inventory_log(
            db,
            action_type="BRANCH_STATUS_CHANGE" if int(inv.stock or 0) == prev_stock else "STOCK_ADJUST",
            actor=user,
            product=prod_obj,
            store=store_obj,
            quantity_delta=int(inv.stock or 0) - prev_stock,
            prev_central_stock=prev_central if central_synced else None,
            new_central_stock=int(prod_obj.stock or 0) if central_synced else None,
            note=" · ".join(notes_parts),
        )

    db.commit()
    return ApiResponse.ok(
        data={
            "product_id": product_id,
            "stock": inv.stock,
            "central_stock": int(prod_obj.stock or 0),
            "business_status": inv.business_status,
        }
    )

@router.get("/restock-requests")
def list_restock(
    store_id: Optional[str] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_manager),
):
    target_store_id = _resolve_target_store_id(db, user, store_id)
    rows = (
        db.query(RestockRequest, Product.sku, Product.title)
        .outerjoin(Product, RestockRequest.product_id == Product.id)
        .filter(RestockRequest.store_id == target_store_id)
        .order_by(RestockRequest.created_at.desc())
        .all()
    )
    return ApiResponse.ok(
        data=[
            {
                "id": r.id,
                "product_id": r.product_id,
                "product_sku": sku,
                "product_title": title,
                "requested_qty": r.requested_qty,
                "status": r.status,
                "estimated_days": r.estimated_days,
                "expected_arrival_at": r.expected_arrival_at.strftime("%d/%m/%Y") if r.expected_arrival_at else None,
                "arrived_at": r.arrived_at.strftime("%d/%m/%Y %H:%M") if r.arrived_at else None,
                "admin_note": r.admin_note,
                "note": r.note,
                "created_at": r.created_at.isoformat(),
            }
            for r, sku, title in rows
        ]
    )

@router.get("/customers")
def customers(
    store_id: Optional[str] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_manager),
):
    """Temporary customer workspace for the selected branch."""
    target_store_id = _resolve_target_store_id(db, user, store_id)
    orders = db.query(Order).filter(Order.store_id == target_store_id).order_by(Order.created_at.desc()).all()
    by_user = {}
    for order in orders:
        key = order.user_id or order.customer_email.lower()
        row = by_user.setdefault(key, {
            "user_id": order.user_id,
            "full_name": order.customer_name,
            "email": order.customer_email,
            "phone": order.customer_phone,
            "order_count": 0,
            "total_spent": 0,
            "last_order_code": order.order_code,
            "last_order_at": order.created_at.isoformat(),
            "order_status": order.order_status,
        })
        row["order_count"] += 1
        if order.order_status not in {"CANCELLED", "RETURNED"}:
            row["total_spent"] += order.final_amount
    registered = db.query(User).filter(User.store_id == target_store_id, User.role == "USER").all()
    for customer in registered:
        row = by_user.setdefault(customer.id, {
            "user_id": customer.id,
            "full_name": customer.full_name,
            "email": customer.email,
            "phone": customer.phone,
            "order_count": 0,
            "total_spent": 0,
            "last_order_code": None,
            "last_order_at": None,
            "order_status": None,
        })
        row["is_verified"] = customer.is_verified
    return ApiResponse.ok(data=list(by_user.values()))

@router.post("/restock-requests", status_code=201)
def create_restock(
    payload: RestockInput,
    store_id: Optional[str] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_manager),
):
    target_store_id = _resolve_target_store_id(db, user, store_id)
    prod = db.query(Product).filter(Product.id == payload.product_id).first()
    if not prod:
        raise AppException(code="ERR_PROD_001", message="Không tìm thấy sản phẩm", status_code=404)
    store = db.query(Store).filter(Store.id == target_store_id).first()
    row = RestockRequest(
        store_id=target_store_id,
        manager_id=user.id,
        product_id=payload.product_id,
        requested_qty=payload.requested_qty,
        note=payload.note,
    )
    db.add(row)
    record_inventory_log(
        db,
        action_type="RESTOCK_REQUEST",
        actor=user,
        product=prod,
        store=store,
        quantity_delta=int(payload.requested_qty),
        note=(
            f"Gửi phiếu yêu cầu nhập +{payload.requested_qty} máy về {store.name if store else 'chi nhánh'}"
            + (f" (Ghi chú: {payload.note})" if payload.note else "")
        ),
    )
    notify_admins(
        db,
        notif_type="RESTOCK_NEW",
        title=f"Phiếu xin nhập hàng mới từ {store.code if store else 'chi nhánh'} (+{payload.requested_qty})",
        message=(
            f"Manager {user.full_name} ({store.name if store else ''}) yêu cầu nhập +{payload.requested_qty} × {prod.title}. "
            f"Vui lòng duyệt & báo ngày dự kiến hàng về."
        ),
        action_url="/admin?tab=warehouse_hub&sub=restocks",
        action_label="Mở Duyệt Nhập Hàng",
        related_id=row.id,
    )
    db.commit()
    db.refresh(row)
    return ApiResponse.ok(data={"id": row.id, "status": row.status})


@router.get("/inventory-logs")
def list_branch_inventory_logs(
    action_type: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    store_id: Optional[str] = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    db: Session = Depends(get_db),
    user: User = Depends(require_manager),
):
    target_store_id = _resolve_target_store_id(db, user, store_id)
    base_q = db.query(InventoryLog).filter(InventoryLog.store_id == target_store_id)

    all_count = base_q.with_entities(func.count(InventoryLog.id)).scalar() or 0
    received_count = (
        base_q.filter(InventoryLog.action_type.in_(["RESTOCK_APPROVE", "PREORDER_ARRIVED", "STORE_ALLOCATE"]))
        .with_entities(func.count(InventoryLog.id))
        .scalar()
        or 0
    )
    request_count = (
        base_q.filter(InventoryLog.action_type.in_(["RESTOCK_REQUEST", "PREORDER_REQUEST"]))
        .with_entities(func.count(InventoryLog.id))
        .scalar()
        or 0
    )
    other_count = (
        base_q.filter(
            InventoryLog.action_type.in_(
                ["BRANCH_STATUS_CHANGE", "STORE_UNASSIGN", "RESTOCK_REJECT", "STOCK_ADJUST", "RESTOCK_ETA", "PREORDER_ETA"]
            )
        )
        .with_entities(func.count(InventoryLog.id))
        .scalar()
        or 0
    )

    q = base_q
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

    def _branch_display_delta(log_row: InventoryLog) -> int:
        d = int(log_row.quantity_delta or 0)
        if log_row.action_type in {"RESTOCK_APPROVE", "PREORDER_ARRIVED"}:
            if d > 0:
                return d
            if d < 0:
                return abs(d)
            import re as _re
            m = _re.search(r"\+(\d+)", log_row.note or "")
            if m:
                return int(m.group(1))
        return d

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
                "quantity_delta": _branch_display_delta(r),
                "prev_central_stock": r.prev_central_stock,
                "new_central_stock": r.new_central_stock,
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
                "received_count": int(received_count),
                "request_count": int(request_count),
                "other_count": int(other_count),
            },
        },
    )


@router.get("/orders")
def list_branch_orders(
    status: Optional[str] = None,
    priority: Optional[str] = None,
    query: Optional[str] = None,
    store_id: Optional[str] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_manager),
):
    target_store_id = _resolve_target_store_id(db, user, store_id)

    # Summary stats across all orders belonging strictly to this branch
    all_branch_orders = db.query(Order).filter(Order.store_id == target_store_id).all()
    pending_count = sum(1 for o in all_branch_orders if o.order_status == "PENDING")
    express_pending_count = sum(
        1 for o in all_branch_orders if o.order_status == "PENDING" and (o.shipping_priority or "NORMAL") == "EXPRESS"
    )
    processing_count = sum(1 for o in all_branch_orders if o.order_status == "PROCESSING")
    shipped_count = sum(1 for o in all_branch_orders if o.order_status == "SHIPPED")
    delivered_count = sum(1 for o in all_branch_orders if o.order_status == "DELIVERED")
    cancelled_count = sum(1 for o in all_branch_orders if o.order_status == "CANCELLED")
    from services.order_state import compute_order_merchandise_revenue

    branch_revenue = sum(
        compute_order_merchandise_revenue(o)[0]
        for o in all_branch_orders
        if o.order_status not in {"CANCELLED", "RETURNED"}
    )

    q = (
        db.query(Order)
        .options(joinedload(Order.items), joinedload(Order.shipper))
        .filter(Order.store_id == target_store_id)
    )
    if status and status != "ALL":
        q = q.filter(Order.order_status == status)
    if priority and priority != "ALL":
        q = q.filter(Order.shipping_priority == priority)
    term = (query or "").strip()
    if term:
        like = f"%{term}%"
        q = q.filter(
            or_(
                Order.order_code.ilike(like),
                Order.customer_name.ilike(like),
                Order.customer_email.ilike(like),
                Order.customer_phone.ilike(like),
            )
        )

    pending_rank = case((Order.order_status == "PENDING", 0), else_=1)
    express_rank = case((Order.shipping_priority == "EXPRESS", 0), else_=1)
    orders = q.order_by(pending_rank.asc(), express_rank.asc(), Order.created_at.desc()).all()

    data = [
        {
            "id": o.id,
            "order_code": o.order_code,
            "store_id": o.store_id,
            "customer_name": o.customer_name,
            "customer_email": o.customer_email,
            "customer_phone": o.customer_phone,
            "shipping_address": o.shipping_address,
            "payment_method": o.payment_method,
            "order_status": o.order_status,
            "shipping_priority": o.shipping_priority or "NORMAL",
            "total_amount": o.total_amount,
            "discount_amount": o.discount_amount,
            "shipping_fee": int(o.shipping_fee or 0),
            "final_amount": o.final_amount,
            "voucher_code": o.voucher_code,
            "carrier_name": o.carrier_name,
            "shipper_id": o.shipper_id,
            "shipper_name": o.shipper.full_name if o.shipper else None,
            "notes": o.notes,
            "cancelled_at": o.cancelled_at.strftime("%d/%m/%Y %H:%M") if o.cancelled_at else None,
            "cancel_reason": o.cancel_reason,
            "return_reason": o.return_reason,
            "created_at": o.created_at.strftime("%d/%m/%Y %H:%M"),
            "items": [
                {
                    "id": i.id,
                    "product_id": i.product_id,
                    "product_title": i.product_title,
                    "product_sku": i.product_sku,
                    "quantity": i.quantity,
                    "unit_price": i.unit_price,
                    "subtotal": i.subtotal,
                }
                for i in o.items
            ],
        }
        for o in orders
    ]
    return ApiResponse.ok(
        data=data,
        meta={
            "total": len(data),
            "all_orders_count": len(all_branch_orders),
            "pending_count": pending_count,
            "express_pending_count": express_pending_count,
            "processing_count": processing_count,
            "shipped_count": shipped_count,
            "delivered_count": delivered_count,
            "cancelled_count": cancelled_count,
            "branch_revenue": branch_revenue,
        },
    )


@router.patch("/orders/{order_id}/status")
def update_branch_order_status(
    order_id: str,
    payload: ManagerOrderStatusUpdate,
    store_id: Optional[str] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_manager),
):
    target_store_id = _resolve_target_store_id(db, user, store_id)

    # Lock Order row cleanly without OUTER JOIN (PostgreSQL-safe)
    order = (
        db.query(Order)
        .filter(Order.id == order_id, Order.store_id == target_store_id)
        .with_for_update()
        .first()
    )
    if not order:
        raise AppException(
            code="ERR_ORD_001",
            message="Không tìm thấy đơn hàng thuộc chi nhánh của bạn",
            status_code=404,
        )

    from services.order_state import (
        atomic_transition_order_status,
        restore_order_inventory,
        validate_order_transition,
    )

    prev_status = order.order_status
    next_status = payload.order_status
    validate_order_transition(prev_status, next_status, actor="manager")

    if prev_status != next_status:
        extra_updates = {}
        if next_status == "CANCELLED":
            reason = (payload.cancel_reason or "").strip()
            extra_updates[Order.cancelled_at] = datetime.utcnow()
            extra_updates[Order.cancel_reason] = reason or order.cancel_reason or "Quản lý chi nhánh hủy đơn"

        # Claim transition atomically before restoring stock (prevents double-restore on SQLite/MySQL/PG)
        atomic_transition_order_status(
            db,
            order.id,
            prev_status,
            next_status,
            extra_updates=extra_updates,
            store_id=target_store_id,
        )
        if next_status in {"CANCELLED", "RETURNED"}:
            restore_order_inventory(db, order)

    db.commit()
    db.refresh(order)
    return ApiResponse.ok(
        data={
            "id": order.id,
            "order_code": order.order_code,
            "order_status": order.order_status,
            "cancelled_at": order.cancelled_at.strftime("%d/%m/%Y %H:%M") if order.cancelled_at else None,
            "cancel_reason": order.cancel_reason,
        }
    )
