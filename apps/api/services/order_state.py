from datetime import datetime
from sqlalchemy.orm import Session

from core.exceptions import AppException
from models.entities import Order, Product, StoreInventory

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


def restore_order_inventory(db: Session, order: Order) -> None:
    """Restore order items back to branch StoreInventory (or Product.stock if unassigned)."""
    if not order.items:
        return
    pids = sorted({i.product_id for i in order.items if i.product_id})
    if not pids:
        return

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

    # Lock all involved Product rows to decrement sold_count (and fallback central stock if branch row removed)
    prods = (
        db.query(Product)
        .filter(Product.id.in_(pids))
        .order_by(Product.id.asc())
        .with_for_update()
        .all()
    )
    prod_map = {p.id: p for p in prods}

    now = datetime.utcnow()
    for item in order.items:
        if not item.product_id:
            continue
        qty = max(0, int(item.quantity or 0))
        if item.product_id in inv_map:
            inv_map[item.product_id].stock = int(inv_map[item.product_id].stock or 0) + qty
            inv_map[item.product_id].updated_at = now
        elif item.product_id in prod_map:
            prod_map[item.product_id].stock = int(prod_map[item.product_id].stock or 0) + qty
        if item.product_id in prod_map:
            prod_map[item.product_id].sold_count = max(0, int(prod_map[item.product_id].sold_count or 0) - qty)
