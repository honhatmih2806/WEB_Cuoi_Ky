import json
import urllib.request
from fastapi import APIRouter
from core.envelope import ApiResponse
from core.exceptions import AppException

router = APIRouter(prefix="/locations", tags=["Locations"])

OPEN_API_BASE = "https://provinces.open-api.vn/api"

# In-memory caches so repeat dropdown opens are instantaneous
_PROVINCES_CACHE: list[dict] | None = None
_DISTRICTS_CACHE: dict[int, list[dict]] = {}
_WARDS_CACHE: dict[int, list[dict]] = {}

FALLBACK_PROVINCES = [
    {"code": 79, "name": "Thành phố Hồ Chí Minh"},
    {"code": 1, "name": "Thành phố Hà Nội"},
    {"code": 48, "name": "Thành phố Đà Nẵng"},
    {"code": 92, "name": "Thành phố Cần Thơ"},
    {"code": 31, "name": "Thành phố Hải Phòng"},
    {"code": 74, "name": "Tỉnh Bình Dương"},
    {"code": 75, "name": "Tỉnh Đồng Nai"},
    {"code": 68, "name": "Tỉnh Lâm Đồng"},
    {"code": 56, "name": "Tỉnh Khánh Hòa"},
    {"code": 46, "name": "Tỉnh Thừa Thiên Huế"},
]


def _fetch_json(url: str):
    req = urllib.request.Request(url, headers={"User-Agent": "UteTechStore/1.0"})
    with urllib.request.urlopen(req, timeout=6) as resp:
        return json.loads(resp.read().decode("utf-8"))


@router.get("/provinces")
def list_provinces():
    global _PROVINCES_CACHE
    if _PROVINCES_CACHE is None:
        try:
            raw = _fetch_json(f"{OPEN_API_BASE}/?depth=1")
            items = [{"code": int(p["code"]), "name": p["name"]} for p in raw]
            # Prioritize major cities first, then alphabetical
            priority_codes = {79: 0, 1: 1, 48: 2, 92: 3, 31: 4}
            items.sort(key=lambda x: (priority_codes.get(x["code"], 99), x["name"]))
            _PROVINCES_CACHE = items
        except Exception:
            return ApiResponse.ok(data=FALLBACK_PROVINCES)
    return ApiResponse.ok(data=_PROVINCES_CACHE)


@router.get("/provinces/{province_code}/districts")
def list_districts(province_code: int):
    if province_code not in _DISTRICTS_CACHE:
        try:
            raw = _fetch_json(f"{OPEN_API_BASE}/p/{province_code}?depth=2")
            districts = [{"code": int(d["code"]), "name": d["name"]} for d in raw.get("districts", [])]
            _DISTRICTS_CACHE[province_code] = districts
        except Exception:
            raise AppException(
                code="ERR_LOC_001",
                message="Không tải được danh sách Quận/Huyện, vui lòng thử lại",
                status_code=503,
            )
    return ApiResponse.ok(data=_DISTRICTS_CACHE[province_code])


@router.get("/districts/{district_code}/wards")
def list_wards(district_code: int):
    if district_code not in _WARDS_CACHE:
        try:
            raw = _fetch_json(f"{OPEN_API_BASE}/d/{district_code}?depth=2")
            wards = [{"code": int(w["code"]), "name": w["name"]} for w in raw.get("wards", [])]
            _WARDS_CACHE[district_code] = wards
        except Exception:
            raise AppException(
                code="ERR_LOC_002",
                message="Không tải được danh sách Phường/Xã, vui lòng thử lại",
                status_code=503,
            )
    return ApiResponse.ok(data=_WARDS_CACHE[district_code])
