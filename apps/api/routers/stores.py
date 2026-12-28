from collections import defaultdict
from typing import List
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from core.database import get_db
from core.envelope import ApiResponse
from models.entities import Product, Store, StoreInventory

router = APIRouter(prefix="/stores", tags=["Stores"])


class AvailabilityCartItem(BaseModel):
    product_id: str
    quantity: int = Field(default=1, ge=1)


class StoreAvailabilityRequest(BaseModel):
    items: List[AvailabilityCartItem] = Field(default_factory=list)


@router.get("")
def list_stores(db: Session = Depends(get_db)):
    return ApiResponse.ok(
        data=[
            {
                "id": s.id,
                "code": s.code,
                "name": s.name,
                "address": s.address,
                "phone": s.phone,
                "is_active": s.is_active,
            }
            for s in db.query(Store).filter(Store.is_active == True).order_by(Store.name.asc()).all()
        ]
    )


@router.post("/availability")
def check_stores_availability(payload: StoreAvailabilityRequest, db: Session = Depends(get_db)):
    stores = db.query(Store).filter(Store.is_active == True).order_by(Store.name.asc()).all()
    if not payload.items:
        return ApiResponse.ok(
            data={
                "any_store_available": len(stores) > 0,
                "globally_unavailable_products": [],
                "stores": [
                    {
                        "id": s.id,
                        "code": s.code,
                        "name": s.name,
                        "address": s.address,
                        "phone": s.phone,
                        "can_fulfill": True,
                        "status_label": "Còn đủ hàng",
                        "shortages": [],
                    }
                    for s in stores
                ],
            }
        )

    qty_by_product: dict[str, int] = defaultdict(int)
    for item in payload.items:
        qty_by_product[item.product_id] += item.quantity
    product_ids = list(qty_by_product.keys())
    store_ids = [s.id for s in stores]

    products = db.query(Product).filter(Product.id.in_(product_ids)).all()
    product_map = {p.id: p for p in products}

    inventories = (
        db.query(StoreInventory)
        .filter(
            StoreInventory.store_id.in_(store_ids),
            StoreInventory.product_id.in_(product_ids),
        )
        .all()
        if store_ids
        else []
    )
    inv_lookup = {(inv.store_id, inv.product_id): inv for inv in inventories}

    # Track max fulfillable stock per product across all active stores
    max_stock_by_product: dict[str, int] = {pid: 0 for pid in product_ids}
    product_has_any_store_ok: dict[str, bool] = {pid: False for pid in product_ids}

    store_results = []
    for s in stores:
        shortages = []
        for pid in product_ids:
            req_qty = qty_by_product[pid]
            product = product_map.get(pid)
            if not product:
                shortages.append(
                    {
                        "product_id": pid,
                        "product_title": "Sản phẩm không tồn tại",
                        "required_qty": req_qty,
                        "available_stock": 0,
                        "business_status": "DISCONTINUED",
                        "reason": "Sản phẩm không còn tồn tại",
                    }
                )
                continue

            inv = inv_lookup.get((s.id, pid))
            if product.business_status == "DISCONTINUED":
                shortages.append(
                    {
                        "product_id": pid,
                        "product_title": product.title,
                        "required_qty": req_qty,
                        "available_stock": 0,
                        "business_status": "DISCONTINUED",
                        "reason": "Ngừng kinh doanh",
                    }
                )
                continue

            if not inv or inv.business_status == "DISCONTINUED":
                shortages.append(
                    {
                        "product_id": pid,
                        "product_title": product.title,
                        "required_qty": req_qty,
                        "available_stock": 0,
                        "business_status": "DISCONTINUED" if inv else "OUT_OF_STOCK",
                        "reason": "Ngừng kinh doanh" if inv else "Hết hàng",
                    }
                )
                continue

            if inv.business_status == "PAUSED":
                shortages.append(
                    {
                        "product_id": pid,
                        "product_title": product.title,
                        "required_qty": req_qty,
                        "available_stock": inv.stock,
                        "business_status": "PAUSED",
                        "reason": "Tạm ngưng bán",
                    }
                )
                continue

            avail = max(0, int(inv.stock or 0))
            if avail > max_stock_by_product[pid]:
                max_stock_by_product[pid] = avail

            if avail < req_qty:
                shortages.append(
                    {
                        "product_id": pid,
                        "product_title": product.title,
                        "required_qty": req_qty,
                        "available_stock": avail,
                        "business_status": inv.business_status,
                        "reason": "Hết hàng" if avail == 0 else f"Còn {avail}/{req_qty}",
                    }
                )
            else:
                product_has_any_store_ok[pid] = True

        can_fulfill = len(shortages) == 0
        if can_fulfill:
            status_label = "Còn đủ hàng"
        elif len(shortages) == 1:
            status_label = shortages[0]["reason"]
        else:
            status_label = f"Thiếu {len(shortages)} sản phẩm"

        store_results.append(
            {
                "id": s.id,
                "code": s.code,
                "name": s.name,
                "address": s.address,
                "phone": s.phone,
                "can_fulfill": can_fulfill,
                "status_label": status_label,
                "shortages": shortages,
            }
        )

    globally_unavailable = []
    for pid in product_ids:
        if not product_has_any_store_ok[pid]:
            product = product_map.get(pid)
            req_qty = qty_by_product[pid]
            max_avail = max_stock_by_product[pid]
            if not product or product.business_status == "DISCONTINUED":
                reason = "Sản phẩm đã ngừng kinh doanh trên toàn hệ thống"
            elif max_avail == 0:
                reason = "Đã hết hàng tại tất cả các chi nhánh"
            else:
                reason = f"Tất cả chi nhánh đều không đủ số lượng (cần {req_qty}, chi nhánh còn nhiều nhất có {max_avail})"
            globally_unavailable.append(
                {
                    "product_id": pid,
                    "product_title": product.title if product else "Sản phẩm không tồn tại",
                    "required_qty": req_qty,
                    "max_available_stock": max_avail,
                    "reason": reason,
                }
            )

    return ApiResponse.ok(
        data={
            "any_store_available": any(s["can_fulfill"] for s in store_results),
            "globally_unavailable_products": globally_unavailable,
            "stores": store_results,
        }
    )
