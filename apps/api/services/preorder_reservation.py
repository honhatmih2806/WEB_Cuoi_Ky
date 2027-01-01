from datetime import datetime, timedelta
from typing import Dict, Iterable, Optional, Tuple
from sqlalchemy import func
from sqlalchemy.orm import Session

from models.entities import PreOrder

# Pre-orders whose stock has already arrived at the branch and is held exclusively
# for the pre-order customer until they either complete payment (COMPLETED) or cancel/reject.
RESERVED_PREORDER_STATUSES = ("ARRIVED_AT_BRANCH", "READY_TO_PAY")
PREORDER_PAYMENT_WINDOW_DAYS = 7


def resolve_payment_deadline(po: PreOrder) -> Optional[datetime]:
    """Return the UTC payment deadline for a READY_TO_PAY pre-order (7 days from link sent)."""
    if po.payment_deadline_at:
        return po.payment_deadline_at
    if po.status == "READY_TO_PAY":
        base = po.payment_link_sent_at or po.updated_at or po.created_at
        if base:
            return base + timedelta(days=PREORDER_PAYMENT_WINDOW_DAYS)
    return None


def get_reserved_stock_map(
    db: Session,
    product_ids: Iterable[str],
    store_id: Optional[str] = None,
    exclude_preorder_id: Optional[str] = None,
) -> Dict[Tuple[str, str], int]:
    """
    Returns {(store_id, product_id): reserved_qty} for arrived pre-orders waiting for payment.
    Normal shopping carts do NOT reserve stock — only arrived pre-orders hold stock.
    """
    pids = list({pid for pid in product_ids if pid})
    if not pids:
        return {}

    q = (
        db.query(
            PreOrder.store_id,
            PreOrder.product_id,
            func.coalesce(func.sum(PreOrder.quantity), 0),
        )
        .filter(
            PreOrder.product_id.in_(pids),
            PreOrder.status.in_(RESERVED_PREORDER_STATUSES),
        )
    )
    if store_id:
        q = q.filter(PreOrder.store_id == store_id)
    if exclude_preorder_id:
        q = q.filter(PreOrder.id != exclude_preorder_id)

    rows = q.group_by(PreOrder.store_id, PreOrder.product_id).all()
    return {
        (sid, pid): max(0, int(qty or 0))
        for sid, pid, qty in rows
        if sid and pid and int(qty or 0) > 0
    }


def get_reserved_qty_for_store_product(
    db: Session,
    store_id: str,
    product_id: str,
    exclude_preorder_id: Optional[str] = None,
) -> int:
    q = (
        db.query(func.coalesce(func.sum(PreOrder.quantity), 0))
        .filter(
            PreOrder.store_id == store_id,
            PreOrder.product_id == product_id,
            PreOrder.status.in_(RESERVED_PREORDER_STATUSES),
        )
    )
    if exclude_preorder_id:
        q = q.filter(PreOrder.id != exclude_preorder_id)
    return max(0, int(q.scalar() or 0))
