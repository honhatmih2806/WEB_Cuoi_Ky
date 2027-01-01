from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from core.database import get_db
from core.envelope import ApiResponse
from core.exceptions import AppException
from core.security import require_user
from core.validators import validate_vietnamese_address, validate_vietnamese_phone
from models.entities import CartItem, Product, RecentlyViewed, User, UserAddress, Wishlist
from routers.products import format_product_list_item

router = APIRouter(prefix="/user", tags=["User Features"])


# ---------------- ADDRESSES ----------------

class AddressInput(BaseModel):
    recipient_name: str = Field(..., min_length=2, max_length=150)
    phone: str
    province_name: Optional[str] = None
    district_name: Optional[str] = None
    ward_name: Optional[str] = None
    street_detail: Optional[str] = None
    full_address: str
    is_default: bool = False

    @field_validator("phone")
    @classmethod
    def check_phone(cls, v: str) -> str:
        return validate_vietnamese_phone(v)

    @field_validator("full_address")
    @classmethod
    def check_addr(cls, v: str) -> str:
        return validate_vietnamese_address(v)


def _fmt_addr(a: UserAddress) -> dict:
    return {
        "id": a.id,
        "recipient_name": a.recipient_name,
        "phone": a.phone,
        "province_name": a.province_name,
        "district_name": a.district_name,
        "ward_name": a.ward_name,
        "street_detail": a.street_detail,
        "full_address": a.full_address,
        "is_default": a.is_default,
        "created_at": a.created_at.strftime("%d/%m/%Y %H:%M") if a.created_at else None,
    }


@router.get("/addresses")
def list_addresses(db: Session = Depends(get_db), user: User = Depends(require_user)):
    rows = (
        db.query(UserAddress)
        .filter(UserAddress.user_id == user.id)
        .order_by(UserAddress.is_default.desc(), UserAddress.created_at.desc())
        .all()
    )
    return ApiResponse.ok(data=[_fmt_addr(a) for a in rows])


@router.post("/addresses", status_code=201)
def create_address(payload: AddressInput, db: Session = Depends(get_db), user: User = Depends(require_user)):
    existing_count = db.query(UserAddress).filter(UserAddress.user_id == user.id).count()
    make_default = payload.is_default or existing_count == 0
    if make_default:
        db.query(UserAddress).filter(UserAddress.user_id == user.id).update({"is_default": False})
    addr = UserAddress(
        user_id=user.id,
        recipient_name=payload.recipient_name.strip(),
        phone=payload.phone.strip(),
        province_name=payload.province_name,
        district_name=payload.district_name,
        ward_name=payload.ward_name,
        street_detail=payload.street_detail,
        full_address=payload.full_address.strip(),
        is_default=make_default,
    )
    db.add(addr)
    db.commit()
    db.refresh(addr)
    return ApiResponse.ok(data=_fmt_addr(addr))


@router.patch("/addresses/{address_id}/default")
def set_default_address(address_id: str, db: Session = Depends(get_db), user: User = Depends(require_user)):
    addr = db.query(UserAddress).filter(UserAddress.id == address_id, UserAddress.user_id == user.id).first()
    if not addr:
        raise AppException(code="ERR_ADDR_404", message="Không tìm thấy địa chỉ nhận hàng", status_code=404)
    db.query(UserAddress).filter(UserAddress.user_id == user.id).update({"is_default": False})
    addr.is_default = True
    db.commit()
    return ApiResponse.ok(data=_fmt_addr(addr))


@router.delete("/addresses/{address_id}")
def delete_address(address_id: str, db: Session = Depends(get_db), user: User = Depends(require_user)):
    addr = db.query(UserAddress).filter(UserAddress.id == address_id, UserAddress.user_id == user.id).first()
    if not addr:
        raise AppException(code="ERR_ADDR_404", message="Không tìm thấy địa chỉ nhận hàng", status_code=404)
    was_default = addr.is_default
    db.delete(addr)
    db.flush()
    if was_default:
        nxt = db.query(UserAddress).filter(UserAddress.user_id == user.id).order_by(UserAddress.created_at.desc()).first()
        if nxt:
            nxt.is_default = True
    db.commit()
    return ApiResponse.ok(data={"deleted": address_id})


# ---------------- DATABASE CART ----------------

class CartMutation(BaseModel):
    product_id: str
    quantity: int = Field(default=1, ge=1, le=99)


class CartSyncInput(BaseModel):
    items: List[CartMutation] = []


def _serialize_cart(db: Session, user_id: str) -> list[dict]:
    from routers.products import format_products_with_chain_state

    rows = (
        db.query(CartItem)
        .options(joinedload(CartItem.product))
        .filter(CartItem.user_id == user_id)
        .order_by(CartItem.updated_at.desc())
        .all()
    )
    prods = [r.product for r in rows if r.product]
    dto_by_id = {dto.id: dto.model_dump() for dto in format_products_with_chain_state(db, prods)}
    out = []
    for r in rows:
        if r.product and r.product.id in dto_by_id:
            out.append({
                "id": r.id,
                "product": dto_by_id[r.product.id],
                "quantity": r.quantity,
            })
    return out


@router.get("/cart")
def get_db_cart(db: Session = Depends(get_db), user: User = Depends(require_user)):
    return ApiResponse.ok(data=_serialize_cart(db, user.id))


@router.post("/cart/items")
def add_or_update_cart_item(payload: CartMutation, db: Session = Depends(get_db), user: User = Depends(require_user)):
    prod = db.query(Product).filter(Product.id == payload.product_id).first()
    if not prod:
        raise AppException(code="ERR_PROD_404", message="Không tìm thấy sản phẩm", status_code=404)
    existing = db.query(CartItem).filter(CartItem.user_id == user.id, CartItem.product_id == prod.id).first()
    if existing:
        existing.quantity = payload.quantity
        existing.updated_at = datetime.utcnow()
        db.commit()
    else:
        db.add(CartItem(user_id=user.id, product_id=prod.id, quantity=payload.quantity))
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            existing = db.query(CartItem).filter(CartItem.user_id == user.id, CartItem.product_id == prod.id).first()
            if existing:
                existing.quantity = payload.quantity
                existing.updated_at = datetime.utcnow()
                db.commit()
    return ApiResponse.ok(data=_serialize_cart(db, user.id))


@router.post("/cart/sync")
def sync_cart(payload: CartSyncInput, db: Session = Depends(get_db), user: User = Depends(require_user)):
    """Merge guest localStorage cart items into the user's persistent DB cart."""
    for item in payload.items:
        prod = db.query(Product).filter(Product.id == item.product_id).first()
        if not prod:
            continue
        existing = db.query(CartItem).filter(CartItem.user_id == user.id, CartItem.product_id == prod.id).first()
        if existing:
            existing.quantity = max(existing.quantity, item.quantity)
            existing.updated_at = datetime.utcnow()
            db.commit()
        else:
            db.add(CartItem(user_id=user.id, product_id=prod.id, quantity=item.quantity))
            try:
                db.commit()
            except IntegrityError:
                db.rollback()
                existing = db.query(CartItem).filter(CartItem.user_id == user.id, CartItem.product_id == prod.id).first()
                if existing:
                    existing.quantity = max(existing.quantity, item.quantity)
                    existing.updated_at = datetime.utcnow()
                    db.commit()
    return ApiResponse.ok(data=_serialize_cart(db, user.id))


@router.delete("/cart/items/{product_id}")
def remove_cart_item(product_id: str, db: Session = Depends(get_db), user: User = Depends(require_user)):
    db.query(CartItem).filter(CartItem.user_id == user.id, CartItem.product_id == product_id).delete()
    db.commit()
    return ApiResponse.ok(data=_serialize_cart(db, user.id))


@router.delete("/cart")
def clear_db_cart(db: Session = Depends(get_db), user: User = Depends(require_user)):
    db.query(CartItem).filter(CartItem.user_id == user.id).delete()
    db.commit()
    return ApiResponse.ok(data=[])


# ---------------- WISHLIST (FAVORITES) ----------------

@router.get("/wishlist")
def get_wishlist(db: Session = Depends(get_db), user: User = Depends(require_user)):
    from routers.products import format_products_with_chain_state

    rows = (
        db.query(Wishlist)
        .options(joinedload(Wishlist.product))
        .filter(Wishlist.user_id == user.id)
        .order_by(Wishlist.created_at.desc())
        .all()
    )
    items = [dto.model_dump() for dto in format_products_with_chain_state(db, [r.product for r in rows if r.product])]
    return ApiResponse.ok(data={"ids": [r.product_id for r in rows], "products": items})


@router.post("/wishlist/toggle/{product_id}")
def toggle_wishlist(product_id: str, db: Session = Depends(get_db), user: User = Depends(require_user)):
    prod = db.query(Product).filter(Product.id == product_id).first()
    if not prod:
        raise AppException(code="ERR_PROD_404", message="Không tìm thấy sản phẩm", status_code=404)
    existing = db.query(Wishlist).filter(Wishlist.user_id == user.id, Wishlist.product_id == product_id).first()
    if existing:
        db.delete(existing)
        liked = False
        db.commit()
    else:
        db.add(Wishlist(user_id=user.id, product_id=product_id))
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
        liked = True
    return ApiResponse.ok(data={"product_id": product_id, "liked": liked})


# ---------------- RECENTLY VIEWED ----------------

@router.get("/recently-viewed")
def get_recently_viewed(limit: int = 12, db: Session = Depends(get_db), user: User = Depends(require_user)):
    from routers.products import format_products_with_chain_state

    rows = (
        db.query(RecentlyViewed)
        .options(joinedload(RecentlyViewed.product))
        .filter(RecentlyViewed.user_id == user.id)
        .order_by(RecentlyViewed.viewed_at.desc())
        .limit(limit)
        .all()
    )
    return ApiResponse.ok(
        data=[dto.model_dump() for dto in format_products_with_chain_state(db, [r.product for r in rows if r.product])]
    )


@router.post("/recently-viewed/{product_id}")
def record_recently_viewed(product_id: str, db: Session = Depends(get_db), user: User = Depends(require_user)):
    prod = db.query(Product).filter(Product.id == product_id).first()
    if not prod:
        raise AppException(code="ERR_PROD_404", message="Không tìm thấy sản phẩm", status_code=404)
    existing = db.query(RecentlyViewed).filter(RecentlyViewed.user_id == user.id, RecentlyViewed.product_id == product_id).first()
    if existing:
        existing.viewed_at = datetime.utcnow()
        db.commit()
    else:
        db.add(RecentlyViewed(user_id=user.id, product_id=product_id, viewed_at=datetime.utcnow()))
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            existing = db.query(RecentlyViewed).filter(RecentlyViewed.user_id == user.id, RecentlyViewed.product_id == product_id).first()
            if existing:
                existing.viewed_at = datetime.utcnow()
                db.commit()
    return ApiResponse.ok(data={"product_id": product_id, "recorded": True})
