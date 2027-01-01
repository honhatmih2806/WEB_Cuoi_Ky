import re
import unicodedata

VN_PHONE_REGEX = re.compile(r"^0[35789]\d{8}$")
ALLOWED_ADDR_CHARS = re.compile(r"^[0-9A-Za-zÀ-ỹà-ỹĐđ\s,./\-()']+$")
REPEAT_CHAR_REGEX = re.compile(r"([^\d\s])\1{3,}", re.IGNORECASE)
CONSONANT_CLUSTER_REGEX = re.compile(r"[bcdfghjklmnpqrstvwxz]{4,}")
VOWEL_REGEX = re.compile(r"[aeiouy]")

ALLOWED_SHORT_ABBREVS = {
    "tp", "tphcm", "hcm", "hn", "dn", "q", "p", "tx", "tt",
    "ql", "tl", "kcn", "kdt", "cc", "ct", "bt", "td", "gv",
    "pmh", "lmd", "st", "nd", "bl", "ch", "th", "nh", "kh",
    "ktx", "tnhh", "tttm", "ubnd", "cnc", "spkt", "dhqg", "hxh", "ccmn", "vpdd",
}

STREET_KEYWORDS = {
    "so", "duong", "hem", "ngo", "ngach", "ap", "thon", "xom",
    "to", "khu", "toa", "chung", "cu", "lo", "kiet", "quoc",
    "tinh", "dai", "pho", "lang", "cum", "block", "tang", "phong",
}

VN_PROVINCES_CANONICAL = [
    "ha noi", "ho chi minh", "tp hcm", "tphcm", "sai gon",
    "hai phong", "da nang", "can tho",
    "an giang", "ba ria vung tau", "vung tau", "bac giang", "bac kan",
    "bac lieu", "bac ninh", "ben tre", "binh dinh", "binh duong",
    "binh phuoc", "binh thuan", "ca mau", "cao bang", "dak lak",
    "dak nong", "dien bien", "dong nai", "dong thap", "gia lai",
    "ha giang", "ha nam", "ha tinh", "hai duong", "hau giang",
    "hoa binh", "hung yen", "khanh hoa", "nha trang", "kien giang",
    "phu quoc", "kon tum", "lai chau", "lam dong", "da lat",
    "lang son", "lao cai", "long an", "nam dinh", "nghe an",
    "ninh binh", "ninh thuan", "phu tho", "phu yen", "quang binh",
    "quang nam", "quang ngai", "quang ninh", "quang tri", "soc trang",
    "son la", "tay ninh", "thai binh", "thai nguyen", "thanh hoa",
    "thua thien hue", "hue", "tien giang", "tra vinh", "tuyen quang",
    "vinh long", "vinh phuc", "yen bai",
]


def strip_vietnamese_accents(text: str) -> str:
    s = text.replace("đ", "d").replace("Đ", "D")
    nfkd = unicodedata.normalize("NFD", s)
    return "".join(ch for ch in nfkd if unicodedata.category(ch) != "Mn").lower()


def validate_vietnamese_phone(raw_phone: str) -> str:
    phone = (raw_phone or "").strip()
    if not phone:
        raise ValueError("Vui lòng nhập số điện thoại")
    if not phone.isdigit():
        raise ValueError("Số điện thoại chỉ được chứa chữ số (0–9), không chứa chữ cái hay ký tự đặc biệt")
    if len(phone) != 10:
        raise ValueError("Số điện thoại phải gồm đúng 10 chữ số")
    if not VN_PHONE_REGEX.match(phone):
        raise ValueError("Số điện thoại Việt Nam phải bắt đầu bằng đầu số hợp lệ (03, 05, 07, 08, 09)")
    return phone


def _check_gibberish_tokens(ascii_text: str) -> None:
    tokens = re.findall(r"[a-z]+", ascii_text)
    if len(tokens) < 2:
        raise ValueError("Địa chỉ giao hàng quá ngắn, vui lòng nhập đầy đủ số nhà, tên đường và khu vực")

    meaningful_words = 0
    for tok in tokens:
        if len(tok) > 16:
            raise ValueError(f"Địa chỉ chứa chuỗi ký tự không hợp lệ ('{tok}')")
        if tok in ALLOWED_SHORT_ABBREVS:
            meaningful_words += 1
            continue
        if len(tok) >= 3:
            if not VOWEL_REGEX.search(tok):
                raise ValueError("Địa chỉ chứa từ vô nghĩa (thiếu nguyên âm), vui lòng nhập địa chỉ có thật")
            if CONSONANT_CLUSTER_REGEX.search(tok):
                raise ValueError("Địa chỉ chứa cụm ký tự không hợp lệ, vui lòng nhập đúng địa chỉ có thật")
            meaningful_words += 1
        elif len(tok) >= 1:
            meaningful_words += 1

    if meaningful_words < 3:
        raise ValueError("Vui lòng nhập đầy đủ địa chỉ có thật (số nhà/tên đường, phường/xã, quận/huyện, tỉnh/thành phố)")


def validate_vietnamese_address(raw_address: str) -> str:
    addr = re.sub(r"\s+", " ", (raw_address or "").strip())
    if len(addr) < 12:
        raise ValueError("Địa chỉ giao hàng quá ngắn (tối thiểu 12 ký tự), vui lòng chọn đầy đủ Tỉnh/Quận/Phường và nhập số nhà, tên đường")
    if not ALLOWED_ADDR_CHARS.match(addr):
        raise ValueError("Địa chỉ chứa ký tự đặc biệt không hợp lệ")
    if REPEAT_CHAR_REGEX.search(addr):
        raise ValueError("Địa chỉ chứa ký tự lặp vô nghĩa, vui lòng nhập địa chỉ giao hàng có thật")

    ascii_addr = strip_vietnamese_accents(addr)
    ascii_space = re.sub(r"[^a-z0-9]+", " ", ascii_addr).strip()

    _check_gibberish_tokens(ascii_space)

    # Check street/house detail: must contain at least a house number or street/locality keyword
    has_digit = any(ch.isdigit() for ch in addr)
    words_set = set(ascii_space.split())
    has_street_kw = bool(words_set.intersection(STREET_KEYWORDS))
    if not has_digit and not has_street_kw:
        raise ValueError("Địa chỉ cần có số nhà hoặc tên đường/tòa nhà/ấp/thôn cụ thể")

    # Check real Vietnam province/city presence
    padded = f" {ascii_space} "
    has_real_province = any(f" {prov} " in padded for prov in VN_PROVINCES_CANONICAL)
    if not has_real_province:
        raise ValueError("Địa chỉ phải thuộc một Tỉnh/Thành phố có thật tại Việt Nam")

    return addr
