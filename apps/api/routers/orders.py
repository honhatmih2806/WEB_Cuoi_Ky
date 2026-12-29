import random
from collections import defaultdict
from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session, joinedload
from core.database import get_db
from core.envelope import ApiResponse
from core.exceptions import AppException
from core.security import ADMIN_ROLES, ROLE_MANAGER, require_admin, require_user
from models.entities import Order, OrderItem, Product, Store, StoreInventory, User
from schemas.dtos import CancelOrderRequest, CheckoutInput, OrderDTO, OrderItemDTO
from services.email_service import send_order_confirmation

router = APIRouter(prefix="/orders", tags=["Orders"])


def format_order_dto(order: Order) -> OrderDTO:
    return OrderDTO(
        id=order.id,
        order_code=order.order_code,
        store_id=order.store_id,
        store_name=order.store.name if order.store else None,
        customer_name=order.customer_name,
        customer_email=order.customer_email,
        customer_phone=order.customer_phone,
        shipping_address=order.shipping_address,
        payment_method=order.payment_method,
        order_status=order.order_status,
        shipping_priority=order.shipping_priority or "NORMAL",
        total_amount=order.total_amount,
        discount_amount=order.discount_amount,
        final_amount=order.final_amount,
        voucher_code=order.voucher_code,
        notes=order.notes,
        cancelled_at=order.cancelled_at.strftime("%d/%m/%Y %H:%M") if order.cancelled_at else None,
        cancel_reason=order.cancel_reason,
        created_at=order.created_at.strftime("%d/%m/%Y %H:%M"),
        items=[
            OrderItemDTO(
                id=i.id,
                product_id=i.product_id,
                product_title=i.product_title,
                product_sku=i.product_sku,
                product_slug=i.product.slug if i.product else None,
                product_thumbnail=i.product.thumbnail if i.product else None,
                unit_price=i.unit_price,
                quantity=i.quantity,
                subtotal=i.subtotal,
            )
            for i in order.items
        ],
    )


def _compute_voucher_discount(code: str, total_amount: int) -> tuple[int, Optional[str]]:
    clean = (code or "").strip().upper()
    if not clean:
        return 0, None
    if clean in ("UTEVIP", "TITANVIP"):
        return min(int(round(total_amount * 0.05)), 2_000_000), clean
    if clean in ("LUXURY", "SYNERGY"):
        return min(int(round(total_amount * 0.10)), 5_000_000), clean
    if clean == "UTETECHSTORE":
        if total_amount < 20_000_000:
            raise AppException(
                code="ERR_VOC_002",
                message="Mã UTETECHSTORE áp dụng cho đơn hàng từ 20.000.000đ trở lên",
                status_code=400,
            )
        return 1_000_000, clean
    raise AppException(code="ERR_VOC_001", message="Mã voucher không hợp lệ", status_code=400)


@router.post("/checkout", response_model=ApiResponse[OrderDTO], status_code=201)
def checkout(payload: CheckoutInput, db: Session = Depends(get_db), user: User = Depends(require_user)):
    store = (
        db.query(Store).filter(Store.id == payload.store_id, Store.is_active == True).first()
        if payload.store_id
        else db.query(Store).filter(Store.is_active == True).order_by(Store.name.asc()).first()
    )
    if not store:
        raise AppException(code="ERR_STORE_001", message="Chi nhánh không tồn tại hoặc đã tạm dừng", status_code=400)

    # Aggregate duplicate product IDs and sort ascending to prevent deadlocks under SELECT ... FOR UPDATE.
    qty_by_product: dict[str, int] = defaultdict(int)
    for item in payload.items:
        qty_by_product[item.product_id] += item.quantity
    sorted_product_ids = sorted(qty_by_product.keys())

    # Pessimistic row-level lock on StoreInventory rows for this branch.
    locked_inventories = (
        db.query(StoreInventory)
        .filter(
            StoreInventory.store_id == store.id,
            StoreInventory.product_id.in_(sorted_product_ids),
        )
        .order_by(StoreInventory.product_id.asc())
        .with_for_update()
        .all()
    )
    inv_map = {inv.product_id: inv for inv in locked_inventories}

    products = db.query(Product).filter(Product.id.in_(sorted_product_ids)).all()
    product_map = {p.id: p for p in products}

    total_amount = 0
    order_items = []
    for pid in sorted_product_ids:
        qty = qty_by_product[pid]
        product = product_map.get(pid)
        if not product:
            db.rollback()
            raise AppException(code="ERR_PROD_001", message="Không tìm thấy sản phẩm", status_code=404)

        inv = inv_map.get(pid)
        if product.business_status == "DISCONTINUED" or not inv or inv.business_status != "ACTIVE" or inv.stock < qty:
            suggestions = (
                db.query(Store.id, Store.code, Store.name, StoreInventory.stock)
                .join(StoreInventory, StoreInventory.store_id == Store.id)
                .filter(
                    StoreInventory.product_id == product.id,
                    StoreInventory.stock >= qty,
                    StoreInventory.business_status == "ACTIVE",
                    Store.is_active == True,
                    Store.id != store.id,
                )
                .all()
            )
            db.rollback()
            raise AppException(
                code="ERR_STOCK_ROUTING",
                message=f"'{product.title}' hiện không đủ hàng tại {store.name} (còn {inv.stock if inv else 0}, cần {qty})",
                status_code=409,
                details={
                    "suggested_stores": [
                        {"id": s.id, "code": s.code, "name": s.name, "stock": s.stock}
                        for s in suggestions
                    ]
                },
            )

        subtotal = product.price * qty
        total_amount += subtotal
        inv.stock -= qty
        inv.updated_at = datetime.utcnow()
        order_items.append((product, qty, subtotal))

    discount, voucher = _compute_voucher_discount(payload.voucher_code or "", total_amount)
    otp = f"{random.randint(0, 999999):06d}"
    priority = (payload.shipping_priority or "NORMAL").upper()
    if priority not in {"NORMAL", "EXPRESS"}:
        priority = "NORMAL"

    order = Order(
        order_code=f"ORD-2026-{random.randint(10000, 99999)}",
        user_id=user.id,
        store_id=store.id,
        customer_name=payload.customer_name.strip(),
        customer_email=payload.customer_email.strip().lower(),
        customer_phone=payload.customer_phone.strip(),
        shipping_address=payload.shipping_address.strip(),
        payment_method=payload.payment_method,
        order_status="PENDING",
        shipping_priority=priority,
        total_amount=total_amount,
        discount_amount=discount,
        final_amount=max(0, total_amount - discount),
        voucher_code=voucher,
        notes=payload.notes,
        order_otp=otp,
        created_at=datetime.utcnow(),
    )
    db.add(order)
    db.flush()
    for product, qty, subtotal in order_items:
        db.add(
            OrderItem(
                order_id=order.id,
                product_id=product.id,
                product_title=product.title[:512],
                product_sku=product.sku,
                unit_price=product.price,
                quantity=qty,
                subtotal=subtotal,
            )
        )

    # Commit transaction BEFORE sending SMTP email so row locks are released immediately.
    db.commit()
    order = (
        db.query(Order)
        .options(joinedload(Order.items), joinedload(Order.store))
        .filter(Order.id == order.id)
        .first()
    )
    send_order_confirmation(order.customer_email, order.order_code, otp)
    return ApiResponse.ok(data=format_order_dto(order))


@router.post("/{order_id}/cancel", response_model=ApiResponse[OrderDTO])
def cancel_order(
    order_id: str,
    payload: Optional[CancelOrderRequest] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_user),
):
    order = (
        db.query(Order)
        .options(joinedload(Order.items), joinedload(Order.store))
        .filter(Order.id == order_id)
        .with_for_update()
        .first()
    )
    if not order:
        raise AppException(code="ERR_ORD_001", message="Không tìm thấy đơn hàng", status_code=404)
    if order.user_id != user.id and user.role not in ADMIN_ROLES:
        raise AppException(code="ERR_AUTH_003", message="Bạn không có quyền hủy đơn hàng này", status_code=403)
    if order.order_status == "CANCELLED":
        raise AppException(code="ERR_ORD_002", message="Đơn hàng này đã được hủy trước đó", status_code=400)
    if order.order_status != "PENDING":
        raise AppException(
            code="ERR_ORD_003",
            message=f"Chỉ có thể hủy đơn ở trạng thái Chờ xác nhận (PENDING). Trạng thái hiện tại: {order.order_status}",
            status_code=400,
        )

    # Restore branch inventory atomically under SELECT ... FOR UPDATE.
    if order.store_id and order.items:
        product_ids = sorted({item.product_id for item in order.items if item.product_id})
        if product_ids:
            locked_invs = (
                db.query(StoreInventory)
                .filter(
                    StoreInventory.store_id == order.store_id,
                    StoreInventory.product_id.in_(product_ids),
                )
                .order_by(StoreInventory.product_id.asc())
                .with_for_update()
                .all()
            )
            inv_map = {inv.product_id: inv for inv in locked_invs}
            for item in order.items:
                if item.product_id and item.product_id in inv_map:
                    inv_map[item.product_id].stock += item.quantity
                    inv_map[item.product_id].updated_at = datetime.utcnow()

    order.order_status = "CANCELLED"
    order.cancelled_at = datetime.utcnow()
    order.cancel_reason = (payload.reason.strip() if payload and payload.reason else None) or "Khách hàng yêu cầu hủy đơn"
    db.commit()
    db.refresh(order)
    return ApiResponse.ok(data=format_order_dto(order))


@router.get("/my-orders", response_model=ApiResponse[List[OrderDTO]])
def my_orders(db: Session = Depends(get_db), user: User = Depends(require_user)):
    rows = (
        db.query(Order)
        .options(joinedload(Order.items).joinedload(OrderItem.product), joinedload(Order.store))
        .filter(Order.user_id == user.id)
        .order_by(Order.created_at.desc())
        .all()
    )
    return ApiResponse.ok(data=[format_order_dto(o) for o in rows])


@router.get("/track/{order_code}", response_model=ApiResponse[OrderDTO])
def track_order(
    order_code: str,
    db: Session = Depends(get_db),
    user: User = Depends(require_user),
):
    order = (
        db.query(Order)
        .options(joinedload(Order.items).joinedload(OrderItem.product), joinedload(Order.store))
        .filter(Order.order_code == order_code.strip().upper())
        .first()
    )
    if not order:
        raise AppException(code="ERR_ORD_001", message="Không tìm thấy đơn hàng", status_code=404)

    # Anti-IDOR ownership & branch isolation check
    is_owner = (
        order.user_id == user.id
        or (order.customer_email or "").strip().lower() == (user.email or "").strip().lower()
    )
    if user.role in ADMIN_ROLES:
        allowed = True
    elif user.role == ROLE_MANAGER:
        allowed = is_owner or (bool(user.store_id) and order.store_id == user.store_id)
    else:
        allowed = is_owner

    if not allowed:
        raise AppException(
            code="ERR_AUTH_003",
            message=(
                "Bạn chỉ được tra cứu đơn hàng thuộc chi nhánh mình quản lý hoặc đơn do bạn đặt."
                if user.role == ROLE_MANAGER
                else "Bạn không có quyền xem đơn hàng của tài khoản khác."
            ),
            status_code=403,
        )

    return ApiResponse.ok(data=format_order_dto(order))


@router.get("", response_model=ApiResponse[List[OrderDTO]])
def list_orders(limit: int = 10, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    rows = (
        db.query(Order)
        .options(joinedload(Order.items).joinedload(OrderItem.product), joinedload(Order.store))
        .order_by(Order.created_at.desc())
        .limit(limit)
        .all()
    )
    return ApiResponse.ok(data=[format_order_dto(o) for o in rows])
