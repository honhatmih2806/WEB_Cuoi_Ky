from collections import defaultdict
from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session, joinedload

from core.database import get_db
from core.envelope import ApiResponse
from core.exceptions import AppException
from core.security import ADMIN_ROLES, ROLE_MANAGER, current_user as get_current_user
from core.validators import strip_vietnamese_accents
from models.entities import Order, OrderItem, Product, RestockRequest, Review, Store, StoreInventory, User

router = APIRouter(prefix="/analytics", tags=["Revenue & Profit Analytics"])

# Estimated cost ratio for retail electronics when purchase-cost table is absent
DEFAULT_COGS_RATIO = 0.78

PROVINCE_DISPLAY_AND_MACRO: list[tuple[list[str], str, str]] = [
    (["ho chi minh", "tp hcm", "tphcm", "sai gon", "thu duc", "binh thanh", "quan 1", "quan 2", "quan 7"], "TP. Hồ Chí Minh", "Miền Nam"),
    (["ha noi", "cau giay", "hoan kiem", "ba dinh", "dong da", "thanh xuan", "ha dong"], "TP. Hà Nội", "Miền Bắc"),
    (["da nang", "hai chau", "son tra", "thanh khe"], "TP. Đà Nẵng", "Miền Trung"),
    (["hai phong"], "TP. Hải Phòng", "Miền Bắc"),
    (["can tho"], "TP. Cần Thơ", "Miền Nam"),
    (["binh duong"], "Bình Dương", "Miền Nam"),
    (["dong nai"], "Đồng Nai", "Miền Nam"),
    (["ba ria vung tau", "vung tau"], "Bà Rịa - Vũng Tàu", "Miền Nam"),
    (["long an"], "Long An", "Miền Nam"),
    (["tien giang"], "Tiền Giang", "Miền Nam"),
    (["ben tre"], "Bến Tre", "Miền Nam"),
    (["an giang"], "An Giang", "Miền Nam"),
    (["kien giang", "phu quoc"], "Kiên Giang", "Miền Nam"),
    (["dong thap"], "Đồng Tháp", "Miền Nam"),
    (["vinh long"], "Vĩnh Long", "Miền Nam"),
    (["tay ninh"], "Tây Ninh", "Miền Nam"),
    (["binh phuoc"], "Bình Phước", "Miền Nam"),
    (["ca mau"], "Cà Mau", "Miền Nam"),
    (["soc trang"], "Sóc Trăng", "Miền Nam"),
    (["bac lieu"], "Bạc Liêu", "Miền Nam"),
    (["tra vinh"], "Trà Vinh", "Miền Nam"),
    (["hau giang"], "Hậu Giang", "Miền Nam"),
    (["khanh hoa", "nha trang"], "Khánh Hòa", "Miền Trung"),
    (["thua thien hue", "tp hue", "thanh pho hue"], "Thừa Thiên Huế", "Miền Trung"),
    (["lam dong", "da lat"], "Lâm Đồng", "Miền Trung"),
    (["dak lak"], "Đắk Lắk", "Miền Trung"),
    (["gia lai"], "Gia Lai", "Miền Trung"),
    (["quang nam"], "Quảng Nam", "Miền Trung"),
    (["quang ngai"], "Quảng Ngãi", "Miền Trung"),
    (["binh dinh"], "Bình Định", "Miền Trung"),
    (["phu yen"], "Phú Yên", "Miền Trung"),
    (["binh thuan"], "Bình Thuận", "Miền Trung"),
    (["ninh thuan"], "Ninh Thuận", "Miền Trung"),
    (["nghe an"], "Nghệ An", "Miền Trung"),
    (["thanh hoa"], "Thanh Hóa", "Miền Trung"),
    (["ha tinh"], "Hà Tĩnh", "Miền Trung"),
    (["quang binh"], "Quảng Bình", "Miền Trung"),
    (["quang tri"], "Quảng Trị", "Miền Trung"),
    (["kon tum"], "Kon Tum", "Miền Trung"),
    (["dak nong"], "Đắk Nông", "Miền Trung"),
    (["quang ninh"], "Quảng Ninh", "Miền Bắc"),
    (["bac ninh"], "Bắc Ninh", "Miền Bắc"),
    (["bac giang"], "Bắc Giang", "Miền Bắc"),
    (["hai duong"], "Hải Dương", "Miền Bắc"),
    (["hung yen"], "Hưng Yên", "Miền Bắc"),
    (["nam dinh"], "Nam Định", "Miền Bắc"),
    (["thai binh"], "Thái Bình", "Miền Bắc"),
    (["ninh binh"], "Ninh Bình", "Miền Bắc"),
    (["ha nam"], "Hà Nam", "Miền Bắc"),
    (["vinh phuc"], "Vĩnh Phúc", "Miền Bắc"),
    (["phu tho"], "Phú Thọ", "Miền Bắc"),
    (["thai nguyen"], "Thái Nguyên", "Miền Bắc"),
    (["lao cai"], "Lào Cai", "Miền Bắc"),
    (["lang son"], "Lạng Sơn", "Miền Bắc"),
    (["hoa binh"], "Hòa Bình", "Miền Bắc"),
    (["son la"], "Sơn La", "Miền Bắc"),
    (["dien bien"], "Điện Biên", "Miền Bắc"),
    (["lai chau"], "Lai Châu", "Miền Bắc"),
    (["yen bai"], "Yên Bái", "Miền Bắc"),
    (["tuyen quang"], "Tuyên Quang", "Miền Bắc"),
    (["ha giang"], "Hà Giang", "Miền Bắc"),
    (["cao bang"], "Cao Bằng", "Miền Bắc"),
    (["bac kan"], "Bắc Kạn", "Miền Bắc"),
]


def _extract_order_region(shipping_address: Optional[str], store: Optional[Store]) -> tuple[str, str]:
    """
    Identify (Province/City display name, Macro region) from shipping address, falling back to store location.
    Inspects comma-separated address segments from right to left (Province -> District -> Ward -> Street)
    so street names (e.g. 'Đường Nguyễn Huệ, TP. Đà Lạt, Lâm Đồng') never hijack province detection.
    """
    for candidate_text in (shipping_address or "", f"{store.name} {store.address}" if store else ""):
        if not candidate_text:
            continue
        segments = [seg.strip() for seg in reversed(candidate_text.split(",")) if seg.strip()]
        segments.append(candidate_text)
        for seg in segments:
            norm = " " + "".join(ch if ch.isalnum() else " " for ch in strip_vietnamese_accents(seg)) + " "
            norm = " ".join(norm.split())
            padded = f" {norm} "
            for keywords, display_name, macro in PROVINCE_DISPLAY_AND_MACRO:
                if any(f" {kw} " in padded for kw in keywords):
                    return display_name, macro
    return "Khu vực khác", "Khác"


def require_analytics_access(user: User = Depends(get_current_user)) -> User:
    if user.role not in ADMIN_ROLES and user.role != ROLE_MANAGER:
        raise AppException(
            code="ERR_AUTH_003",
            message="Chỉ Quản trị viên (Admin) hoặc Quản lý cơ sở (Manager) mới có quyền xem biểu đồ doanh thu & lợi nhuận",
            status_code=403,
        )
    return user


@router.get("/revenue-profit")
def get_revenue_profit_analytics(
    days: int = Query(default=30, ge=0, le=365, description="Số ngày gần nhất (0 = toàn bộ)"),
    store_id: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_analytics_access),
):
    is_manager = current_user.role == ROLE_MANAGER
    if is_manager:
        if not current_user.store_id:
            raise AppException(
                code="ERR_AUTH_003",
                message="Tài khoản Manager chưa được gán chi nhánh quản lý",
                status_code=403,
            )
        if store_id and store_id != current_user.store_id:
            raise AppException(
                code="ERR_AUTH_003",
                message="Manager chỉ được xem thống kê doanh thu của chi nhánh mình quản lý",
                status_code=403,
            )
    effective_store_id = current_user.store_id if is_manager else (store_id or None)

    stores = db.query(Store).order_by(Store.code.asc()).all()
    store_map = {s.id: s for s in stores}

    q = db.query(Order).options(joinedload(Order.items))
    if effective_store_id:
        q = q.filter(Order.store_id == effective_store_id)
    if days > 0:
        since = datetime.utcnow() - timedelta(days=days)
        q = q.filter(Order.created_at >= since)

    orders = q.order_by(Order.created_at.asc()).all()

    product_ids = {it.product_id for o in orders for it in o.items if it.product_id}
    product_map = {}
    if product_ids:
        prods = (
            db.query(Product)
            .options(joinedload(Product.category))
            .filter(Product.id.in_(product_ids))
            .all()
        )
        product_map = {p.id: p for p in prods}

    total_revenue = 0
    total_cost = 0
    total_orders = len(orders)
    active_orders_count = 0
    completed_orders = 0
    cancelled_orders = 0

    trend_map: dict[str, dict] = defaultdict(lambda: {"revenue": 0, "profit": 0, "orders": 0})
    store_agg: dict[str, dict] = defaultdict(lambda: {"revenue": 0, "profit": 0, "orders": 0})
    cat_agg: dict[str, dict] = defaultdict(lambda: {"revenue": 0, "profit": 0, "units": 0})
    prod_agg: dict[str, dict] = {}
    status_agg: dict[str, dict] = defaultdict(lambda: {"count": 0, "amount": 0})
    region_agg: dict[str, dict] = {}
    macro_agg: dict[str, dict] = defaultdict(lambda: {"orders": 0, "units": 0, "revenue": 0})
    total_units_sold = 0

    from services.order_state import compute_order_merchandise_revenue

    for o in orders:
        st_label = o.order_status or "PENDING"
        rev, prod_discount = compute_order_merchandise_revenue(o)
        status_agg[st_label]["count"] += 1
        status_agg[st_label]["amount"] += rev

        if st_label == "CANCELLED":
            cancelled_orders += 1
            continue
        if st_label == "RETURNED":
            continue

        active_orders_count += 1
        if st_label == "DELIVERED":
            completed_orders += 1

        # Merchandise revenue excludes pass-through carrier shipping fees & shipping-only discounts
        order_cogs = 0
        for it in o.items:
            line_sub = int(it.subtotal or (it.unit_price * it.quantity))
            line_cost = int(round(line_sub * DEFAULT_COGS_RATIO))
            order_cogs += line_cost

        # Keep cost bounded if an order has no line items
        if order_cogs == 0 and rev > 0:
            order_cogs = int(round((rev + prod_discount) * DEFAULT_COGS_RATIO))

        profit = rev - order_cogs
        total_revenue += rev
        total_cost += order_cogs

        day_key = o.created_at.strftime("%Y-%m-%d") if o.created_at else datetime.utcnow().strftime("%Y-%m-%d")
        trend_map[day_key]["revenue"] += rev
        trend_map[day_key]["profit"] += profit
        trend_map[day_key]["orders"] += 1

        s_key = o.store_id or "UNASSIGNED"
        store_agg[s_key]["revenue"] += rev
        store_agg[s_key]["profit"] += profit
        store_agg[s_key]["orders"] += 1

        order_units = sum(int(it.quantity or 1) for it in o.items) or 1
        total_units_sold += order_units
        reg_name, macro_name = _extract_order_region(o.shipping_address, store_map.get(o.store_id))
        if reg_name not in region_agg:
            region_agg[reg_name] = {
                "region_name": reg_name,
                "macro_region": macro_name,
                "orders": 0,
                "units": 0,
                "revenue": 0,
            }
        region_agg[reg_name]["orders"] += 1
        region_agg[reg_name]["units"] += order_units
        region_agg[reg_name]["revenue"] += rev

        macro_agg[macro_name]["orders"] += 1
        macro_agg[macro_name]["units"] += order_units
        macro_agg[macro_name]["revenue"] += rev

        # Allocate product-only discount proportionally across items (never deduct shipping vouchers from item revenue)
        gross_sum = sum(int(it.subtotal or (it.unit_price * it.quantity)) for it in o.items) or 1
        for it in o.items:
            line_sub = int(it.subtotal or (it.unit_price * it.quantity))
            alloc_disc = int(round(prod_discount * (line_sub / gross_sum))) if prod_discount > 0 else 0
            line_rev = max(0, line_sub - alloc_disc)
            line_cost = int(round(line_sub * DEFAULT_COGS_RATIO))
            line_profit = line_rev - line_cost

            prod_obj = product_map.get(it.product_id) if it.product_id else None
            cat_name = (
                prod_obj.category.name
                if (prod_obj and prod_obj.category)
                else "Khác"
            )
            cat_agg[cat_name]["revenue"] += line_rev
            cat_agg[cat_name]["profit"] += line_profit
            cat_agg[cat_name]["units"] += int(it.quantity or 1)

            pkey = it.product_sku or it.product_title
            if pkey not in prod_agg:
                prod_agg[pkey] = {
                    "sku": it.product_sku,
                    "title": it.product_title,
                    "units": 0,
                    "revenue": 0,
                    "profit": 0,
                }
            prod_agg[pkey]["units"] += int(it.quantity or 1)
            prod_agg[pkey]["revenue"] += line_rev
            prod_agg[pkey]["profit"] += line_profit

    total_profit = total_revenue - total_cost
    profit_margin_pct = round((total_profit / total_revenue) * 100, 1) if total_revenue > 0 else 0.0
    avg_order_value = int(round(total_revenue / active_orders_count)) if active_orders_count > 0 else 0

    trend_list = [
        {
            "date": k,
            "revenue": v["revenue"],
            "profit": v["profit"],
            "orders": v["orders"],
        }
        for k, v in sorted(trend_map.items())
    ]
    avg_daily_revenue = (
        int(round(sum(t["revenue"] for t in trend_list) / len(trend_list)))
        if trend_list
        else 0
    )

    by_store = []
    target_stores = [store_map[effective_store_id]] if (effective_store_id and effective_store_id in store_map) else stores
    for st in target_stores:
        agg = store_agg.get(st.id, {"revenue": 0, "profit": 0, "orders": 0})
        margin = round((agg["profit"] / agg["revenue"]) * 100, 1) if agg["revenue"] > 0 else 0.0
        by_store.append({
            "store_id": st.id,
            "store_code": st.code,
            "store_name": st.name,
            "revenue": agg["revenue"],
            "profit": agg["profit"],
            "margin_pct": margin,
            "orders": agg["orders"],
        })
    if not effective_store_id and "UNASSIGNED" in store_agg:
        agg = store_agg["UNASSIGNED"]
        margin = round((agg["profit"] / agg["revenue"]) * 100, 1) if agg["revenue"] > 0 else 0.0
        by_store.append({
            "store_id": "UNASSIGNED",
            "store_code": "ONLINE",
            "store_name": "Kênh Online / Chưa gán chi nhánh",
            "revenue": agg["revenue"],
            "profit": agg["profit"],
            "margin_pct": margin,
            "orders": agg["orders"],
        })
    by_store.sort(key=lambda x: x["revenue"], reverse=True)

    cat_sorted = sorted(cat_agg.items(), key=lambda kv: kv[1]["revenue"], reverse=True)
    by_category = []
    for idx, (cname, agg) in enumerate(cat_sorted[:6]):
        share = round((agg["revenue"] / total_revenue) * 100, 1) if total_revenue > 0 else 0.0
        by_category.append({
            "category_name": cname,
            "revenue": agg["revenue"],
            "profit": agg["profit"],
            "units": agg["units"],
            "share_pct": share,
        })

    top_products = sorted(prod_agg.values(), key=lambda x: x["revenue"], reverse=True)[:8]
    top_products_by_units = sorted(prod_agg.values(), key=lambda x: (x["units"], x["revenue"]), reverse=True)[:8]

    by_region = sorted(region_agg.values(), key=lambda x: (x["revenue"], x["units"]), reverse=True)[:10]
    for r in by_region:
        r["share_pct"] = round((r["revenue"] / total_revenue) * 100, 1) if total_revenue > 0 else 0.0

    by_macro_region = []
    for m_name, agg in sorted(macro_agg.items(), key=lambda kv: kv[1]["revenue"], reverse=True):
        by_macro_region.append({
            "macro_region": m_name,
            "orders": agg["orders"],
            "units": agg["units"],
            "revenue": agg["revenue"],
            "share_pct": round((agg["revenue"] / total_revenue) * 100, 1) if total_revenue > 0 else 0.0,
        })

    by_status = [
        {"status": st_code, "count": agg["count"], "amount": agg["amount"]}
        for st_code, agg in status_agg.items()
    ]

    # Product ratings & satisfaction analytics (only verified star ratings; exclude Q&A)
    rev_q = db.query(Review).filter(Review.rating != None)  # noqa: E711
    if effective_store_id:
        rev_q = rev_q.filter(Review.store_id == effective_store_id)
    if days > 0:
        rev_q = rev_q.filter(Review.created_at >= (datetime.utcnow() - timedelta(days=days)))
    reviews_all = rev_q.all()
    dist = {"5": 0, "4": 0, "3": 0, "2": 0, "1": 0}
    review_by_prod: dict[str, list[int]] = defaultdict(list)
    for rv in reviews_all:
        star = max(1, min(5, int(rv.rating)))
        dist[str(star)] += 1
        review_by_prod[rv.product_id].append(star)

    total_reviews = len(reviews_all)
    avg_rating = (
        round(sum(int(rv.rating) for rv in reviews_all) / total_reviews, 2)
        if total_reviews > 0
        else 0.0
    )
    satisfied_count = dist["5"] + dist["4"]
    satisfaction_pct = round((satisfied_count / total_reviews) * 100, 1) if total_reviews > 0 else 0.0

    top_rated_products = []
    if review_by_prod:
        reviewed_prods = db.query(Product).filter(Product.id.in_(list(review_by_prod.keys()))).all()
        for rp in reviewed_prods:
            stars = review_by_prod.get(rp.id, [])
            cnt = len(stars)
            avg_s = round(sum(stars) / cnt, 2) if cnt else float(rp.rating or 0.0)
            top_rated_products.append({
                "product_id": rp.id,
                "sku": rp.sku,
                "title": rp.title,
                "rating": avg_s,
                "review_count": cnt,
            })
        top_rated_products.sort(key=lambda x: (x["review_count"], x["rating"]), reverse=True)
        top_rated_products = top_rated_products[:6]

    scope_store = store_map.get(effective_store_id) if effective_store_id else None

    # --- Period-over-period comparison (for "Compared to What?" Storytelling) ---
    prev_revenue = 0
    prev_profit = 0
    prev_orders = 0
    comparison_label = "So với nửa đầu kỳ"
    if days > 0:
        comparison_label = f"So với {days} ngày trước đó"
        prev_start = datetime.utcnow() - timedelta(days=days * 2)
        prev_end = datetime.utcnow() - timedelta(days=days)
        pq = db.query(Order).options(joinedload(Order.items)).filter(
            Order.created_at >= prev_start,
            Order.created_at < prev_end,
        )
        if effective_store_id:
            pq = pq.filter(Order.store_id == effective_store_id)
        for po in pq.all():
            if (po.order_status or "PENDING") in {"CANCELLED", "RETURNED"}:
                continue
            prev_orders += 1
            p_rev, p_prod_disc = compute_order_merchandise_revenue(po)
            p_cogs = sum(int(round(int(it.subtotal or (it.unit_price * it.quantity)) * DEFAULT_COGS_RATIO)) for it in po.items)
            if p_cogs == 0 and p_rev > 0:
                p_cogs = int(round((p_rev + p_prod_disc) * DEFAULT_COGS_RATIO))
            prev_revenue += p_rev
            prev_profit += p_rev - p_cogs
    elif len(trend_list) >= 2:
        mid = len(trend_list) // 2
        first_half = trend_list[:mid]
        second_half = trend_list[mid:]
        prev_revenue = sum(t["revenue"] for t in first_half)
        prev_profit = sum(t["profit"] for t in first_half)
        prev_orders = sum(t["orders"] for t in first_half)
        # Scale comparison to compare latest half vs earlier half
        cur_half_rev = sum(t["revenue"] for t in second_half)
        cur_half_prof = sum(t["profit"] for t in second_half)
        cur_half_ord = sum(t["orders"] for t in second_half)
        comparison_label = "Xu hướng nửa sau so với nửa đầu"
    else:
        cur_half_rev = total_revenue
        cur_half_prof = total_profit
        cur_half_ord = active_orders_count

    def _pct_delta(cur_v: int, prev_v: int) -> Optional[float]:
        if prev_v <= 0:
            return None
        return round(((cur_v - prev_v) / prev_v) * 100.0, 1)

    if days > 0:
        rev_delta = _pct_delta(total_revenue, prev_revenue)
        prof_delta = _pct_delta(total_profit, prev_profit)
        ord_delta = _pct_delta(active_orders_count, prev_orders)
        prev_aov = int(round(prev_revenue / prev_orders)) if prev_orders > 0 else 0
        aov_delta = _pct_delta(avg_order_value, prev_aov)
    elif len(trend_list) >= 2:
        rev_delta = _pct_delta(cur_half_rev, prev_revenue)
        prof_delta = _pct_delta(cur_half_prof, prev_profit)
        ord_delta = _pct_delta(cur_half_ord, prev_orders)
        prev_aov = int(round(prev_revenue / prev_orders)) if prev_orders > 0 else 0
        cur_half_aov = int(round(cur_half_rev / cur_half_ord)) if cur_half_ord > 0 else 0
        aov_delta = _pct_delta(cur_half_aov, prev_aov)
    else:
        rev_delta = prof_delta = ord_delta = aov_delta = None

    # --- Operational Health, Bottlenecks & Actionable Storytelling Insights ---
    pending_orders_cnt = status_agg.get("PENDING", {}).get("count", 0)
    processing_orders_cnt = status_agg.get("PROCESSING", {}).get("count", 0)
    shipped_orders_cnt = status_agg.get("SHIPPED", {}).get("count", 0)
    returned_orders_cnt = (
        status_agg.get("RETURN_REQUESTED", {}).get("count", 0)
        + status_agg.get("RETURNED", {}).get("count", 0)
    )
    cancel_rate_pct = round((cancelled_orders / total_orders) * 100.0, 1) if total_orders > 0 else 0.0
    completion_rate_pct = round((completed_orders / active_orders_count) * 100.0, 1) if active_orders_count > 0 else 0.0

    if effective_store_id:
        from services.preorder_reservation import get_reserved_stock_map

        active_invs = (
            db.query(StoreInventory.product_id, StoreInventory.stock)
            .filter(
                StoreInventory.store_id == effective_store_id,
                StoreInventory.business_status == "ACTIVE",
            )
            .all()
        )
        res_map = get_reserved_stock_map(
            db,
            [pid for pid, _ in active_invs],
            store_id=effective_store_id,
        )
        oos_count = 0
        low_stock_cnt = 0
        for pid, raw_stk in active_invs:
            avail = max(0, int(raw_stk or 0) - res_map.get((effective_store_id, pid), 0))
            if avail <= 0:
                oos_count += 1
            elif avail <= 5:
                low_stock_cnt += 1
        pending_restock_cnt = (
            db.query(RestockRequest)
            .filter(RestockRequest.store_id == effective_store_id, RestockRequest.status == "PENDING")
            .count()
        )
        unreplied_qa_cnt = (
            db.query(Review)
            .filter(
                Review.store_id == effective_store_id,
                Review.is_comment_deleted == False,  # noqa: E712
                Review.reply_content == None,  # noqa: E711
            )
            .count()
        )
    else:
        oos_count = db.query(Product).filter(Product.stock <= 0).count()
        low_stock_cnt = db.query(Product).filter(Product.stock > 0, Product.stock <= 10).count()
        pending_restock_cnt = db.query(RestockRequest).filter(RestockRequest.status == "PENDING").count()
        unreplied_qa_cnt = (
            db.query(Review)
            .filter(Review.is_comment_deleted == False, Review.reply_content == None)  # noqa: E712, E711
            .count()
        )

    # Compute transparent Operational Health Score (0-100)
    health_score = 100
    if cancel_rate_pct > 15:
        health_score -= 18
    elif cancel_rate_pct > 5:
        health_score -= 8
    if pending_orders_cnt >= 5:
        health_score -= 15
    elif pending_orders_cnt > 0:
        health_score -= min(10, pending_orders_cnt * 3)
    if oos_count >= 10:
        health_score -= 16
    elif oos_count > 0:
        health_score -= min(12, oos_count * 2)
    if returned_orders_cnt > 0:
        health_score -= min(12, returned_orders_cnt * 4)
    if unreplied_qa_cnt >= 5:
        health_score -= 8
    elif unreplied_qa_cnt > 0:
        health_score -= 4
    if total_reviews > 0 and avg_rating < 4.0:
        health_score -= 12
    health_score = max(25, min(100, health_score))
    health_level = "GOOD" if health_score >= 80 else ("WATCH" if health_score >= 60 else "ALERT")

    # Pareto concentration (Top 3 products share of total revenue)
    top3_rev = sum(p["revenue"] for p in top_products[:3])
    top3_share_pct = round((top3_rev / total_revenue) * 100.0, 1) if total_revenue > 0 else 0.0
    top_store_item = by_store[0] if by_store else None
    top_store_share_pct = (
        round((top_store_item["revenue"] / total_revenue) * 100.0, 1)
        if (top_store_item and total_revenue > 0)
        else 0.0
    )
    top_cat_item = by_category[0] if by_category else None
    top_region_item = by_region[0] if by_region else None
    peak_day_item = max(trend_list, key=lambda x: x["revenue"]) if trend_list else None

    # Build prioritized storytelling insights (What -> Why -> So What -> Action)
    insights: list[dict] = []
    if oos_count > 0:
        insights.append({
            "id": "oos_risk",
            "severity": "danger",
            "chapter": "inventory",
            "title": f"Cảnh báo mất doanh thu: {oos_count} mã sản phẩm đã hết tồn kho",
            "detail": (
                f"Hiện có {oos_count} sản phẩm về 0 máy và {low_stock_cnt} mã sắp hết tại "
                f"{scope_store.name if scope_store else 'Kho Tổng'}. Cần nhập bổ sung sớm để tránh khách rời giỏ hàng."
            ),
            "metric_badge": f"{oos_count} hết · {low_stock_cnt} sắp hết",
            "action_label": "Mở Kho Hàng xử lý ngay",
            "action_tab": "inventory_oos",
        })
    if pending_orders_cnt > 0:
        insights.append({
            "id": "pending_orders",
            "severity": "warning",
            "chapter": "orders",
            "title": f"Điểm nghẽn xử lý: {pending_orders_cnt} đơn hàng đang chờ xác nhận",
            "detail": (
                f"Còn {pending_orders_cnt} đơn mới chưa duyệt (và {processing_orders_cnt} đơn đang đóng gói). "
                f"Duyệt nhanh giúp tăng tỷ lệ giao thành công (hiện đạt {completion_rate_pct}%)."
            ),
            "metric_badge": f"{pending_orders_cnt} chờ duyệt",
            "action_label": "Đi tới Duyệt Đơn Hàng",
            "action_tab": "orders",
        })
    if pending_restock_cnt > 0:
        insights.append({
            "id": "pending_restock",
            "severity": "warning",
            "chapter": "restocks",
            "title": f"{pending_restock_cnt} phiếu yêu cầu nhập hàng đang chờ xử lý",
            "detail": (
                "Các chi nhánh đang chờ bổ sung tồn kho từ Kho Tổng để đảm bảo đủ hàng cho đơn mới."
                if not is_manager
                else "Chi nhánh đang có phiếu đề xuất nhập hàng chờ Admin phê duyệt xuất kho."
            ),
            "metric_badge": f"{pending_restock_cnt} phiếu chờ",
            "action_label": "Xem Phiếu Nhập Hàng" if is_manager else "Vào Duyệt Nhập Hàng",
            "action_tab": "restocks",
        })
    if not effective_store_id and top_store_item and top_store_share_pct >= 60 and len(by_store) > 1:
        insights.append({
            "id": "store_concentration",
            "severity": "info",
            "chapter": "growth",
            "title": f"Phụ thuộc doanh thu cao vào {top_store_item['store_name']} ({top_store_share_pct}%)",
            "detail": (
                f"Chi nhánh dẫn đầu đóng góp {top_store_share_pct}% tổng doanh thu toàn chuỗi, trong khi các chi nhánh khác còn dư địa tăng trưởng. "
                f"Nên phân bổ thêm SKU bán chạy và đẩy khuyến mãi địa phương cho chi nhánh thấp điểm."
            ),
            "metric_badge": f"{top_store_share_pct}% thị phần",
            "action_label": "Xem Chuỗi Cửa Hàng",
            "action_tab": "stores",
        })
    if top_cat_item and top3_share_pct > 0:
        insights.append({
            "id": "pareto_driver",
            "severity": "positive",
            "chapter": "market",
            "title": f"Động lực tăng trưởng: Nhóm {top_cat_item['category_name']} dẫn dắt ({top_cat_item['share_pct']}%)",
            "detail": (
                f"Top 3 sản phẩm bán chạy nhất đang tạo ra {top3_share_pct}% tổng doanh thu"
                + (f", tập trung mạnh tại {top_region_item['region_name']} ({top_region_item['share_pct']}%)." if top_region_item else ".")
            ),
            "metric_badge": f"Top 3 = {top3_share_pct}% DT",
            "action_label": None,
            "action_tab": None,
        })
    if unreplied_qa_cnt > 0:
        insights.append({
            "id": "unreplied_qa",
            "severity": "info",
            "chapter": "customer",
            "title": f"Cơ hội chốt đơn: {unreplied_qa_cnt} câu hỏi / đánh giá chưa được phản hồi",
            "detail": "Phản hồi sớm các thắc mắc sản phẩm giúp tăng tỷ lệ chuyển đổi mua hàng và giữ uy tín đánh giá sao vàng.",
            "metric_badge": f"{unreplied_qa_cnt} chờ trả lời",
            "action_label": "Trả lời Đánh Giá & Hỏi Đáp",
            "action_tab": "reviews",
        })

    return ApiResponse.ok(data={
        "scope": {
            "role": current_user.role,
            "store_id": effective_store_id,
            "store_name": scope_store.name if scope_store else "Toàn Hệ Thống (Tất cả chi nhánh)",
            "store_code": scope_store.code if scope_store else "ALL",
            "days": days,
        },
        "summary": {
            "total_revenue": total_revenue,
            "total_cost": total_cost,
            "total_profit": total_profit,
            "profit_margin_pct": profit_margin_pct,
            "total_orders": total_orders,
            "active_orders": active_orders_count,
            "completed_orders": completed_orders,
            "cancelled_orders": cancelled_orders,
            "avg_order_value": avg_order_value,
            "avg_daily_revenue": avg_daily_revenue,
            "total_units_sold": total_units_sold,
        },
        "deltas": {
            "comparison_label": comparison_label,
            "revenue_pct": rev_delta,
            "profit_pct": prof_delta,
            "orders_pct": ord_delta,
            "aov_pct": aov_delta,
        },
        "operations": {
            "health_score": health_score,
            "health_level": health_level,
            "pending_orders": pending_orders_cnt,
            "processing_orders": processing_orders_cnt,
            "shipped_orders": shipped_orders_cnt,
            "completed_orders": completed_orders,
            "cancelled_orders": cancelled_orders,
            "returned_orders": returned_orders_cnt,
            "cancel_rate_pct": cancel_rate_pct,
            "completion_rate_pct": completion_rate_pct,
            "out_of_stock_count": oos_count,
            "low_stock_count": low_stock_cnt,
            "pending_restock_count": pending_restock_cnt,
            "unreplied_qa_count": unreplied_qa_cnt,
            "top3_product_share_pct": top3_share_pct,
            "top_store_share_pct": top_store_share_pct,
            "peak_day": peak_day_item,
        },
        "insights": insights[:5],
        "trend": trend_list,
        "by_store": by_store,
        "by_category": by_category,
        "top_products": top_products,
        "top_products_by_units": top_products_by_units,
        "by_region": by_region,
        "by_macro_region": by_macro_region,
        "by_status": by_status,
        "review_summary": {
            "total_reviews": total_reviews,
            "avg_rating": avg_rating,
            "satisfaction_pct": satisfaction_pct,
            "distribution": dist,
        },
        "top_rated_products": top_rated_products,
        "stores": [
            {"id": s.id, "code": s.code, "name": s.name}
            for s in stores
        ] if not is_manager else [],
    })
