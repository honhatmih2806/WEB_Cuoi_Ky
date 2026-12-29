from typing import Optional
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, joinedload

from core.database import get_db
from core.envelope import ApiResponse
from core.exceptions import AppException
from core.security import ADMIN_ROLES, ROLE_MANAGER, require_shipper
from models.entities import Order, User
from routers.orders import format_order_dto

router = APIRouter(prefix="/shipper", tags=["Shipper"])


class ShipperStatusInput(BaseModel):
    order_status: str = Field(..., pattern="^(SHIPPED|DELIVERED|RETURNED)$")
    note: Optional[str] = Field(default=None, max_length=300)


@router.get("/orders")
def shipper_orders(
    status: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    user: User = Depends(require_shipper),
):
    q = db.query(Order).options(joinedload(Order.items), joinedload(Order.store), joinedload(Order.shipper))
    if user.role not in {ROLE_MANAGER, *ADMIN_ROLES}:
        q = q.filter(Order.shipper_id == user.id)
    else:
        q = q.filter(Order.shipper_id.isnot(None))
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
    order = (
        db.query(Order)
        .options(joinedload(Order.items), joinedload(Order.store), joinedload(Order.shipper))
        .filter(Order.id == order_id)
        .first()
    )
    if not order:
        raise AppException(code="ERR_ORD_404", message="Không tìm thấy đơn hàng", status_code=404)
    if user.role not in {ROLE_MANAGER, *ADMIN_ROLES} and order.shipper_id != user.id:
        raise AppException(code="ERR_AUTH_003", message="Đơn hàng này không được phân công cho bạn", status_code=403)
    if order.order_status in {"CANCELLED", "RETURNED"}:
        raise AppException(code="ERR_ORD_STATE", message="Không thể cập nhật đơn đã hủy hoặc đã hoàn trả", status_code=400)

    order.order_status = payload.order_status
    if payload.note:
        order.notes = f"{order.notes + ' | ' if order.notes else ''}[Shipper]: {payload.note.strip()}"
    db.commit()
    db.refresh(order)
    return ApiResponse.ok(data=format_order_dto(order).model_dump())


@router.get("/stats")
def shipper_stats(db: Session = Depends(get_db), user: User = Depends(require_shipper)):
    q = db.query(Order)
    if user.role not in {ROLE_MANAGER, *ADMIN_ROLES}:
        q = q.filter(Order.shipper_id == user.id)
    else:
        q = q.filter(Order.shipper_id.isnot(None))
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
