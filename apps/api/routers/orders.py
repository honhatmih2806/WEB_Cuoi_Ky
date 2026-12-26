import random
from typing import List
from datetime import datetime
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from core.database import get_db
from core.envelope import ApiResponse
from core.exceptions import AppException
from core.security import require_admin, require_user
from models.entities import Order, OrderItem, Product, Store, StoreInventory, User
from schemas.dtos import CheckoutInput, OrderDTO, OrderItemDTO
from services.email_service import send_order_confirmation

router = APIRouter(prefix="/orders", tags=["Orders"])

def format_order_dto(order: Order) -> OrderDTO:
    return OrderDTO(id=order.id, order_code=order.order_code, customer_name=order.customer_name, customer_email=order.customer_email, customer_phone=order.customer_phone, shipping_address=order.shipping_address, payment_method=order.payment_method, order_status=order.order_status, total_amount=order.total_amount, discount_amount=order.discount_amount, final_amount=order.final_amount, voucher_code=order.voucher_code, notes=order.notes, created_at=order.created_at.strftime("%d/%m/%Y %H:%M"), items=[OrderItemDTO(id=i.id, product_id=i.product_id, product_title=i.product_title, product_sku=i.product_sku, unit_price=i.unit_price, quantity=i.quantity, subtotal=i.subtotal) for i in order.items])

@router.post("/checkout", response_model=ApiResponse[OrderDTO], status_code=201)
def checkout(payload: CheckoutInput, db: Session = Depends(get_db), user: User = Depends(require_user)):
    store = db.query(Store).filter(Store.id == payload.store_id, Store.is_active == True).first() if payload.store_id else db.query(Store).filter(Store.is_active == True).first()
    if not store: raise AppException(code="ERR_STORE_001", message="Chi nhánh không tồn tại hoặc đã tạm dừng", status_code=400)
    total_amount = 0; order_items = []
    for item in payload.items:
        product = db.query(Product).filter(Product.id == item.product_id).first()
        inv = db.query(StoreInventory).filter(StoreInventory.store_id == store.id, StoreInventory.product_id == item.product_id).first()
        if not product: raise AppException(code="ERR_PROD_001", message="Không tìm thấy sản phẩm", status_code=404)
        if product.business_status == "DISCONTINUED" or not inv or inv.business_status != "ACTIVE" or inv.stock < item.quantity:
            suggestions = db.query(Store.code, Store.name, StoreInventory.stock).join(StoreInventory, StoreInventory.store_id == Store.id).filter(StoreInventory.product_id == product.id, StoreInventory.stock >= item.quantity, StoreInventory.business_status == "ACTIVE", Store.id != store.id).all()
            raise AppException(code="ERR_STOCK_ROUTING", message=f"{product.title} không đủ hàng tại chi nhánh đã chọn", status_code=409, details={"suggested_stores": [{"code": s.code, "name": s.name, "stock": s.stock} for s in suggestions]})
        subtotal = product.price * item.quantity; total_amount += subtotal; inv.stock -= item.quantity; order_items.append((product, item.quantity, subtotal))
    discount = 0; voucher = None; code = (payload.voucher_code or "").strip().upper()
    if code in ("UTEVIP", "TITANVIP"): discount = min(int(total_amount * .05), 2000000); voucher = code
    elif code in ("LUXURY", "SYNERGY"): discount = min(int(total_amount * .10), 5000000); voucher = code
    elif code == "UTETECHSTORE" and total_amount >= 20000000: discount = 1000000; voucher = code
    elif code: raise AppException(code="ERR_VOC_001", message="Mã voucher không hợp lệ", status_code=400)
    otp = f"{random.randint(0, 999999):06d}"
    order = Order(order_code=f"ORD-2026-{random.randint(10000,99999)}", user_id=user.id, store_id=store.id, customer_name=payload.customer_name, customer_email=payload.customer_email, customer_phone=payload.customer_phone, shipping_address=payload.shipping_address, payment_method=payload.payment_method, order_status="PROCESSING", total_amount=total_amount, discount_amount=discount, final_amount=max(0, total_amount-discount), voucher_code=voucher, notes=payload.notes, order_otp=otp, created_at=datetime.utcnow())
    db.add(order); db.flush()
    for product, qty, subtotal in order_items:
        db.add(OrderItem(order_id=order.id, product_id=product.id, product_title=product.title, product_sku=product.sku, unit_price=product.price, quantity=qty, subtotal=subtotal))
    db.commit(); db.refresh(order); send_order_confirmation(order.customer_email, order.order_code, otp)
    return ApiResponse.ok(data=format_order_dto(order))

@router.get("/my-orders", response_model=ApiResponse[List[OrderDTO]])
def my_orders(db: Session = Depends(get_db), user: User = Depends(require_user)):
    return ApiResponse.ok(data=[format_order_dto(o) for o in db.query(Order).filter(Order.user_id == user.id).order_by(Order.created_at.desc()).all()])

@router.get("/track/{order_code}", response_model=ApiResponse[OrderDTO])
def track_order(order_code: str, db: Session = Depends(get_db)):
    order = db.query(Order).filter(Order.order_code == order_code.strip().upper()).first()
    if not order: raise AppException(code="ERR_ORD_001", message="Không tìm thấy đơn hàng", status_code=404)
    return ApiResponse.ok(data=format_order_dto(order))

@router.get("", response_model=ApiResponse[List[OrderDTO]])
def list_orders(limit: int = 10, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return ApiResponse.ok(data=[format_order_dto(o) for o in db.query(Order).order_by(Order.created_at.desc()).limit(limit).all()])
