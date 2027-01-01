from datetime import datetime
from typing import Any, Optional
from sqlalchemy import case, func
from sqlalchemy.orm import Session

from core.exceptions import AppException
from models.entities import Order, OrderItem, Product, StoreInventory

# Strict state-transition graph preventing stock duplication & invalid jumps.
ALLOWED_ORDER_TRANSITIONS: dict[str, set[str]] = {
    "PENDING": {"PROCESSING", "CANCELLED"},
    "PROCESSING": {"SHIPPED", "CANCELLED"},
    "SHIPPED": {"DELIVERED", "RETURNED"},
    "DELIVERED": {"RETURN_REQUESTED"},
    "RETURN_REQUESTED": {"RETURNED", "DELIVERED"},
    "CANCELLED": set(),
    "RETURNED": set(),
}

ALLOWED_SHIPPER_TRANSITIONS: dict[str, set[str]] = {
    "PROCESSING": {"SHIPPED"},
    "SHIPPED": {"DELIVERED", "RETURNED"},
    "RETURN_REQUESTED": {"RETURNED"},
}

TERMINAL_ORDER_STATUSES = {"CANCELLED", "RETURNED"}


def compute_order_merchandise_revenue(order: Order) -> tuple[int, int]:
    """
    Compute (merchandise_revenue, product_discount) consistently across all dashboards & analytics.
    Excludes pass-through shipping fees and shipping-only discounts (e.g. FREESHIP50).
    """
    total_disc = max(0, int(order.discount_amount or 0))
    ship_disc = max(0, int(getattr(order, "shipping_discount_amount", 0) or 0))
    prod_disc = max(0, total_disc - min(total_disc, ship_disc))
    merch_gross = int(order.total_amount or 0)
    if merch_gross > 0:
        return max(0, merch_gross - prod_disc), prod_disc
    return max(0, int(order.final_amount or 0) - max(0, int(order.shipping_fee or 0))), prod_disc

STATUS_LABELS_VI = {
    "PENDING": "Chờ xác nhận",
    "PROCESSING": "Đang đóng gói / xử lý",
    "SHIPPED": "Đang giao hàng",
    "DELIVERED": "Đã giao thành công",
    "RETURN_REQUESTED": "Yêu cầu trả hàng",
    "RETURNED": "Đã hoàn trả",
    "CANCELLED": "Đã hủy",
}


def validate_order_transition(prev_status: str, next_status: str, actor: str = "staff") -> None:
    """Validate order status transition and raise 400 AppException on illegal jump."""
    prev = (prev_status or "").upper()
    nxt = (next_status or "").upper()

    if prev == nxt:
        return

    if prev in TERMINAL_ORDER_STATUSES:
        raise AppException(
            code="ERR_ORD_STATE",
            message=f"Đơn hàng đang ở trạng thái cuối ({STATUS_LABELS_VI.get(prev, prev)}) nên không thể chuyển sang trạng thái khác.",
            status_code=400,
        )

    table = ALLOWED_SHIPPER_TRANSITIONS if actor == "shipper" else ALLOWED_ORDER_TRANSITIONS
    allowed = table.get(prev, set())
    if nxt not in allowed:
        prev_vi = STATUS_LABELS_VI.get(prev, prev)
        nxt_vi = STATUS_LABELS_VI.get(nxt, nxt)
        raise AppException(
            code="ERR_ORD_STATE",
            message=f"Không thể chuyển trạng thái đơn hàng từ '{prev_vi}' sang '{nxt_vi}'.",
            status_code=400,
        )


def atomic_transition_order_status(
    db: Session,
    order_id: str,
    prev_status: str,
    next_status: str,
    extra_updates: Optional[dict[Any, Any]] = None,
    store_id: Optional[str] = None,
) -> None:
    """
    Atomically claim an order status transition via conditional UPDATE ... WHERE order_status = prev_status.
    Prevents double-restore and race conditions across MySQL, PostgreSQL, AND SQLite (which ignores FOR UPDATE).
    """
    updates: dict[Any, Any] = {Order.order_status: next_status}
    if extra_updates:
        updates.update(extra_updates)

    q = db.query(Order).filter(Order.id == order_id, Order.order_status == prev_status)
    if store_id is not None:
        q = q.filter(Order.store_id == store_id)

    updated = q.update(updates, synchronize_session="fetch")
    if updated != 1:
        db.rollback()
        raise AppException(
            code="ERR_ORD_CONFLICT",
            message="Trạng thái đơn hàng vừa được cập nhật bởi thao tác khác. Vui lòng tải lại trang.",
            status_code=409,
        )


def restore_order_inventory(db: Session, order: Order) -> None:
    """
    Restore order items back to branch StoreInventory (or Product.stock if unassigned)
    and decrement Product.sold_count atomically.
    Canonical lock order: Product (id ASC) -> StoreInventory (product_id ASC) to prevent deadlocks.
    """
    items = db.query(OrderItem).filter(OrderItem.order_id == order.id).all()
    if not items:
        return

    qty_by_pid: dict[str, int] = {}
    for item in items:
        if not item.product_id:
            continue
        q = max(0, int(item.quantity or 0))
        if q > 0:
            qty_by_pid[item.product_id] = qty_by_pid.get(item.product_id, 0) + q

    pids = sorted(qty_by_pid.keys())
    if not pids:
        return

    # 1. Lock Product rows FIRST (deterministic ascending ID order)
    prods = (
        db.query(Product)
        .filter(Product.id.in_(pids))
        .order_by(Product.id.asc())
        .with_for_update()
        .all()
    )
    prod_map = {p.id: p for p in prods}

    # 2. Lock StoreInventory rows SECOND (deterministic ascending product_id order)
    inv_map: dict[str, StoreInventory] = {}
    if order.store_id:
        invs = (
            db.query(StoreInventory)
            .filter(StoreInventory.store_id == order.store_id, StoreInventory.product_id.in_(pids))
            .order_by(StoreInventory.product_id.asc())
            .with_for_update()
            .all()
        )
        inv_map = {inv.product_id: inv for inv in invs}

    from models.entities import Store
    from services.inventory_log_service import record_inventory_log

    store_obj = db.query(Store).filter(Store.id == order.store_id).first() if order.store_id else None
    now = datetime.utcnow()
    for pid in pids:
        qty = qty_by_pid[pid]
        prod_obj = prod_map.get(pid)
        if pid in inv_map:
            db.query(StoreInventory).filter(StoreInventory.id == inv_map[pid].id).update(
                {
                    StoreInventory.stock: func.coalesce(StoreInventory.stock, 0) + qty,
                    StoreInventory.updated_at: now,
                },
                synchronize_session="fetch",
            )
            record_inventory_log(
                db,
                action_type="STOCK_ADJUST",
                product=prod_obj,
                store=store_obj,
                quantity_delta=qty,
                prev_central_stock=int(prod_obj.stock or 0) if prod_obj else None,
                new_central_stock=int(prod_obj.stock or 0) if prod_obj else None,
                note=f"Hoàn +{qty} máy về kho {store_obj.name if store_obj else 'chi nhánh'} do hủy/trả đơn {order.order_code}",
            )
        elif prod_obj is not None:
            prev_c = int(prod_obj.stock or 0)
            db.query(Product).filter(Product.id == pid).update(
                {Product.stock: func.coalesce(Product.stock, 0) + qty},
                synchronize_session="fetch",
            )
            record_inventory_log(
                db,
                action_type="STOCK_ADJUST",
                product=prod_obj,
                store=store_obj,
                quantity_delta=qty,
                prev_central_stock=prev_c,
                new_central_stock=prev_c + qty,
                note=f"Hoàn +{qty} máy về Kho Tổng do hủy/trả đơn {order.order_code} (chi nhánh cũ đã gỡ gán)",
            )

        if prod_obj is not None:
            db.query(Product).filter(Product.id == pid).update(
                {
                    Product.sold_count: case(
                        (func.coalesce(Product.sold_count, 0) >= qty, func.coalesce(Product.sold_count, 0) - qty),
                        else_=0,
                    )
                },
                synchronize_session="fetch",
            )
