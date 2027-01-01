import random
from collections import defaultdict
from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload
from core.database import get_db
from core.envelope import ApiResponse
from core.exceptions import AppException
from core.security import ADMIN_ROLES, ROLE_MANAGER, ROLE_SHIPPER, require_admin, require_user
from models.entities import CartItem, Order, OrderItem, Product, Promotion, ShippingCarrier, Store, StoreInventory, User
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
        shipping_fee=int(order.shipping_fee or 0),
        final_amount=order.final_amount,
        app_commission_amount=int(order.app_commission_amount or 0),
        voucher_code=order.voucher_code,
        carrier_id=order.carrier_id,
        carrier_name=order.carrier_name,
        shipper_id=order.shipper_id,
        shipper_name=order.shipper.full_name if getattr(order, "shipper", None) else None,
        notes=order.notes,
        cancelled_at=order.cancelled_at.strftime("%d/%m/%Y %H:%M") if order.cancelled_at else None,
        cancel_reason=order.cancel_reason,
        return_reason=order.return_reason,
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


def _compute_voucher_discount(
    db: Session, code: str, total_amount: int, shipping_fee: int, store_id: Optional[str] = None
) -> tuple[int, int, Optional[str], float]:
    """Return (total_discount, shipping_discount, normalized_code, app_commission_rate)."""
    clean = (code or "").strip().upper()
    if not clean:
        return 0, 0, None, 5.0
    promo = db.query(Promotion).filter(Promotion.code == clean).first()
    if promo:
        if not promo.is_active:
            raise AppException(
                code="ERR_VOC_001",
                message=f"Mã khuyến mãi '{clean}' hiện đang tạm ngưng hoặc đã hết hạn",
                status_code=400,
            )
        if promo.store_id and store_id and promo.store_id != store_id:
            raise AppException(
                code="ERR_VOC_STORE",
                message=f"Mã khuyến mãi '{clean}' chỉ áp dụng riêng cho chi nhánh phát hành",
                status_code=400,
            )
        if total_amount < int(promo.min_order_amount or 0):
            raise AppException(
                code="ERR_VOC_002",
                message=f"Mã {clean} áp dụng cho đơn hàng từ {int(promo.min_order_amount):,}đ trở lên",
                status_code=400,
            )
        max_cap = int(promo.max_discount) if (promo.max_discount is not None and int(promo.max_discount) > 0) else None
        ship_disc = 0
        if promo.discount_type == "SHIPPING_PERCENT":
            pct = min(100.0, max(0.0, float(promo.discount_value or 0)))
            raw = int(round(shipping_fee * (pct / 100.0)))
            disc = min(raw, max_cap if max_cap is not None else shipping_fee, shipping_fee)
            ship_disc = disc
        elif promo.discount_type == "FIXED_AMOUNT":
            raw = max(0, int(promo.discount_value or 0))
            disc = min(raw, max_cap if max_cap is not None else total_amount, total_amount)
        else:
            pct = min(100.0, max(0.0, float(promo.discount_value or 0)))
            raw = int(round(total_amount * (pct / 100.0)))
            disc = min(raw, max_cap if max_cap is not None else total_amount, total_amount)
        comm_rate = float(promo.app_commission_rate) if promo.app_commission_rate is not None else 5.0
        return disc, ship_disc, clean, comm_rate
    raise AppException(code="ERR_VOC_001", message="Mã voucher không hợp lệ hoặc đã hết hạn", status_code=400)


@router.post("/checkout", response_model=ApiResponse[OrderDTO], status_code=201)
def checkout(payload: CheckoutInput, db: Session = Depends(get_db), user: User = Depends(require_user)):
    from services.preorder_reservation import (
        PREORDER_PAYMENT_WINDOW_DAYS,
        get_reserved_qty_for_store_product,
        get_reserved_stock_map,
        resolve_payment_deadline,
    )

    locked_preorder = None
    effective_store_id = payload.store_id
    if payload.preorder_code:
        from models.entities import PreOrder
        locked_preorder = (
            db.query(PreOrder)
            .filter(
                PreOrder.preorder_code == payload.preorder_code.strip().upper(),
                PreOrder.user_id == user.id,
            )
            .with_for_update()
            .first()
        )
        if not locked_preorder:
            raise AppException(
                code="ERR_PREORDER_404",
                message="Không tìm thấy mã đặt trước hợp lệ thuộc tài khoản của bạn",
                status_code=404,
            )
        if locked_preorder.status != "READY_TO_PAY":
            raise AppException(
                code="ERR_PREORDER_NOT_READY",
                message="Đơn đặt trước này chưa sẵn sàng thanh toán hoặc đã hoàn tất",
                status_code=400,
            )
        deadline_dt = resolve_payment_deadline(locked_preorder)
        if deadline_dt and datetime.utcnow() >= deadline_dt:
            raise AppException(
                code="ERR_PREORDER_EXPIRED",
                message=f"Đơn đặt trước {locked_preorder.preorder_code} đã quá thời hạn thanh toán {PREORDER_PAYMENT_WINDOW_DAYS} ngày (hạn cuối {deadline_dt.strftime('%d/%m/%Y %H:%M')}).",
                status_code=400,
            )
        if payload.store_id and payload.store_id != locked_preorder.store_id:
            raise AppException(
                code="ERR_PREORDER_STORE_LOCKED",
                message="Đơn đặt trước bắt buộc thanh toán và nhận hàng tại đúng chi nhánh đã đăng ký đặt trước",
                status_code=400,
            )
        effective_store_id = locked_preorder.store_id

    store = (
        db.query(Store).filter(Store.id == effective_store_id, Store.is_active == True).first()
        if effective_store_id
        else db.query(Store).filter(Store.is_active == True).order_by(Store.name.asc()).first()
    )
    if not store:
        raise AppException(code="ERR_STORE_001", message="Chi nhánh không tồn tại hoặc đã tạm dừng", status_code=400)

    # Aggregate duplicate product IDs and sort ascending to prevent deadlocks under SELECT ... FOR UPDATE.
    qty_by_product: dict[str, int] = defaultdict(int)
    for item in payload.items:
        qty_by_product[item.product_id] += item.quantity

    # Enforce exact product & quantity lock when paying for a pre-order
    if locked_preorder is not None:
        if len(qty_by_product) != 1 or qty_by_product.get(locked_preorder.product_id) != int(locked_preorder.quantity or 0):
            db.rollback()
            raise AppException(
                code="ERR_PREORDER_ITEMS_MISMATCH",
                message=f"Đơn thanh toán đặt trước {locked_preorder.preorder_code} phải khớp chính xác sản phẩm và số lượng ({locked_preorder.quantity}) đã đặt trước.",
                status_code=400,
            )

    sorted_product_ids = sorted(qty_by_product.keys())

    # Canonical lock order: Product (id ASC) FIRST -> StoreInventory (product_id ASC) SECOND
    # Prevents deadlocks with admin/preorder/order_state flows and lost updates on sold_count.
    products = (
        db.query(Product)
        .filter(Product.id.in_(sorted_product_ids))
        .order_by(Product.id.asc())
        .with_for_update()
        .all()
    )
    product_map = {p.id: p for p in products}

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

    exclude_preorder_id = locked_preorder.id if locked_preorder else None

    total_amount = 0
    order_items = []
    now_ts = datetime.utcnow()
    for pid in sorted_product_ids:
        qty = qty_by_product[pid]
        product = product_map.get(pid)
        if not product:
            db.rollback()
            raise AppException(code="ERR_PROD_001", message="Không tìm thấy sản phẩm", status_code=404)

        inv = inv_map.get(pid)
        reserved_others = (
            get_reserved_qty_for_store_product(db, store.id, pid, exclude_preorder_id=exclude_preorder_id)
            if inv
            else 0
        )
        available_for_checkout = max(0, int(inv.stock or 0) - reserved_others) if inv else 0

        if product.business_status == "DISCONTINUED" or not inv or inv.business_status != "ACTIVE" or available_for_checkout < qty:
            raw_suggestions = (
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
            res_map = get_reserved_stock_map(db, [product.id], exclude_preorder_id=exclude_preorder_id)
            suggestions = []
            for s in raw_suggestions:
                s_avail = max(0, int(s.stock or 0) - res_map.get((s.id, product.id), 0))
                if s_avail >= qty:
                    suggestions.append({"id": s.id, "code": s.code, "name": s.name, "stock": s_avail})
            db.rollback()
            if product.business_status == "DISCONTINUED" or (inv and inv.business_status == "DISCONTINUED"):
                err_msg = f"'{product.title}' đã ngừng kinh doanh tại {store.name}"
            elif not inv or inv.business_status == "PAUSED":
                err_msg = f"'{product.title}' hiện đang tạm ngưng bán tại {store.name}"
            else:
                err_msg = f"'{product.title}' hiện không đủ hàng bán tự do tại {store.name} (còn {available_for_checkout}, cần {qty})"
            raise AppException(
                code="ERR_STOCK_ROUTING",
                message=err_msg,
                status_code=409,
                details={"suggested_stores": suggestions},
            )

        # Atomic conditional stock deduction (prevents overselling on MySQL, PostgreSQL AND SQLite)
        deducted = (
            db.query(StoreInventory)
            .filter(
                StoreInventory.id == inv.id,
                StoreInventory.business_status == "ACTIVE",
                StoreInventory.stock >= qty + reserved_others,
            )
            .update(
                {
                    StoreInventory.stock: StoreInventory.stock - qty,
                    StoreInventory.updated_at: now_ts,
                },
                synchronize_session="fetch",
            )
        )
        if deducted != 1:
            db.rollback()
            raise AppException(
                code="ERR_STOCK_ROUTING",
                message=f"Tồn kho của '{product.title}' tại {store.name} vừa thay đổi. Vui lòng thử lại.",
                status_code=409,
            )

        db.query(Product).filter(Product.id == product.id).update(
            {Product.sold_count: func.coalesce(Product.sold_count, 0) + qty},
            synchronize_session="fetch",
        )

        subtotal = product.price * qty
        total_amount += subtotal
        order_items.append((product, qty, subtotal))

    otp = f"{random.randint(0, 999999):06d}"
    priority = (payload.shipping_priority or "NORMAL").upper()
    if priority not in {"NORMAL", "EXPRESS"}:
        priority = "NORMAL"

    if payload.carrier_id:
        carrier = (
            db.query(ShippingCarrier)
            .filter(ShippingCarrier.id == payload.carrier_id, ShippingCarrier.is_active == True)
            .first()
        )
        if not carrier:
            db.rollback()
            raise AppException(
                code="ERR_CARRIER_404",
                message="Đơn vị vận chuyển được chọn không tồn tại hoặc đã tạm ngưng hoạt động",
                status_code=400,
            )
    else:
        carrier = (
            db.query(ShippingCarrier)
            .filter(ShippingCarrier.is_active == True)
            .order_by(ShippingCarrier.base_fee.asc())
            .first()
        )
    shipping_fee = (int(carrier.express_fee) if priority == "EXPRESS" else int(carrier.base_fee)) if carrier else 0
    discount, shipping_discount, voucher, commission_rate = _compute_voucher_discount(
        db, payload.voucher_code or "", total_amount, shipping_fee, store_id=store.id
    )
    final_amount = max(0, total_amount + shipping_fee - discount)
    app_commission = int(round(total_amount * (commission_rate / 100.0)))

    now_utc = datetime.utcnow()
    order_code = None
    for _ in range(10):
        candidate = f"ORD-{now_utc.year}-{random.randint(10000, 99999)}"
        if not db.query(Order.id).filter(Order.order_code == candidate).first():
            order_code = candidate
            break
    if not order_code:
        import uuid as _uuid
        order_code = f"ORD-{now_utc.year}-{_uuid.uuid4().hex[:6].upper()}"

    order = Order(
        order_code=order_code,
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
        shipping_discount_amount=shipping_discount,
        shipping_fee=shipping_fee,
        final_amount=final_amount,
        app_commission_amount=app_commission,
        voucher_code=voucher,
        carrier_id=carrier.id if carrier else None,
        carrier_name=carrier.name if carrier else None,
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

    # Clear user's persistent DB cart after successful order (only for normal cart checkout, not standalone preorder payment)
    if not locked_preorder:
        db.query(CartItem).filter(CartItem.user_id == user.id).delete()
    else:
        locked_preorder.status = "COMPLETED"
        locked_preorder.converted_order_id = order.id
        locked_preorder.converted_order_code = order.order_code
        locked_preorder.updated_at = datetime.utcnow()

    # Commit transaction BEFORE sending SMTP email so row locks are released immediately.
    db.commit()
    order = (
        db.query(Order)
        .options(joinedload(Order.items).joinedload(OrderItem.product), joinedload(Order.store), joinedload(Order.shipper))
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
    # Lock Order row cleanly without OUTER JOIN (PostgreSQL-safe)
    order = (
        db.query(Order)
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

    from services.order_state import atomic_transition_order_status, restore_order_inventory

    reason = (payload.reason.strip() if payload and payload.reason else None) or "Khách hàng yêu cầu hủy đơn"
    # Claim transition atomically before restoring stock (prevents double-restore on SQLite/MySQL/PG)
    atomic_transition_order_status(
        db,
        order.id,
        "PENDING",
        "CANCELLED",
        extra_updates={
            Order.cancelled_at: datetime.utcnow(),
            Order.cancel_reason: reason,
        },
    )
    restore_order_inventory(db, order)

    db.commit()
    order = (
        db.query(Order)
        .options(joinedload(Order.items).joinedload(OrderItem.product), joinedload(Order.store), joinedload(Order.shipper))
        .filter(Order.id == order_id)
        .first()
    )
    return ApiResponse.ok(data=format_order_dto(order))


@router.post("/{order_id}/return-request", response_model=ApiResponse[OrderDTO])
def request_return_order(
    order_id: str,
    payload: Optional[CancelOrderRequest] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_user),
):
    # Lock Order row cleanly without OUTER JOIN (PostgreSQL-safe)
    order = (
        db.query(Order)
        .filter(Order.id == order_id)
        .with_for_update()
        .first()
    )
    if not order:
        raise AppException(code="ERR_ORD_001", message="Không tìm thấy đơn hàng", status_code=404)
    if order.user_id != user.id and user.role not in ADMIN_ROLES:
        raise AppException(code="ERR_AUTH_003", message="Bạn không có quyền gửi yêu cầu hoàn trả đơn này", status_code=403)
    if order.order_status != "DELIVERED":
        raise AppException(code="ERR_ORD_RET", message="Chỉ có thể yêu cầu Trả hàng - Hoàn tiền với đơn đã giao thành công", status_code=400)

    from services.order_state import atomic_transition_order_status

    reason = (payload.reason.strip() if payload and payload.reason else None) or "Khách hàng yêu cầu trả hàng - hoàn tiền"
    atomic_transition_order_status(
        db,
        order.id,
        "DELIVERED",
        "RETURN_REQUESTED",
        extra_updates={Order.return_reason: reason},
    )
    db.commit()
    order = (
        db.query(Order)
        .options(joinedload(Order.items).joinedload(OrderItem.product), joinedload(Order.store), joinedload(Order.shipper))
        .filter(Order.id == order_id)
        .first()
    )
    return ApiResponse.ok(data=format_order_dto(order))


@router.get("/my-orders", response_model=ApiResponse[List[OrderDTO]])
def my_orders(db: Session = Depends(get_db), user: User = Depends(require_user)):
    rows = (
        db.query(Order)
        .options(joinedload(Order.items).joinedload(OrderItem.product), joinedload(Order.store), joinedload(Order.shipper))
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
        .options(joinedload(Order.items).joinedload(OrderItem.product), joinedload(Order.store), joinedload(Order.shipper))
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
    elif user.role == ROLE_SHIPPER:
        allowed = is_owner or order.shipper_id == user.id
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
        .options(joinedload(Order.items).joinedload(OrderItem.product), joinedload(Order.store), joinedload(Order.shipper))
        .order_by(Order.created_at.desc())
        .limit(limit)
        .all()
    )
    return ApiResponse.ok(data=[format_order_dto(o) for o in rows])
