from typing import Optional
from fastapi import APIRouter, Depends
from sqlalchemy import and_, not_, or_
from sqlalchemy.orm import Session, joinedload

from core.database import get_db
from core.envelope import ApiResponse
from models.entities import Category, Product
from schemas.dtos import AdvisorRequest, AdvisorRecommendationDTO
from routers.products import format_product_list_item

router = APIRouter(prefix="/advisor", tags=["AI Synergy Advisor"])

# Real budget tiers (VND) with split ratios for Primary + Companion device
BUDGET_TIERS = {
    "LOW": {"label": "Dưới 20 Triệu", "min": 2_000_000, "max": 20_000_000, "primary_max": 15_000_000, "primary_min": 5_000_000, "comp_max": 5_000_000, "comp_min": 500_000},
    "MID": {"label": "20 – 40 Triệu", "min": 20_000_000, "max": 40_000_000, "primary_max": 30_000_000, "primary_min": 14_000_000, "comp_max": 10_000_000, "comp_min": 1_500_000},
    "HIGH": {"label": "40 – 80 Triệu", "min": 40_000_000, "max": 80_000_000, "primary_max": 60_000_000, "primary_min": 28_000_000, "comp_max": 20_000_000, "comp_min": 4_000_000},
    "FLAGSHIP": {"label": "Trên 80 Triệu", "min": 80_000_000, "max": 300_000_000, "primary_max": 220_000_000, "primary_min": 60_000_000, "comp_max": 60_000_000, "comp_min": 10_000_000},
    "ULTRA": {"label": "Trên 80 Triệu", "min": 80_000_000, "max": 300_000_000, "primary_max": 220_000_000, "primary_min": 60_000_000, "comp_max": 60_000_000, "comp_min": 10_000_000},
}

USE_CASE_PROFILES = {
    "OFFICE_STUDY": {
        "title": "Bộ Thiết Bị Học Tập, Lập Trình & Làm Việc Hiệu Suất",
        "subtitle": "Cân bằng giữa laptop di động bền bỉ và màn hình / thiết bị hỗ trợ mở rộng không gian làm việc",
        "primary_cat": "laptops",
        "companion_cat": "monitors",
        "reason_tpl": "Trong phân khúc ngân sách {budget_label}, cấu hình đề xuất ghép {p1} làm máy làm việc chính cùng {p2} giúp mở rộng không gian hiển thị đa cửa sổ, tối ưu năng suất lập trình, học tập và xử lý dữ liệu hằng ngày.",
    },
    "DEEP_LEARNING": {
        "title": "Cấu Hình Lập Trình, AI & Xử Lý Dữ Liệu Chuyên Sâu",
        "subtitle": "Tối ưu linh kiện hiệu năng cao, dung lượng RAM/bộ nhớ lớn khớp đúng tầm ngân sách của bạn",
        "primary_cat": "pc-components",
        "companion_cat": "memory",
        "reason_tpl": "Trong ngân sách {budget_label}, tổ hợp {p1} kết hợp cùng {p2} giúp tăng băng thông xử lý song song, chạy mượt các tác vụ AI/ML cục bộ, biên dịch dự án lớn và nâng cấp linh hoạt về sau.",
    },
    "CREATOR_DESIGN": {
        "title": "Bộ Studio Đồ Họa, Dựng Phim & Thiết Kế Sáng Tạo",
        "subtitle": "Kết hợp máy xử lý mạnh mẽ cùng màn hình chuẩn màu thực tế có sẵn trong kho",
        "primary_cat": "laptops",
        "companion_cat": "monitors",
        "reason_tpl": "Với ngân sách {budget_label}, {p1} đảm nhiệm dựng phim/chỉnh sửa đồ họa mượt mà, kết hợp {p2} mang lại không gian màu rộng và chi tiết sắc nét cho quy trình hậu kỳ chuyên nghiệp.",
    },
    "GAMING_ESPORTS": {
        "title": "Cấu Hình Gaming Hiệu Năng Cao & Giải Trí Toàn Diện",
        "subtitle": "Ưu tiên sức mạnh linh kiện đồ họa kết hợp màn hình tần số quét cao / âm thanh sống động",
        "primary_cat": "pc-components",
        "companion_cat": "monitors",
        "reason_tpl": "Ở mức đầu tư {budget_label}, bộ đôi {p1} và {p2} mang lại tốc độ khung hình ổn định, giảm độ trễ phản hồi và trải nghiệm hình ảnh mượt mà trong các tựa game nặng.",
    },
    "MOBILE_ECOSYSTEM": {
        "title": "Hệ Sinh Thái Di Động, Âm Thanh & Phụ Kiện Cao Cấp",
        "subtitle": "Điện thoại / máy tính bảng di động kết hợp thiết bị âm thanh chất lượng cao phù hợp ngân sách",
        "primary_cat": "smartphones",
        "companion_cat": "audio",
        "reason_tpl": "Trong ngân sách {budget_label}, sự kết hợp giữa {p1} và {p2} mang đến trải nghiệm làm việc linh hoạt mọi lúc mọi nơi cùng chất âm trong trẻo cho hội họp và giải trí.",
    },
}

LEGACY_ALIAS = {
    "AI_RESEARCH_LLM": "DEEP_LEARNING",
    "4K_PRORES_CINEMA": "CREATOR_DESIGN",
    "CONTENT_CREATION": "CREATOR_DESIGN",
    "GAMING_STREAMING": "GAMING_ESPORTS",
    "MOBILE_EDGE_AI": "MOBILE_ECOSYSTEM",
    "ROBOTICS": "MOBILE_ECOSYSTEM",
}


CATEGORY_TITLE_FILTERS = {
    "laptops": {
        "include": ["laptop", "macbook", "thinkpad", "zenbook", "vivobook", "ideapad", "latitude", "inspiron", "probook", "elitebook", "surface"],
        "exclude": ["ram laptop", "ram ", "ddr4", "ddr5", "ssd", "card màn hình", "vga", "màn hình ", "balo", "túi chống sốc", "đế tản nhiệt", "sạc laptop", "pin laptop", "bàn phím"],
    },
    "monitors": {
        "include": ["màn hình", "monitor", "lcd", "oled", "ips"],
        "exclude": ["card màn hình", "vga", "geforce", "rtx", "gtx", "radeon", "giá treo", "arm màn hình", "cáp", "kính cường lực", "laptop"],
    },
    "pc-components": {
        "include": ["rtx", "geforce", "radeon", "vga", "card màn hình", "cpu", "core i", "core ultra", "ryzen", "mainboard", "pc "],
        "exclude": ["keo tản nhiệt", "dây nguồn", "ốc vít", "quạt case", "giá đỡ"],
    },
    "memory": {
        "include": ["ram", "ddr4", "ddr5", "ssd", "nvme", "ổ cứng"],
        "exclude": ["mainboard", "bo mạch", "box ổ cứng", "cáp", "khay"],
    },
    "smartphones": {
        "include": ["iphone", "samsung galaxy", "xiaomi", "oppo", "vivo", "pixel", "điện thoại", "redmi", "realme", "rog phone"],
        "exclude": ["ốp lưng", "cường lực", "cáp sạc", "củ sạc", "tai nghe", "dán màn hình", "giá đỡ"],
    },
    "audio": {
        "include": ["tai nghe", "loa", "airpods", "headphone", "earbuds", "speaker", "soundbar"],
        "exclude": ["cáp", "adapter", "đệm tai", "túi đựng"],
    },
}


def _query_candidates(
    db: Session,
    category_slug: Optional[str],
    rules: Optional[dict],
    exclude_id: Optional[str] = None,
):
    from models.entities import Store, StoreInventory

    active_branch_prod_ids = (
        db.query(StoreInventory.product_id)
        .join(Store, Store.id == StoreInventory.store_id)
        .filter(
            Store.is_active == True,  # noqa: E712
            StoreInventory.business_status == "ACTIVE",
            StoreInventory.stock > 0,
        )
        .distinct()
        .subquery()
    )
    q = (
        db.query(Product)
        .options(joinedload(Product.brand), joinedload(Product.category), joinedload(Product.specifications))
        .filter(
            Product.id.in_(db.query(active_branch_prod_ids.c.product_id)),
            Product.business_status == "ACTIVE",
        )
    )
    if category_slug:
        q = q.join(Product.category).filter(Category.slug == category_slug)
    if exclude_id:
        q = q.filter(Product.id != exclude_id)
    if rules:
        if rules.get("include"):
            q = q.filter(or_(*(Product.title.ilike(f"%{kw}%") for kw in rules["include"])))
        if rules.get("exclude"):
            q = q.filter(and_(*(not_(Product.title.ilike(f"%{kw}%")) for kw in rules["exclude"])))
    return q


def _select_best_price(q, min_price: int, max_price: int) -> Optional[Product]:
    exact = (
        q.filter(Product.price >= min_price, Product.price <= max_price)
        .order_by(Product.price.desc(), Product.rating.desc())
        .first()
    )
    if exact:
        return exact
    under = (
        q.filter(Product.price <= max_price, Product.price >= 500_000)
        .order_by(Product.price.desc(), Product.rating.desc())
        .first()
    )
    if under:
        return under
    return q.filter(Product.price >= 500_000).order_by(Product.price.asc()).first()


def _pick_product_in_budget(
    db: Session,
    category_slug: str,
    min_price: int,
    max_price: int,
    exclude_id: Optional[str] = None,
) -> Optional[Product]:
    rules = CATEGORY_TITLE_FILTERS.get(category_slug)

    # 1) Strict category slug + title filter
    picked = _select_best_price(_query_candidates(db, category_slug, rules, exclude_id), min_price, max_price)
    if picked:
        return picked

    # 2) Strict category slug only (without cross-category pollution)
    picked = _select_best_price(_query_candidates(db, category_slug, None, exclude_id), min_price, max_price)
    if picked:
        return picked

    # 3) Fallback: search by strict title keywords across active categories (never cross-pollute phones into PC builds)
    if rules:
        return _select_best_price(_query_candidates(db, None, rules, exclude_id), min_price, max_price)

    return None


@router.post("/recommend", response_model=ApiResponse[AdvisorRecommendationDTO])
def recommend_synergy_setup(req: AdvisorRequest, db: Session = Depends(get_db)):
    raw_use_case = (req.use_case or "OFFICE_STUDY").strip().upper()
    use_case = LEGACY_ALIAS.get(raw_use_case, raw_use_case)
    profile = USE_CASE_PROFILES.get(use_case, USE_CASE_PROFILES["OFFICE_STUDY"])

    budget_key = (req.budget_range or "MID").strip().upper()
    tier = BUDGET_TIERS.get(budget_key, BUDGET_TIERS["MID"])

    primary = _pick_product_in_budget(
        db,
        profile["primary_cat"],
        tier["primary_min"],
        tier["primary_max"],
    )

    # Adjust remaining budget dynamically based on actual primary product price!
    remaining_max = max(tier["comp_min"], tier["max"] - (primary.price if primary else 0))
    comp_max = min(tier["comp_max"], remaining_max) if remaining_max >= tier["comp_min"] else tier["comp_max"]
    companion = _pick_product_in_budget(
        db,
        profile["companion_cat"],
        min(tier["comp_min"], comp_max),
        comp_max,
        exclude_id=primary.id if primary else None,
    )

    from routers.products import format_products_with_chain_state

    dto_map = {
        dto.id: dto
        for dto in format_products_with_chain_state(db, [p for p in (primary, companion) if p is not None])
    }
    primary_dto = dto_map.get(primary.id) if primary else None
    companion_dto = dto_map.get(companion.id) if companion else None

    individual_total = (primary.price if primary else 0) + (companion.price if companion else 0)
    # 5% UTEVIP voucher preview savings (capped at 2M VND, matching checkout rules)
    savings = min(int(round(individual_total * 0.05)), 2_000_000) if individual_total > 0 else 0

    p1_name = primary.title if primary else "thiết bị chính trong danh mục"
    p2_name = companion.title if companion else "thiết bị bổ trợ tương thích"
    synergy_reason = profile["reason_tpl"].format(
        budget_label=tier["label"],
        p1=p1_name,
        p2=p2_name,
    )

    brands = sorted({p.brand.name for p in (primary, companion) if p and p.brand})
    categories = [p.category.name for p in (primary, companion) if p and p.category]

    benchmarks = {
        "Ngân sách bạn chọn": tier["label"],
        "Tổng giá cấu hình thực tế": f"{individual_total:,.0f} ₫".replace(",", "."),
        "Ước tính sau mã UTEVIP (-5%)": f"{max(0, individual_total - savings):,.0f} ₫".replace(",", "."),
        "Danh mục phối ghép": " + ".join(categories) if categories else "Theo kho hiện có",
        "Thương hiệu đề xuất": ", ".join(brands) if brands else "Đa thương hiệu chính hãng",
        "Tình trạng kho": "Còn hàng sẵn sàng giao ngay" if (primary and companion) else "Cần kiểm tra tồn chi nhánh",
    }

    recommendation = AdvisorRecommendationDTO(
        title=profile["title"],
        subtitle=f"{profile['subtitle']} · Phân khúc {tier['label']}",
        matched_iphone=primary_dto,
        matched_nvidia=companion_dto,
        synergy_bundle=None,
        synergy_reason=synergy_reason,
        benchmark_scores=benchmarks,
        total_savings_vnd=savings,
    )

    return ApiResponse.ok(data=recommendation)
