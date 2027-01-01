import os
import math
import secrets
import random
from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, Query
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from core.database import get_db
from core.envelope import ApiResponse
from core.exceptions import AppException
from core.security import ADMIN_ROLES, current_user, require_admin, require_manager
from core.validators import validate_vietnamese_phone
from models.entities import Notification, PreOrder, Product, Store, StoreInventory, User
from routers.manager import _resolve_target_store_id
from services.email_service import (
    send_preorder_eta_email,
    send_preorder_overdue_cancelled_email,
    send_preorder_payment_link_email,
    send_preorder_rejected_email,
)
from services.inventory_log_service import record_inventory_log
from services.notification_service import create_notification, notify_admins, notify_store_managers
from services.preorder_reservation import RESERVED_PREORDER_STATUSES, get_reserved_stock_map

router = APIRouter(tags=["Pre-Orders & Notifications"])

FRONTEND_SHOP_URL = os.getenv("FRONTEND_SHOP_URL", "http://localhost:3000").rstrip("/")
PAYMENT_WINDOW_DAYS = 7


def _resolve_payment_deadline(row: PreOrder) -> Optional[datetime]:
    if row.payment_deadline_at:
        return row.payment_deadline_at
    if row.payment_link_sent_at:
        return row.payment_link_sent_at + timedelta(days=PAYMENT_WINDOW_DAYS)
    if row.status == "READY_TO_PAY" and row.updated_at:
        return row.updated_at + timedelta(days=PAYMENT_WINDOW_DAYS)
    return None


class PreOrderCreateInput(BaseModel):
    product_id: str
    store_id: str
    quantity: int = Field(default=1, ge=1, le=20)
    customer_phone: Optional[str] = Field(default=None, max_length=30)
    note: Optional[str] = Field(default=None, max_length=500)

    @field_validator("customer_phone")
    @classmethod
    def check_preorder_phone(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not v.strip():
            return None
        return validate_vietnamese_phone(v)


class PreOrderNoteInput(BaseModel):
    note: Optional[str] = Field(default=None, max_length=500)


class PreOrderAdminApproveInput(BaseModel):
    estimated_days: Optional[int] = Field(default=None, ge=1, le=90)
    admin_note: Optional[str] = Field(default=None, max_length=500)


class PreOrderRejectInput(BaseModel):
    reason: Optional[str] = Field(default=None, max_length=500)


def _generate_preorder_code() -> str:
    return f"PRE-{datetime.utcnow().year}-{random.randint(10000, 99999)}"


def _suggest_eta_days(central_stock: int, qty: int) -> int:
    # Central warehouse has stock -> internal transfer 3 days; out of central stock -> supplier restock 10 days
    return 3 if int(central_stock or 0) >= int(qty or 1) else 10


def _serialize_preorder(row: PreOrder, include_central_stock: bool = False) -> dict:
    prod = row.product
    st = row.store
    c_stock = int(prod.stock or 0) if prod else 0
    payment_link = (
        f"{FRONTEND_SHOP_URL}/?preorder={row.preorder_code}"
        if row.status == "READY_TO_PAY"
        else None
    )
    deadline_dt = _resolve_payment_deadline(row)
    now_utc = datetime.utcnow()
    is_overdue = bool(row.status == "READY_TO_PAY" and deadline_dt is not None and now_utc >= deadline_dt)
    days_remaining = (
        max(0, math.ceil((deadline_dt - now_utc).total_seconds() / 86400.0))
        if (row.status == "READY_TO_PAY" and deadline_dt is not None and now_utc < deadline_dt)
        else 0
    )
    payload = {
        "id": row.id,
        "preorder_code": row.preorder_code,
        "user_id": row.user_id,
        "store_id": row.store_id,
        "store_code": st.code if st else None,
        "store_name": st.name if st else None,
        "store_address": st.address if st else None,
        "product_id": row.product_id,
        "product_sku": prod.sku if prod else None,
        "product_slug": prod.slug if prod else None,
        "product_title": prod.title if prod else None,
        "product_price": int(prod.price or 0) if prod else 0,
        "product_thumbnail": prod.thumbnail if prod else None,
        "quantity": row.quantity,
        "customer_name": row.customer_name,
        "customer_email": row.customer_email,
        "customer_phone": row.customer_phone,
        "note": row.note,
        "status": row.status,
        "estimated_days": row.estimated_days,
        "expected_arrival_at": row.expected_arrival_at.strftime("%d/%m/%Y") if row.expected_arrival_at else None,
        "arrived_at": row.arrived_at.strftime("%d/%m/%Y %H:%M") if row.arrived_at else None,
        "payment_link_sent_at": row.payment_link_sent_at.strftime("%d/%m/%Y %H:%M") if row.payment_link_sent_at else None,
        "payment_deadline_at": deadline_dt.strftime("%d/%m/%Y %H:%M") if deadline_dt else None,
        "payment_window_days": PAYMENT_WINDOW_DAYS,
        "is_payment_overdue": is_overdue,
        "days_remaining": days_remaining,
        "can_manager_cancel_overdue": is_overdue,
        "payment_link": payment_link,
        "converted_order_id": row.converted_order_id,
        "converted_order_code": row.converted_order_code,
        "manager_note": row.manager_note,
        "admin_note": row.admin_note,
        "reject_reason": row.reject_reason,
        "created_at": row.created_at.strftime("%d/%m/%Y %H:%M") if row.created_at else None,
        "updated_at": row.updated_at.strftime("%d/%m/%Y %H:%M") if row.updated_at else None,
    }
    if include_central_stock:
        payload["warehouse_stock"] = c_stock
        payload["suggested_eta_days"] = _suggest_eta_days(c_stock, row.quantity)
    return payload


# =====================================================================
# IN-APP NOTIFICATIONS (ALL AUTHENTICATED ROLES)
# =====================================================================

@router.get("/notifications")
def list_my_notifications(
    limit: int = Query(default=30, ge=1, le=100),
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    unread_count = (
        db.query(func.count(Notification.id))
        .filter(Notification.user_id == user.id, Notification.is_read == False)  # noqa: E712
        .scalar()
        or 0
    )
    rows = (
        db.query(Notification)
        .filter(Notification.user_id == user.id)
        .order_by(Notification.created_at.desc())
        .limit(limit)
        .all()
    )
    return ApiResponse.ok(
        data=[
            {
                "id": n.id,
                "notif_type": n.notif_type,
                "title": n.title,
                "message": n.message,
                "action_url": n.action_url,
                "action_label": n.action_label,
                "related_id": n.related_id,
                "is_read": bool(n.is_read),
                "created_at": n.created_at.strftime("%d/%m/%Y %H:%M") if n.created_at else None,
            }
            for n in rows
        ],
        meta={"unread_count": int(unread_count), "total": len(rows)},
    )


@router.patch("/notifications/{notif_id}/read")
def mark_notification_read(
    notif_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    row = db.query(Notification).filter(Notification.id == notif_id, Notification.user_id == user.id).first()
    if row and not row.is_read:
        row.is_read = True
        db.commit()
    return ApiResponse.ok(data={"id": notif_id, "is_read": True})


@router.patch("/notifications/read-all")
def mark_all_notifications_read(
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    (
        db.query(Notification)
        .filter(Notification.user_id == user.id, Notification.is_read == False)  # noqa: E712
        .update({"is_read": True}, synchronize_session=False)
    )
    db.commit()
    return ApiResponse.ok(data={"all_read": True})


# =====================================================================
# CUSTOMER PRE-ORDER ENDPOINTS
# =====================================================================

@router.post("/preorders", status_code=201)
def create_preorder(
    payload: PreOrderCreateInput,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    product = db.query(Product).filter(Product.id == payload.product_id).first()
    if not product:
        raise AppException(code="ERR_PROD_001", message="Không tìm thấy sản phẩm", status_code=404)
    if product.business_status in {"DISCONTINUED", "PAUSED"}:
        raise AppException(
            code="ERR_PREORDER_STATUS",
            message="Sản phẩm này đang tạm ngưng hoặc ngừng kinh doanh, không hỗ trợ đặt trước.",
            status_code=400,
        )

    store = db.query(Store).filter(Store.id == payload.store_id, Store.is_active == True).first()  # noqa: E712
    if not store:
        raise AppException(code="ERR_STORE_001", message="Chi nhánh không tồn tại hoặc đang tạm đóng", status_code=404)

    inv = (
        db.query(StoreInventory)
        .filter(StoreInventory.store_id == store.id, StoreInventory.product_id == product.id)
        .first()
    )
    if not inv or inv.business_status != "ACTIVE":
        raise AppException(
            code="ERR_PREORDER_STATUS",
            message=f"Sản phẩm hiện chưa được mở bán hoặc đang tạm ngưng bán tại {store.name}, không hỗ trợ đặt trước.",
            status_code=400,
        )
    # Only allow Pre-Order when product is ACTIVE at >=1 branch AND ALL active branches have 0 freely available stock!
    active_branch_rows = (
        db.query(StoreInventory.store_id, StoreInventory.stock)
        .join(Store, Store.id == StoreInventory.store_id)
        .filter(
            StoreInventory.product_id == product.id,
            StoreInventory.business_status == "ACTIVE",
            Store.is_active == True,  # noqa: E712
        )
        .all()
    )
    if not active_branch_rows:
        raise AppException(
            code="ERR_PREORDER_STATUS",
            message="Sản phẩm này hiện tạm ngừng bán trên toàn chuỗi, không hỗ trợ đặt trước.",
            status_code=400,
        )
    reserved_map = get_reserved_stock_map(db, [product.id])
    total_chain_stock = sum(
        max(0, int(stk or 0) - reserved_map.get((sid, product.id), 0))
        for sid, stk in active_branch_rows
    )
    if total_chain_stock > 0:
        raise AppException(
            code="ERR_PREORDER_IN_STOCK",
            message=f"Sản phẩm hiện vẫn còn {total_chain_stock} máy tại chi nhánh khác trong hệ thống — bạn có thể thêm vào giỏ và mua trực tiếp ngay!",
            status_code=400,
        )

    code = _generate_preorder_code()
    while db.query(PreOrder).filter(PreOrder.preorder_code == code).first():
        code = _generate_preorder_code()

    row = PreOrder(
        preorder_code=code,
        user_id=user.id,
        store_id=store.id,
        product_id=product.id,
        quantity=payload.quantity,
        customer_name=user.full_name or user.email,
        customer_email=user.email,
        customer_phone=(payload.customer_phone or user.phone or "").strip() or None,
        note=(payload.note or "").strip() or None,
        status="PENDING_MANAGER",
        created_at=datetime.utcnow(),
        updated_at=datetime.utcnow(),
    )
    db.add(row)
    db.flush()

    # Notify Manager of this store (and fallback to Admin if branch has no manager yet)
    notified_mgr = notify_store_managers(
        db,
        store_id=store.id,
        notif_type="PREORDER_NEW",
        title=f"Yêu cầu đặt trước mới {code}",
        message=(
            f"Khách hàng {row.customer_name} vừa đặt trước {row.quantity} × {product.title} "
            f"tại {store.name}. Bấm duyệt để chuyển yêu cầu lên Admin."
        ),
        action_url="/manager?tab=preorders",
        action_label="Xem & Duyệt đặt trước",
        related_id=row.id,
    )
    if notified_mgr == 0:
        notify_admins(
            db,
            notif_type="PREORDER_NEW",
            title=f"Yêu cầu đặt trước mới {code} ({store.code})",
            message=f"Chi nhánh {store.name} chưa có Manager — khách {row.customer_name} đặt trước {row.quantity} × {product.title}.",
            action_url="/admin?tab=warehouse_hub&sub=preorders",
            action_label="Mở duyệt đặt trước",
            related_id=row.id,
        )

    db.commit()
    row = (
        db.query(PreOrder)
        .options(joinedload(PreOrder.product), joinedload(PreOrder.store))
        .filter(PreOrder.id == row.id)
        .first()
    )
    return ApiResponse.ok(data=_serialize_preorder(row))


@router.get("/preorders/my")
def list_my_preorders(
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    rows = (
        db.query(PreOrder)
        .options(joinedload(PreOrder.product), joinedload(PreOrder.store))
        .filter(PreOrder.user_id == user.id)
        .order_by(PreOrder.created_at.desc())
        .all()
    )
    ready_to_pay_count = sum(1 for r in rows if r.status == "READY_TO_PAY")
    return ApiResponse.ok(
        data=[_serialize_preorder(r) for r in rows],
        meta={"total": len(rows), "ready_to_pay_count": ready_to_pay_count},
    )


@router.get("/preorders/by-code/{preorder_code}")
def get_preorder_for_payment(
    preorder_code: str,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    row = (
        db.query(PreOrder)
        .options(
            joinedload(PreOrder.product).joinedload(Product.brand),
            joinedload(PreOrder.product).joinedload(Product.category),
            joinedload(PreOrder.store),
        )
        .filter(PreOrder.preorder_code == preorder_code.strip().upper())
        .first()
    )
    if not row:
        raise AppException(code="ERR_PREORDER_404", message="Không tìm thấy mã đặt trước này", status_code=404)
    if row.user_id != user.id and user.role not in ADMIN_ROLES:
        raise AppException(code="ERR_AUTH_003", message="Bạn không có quyền thanh toán mã đặt trước này", status_code=403)
    if row.status == "COMPLETED":
        raise AppException(
            code="ERR_PREORDER_DONE",
            message=f"Đơn đặt trước {row.preorder_code} đã được thanh toán (Mã đơn: {row.converted_order_code or ''}).",
            status_code=400,
        )
    if row.status != "READY_TO_PAY":
        raise AppException(
            code="ERR_PREORDER_NOT_READY",
            message="Đơn đặt trước này chưa tới bước thanh toán. Vui lòng đợi thông báo hàng về từ cửa hàng.",
            status_code=400,
        )
    deadline_dt = _resolve_payment_deadline(row)
    if deadline_dt and datetime.utcnow() >= deadline_dt:
        raise AppException(
            code="ERR_PREORDER_EXPIRED",
            message=f"Đơn đặt trước {row.preorder_code} đã quá thời hạn thanh toán {PAYMENT_WINDOW_DAYS} ngày (hạn cuối {deadline_dt.strftime('%d/%m/%Y %H:%M')}) và không còn khả dụng để thanh toán.",
            status_code=400,
        )

    p = row.product
    data = _serialize_preorder(row)
    product_payload = {
        "id": p.id,
        "sku": p.sku,
        "slug": p.slug,
        "title": p.title,
        "price": p.price,
        "original_price": p.original_price,
        "discount_percent": p.discount_percent,
        "thumbnail": p.thumbnail,
        "gallery": p.gallery or [],
        "brief_desc": p.brief_desc,
        "stock": row.quantity,
        "rating": p.rating,
        "review_count": p.review_count,
        "badge": p.badge,
        "brand_name": p.brand.name if p.brand else None,
        "category_name": p.category.name if p.category else None,
        "business_status": "ACTIVE",
    }
    data["product"] = product_payload
    data["product_full"] = product_payload
    return ApiResponse.ok(data=data)


@router.post("/preorders/{preorder_id}/cancel")
def cancel_my_preorder(
    preorder_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    row = (
        db.query(PreOrder)
        .filter(PreOrder.id == preorder_id, PreOrder.user_id == user.id)
        .with_for_update()
        .first()
    )
    if not row:
        raise AppException(code="ERR_PREORDER_404", message="Không tìm thấy đơn đặt trước", status_code=404)
    if row.status in {"COMPLETED", "CANCELLED", "REJECTED"}:
        raise AppException(code="ERR_PREORDER_STATE", message="Không thể hủy đơn đặt trước ở trạng thái hiện tại", status_code=400)
    prev_status = row.status
    now_ts = datetime.utcnow()
    claimed = (
        db.query(PreOrder)
        .filter(PreOrder.id == row.id, PreOrder.status == prev_status)
        .update({PreOrder.status: "CANCELLED", PreOrder.updated_at: now_ts}, synchronize_session="fetch")
    )
    if claimed != 1:
        db.rollback()
        raise AppException(code="ERR_PREORDER_CONFLICT", message="Trạng thái đơn đặt trước vừa thay đổi. Vui lòng tải lại.", status_code=409)

    prod_obj = db.query(Product).filter(Product.id == row.product_id).first()
    store_obj = db.query(Store).filter(Store.id == row.store_id).first()

    if prev_status in RESERVED_PREORDER_STATUSES:
        record_inventory_log(
            db,
            action_type="STOCK_ADJUST",
            actor=user,
            product=prod_obj,
            store=store_obj,
            quantity_delta=int(row.quantity),
            prev_central_stock=int(prod_obj.stock or 0) if prod_obj else None,
            new_central_stock=int(prod_obj.stock or 0) if prod_obj else None,
            note=(
                f"Khách hủy đơn đặt trước {row.preorder_code} — giải phóng +{row.quantity} máy "
                f"về tồn kho bán tự do tại {store_obj.name if store_obj else 'chi nhánh'}"
            ),
        )
        notify_store_managers(
            db,
            store_id=row.store_id,
            notif_type="PREORDER_CANCELLED",
            title=f"Khách hủy đặt trước {row.preorder_code} — Đã mở bán lại +{row.quantity} máy",
            message=(
                f"Khách hàng {row.customer_name} đã hủy đặt trước {row.quantity} × "
                f"{prod_obj.title if prod_obj else ''}. Số lượng giữ suất đã tự động mở bán tự do trên cửa hàng!"
            ),
            action_url="/manager?tab=preorders",
            action_label="Xem danh sách đặt trước",
            related_id=row.id,
        )

    db.commit()
    return ApiResponse.ok(data={"id": row.id, "status": "CANCELLED", "released_to_storefront": prev_status in RESERVED_PREORDER_STATUSES})


# =====================================================================
# MANAGER PRE-ORDER ENDPOINTS (3 EXPLICIT BUTTONS)
# =====================================================================

@router.get("/preorders/manager")
def list_manager_preorders(
    status: Optional[str] = Query(default=None),
    store_id: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(require_manager),
):
    target_store_id = _resolve_target_store_id(db, user, store_id)
    all_rows = (
        db.query(PreOrder)
        .options(joinedload(PreOrder.product), joinedload(PreOrder.store))
        .filter(PreOrder.store_id == target_store_id)
        .order_by(PreOrder.updated_at.desc())
        .all()
    )
    now_utc = datetime.utcnow()
    overdue_unpaid = sum(
        1
        for r in all_rows
        if r.status == "READY_TO_PAY"
        and _resolve_payment_deadline(r) is not None
        and now_utc >= _resolve_payment_deadline(r)
    )
    counts = {
        "total": len(all_rows),
        "pending_manager": sum(1 for r in all_rows if r.status == "PENDING_MANAGER"),
        "need_notify_eta": sum(1 for r in all_rows if r.status == "ADMIN_APPROVED_ETA"),
        "need_send_paylink": sum(1 for r in all_rows if r.status == "ARRIVED_AT_BRANCH"),
        "overdue_unpaid": overdue_unpaid,
        "action_needed": sum(
            1 for r in all_rows if r.status in {"PENDING_MANAGER", "ADMIN_APPROVED_ETA", "ARRIVED_AT_BRANCH"}
        ) + overdue_unpaid,
    }
    filtered = [r for r in all_rows if not status or status == "ALL" or r.status == status]
    return ApiResponse.ok(
        data=[_serialize_preorder(r) for r in filtered],
        meta=counts,
    )


@router.patch("/preorders/manager/{preorder_id}/forward")
def manager_forward_to_admin(
    preorder_id: str,
    payload: PreOrderNoteInput,
    store_id: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(require_manager),
):
    target_store_id = _resolve_target_store_id(db, user, store_id)
    row = (
        db.query(PreOrder)
        .filter(PreOrder.id == preorder_id, PreOrder.store_id == target_store_id)
        .with_for_update()
        .first()
    )
    if not row:
        raise AppException(code="ERR_PREORDER_404", message="Không tìm thấy yêu cầu đặt trước của chi nhánh", status_code=404)
    if row.status != "PENDING_MANAGER":
        raise AppException(code="ERR_PREORDER_STATE", message="Chỉ có thể chuyển yêu cầu ở trạng thái chờ Manager duyệt", status_code=400)

    prod_obj = db.query(Product).filter(Product.id == row.product_id).first()
    store_obj = db.query(Store).filter(Store.id == row.store_id).first()
    row.status = "FORWARDED_TO_ADMIN"
    if payload.note:
        row.manager_note = payload.note.strip()
    row.updated_at = datetime.utcnow()

    record_inventory_log(
        db,
        action_type="PREORDER_REQUEST",
        actor=user,
        product=prod_obj,
        store=store_obj,
        quantity_delta=int(row.quantity),
        prev_central_stock=int(prod_obj.stock or 0) if prod_obj else None,
        new_central_stock=int(prod_obj.stock or 0) if prod_obj else None,
        note=(
            f"Manager chuyển yêu cầu đặt trước {row.preorder_code} (+{row.quantity} máy cho khách {row.customer_name}) "
            f"từ {store_obj.name if store_obj else 'chi nhánh'} lên Admin Kho Tổng"
            + (f" — {row.manager_note}" if row.manager_note else "")
        ),
    )

    notify_admins(
        db,
        notif_type="PREORDER_FORWARDED",
        title=f"Chi nhánh {store_obj.code if store_obj else ''} chuyển yêu cầu đặt trước {row.preorder_code}",
        message=(
            f"Manager {user.full_name} đề nghị duyệt đặt trước {row.quantity} × "
            f"{prod_obj.title if prod_obj else ''} cho khách {row.customer_name}. Vui lòng kiểm tra Kho Tổng & báo số ngày dự kiến."
        ),
        action_url="/admin?tab=warehouse_hub&sub=preorders",
        action_label="Duyệt đặt trước ngay",
        related_id=row.id,
    )
    db.commit()
    row = (
        db.query(PreOrder)
        .options(joinedload(PreOrder.product), joinedload(PreOrder.store))
        .filter(PreOrder.id == preorder_id)
        .first()
    )
    return ApiResponse.ok(data=_serialize_preorder(row))


@router.patch("/preorders/manager/{preorder_id}/notify-eta")
def manager_notify_customer_eta(
    preorder_id: str,
    payload: PreOrderNoteInput,
    background_tasks: BackgroundTasks,
    store_id: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(require_manager),
):
    target_store_id = _resolve_target_store_id(db, user, store_id)
    row = (
        db.query(PreOrder)
        .filter(PreOrder.id == preorder_id, PreOrder.store_id == target_store_id)
        .with_for_update()
        .first()
    )
    if not row:
        raise AppException(code="ERR_PREORDER_404", message="Không tìm thấy yêu cầu đặt trước", status_code=404)
    if row.status != "ADMIN_APPROVED_ETA":
        raise AppException(code="ERR_PREORDER_STATE", message="Chỉ gửi thông báo ngày dự kiến sau khi Admin đã duyệt", status_code=400)

    prod_obj = db.query(Product).filter(Product.id == row.product_id).first()
    store_obj = db.query(Store).filter(Store.id == row.store_id).first()
    row.status = "CUSTOMER_NOTIFIED_ETA"
    if payload.note:
        row.manager_note = payload.note.strip()
    row.updated_at = datetime.utcnow()

    eta_days = row.estimated_days or 3
    eta_date_str = row.expected_arrival_at.strftime("%d/%m/%Y") if row.expected_arrival_at else ""
    store_name = store_obj.name if store_obj else "ProtechStore"
    prod_title = prod_obj.title if prod_obj else "Sản phẩm"

    create_notification(
        db,
        user_id=row.user_id,
        notif_type="PREORDER_ETA",
        title=f"Đặt trước {row.preorder_code} đã được duyệt — Dự kiến {eta_days} ngày",
        message=(
            f"Cửa hàng {store_name} xác nhận yêu cầu đặt trước {row.quantity} × {prod_title}. "
            f"Thời gian dự kiến hàng về kho: khoảng {eta_days} ngày ({eta_date_str}). "
            f"Chúng tôi sẽ gửi link thanh toán ngay khi hàng về tới chi nhánh!"
        ),
        action_url="/profile?tab=preorders",
        action_label="Theo dõi đơn đặt trước",
        related_id=row.id,
    )
    db.commit()

    background_tasks.add_task(
        send_preorder_eta_email,
        row.customer_email,
        row.customer_name,
        row.preorder_code,
        prod_title,
        store_name,
        row.quantity,
        eta_days,
        eta_date_str,
        row.manager_note or row.admin_note,
    )
    row = (
        db.query(PreOrder)
        .options(joinedload(PreOrder.product), joinedload(PreOrder.store))
        .filter(PreOrder.id == preorder_id)
        .first()
    )
    return ApiResponse.ok(data=_serialize_preorder(row))


@router.patch("/preorders/manager/{preorder_id}/send-payment-link")
def manager_send_payment_link(
    preorder_id: str,
    background_tasks: BackgroundTasks,
    store_id: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(require_manager),
):
    target_store_id = _resolve_target_store_id(db, user, store_id)
    row = (
        db.query(PreOrder)
        .filter(PreOrder.id == preorder_id, PreOrder.store_id == target_store_id)
        .with_for_update()
        .first()
    )
    if not row:
        raise AppException(code="ERR_PREORDER_404", message="Không tìm thấy yêu cầu đặt trước", status_code=404)
    if row.status != "ARRIVED_AT_BRANCH":
        raise AppException(code="ERR_PREORDER_STATE", message="Chỉ gửi link thanh toán sau khi hàng đã về kho chi nhánh", status_code=400)

    prod_obj = db.query(Product).filter(Product.id == row.product_id).first()
    store_obj = db.query(Store).filter(Store.id == row.store_id).first()
    now_utc = datetime.utcnow()
    deadline_dt = now_utc + timedelta(days=PAYMENT_WINDOW_DAYS)
    deadline_str = deadline_dt.strftime("%d/%m/%Y %H:%M")

    row.status = "READY_TO_PAY"
    row.payment_token = secrets.token_hex(16)
    row.payment_link_sent_at = now_utc
    row.payment_deadline_at = deadline_dt
    row.updated_at = now_utc

    payment_link = f"{FRONTEND_SHOP_URL}/?preorder={row.preorder_code}"
    store_name = store_obj.name if store_obj else "ProtechStore"
    prod_title = prod_obj.title if prod_obj else "Sản phẩm"

    create_notification(
        db,
        user_id=row.user_id,
        notif_type="PREORDER_PAY_LINK",
        title=f"Hàng đặt trước {row.preorder_code} đã về kho! Thanh toán trong 7 ngày",
        message=(
            f"Sản phẩm {row.quantity} × {prod_title} đã về tới {store_name} và được giữ riêng cho bạn. "
            f"Vui lòng thanh toán trước {deadline_str} (trong vòng 7 ngày); quá hạn chi nhánh có quyền hủy suất đặt trước!"
        ),
        action_url=f"/?preorder={row.preorder_code}",
        action_label="Thanh toán ngay →",
        related_id=row.id,
    )
    db.commit()

    background_tasks.add_task(
        send_preorder_payment_link_email,
        row.customer_email,
        row.customer_name,
        row.preorder_code,
        prod_title,
        store_name,
        row.quantity,
        payment_link,
        deadline_str,
    )
    row = (
        db.query(PreOrder)
        .options(joinedload(PreOrder.product), joinedload(PreOrder.store))
        .filter(PreOrder.id == preorder_id)
        .first()
    )
    return ApiResponse.ok(data=_serialize_preorder(row))


@router.patch("/preorders/manager/{preorder_id}/cancel-overdue")
def manager_cancel_overdue_preorder(
    preorder_id: str,
    background_tasks: BackgroundTasks,
    store_id: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(require_manager),
):
    target_store_id = _resolve_target_store_id(db, user, store_id)
    row = (
        db.query(PreOrder)
        .filter(PreOrder.id == preorder_id, PreOrder.store_id == target_store_id)
        .with_for_update()
        .first()
    )
    if not row:
        raise AppException(code="ERR_PREORDER_404", message="Không tìm thấy yêu cầu đặt trước", status_code=404)
    if row.status != "READY_TO_PAY":
        raise AppException(
            code="ERR_PREORDER_STATE",
            message="Chỉ có thể hủy quá hạn đối với đơn đặt trước đang chờ khách thanh toán (READY_TO_PAY)",
            status_code=400,
        )

    deadline_dt = _resolve_payment_deadline(row)
    now_utc = datetime.utcnow()
    if deadline_dt is None or now_utc < deadline_dt:
        dl_str = deadline_dt.strftime("%d/%m/%Y %H:%M") if deadline_dt else ""
        raise AppException(
            code="ERR_PREORDER_NOT_OVERDUE",
            message=f"Chưa quá hạn thanh toán 7 ngày (hạn chót: {dl_str}). Manager chỉ có quyền hủy sau khi hết 7 ngày kể từ lúc gửi Link Thanh Toán.",
            status_code=400,
        )

    prod_obj = db.query(Product).filter(Product.id == row.product_id).first()
    store_obj = db.query(Store).filter(Store.id == row.store_id).first()
    dl_str = deadline_dt.strftime("%d/%m/%Y %H:%M")
    store_name = store_obj.name if store_obj else "ProtechStore"
    prod_title = prod_obj.title if prod_obj else "Sản phẩm"

    claimed = (
        db.query(PreOrder)
        .filter(PreOrder.id == row.id, PreOrder.status == "READY_TO_PAY")
        .update(
            {
                PreOrder.status: "CANCELLED",
                PreOrder.reject_reason: f"Quá hạn thanh toán 7 ngày (hạn chót {dl_str}) — Quản lý chi nhánh {store_name} đã hủy suất giữ hàng",
                PreOrder.updated_at: now_utc,
            },
            synchronize_session="fetch",
        )
    )
    if claimed != 1:
        db.rollback()
        raise AppException(code="ERR_PREORDER_CONFLICT", message="Trạng thái đơn đặt trước vừa thay đổi. Vui lòng tải lại.", status_code=409)

    record_inventory_log(
        db,
        action_type="STOCK_ADJUST",
        actor=user,
        product=prod_obj,
        store=store_obj,
        quantity_delta=int(row.quantity),
        prev_central_stock=int(prod_obj.stock or 0) if prod_obj else None,
        new_central_stock=int(prod_obj.stock or 0) if prod_obj else None,
        note=(
            f"Manager hủy đơn đặt trước quá hạn thanh toán 7 ngày {row.preorder_code} — "
            f"giải phóng +{row.quantity} máy về tồn bán tự do tại {store_name}"
        ),
    )

    create_notification(
        db,
        user_id=row.user_id,
        notif_type="PREORDER_OVERDUE_CANCELLED",
        title=f"Đơn đặt trước {row.preorder_code} đã bị hủy do quá hạn thanh toán 7 ngày",
        message=(
            f"Quản lý chi nhánh {store_name} đã hủy đơn đặt trước {row.quantity} × {prod_title} "
            f"do quá hạn thanh toán 7 ngày (hạn chót {dl_str}). Suất giữ hàng đã được mở bán tự do trở lại."
        ),
        action_url="/profile?tab=preorders",
        action_label="Xem chi tiết đơn đặt trước",
        related_id=row.id,
    )
    db.commit()

    background_tasks.add_task(
        send_preorder_overdue_cancelled_email,
        row.customer_email,
        row.customer_name,
        row.preorder_code,
        prod_title,
        store_name,
        dl_str,
    )
    row = (
        db.query(PreOrder)
        .options(joinedload(PreOrder.product), joinedload(PreOrder.store))
        .filter(PreOrder.id == preorder_id)
        .first()
    )
    return ApiResponse.ok(data=_serialize_preorder(row))


@router.patch("/preorders/manager/{preorder_id}/reject")
def manager_reject_preorder(
    preorder_id: str,
    payload: PreOrderRejectInput,
    background_tasks: BackgroundTasks,
    store_id: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(require_manager),
):
    target_store_id = _resolve_target_store_id(db, user, store_id)
    row = (
        db.query(PreOrder)
        .filter(PreOrder.id == preorder_id, PreOrder.store_id == target_store_id)
        .with_for_update()
        .first()
    )
    if not row:
        raise AppException(code="ERR_PREORDER_404", message="Không tìm thấy yêu cầu đặt trước", status_code=404)
    if row.status in {"COMPLETED", "CANCELLED", "REJECTED"}:
        raise AppException(code="ERR_PREORDER_STATE", message="Không thể từ chối đơn ở trạng thái này", status_code=400)
    if row.status == "ARRIVED_AT_BRANCH":
        raise AppException(
            code="ERR_PREORDER_STATE",
            message="Hàng đã về kho chi nhánh giữ cho khách — vui lòng gửi Link Thanh Toán cho khách (chỉ được hủy sau khi quá hạn 7 ngày).",
            status_code=400,
        )
    if row.status == "READY_TO_PAY":
        deadline_dt = _resolve_payment_deadline(row)
        if deadline_dt is None or datetime.utcnow() < deadline_dt:
            dl_str = deadline_dt.strftime("%d/%m/%Y %H:%M") if deadline_dt else ""
            raise AppException(
                code="ERR_PREORDER_NOT_OVERDUE",
                message=f"Đơn đang trong hạn thanh toán 7 ngày (hạn chót: {dl_str}) — chỉ được hủy sau khi quá 7 ngày!",
                status_code=400,
            )

    prev_status = row.status
    reason = (payload.reason or "Cửa hàng hiện chưa thể nhập mẫu sản phẩm này").strip()
    now_ts = datetime.utcnow()
    claimed = (
        db.query(PreOrder)
        .filter(PreOrder.id == row.id, PreOrder.status == prev_status)
        .update(
            {PreOrder.status: "REJECTED", PreOrder.reject_reason: reason, PreOrder.updated_at: now_ts},
            synchronize_session="fetch",
        )
    )
    if claimed != 1:
        db.rollback()
        raise AppException(code="ERR_PREORDER_CONFLICT", message="Trạng thái đơn đặt trước vừa thay đổi. Vui lòng tải lại.", status_code=409)

    prod_obj = db.query(Product).filter(Product.id == row.product_id).first()
    store_obj = db.query(Store).filter(Store.id == row.store_id).first()
    prod_title = prod_obj.title if prod_obj else "Sản phẩm"

    if prev_status in RESERVED_PREORDER_STATUSES:
        record_inventory_log(
            db,
            action_type="STOCK_ADJUST",
            actor=user,
            product=prod_obj,
            store=store_obj,
            quantity_delta=int(row.quantity),
            prev_central_stock=int(prod_obj.stock or 0) if prod_obj else None,
            new_central_stock=int(prod_obj.stock or 0) if prod_obj else None,
            note=f"Manager từ chối đơn đặt trước quá hạn {row.preorder_code} — giải phóng +{row.quantity} máy về tồn bán tự do. Lý do: {reason}",
        )

    create_notification(
        db,
        user_id=row.user_id,
        notif_type="PREORDER_REJECTED",
        title=f"Yêu cầu đặt trước {row.preorder_code} bị từ chối",
        message=f"Sản phẩm {prod_title} chưa thể đáp ứng đặt trước. Lý do: {reason}",
        action_url="/profile?tab=preorders",
        action_label="Xem chi tiết",
        related_id=row.id,
    )
    db.commit()
    background_tasks.add_task(
        send_preorder_rejected_email,
        row.customer_email,
        row.customer_name,
        row.preorder_code,
        prod_title,
        reason,
    )
    row = (
        db.query(PreOrder)
        .options(joinedload(PreOrder.product), joinedload(PreOrder.store))
        .filter(PreOrder.id == preorder_id)
        .first()
    )
    return ApiResponse.ok(data=_serialize_preorder(row))


# =====================================================================
# ADMIN PRE-ORDER ENDPOINTS (APPROVE ETA + MARK ARRIVED AT BRANCH)
# =====================================================================

@router.get("/preorders/admin")
def list_admin_preorders(
    status: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    all_rows = (
        db.query(PreOrder)
        .options(joinedload(PreOrder.product), joinedload(PreOrder.store))
        .order_by(PreOrder.updated_at.desc())
        .all()
    )
    counts = {
        "total": len(all_rows),
        "pending_admin": sum(1 for r in all_rows if r.status == "FORWARDED_TO_ADMIN"),
        "waiting_arrival": sum(1 for r in all_rows if r.status in {"ADMIN_APPROVED_ETA", "CUSTOMER_NOTIFIED_ETA"}),
        "action_needed": sum(
            1 for r in all_rows if r.status in {"FORWARDED_TO_ADMIN", "ADMIN_APPROVED_ETA", "CUSTOMER_NOTIFIED_ETA"}
        ),
    }
    filtered = [r for r in all_rows if not status or status == "ALL" or r.status == status]
    return ApiResponse.ok(
        data=[_serialize_preorder(r, include_central_stock=True) for r in filtered],
        meta=counts,
    )


@router.patch("/preorders/admin/{preorder_id}/approve-eta")
def admin_approve_preorder_eta(
    preorder_id: str,
    payload: PreOrderAdminApproveInput,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    row = (
        db.query(PreOrder)
        .filter(PreOrder.id == preorder_id)
        .with_for_update()
        .first()
    )
    if not row:
        raise AppException(code="ERR_PREORDER_404", message="Không tìm thấy yêu cầu đặt trước", status_code=404)
    if row.status not in {"FORWARDED_TO_ADMIN", "PENDING_MANAGER"}:
        raise AppException(code="ERR_PREORDER_STATE", message="Yêu cầu này không ở trạng thái chờ Admin duyệt", status_code=400)

    prod_obj = db.query(Product).filter(Product.id == row.product_id).first()
    store_obj = db.query(Store).filter(Store.id == row.store_id).first()

    c_stock = int(prod_obj.stock or 0) if prod_obj else 0
    from_central = c_stock >= row.quantity
    source_tag = "[NGUỒN: KHO TỔNG]" if from_central else "[NGUỒN: NHÀ CUNG CẤP]"
    eta_days = payload.estimated_days if payload.estimated_days else _suggest_eta_days(c_stock, row.quantity)
    expected_dt = datetime.utcnow() + timedelta(days=eta_days)
    stock_note = (
        f"Kho Tổng còn hàng ({c_stock} máy) — điều chuyển nội bộ dự kiến {eta_days} ngày"
        if from_central
        else f"Kho Tổng hiện hết/thiếu ({c_stock}/{row.quantity}) — nhập bổ sung từ hãng dự kiến {eta_days} ngày"
    )

    row.status = "ADMIN_APPROVED_ETA"
    row.stock_source = "CENTRAL" if from_central else "SUPPLIER"
    row.estimated_days = eta_days
    row.expected_arrival_at = expected_dt
    base_note = (payload.admin_note or "").strip() or stock_note
    row.admin_note = f"{source_tag} {base_note}" if source_tag not in base_note else base_note
    row.updated_at = datetime.utcnow()

    record_inventory_log(
        db,
        action_type="PREORDER_ETA",
        actor=current_admin,
        product=prod_obj,
        store=store_obj,
        quantity_delta=int(row.quantity),
        prev_central_stock=c_stock,
        new_central_stock=c_stock,
        note=(
            f"Admin duyệt đặt trước {row.preorder_code} (+{row.quantity} máy về {store_obj.name if store_obj else 'chi nhánh'}) — "
            f"dự kiến {eta_days} ngày ({expected_dt.strftime('%d/%m/%Y')}). {row.admin_note}"
        ),
    )

    notify_store_managers(
        db,
        store_id=row.store_id,
        notif_type="PREORDER_ETA",
        title=f"Admin đã duyệt đặt trước {row.preorder_code} — Dự kiến {eta_days} ngày",
        message=(
            f"Admin ({current_admin.full_name}) đã duyệt đơn đặt trước {row.quantity} × "
            f"{prod_obj.title if prod_obj else ''} (khách {row.customer_name}). "
            f"Hàng dự kiến về chi nhánh ngày {expected_dt.strftime('%d/%m/%Y')} ({eta_days} ngày). "
            f"Vui lòng bấm gửi thông báo ngày dự kiến cho khách hàng!"
        ),
        action_url="/manager?tab=preorders",
        action_label="Báo khách ngày dự kiến",
        related_id=row.id,
    )
    db.commit()
    row = (
        db.query(PreOrder)
        .options(joinedload(PreOrder.product), joinedload(PreOrder.store))
        .filter(PreOrder.id == preorder_id)
        .first()
    )
    return ApiResponse.ok(data=_serialize_preorder(row, include_central_stock=True))


@router.patch("/preorders/admin/{preorder_id}/mark-arrived")
def admin_mark_preorder_arrived(
    preorder_id: str,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    # Lock PreOrder row cleanly without OUTER JOIN (PostgreSQL-safe)
    row = (
        db.query(PreOrder)
        .filter(PreOrder.id == preorder_id)
        .with_for_update()
        .first()
    )
    if not row:
        raise AppException(code="ERR_PREORDER_404", message="Không tìm thấy yêu cầu đặt trước", status_code=404)
    if row.status not in {"ADMIN_APPROVED_ETA", "CUSTOMER_NOTIFIED_ETA"}:
        raise AppException(
            code="ERR_PREORDER_STATE",
            message="Chỉ có thể xác nhận hàng đã về sau khi Admin đã duyệt báo ngày dự kiến",
            status_code=400,
        )

    # Atomically claim arrival transition before mutating central/branch inventory (safe on SQLite too)
    now_ts = datetime.utcnow()
    claimed = (
        db.query(PreOrder)
        .filter(
            PreOrder.id == row.id,
            PreOrder.status.in_(["ADMIN_APPROVED_ETA", "CUSTOMER_NOTIFIED_ETA"]),
        )
        .update(
            {
                PreOrder.status: "ARRIVED_AT_BRANCH",
                PreOrder.arrived_at: now_ts,
                PreOrder.updated_at: now_ts,
            },
            synchronize_session="fetch",
        )
    )
    if claimed != 1:
        db.rollback()
        raise AppException(
            code="ERR_PREORDER_CONFLICT",
            message="Trạng thái đơn đặt trước vừa được cập nhật bởi thao tác khác. Vui lòng tải lại.",
            status_code=409,
        )

    store_obj = db.query(Store).filter(Store.id == row.store_id).first()
    # Canonical lock order: Product -> StoreInventory
    product = db.query(Product).filter(Product.id == row.product_id).with_for_update().first()
    if not product:
        db.rollback()
        raise AppException(code="ERR_PROD_001", message="Không tìm thấy sản phẩm", status_code=404)

    prev_central = int(product.stock or 0)
    note_upper = (row.admin_note or "").upper()
    if row.stock_source in {"CENTRAL", "SUPPLIER"}:
        is_supplier_source = row.stock_source == "SUPPLIER"
    else:
        is_supplier_source = "[NGUỒN: NHÀ CUNG CẤP]" in note_upper
    if not is_supplier_source:
        if prev_central < row.quantity:
            db.rollback()
            raise AppException(
                code="ERR_WAREHOUSE_STOCK",
                message=f"Kho Tổng hiện chỉ còn {prev_central}/{row.quantity} máy cho đơn đặt trước {row.preorder_code}. Vui lòng nhập thêm vào Kho Tổng trước khi xác nhận xuất hàng.",
                status_code=409,
            )
        product.stock = prev_central - row.quantity
        stock_source_note = f"Xuất {row.quantity} máy từ Kho Tổng ({prev_central} → {product.stock}) giao chi nhánh cho đặt trước {row.preorder_code}"
        delta_central = -row.quantity
    else:
        stock_source_note = f"Nhập mới {row.quantity} máy từ nhà cung cấp giao thẳng chi nhánh cho đặt trước {row.preorder_code} (không trừ Kho Tổng)"
        delta_central = 0

    inv = (
        db.query(StoreInventory)
        .filter(StoreInventory.store_id == row.store_id, StoreInventory.product_id == row.product_id)
        .with_for_update()
        .first()
    )
    if inv:
        inv.stock = int(inv.stock or 0) + row.quantity
        if inv.business_status != "ACTIVE":
            inv.business_status = "ACTIVE"
        inv.updated_at = now_ts
    else:
        db.add(
            StoreInventory(
                store_id=row.store_id,
                product_id=row.product_id,
                stock=row.quantity,
                business_status="ACTIVE",
            )
        )

    record_inventory_log(
        db,
        action_type="PREORDER_ARRIVED",
        actor=current_admin,
        product=product,
        store=store_obj,
        quantity_delta=int(row.quantity),
        prev_central_stock=prev_central,
        new_central_stock=int(product.stock or 0),
        note=stock_source_note,
    )

    notify_store_managers(
        db,
        store_id=row.store_id,
        notif_type="PREORDER_ARRIVED",
        title=f"Hàng đặt trước {row.preorder_code} đã về kho chi nhánh!",
        message=(
            f"Đã nhập +{row.quantity} × {product.title} vào kho {store_obj.name if store_obj else 'chi nhánh'} "
            f"cho khách {row.customer_name}. Vui lòng bấm 'Gửi Link Thanh Toán' để khách hoàn tất đơn hàng!"
        ),
        action_url="/manager?tab=preorders",
        action_label="Gửi Link Thanh Toán cho Khách",
        related_id=row.id,
    )
    db.commit()
    row = (
        db.query(PreOrder)
        .options(joinedload(PreOrder.product), joinedload(PreOrder.store))
        .filter(PreOrder.id == preorder_id)
        .first()
    )
    return ApiResponse.ok(data=_serialize_preorder(row, include_central_stock=True))


@router.patch("/preorders/admin/{preorder_id}/reject")
def admin_reject_preorder(
    preorder_id: str,
    payload: PreOrderRejectInput,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    row = (
        db.query(PreOrder)
        .filter(PreOrder.id == preorder_id)
        .with_for_update()
        .first()
    )
    if not row:
        raise AppException(code="ERR_PREORDER_404", message="Không tìm thấy yêu cầu đặt trước", status_code=404)
    if row.status in {"COMPLETED", "CANCELLED", "REJECTED"}:
        raise AppException(code="ERR_PREORDER_STATE", message="Không thể từ chối đơn ở trạng thái này", status_code=400)
    if row.status == "READY_TO_PAY":
        deadline_dt = _resolve_payment_deadline(row)
        if deadline_dt is None or datetime.utcnow() < deadline_dt:
            dl_str = deadline_dt.strftime("%d/%m/%Y %H:%M") if deadline_dt else ""
            raise AppException(
                code="ERR_PREORDER_NOT_OVERDUE",
                message=f"Đơn đang trong hạn thanh toán 7 ngày (hạn chót: {dl_str}) — chỉ được hủy/từ chối sau khi quá 7 ngày!",
                status_code=400,
            )

    prev_status = row.status
    reason = (payload.reason or "Nhà cung cấp hiện ngừng cung ứng mẫu sản phẩm này").strip()
    now_ts = datetime.utcnow()
    claimed = (
        db.query(PreOrder)
        .filter(PreOrder.id == row.id, PreOrder.status == prev_status)
        .update(
            {PreOrder.status: "REJECTED", PreOrder.reject_reason: reason, PreOrder.updated_at: now_ts},
            synchronize_session="fetch",
        )
    )
    if claimed != 1:
        db.rollback()
        raise AppException(code="ERR_PREORDER_CONFLICT", message="Trạng thái đơn đặt trước vừa thay đổi. Vui lòng tải lại.", status_code=409)

    prod_obj = db.query(Product).filter(Product.id == row.product_id).first()
    store_obj = db.query(Store).filter(Store.id == row.store_id).first()
    prod_title = prod_obj.title if prod_obj else "Sản phẩm"

    if prev_status in RESERVED_PREORDER_STATUSES:
        record_inventory_log(
            db,
            action_type="STOCK_ADJUST",
            actor=current_admin,
            product=prod_obj,
            store=store_obj,
            quantity_delta=int(row.quantity),
            prev_central_stock=int(prod_obj.stock or 0) if prod_obj else None,
            new_central_stock=int(prod_obj.stock or 0) if prod_obj else None,
            note=f"Admin từ chối/hủy đơn đặt trước {row.preorder_code} — giải phóng +{row.quantity} máy về tồn bán tự do. Lý do: {reason}",
        )

    notify_store_managers(
        db,
        store_id=row.store_id,
        notif_type="PREORDER_REJECTED",
        title=f"Admin từ chối đặt trước {row.preorder_code}",
        message=f"Admin ({current_admin.full_name}) từ chối yêu cầu đặt trước {prod_title}. Lý do: {reason}",
        action_url="/manager?tab=preorders",
        action_label="Xem chi tiết",
        related_id=row.id,
    )
    create_notification(
        db,
        user_id=row.user_id,
        notif_type="PREORDER_REJECTED",
        title=f"Yêu cầu đặt trước {row.preorder_code} không thể thực hiện",
        message=f"Rất tiếc, sản phẩm {prod_title} hiện chưa thể nhập về. Lý do: {reason}",
        action_url="/profile?tab=preorders",
        action_label="Xem chi tiết",
        related_id=row.id,
    )
    db.commit()
    background_tasks.add_task(
        send_preorder_rejected_email,
        row.customer_email,
        row.customer_name,
        row.preorder_code,
        prod_title,
        reason,
    )
    row = (
        db.query(PreOrder)
        .options(joinedload(PreOrder.product), joinedload(PreOrder.store))
        .filter(PreOrder.id == preorder_id)
        .first()
    )
    return ApiResponse.ok(data=_serialize_preorder(row, include_central_stock=True))
