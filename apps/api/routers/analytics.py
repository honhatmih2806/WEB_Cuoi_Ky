from collections import defaultdict
from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session, joinedload

from core.database import get_db
from core.envelope import ApiResponse
from core.exceptions import AppException
from core.security import ADMIN_ROLES, ROLE_MANAGER, current_user as get_current_user
from models.entities import Order, OrderItem, Product, Review, Store, User

router = APIRouter(prefix="/analytics", tags=["Revenue & Profit Analytics"])

# Estimated cost ratio for retail electronics when purchase-cost table is absent
DEFAULT_COGS_RATIO = 0.78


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

    for o in orders:
        st_label = o.order_status or "PENDING"
        status_agg[st_label]["count"] += 1
        status_agg[st_label]["amount"] += int(o.final_amount or 0)

        if st_label == "CANCELLED":
            cancelled_orders += 1
            continue

        active_orders_count += 1
        if st_label == "DELIVERED":
            completed_orders += 1

        rev = int(o.final_amount or 0)
        discount = int(o.discount_amount or 0)
        order_cogs = 0
        for it in o.items:
            line_sub = int(it.subtotal or (it.unit_price * it.quantity))
            line_cost = int(round(line_sub * DEFAULT_COGS_RATIO))
            order_cogs += line_cost

        # Keep cost bounded if an order has no line items
        if order_cogs == 0 and rev > 0:
            order_cogs = int(round((rev + discount) * DEFAULT_COGS_RATIO))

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

        # Allocate discount proportionally across items for accurate category/product profit
        gross_sum = sum(int(it.subtotal or (it.unit_price * it.quantity)) for it in o.items) or 1
        for it in o.items:
            line_sub = int(it.subtotal or (it.unit_price * it.quantity))
            alloc_disc = int(round(discount * (line_sub / gross_sum))) if discount > 0 else 0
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

    top_products = sorted(prod_agg.values(), key=lambda x: x["revenue"], reverse=True)[:6]

    by_status = [
        {"status": st_code, "count": agg["count"], "amount": agg["amount"]}
        for st_code, agg in status_agg.items()
    ]

    # Product ratings & satisfaction analytics
    reviews_all = db.query(Review).all()
    dist = {"5": 0, "4": 0, "3": 0, "2": 0, "1": 0}
    review_by_prod: dict[str, list[int]] = defaultdict(list)
    for rv in reviews_all:
        star = max(1, min(5, int(rv.rating or 5)))
        dist[str(star)] += 1
        review_by_prod[rv.product_id].append(star)

    total_reviews = len(reviews_all)
    avg_rating = (
        round(sum(int(rv.rating or 5) for rv in reviews_all) / total_reviews, 2)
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
            avg_s = round(sum(stars) / cnt, 2) if cnt else float(rp.rating or 5.0)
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
        },
        "trend": trend_list,
        "by_store": by_store,
        "by_category": by_category,
        "top_products": top_products,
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
