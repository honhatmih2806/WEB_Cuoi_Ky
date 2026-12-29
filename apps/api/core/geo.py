import math
import re
from typing import Optional, Tuple
from core.validators import strip_vietnamese_accents

# Official approximate center coordinates (lat, lng) for all 63 Vietnam provinces/cities
PROVINCE_COORDS: dict[str, Tuple[float, float]] = {
    "ho chi minh": (10.7769, 106.7009),
    "ha noi": (21.0285, 105.8542),
    "da nang": (16.0544, 108.2022),
    "hai phong": (20.8449, 106.6881),
    "can tho": (10.0452, 105.7469),
    "an giang": (10.5216, 105.1259),
    "ba ria vung tau": (10.4114, 107.1362),
    "bac giang": (21.2819, 106.1975),
    "bac kan": (22.1470, 105.8348),
    "bac lieu": (9.2940, 105.7216),
    "bac ninh": (21.1861, 106.0763),
    "ben tre": (10.2433, 106.3756),
    "binh dinh": (13.7829, 109.2197),
    "binh duong": (10.9804, 106.6519),
    "binh phuoc": (11.7512, 106.7235),
    "binh thuan": (10.9289, 108.1021),
    "ca mau": (9.1768, 105.1524),
    "cao bang": (22.6657, 106.2579),
    "dak lak": (12.6667, 108.0500),
    "dak nong": (12.0042, 107.6907),
    "dien bien": (21.3860, 103.0230),
    "dong nai": (10.9465, 106.8427),
    "dong thap": (10.4938, 105.6882),
    "gia lai": (13.9833, 108.0000),
    "ha giang": (22.8233, 104.9836),
    "ha nam": (20.5453, 105.9122),
    "ha tinh": (18.3428, 105.9057),
    "hai duong": (20.9373, 106.3146),
    "hau giang": (9.7579, 105.6413),
    "hoa binh": (20.8172, 105.3376),
    "hung yen": (20.6464, 106.0511),
    "khanh hoa": (12.2388, 109.1967),
    "kien giang": (10.0125, 105.0809),
    "kon tum": (14.3497, 108.0005),
    "lai chau": (22.3964, 103.4582),
    "lam dong": (11.9404, 108.4583),
    "lang son": (21.8537, 106.7615),
    "lao cai": (22.4856, 103.9707),
    "long an": (10.5359, 106.4137),
    "nam dinh": (20.4388, 106.1621),
    "nghe an": (18.6796, 105.6813),
    "ninh binh": (20.2506, 105.9745),
    "ninh thuan": (11.5643, 108.9886),
    "phu tho": (21.3227, 105.4020),
    "phu yen": (13.0955, 109.3209),
    "quang binh": (17.4689, 106.6223),
    "quang nam": (15.5736, 108.4740),
    "quang ngai": (15.1214, 108.8044),
    "quang ninh": (20.9599, 107.0425),
    "quang tri": (16.7403, 107.1855),
    "soc trang": (9.6025, 105.9739),
    "son la": (21.3256, 103.9188),
    "tay ninh": (11.3100, 106.0983),
    "thai binh": (20.4463, 106.3366),
    "thai nguyen": (21.5942, 105.8482),
    "thanh hoa": (19.8067, 105.7852),
    "thua thien hue": (16.4637, 107.5909),
    "tien giang": (10.3600, 106.3600),
    "tra vinh": (9.9347, 106.3453),
    "tuyen quang": (21.8236, 105.2142),
    "vinh long": (10.2537, 105.9722),
    "vinh phuc": (21.3089, 105.6049),
    "yen bai": (21.7168, 104.8986),
}

# Detailed district-level coordinates for major cities (enables intra-city routing e.g. Thu Duc vs Q1 vs Q2)
DISTRICT_COORDS: dict[Tuple[str, str], Tuple[float, float]] = {
    # TP. Ho Chi Minh
    ("ho chi minh", "1"): (10.7757, 106.7004),
    ("ho chi minh", "2"): (10.7872, 106.7498),
    ("ho chi minh", "3"): (10.7844, 106.6844),
    ("ho chi minh", "4"): (10.7578, 106.7013),
    ("ho chi minh", "5"): (10.7540, 106.6634),
    ("ho chi minh", "6"): (10.7481, 106.6352),
    ("ho chi minh", "7"): (10.7340, 106.7218),
    ("ho chi minh", "8"): (10.7241, 106.6286),
    ("ho chi minh", "9"): (10.8428, 106.8287),
    ("ho chi minh", "10"): (10.7746, 106.6680),
    ("ho chi minh", "11"): (10.7626, 106.6501),
    ("ho chi minh", "12"): (10.8672, 106.6413),
    ("ho chi minh", "thu duc"): (10.8506, 106.7719),
    ("ho chi minh", "binh thanh"): (10.8106, 106.7091),
    ("ho chi minh", "go vap"): (10.8387, 106.6653),
    ("ho chi minh", "phu nhuan"): (10.7992, 106.6803),
    ("ho chi minh", "tan binh"): (10.8015, 106.6526),
    ("ho chi minh", "tan phu"): (10.7901, 106.6282),
    ("ho chi minh", "binh tan"): (10.7652, 106.6038),
    ("ho chi minh", "binh chanh"): (10.6874, 106.5939),
    ("ho chi minh", "cu chi"): (10.9733, 106.4932),
    ("ho chi minh", "hoc mon"): (10.8894, 106.5953),
    ("ho chi minh", "nha be"): (10.6953, 106.7049),
    ("ho chi minh", "can gio"): (10.4112, 106.9547),
    # Ha Noi
    ("ha noi", "ba dinh"): (21.0358, 105.8261),
    ("ha noi", "hoan kiem"): (21.0285, 105.8542),
    ("ha noi", "tay ho"): (21.0686, 105.8235),
    ("ha noi", "long bien"): (21.0410, 105.8950),
    ("ha noi", "cau giay"): (21.0362, 105.7906),
    ("ha noi", "dong da"): (21.0181, 105.8299),
    ("ha noi", "hai ba trung"): (21.0091, 105.8608),
    ("ha noi", "hoang mai"): (20.9740, 105.8549),
    ("ha noi", "thanh xuan"): (20.9938, 105.8114),
    ("ha noi", "ha dong"): (20.9714, 105.7788),
    ("ha noi", "bac tu liem"): (21.0715, 105.7640),
    ("ha noi", "nam tu liem"): (21.0173, 105.7541),
    ("ha noi", "gia lam"): (21.0227, 105.9488),
    ("ha noi", "dong anh"): (21.1380, 105.8473),
    ("ha noi", "thanh tri"): (20.9410, 105.8433),
    ("ha noi", "soc son"): (21.2579, 105.8489),
    ("ha noi", "son tay"): (21.1397, 105.5050),
    # Da Nang
    ("da nang", "hai chau"): (16.0678, 108.2208),
    ("da nang", "thanh khe"): (16.0617, 108.1877),
    ("da nang", "son tra"): (16.0862, 108.2483),
    ("da nang", "ngu hanh son"): (16.0025, 108.2504),
    ("da nang", "lien chieu"): (16.0772, 108.1499),
    ("da nang", "cam le"): (16.0174, 108.1984),
    ("da nang", "hoa vang"): (16.0156, 108.1112),
}

KNOWN_STORE_CODE_COORDS: dict[str, Tuple[float, float]] = {
    "CN-Q1": (10.7757, 106.7004),
    "CN-THUDUC": (10.8506, 106.7719),
    "CN-HANOI": (21.0285, 105.8542),
    "CN-Q2": (10.7872, 106.7498),
}

PROVINCE_SHORT_CODES: dict[str, str] = {
    "ho chi minh": "HCM",
    "ha noi": "HN",
    "da nang": "DN",
    "hai phong": "HP",
    "can tho": "CT",
    "an giang": "AG",
    "ba ria vung tau": "VT",
    "bac giang": "BG",
    "bac kan": "BK",
    "bac lieu": "BL",
    "bac ninh": "BN",
    "ben tre": "BT",
    "binh dinh": "BDI",
    "binh duong": "BD",
    "binh phuoc": "BP",
    "binh thuan": "BTH",
    "ca mau": "CM",
    "cao bang": "CB",
    "dak lak": "DLK",
    "dak nong": "DNO",
    "dien bien": "DB",
    "dong nai": "DNI",
    "dong thap": "DT",
    "gia lai": "GL",
    "ha giang": "HG",
    "ha nam": "HNA",
    "ha tinh": "HT",
    "hai duong": "HD",
    "hau giang": "HGI",
    "hoa binh": "HB",
    "hung yen": "HY",
    "khanh hoa": "KH",
    "kien giang": "KG",
    "kon tum": "KT",
    "lai chau": "LC",
    "lam dong": "LD",
    "lang son": "LS",
    "lao cai": "LCA",
    "long an": "LA",
    "nam dinh": "ND",
    "nghe an": "NA",
    "ninh binh": "NB",
    "ninh thuan": "NT",
    "phu tho": "PT",
    "phu yen": "PY",
    "quang binh": "QB",
    "quang nam": "QNA",
    "quang ngai": "QNG",
    "quang ninh": "QNI",
    "quang tri": "QT",
    "soc trang": "ST",
    "son la": "SL",
    "tay ninh": "TN",
    "thai binh": "TB",
    "thai nguyen": "TNG",
    "thanh hoa": "TH",
    "thua thien hue": "HUE",
    "tien giang": "TG",
    "tra vinh": "TV",
    "tuyen quang": "TQ",
    "vinh long": "VL",
    "vinh phuc": "VP",
    "yen bai": "YB",
}


def build_store_code_prefix(
    province_name: Optional[str],
    district_name: Optional[str] = None,
) -> str:
    """Build standardized prefix CN-<PROVINCE>-<DISTRICT> (e.g., CN-HCM-Q7, CN-DN-HC, CN-HN-CG)."""
    prov_clean = _clean_admin_name(province_name)
    if prov_clean in {"hcm", "tphcm", "sai gon"}:
        prov_clean = "ho chi minh"
    elif prov_clean == "hn":
        prov_clean = "ha noi"
    elif prov_clean == "dn":
        prov_clean = "da nang"

    prov_code = PROVINCE_SHORT_CODES.get(prov_clean)
    if not prov_code:
        parts = [w for w in prov_clean.split() if w]
        prov_code = "".join(w[0] for w in parts[:3]).upper() if parts else "VN"

    dist_clean = _clean_admin_name(district_name)
    dist_code = ""
    if dist_clean:
        if dist_clean.isdigit():
            dist_code = f"Q{dist_clean}"
        else:
            d_parts = [w for w in dist_clean.split() if w]
            if len(d_parts) == 1:
                dist_code = d_parts[0][:3].upper()
            else:
                dist_code = "".join(w[0] for w in d_parts[:4]).upper()

    return f"CN-{prov_code}-{dist_code}" if dist_code else f"CN-{prov_code}"


def generate_unique_store_code(
    existing_codes: set[str],
    province_name: Optional[str],
    district_name: Optional[str] = None,
) -> str:
    """Generate unique standardized store code: CN-<PROVINCE>-<DISTRICT>-<01..99>."""
    prefix = build_store_code_prefix(province_name, district_name)
    upper_existing = {c.strip().upper() for c in existing_codes if c}
    seq = 1
    while True:
        candidate = f"{prefix}-{seq:02d}"
        if candidate not in upper_existing:
            return candidate
        seq += 1


def _clean_admin_name(raw: Optional[str]) -> str:
    if not raw:
        return ""
    s = strip_vietnamese_accents(raw)
    s = re.sub(r"[^a-z0-9\s]+", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    prefixes = [
        "thanh pho ",
        "tp ",
        "tinh ",
        "quan ",
        "huyen ",
        "thi xa ",
        "tx ",
    ]
    for pref in prefixes:
        if s.startswith(pref):
            s = s[len(pref):].strip()
    return s


def resolve_location_coords(
    province_name: Optional[str],
    district_name: Optional[str] = None,
) -> Optional[Tuple[float, float]]:
    prov = _clean_admin_name(province_name)
    if prov in {"hcm", "tphcm", "sai gon"}:
        prov = "ho chi minh"
    elif prov in {"hn"}:
        prov = "ha noi"
    elif prov in {"dn"}:
        prov = "da nang"
    elif prov in {"hue"}:
        prov = "thua thien hue"
    elif prov in {"vung tau"}:
        prov = "ba ria vung tau"

    if not prov:
        return None

    dist = _clean_admin_name(district_name)
    if dist and (prov, dist) in DISTRICT_COORDS:
        return DISTRICT_COORDS[(prov, dist)]

    if prov in PROVINCE_COORDS:
        return PROVINCE_COORDS[prov]

    # Partial match fallback
    for p_key, coords in PROVINCE_COORDS.items():
        if p_key in prov or prov in p_key:
            return coords
    return None


def infer_store_coords(
    code: Optional[str],
    name: Optional[str],
    address: Optional[str],
) -> Optional[Tuple[float, float]]:
    code_up = (code or "").strip().upper()
    if code_up in KNOWN_STORE_CODE_COORDS:
        return KNOWN_STORE_CODE_COORDS[code_up]

    combined = strip_vietnamese_accents(f"{code or ''} {name or ''} {address or ''}")
    combined_norm = f" {re.sub(r'[^a-z0-9]+', ' ', combined).strip()} "

    # Check district-level matches first (more accurate than province center)
    for (prov, dist), coords in DISTRICT_COORDS.items():
        if dist.isdigit():
            if f" quan {dist} " in combined_norm or f" q{dist} " in combined_norm or f" q {dist} " in combined_norm:
                return coords
        else:
            if f" {dist} " in combined_norm:
                return coords

    # Check province-level matches
    for prov, coords in PROVINCE_COORDS.items():
        if f" {prov} " in combined_norm:
            return coords

    if " hcm " in combined_norm or " tphcm " in combined_norm:
        return PROVINCE_COORDS["ho chi minh"]
    if " hn " in combined_norm:
        return PROVINCE_COORDS["ha noi"]
    return None


def resolve_store_coords(store) -> Optional[Tuple[float, float]]:
    lat = getattr(store, "latitude", None)
    lng = getattr(store, "longitude", None)
    if lat is not None and lng is not None:
        return (float(lat), float(lng))
    return infer_store_coords(
        getattr(store, "code", None),
        getattr(store, "name", None),
        getattr(store, "address", None),
    )


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))
    return round(r * c, 1)
