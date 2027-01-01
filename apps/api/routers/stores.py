from collections import defaultdict
from typing import List, Optional
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from core.database import get_db
from core.envelope import ApiResponse
from core.geo import haversine_km, resolve_location_coords, resolve_store_coords
from models.entities import PreOrder, Product, Store, StoreInventory
from services.preorder_reservation import get_reserved_stock_map

router = APIRouter(prefix="/stores", tags=["Stores"])


class AvailabilityCartItem(BaseModel):
    product_id: str
    quantity: int = Field(default=1, ge=1)


class StoreAvailabilityRequest(BaseModel):
    items: List[AvailabilityCartItem] = Field(default_factory=list)
    province_name: Optional[str] = None
    district_name: Optional[str] = None
    preorder_code: Optional[str] = None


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
                "latitude": s.latitude,
                "longitude": s.longitude,
                "is_active": s.is_active,
            }
            for s in db.query(Store).filter(Store.is_active == True).order_by(Store.name.asc()).all()
        ]
    )


def _format_km(km: Optional[float]) -> str:
    if km is None:
        return ""
    if km < 1:
        return "< 1 km"
    if km >= 100:
        return f"~{int(round(km)):,} km".replace(",", ".")
    return f"~{km:.1f} km"


def _apply_geo_routing(
    store_results: list[dict],
    store_obj_map: dict[str, Store],
    province_name: Optional[str],
    district_name: Optional[str],
) -> tuple[list[dict], Optional[str], Optional[str], bool]:
    customer_coords = resolve_location_coords(province_name, district_name)
    for row in store_results:
        s_obj = store_obj_map.get(row["id"])
        s_coords = resolve_store_coords(s_obj) if s_obj else None
        if customer_coords and s_coords:
            row["distance_km"] = haversine_km(customer_coords[0], customer_coords[1], s_coords[0], s_coords[1])
        else:
            row["distance_km"] = None
        row["is_recommended"] = False

    if customer_coords:
        store_results.sort(
            key=lambda r: (
                0 if r["can_fulfill"] else 1,
                r["distance_km"] if r["distance_km"] is not None else 999999.0,
                r["name"],
            )
        )
    else:
        store_results.sort(key=lambda r: (0 if r["can_fulfill"] else 1, r["name"]))

    eligible = [r for r in store_results if r["can_fulfill"]]
    recommended = eligible[0] if eligible else None
    recommended_id = recommended["id"] if recommended else None
    routing_note: Optional[str] = None

    if recommended and customer_coords:
        recommended["is_recommended"] = True
        with_dist = [r for r in store_results if r["distance_km"] is not None]
        nearest_overall = min(with_dist, key=lambda r: r["distance_km"]) if with_dist else None
        rec_dist_str = _format_km(recommended["distance_km"])
        if nearest_overall and nearest_overall["id"] != recommended["id"] and not nearest_overall["can_fulfill"]:
            near_dist_str = _format_km(nearest_overall["distance_km"])
            routing_note = (
                f"Chi nhánh gần nhất ({nearest_overall['name']} · {near_dist_str}) hiện "
                f"{nearest_overall['status_label'].lower()} → Đã tự động đề xuất chi nhánh gần kế tiếp còn đủ hàng: "
                f"{recommended['name']} ({rec_dist_str})."
            )
        elif recommended["distance_km"] is not None:
            routing_note = (
                f"Đề xuất chi nhánh gần vị trí giao hàng nhất còn đủ hàng: "
                f"{recommended['name']} ({rec_dist_str})."
            )

    return store_results, recommended_id, routing_note, bool(customer_coords)


@router.post("/availability")
def check_stores_availability(payload: StoreAvailabilityRequest, db: Session = Depends(get_db)):
    stores = db.query(Store).filter(Store.is_active == True).order_by(Store.name.asc()).all()
    store_obj_map = {s.id: s for s in stores}

    if not payload.items:
        base_rows = [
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
        ]
        routed, rec_id, note, matched = _apply_geo_routing(
            base_rows, store_obj_map, payload.province_name, payload.district_name
        )
        return ApiResponse.ok(
            data={
                "any_store_available": len(routed) > 0,
                "recommended_store_id": rec_id,
                "routing_note": note,
                "location_matched": matched,
                "globally_unavailable_products": [],
                "stores": routed,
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

    exclude_preorder_id = None
    if payload.preorder_code:
        pre_row = (
            db.query(PreOrder.id)
            .filter(
                PreOrder.preorder_code == payload.preorder_code.strip().upper(),
                PreOrder.status == "READY_TO_PAY",
            )
            .first()
        )
        if pre_row:
            exclude_preorder_id = pre_row[0]
    reserved_map = get_reserved_stock_map(db, product_ids, exclude_preorder_id=exclude_preorder_id)

    # Track max fulfillable stock and assignment/business status counts across all active stores
    max_stock_by_product: dict[str, int] = {pid: 0 for pid in product_ids}
    product_has_any_store_ok: dict[str, bool] = {pid: False for pid in product_ids}
    assigned_count_by_product: dict[str, int] = {pid: 0 for pid in product_ids}
    active_selling_count_by_product: dict[str, int] = {pid: 0 for pid in product_ids}
    discontinued_count_by_product: dict[str, int] = {pid: 0 for pid in product_ids}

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

            if not inv:
                shortages.append(
                    {
                        "product_id": pid,
                        "product_title": product.title,
                        "required_qty": req_qty,
                        "available_stock": 0,
                        "business_status": "PAUSED",
                        "reason": "Tạm ngưng bán",
                    }
                )
                continue

            assigned_count_by_product[pid] += 1

            if inv.business_status == "DISCONTINUED":
                discontinued_count_by_product[pid] += 1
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

            active_selling_count_by_product[pid] += 1
            avail = max(0, int(inv.stock or 0) - reserved_map.get((s.id, pid), 0))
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
            assigned_cnt = assigned_count_by_product[pid]
            active_selling_cnt = active_selling_count_by_product[pid]
            disc_cnt = discontinued_count_by_product[pid]

            if not product or product.business_status == "DISCONTINUED" or (assigned_cnt > 0 and disc_cnt == assigned_cnt):
                reason = "Sản phẩm đã ngừng kinh doanh trên toàn hệ thống"
            elif assigned_cnt == 0 or active_selling_cnt == 0:
                reason = "Sản phẩm hiện đang tạm ngưng bán trên toàn hệ thống"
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

    store_results, rec_id, routing_note, location_matched = _apply_geo_routing(
        store_results, store_obj_map, payload.province_name, payload.district_name
    )

    return ApiResponse.ok(
        data={
            "any_store_available": any(s["can_fulfill"] for s in store_results),
            "recommended_store_id": rec_id,
            "routing_note": routing_note,
            "location_matched": location_matched,
            "globally_unavailable_products": globally_unavailable,
            "stores": store_results,
        }
    )
