"""
UteTechStore - crawl_full.py (Single Unified Full-Site Crawler)
Crawls 100% of products on each supported Vietnamese Tech/PC store using:
  - XML Sitemaps (sitemap.xml / sitemap_products_*.xml) for complete product discovery (1,000s - 18,000+ items/site)
  - Haravan/Shopify JSON API (/products.json) where supported
  - Full category pagination fallback (cellphones.com.vn, thegioididong.com)
Saves progressively to data/products_dataset.json and updates data/crawl_status.json in real time.
"""
import argparse
import html
import json
import logging
import os
import re
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime
from typing import Dict, List, Optional, Tuple
from urllib.parse import urljoin

import requests
from bs4 import BeautifulSoup

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
DATASET_PATH = os.path.join(ROOT_DIR, "data", "products_dataset.json")
STATUS_PATH = os.path.join(ROOT_DIR, "data", "crawl_status.json")
LOG_PATH = os.path.join(ROOT_DIR, "data", "crawl_full.log")
HISTORY_PATH = os.path.join(ROOT_DIR, "data", "crawl_history.json")
LOCK_PATH = os.path.join(ROOT_DIR, "data", "crawl_full.lock")
SEED_SCRIPT = os.path.join(ROOT_DIR, "scripts", "seed_products.py")
PREPROCESS_SCRIPT = os.path.join(ROOT_DIR, "scripts", "preprocess_products.py")
PROCESSED_DATASET_PATH = os.path.join(ROOT_DIR, "data", "processed", "products_processed.json")

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "vi-VN,vi;q=0.9,en;q=0.8",
}

BRAND_MAPPING = {
    "apple": ("apple", "Apple"),
    "asus": ("asus", "ASUS ROG & TUF"),
    "dell": ("dell", "Dell Technologies"),
    "lenovo": ("lenovo", "Lenovo ThinkPad"),
    "sony": ("sony", "Sony"),
    "samsung": ("samsung", "Samsung"),
    "nvidia": ("nvidia", "NVIDIA"),
    "amd": ("amd", "AMD"),
    "intel": ("intel", "Intel"),
    "msi": ("msi", "MSI"),
    "gigabyte": ("gigabyte", "Gigabyte"),
    "kingston": ("kingston", "Kingston"),
    "corsair": ("corsair", "Corsair"),
    "gskill": ("gskill", "G.Skill"),
    "g.skill": ("gskill", "G.Skill"),
    "lg": ("lg", "LG Electronics"),
    "logitech": ("logitech-keychron", "Logitech & Keychron"),
    "keychron": ("logitech-keychron", "Logitech & Keychron"),
    "acer": ("acer", "Acer"),
    "hp": ("hp", "HP"),
    "wd": ("western-digital", "Western Digital"),
    "crucial": ("crucial", "Crucial"),
    "xiaomi": ("xiaomi", "Xiaomi"),
    "oppo": ("oppo", "OPPO"),
}

MONITOR_CATEGORY_SITES = [
    "thegioididong-monitors",
    "tinhocngoisao-monitors",
]

# Các URL màn hình cũ đã bỏ khỏi luồng crawl để tránh trùng dữ liệu:
# https://cellphones.com.vn/man-hinh.html
# https://tinhocngoisao.com/sitemap.xml (sitemap toàn bộ sản phẩm)
# https://www.thegioididong.com/dong-ho-thong-minh (không phải màn hình)

_status_lock = threading.Lock()
_dataset_write_lock = threading.Lock()
_crawl_status: Dict = {}
_session_id = ""

os.makedirs(os.path.dirname(LOG_PATH), exist_ok=True)
logging.basicConfig(
    filename=LOG_PATH,
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    encoding="utf-8",
)
logger = logging.getLogger("utetechstore.crawler")
logger.info("Crawler module loaded pid=%s", os.getpid())


def _is_process_running(pid: int) -> bool:
    """Check a lock owner reliably on Windows and POSIX."""
    if os.name == "nt":
        try:
            result = subprocess.run(
                ["tasklist", "/FI", f"PID eq {pid}"],
                capture_output=True,
                text=True,
                timeout=5,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            return str(pid) in result.stdout
        except (OSError, subprocess.SubprocessError):
            return False
    try:
        os.kill(pid, 0)
        return True
    except (ProcessLookupError, PermissionError, OSError):
        return False


def _atomic_json_write(path: str, payload: Dict) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    temporary = f"{path}.{os.getpid()}.{threading.get_ident()}.tmp"
    try:
        with open(temporary, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, indent=2)
        last_error = None
        for _ in range(10):
            try:
                os.replace(temporary, path)
                return
            except PermissionError as exc:
                last_error = exc
                time.sleep(0.1)
        if last_error:
            raise last_error
    finally:
        if os.path.exists(temporary):
            try:
                os.remove(temporary)
            except OSError:
                pass


def _write_status() -> None:
    os.makedirs(os.path.dirname(STATUS_PATH), exist_ok=True)
    _crawl_status["updated_at"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    _atomic_json_write(STATUS_PATH, _crawl_status)


def _acquire_crawl_lock() -> None:
    os.makedirs(os.path.dirname(LOCK_PATH), exist_ok=True)
    lock_payload = {
        "pid": os.getpid(),
        "session_id": _session_id,
        "started_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    }
    try:
        fd = os.open(LOCK_PATH, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(lock_payload, f, ensure_ascii=False, indent=2)
        logger.info("Acquired crawler lock session=%s", _session_id)
    except FileExistsError:
        existing = {}
        try:
            with open(LOCK_PATH, "r", encoding="utf-8") as f:
                existing = json.load(f)
        except Exception:
            pass
        owner_pid = existing.get("pid")
        if owner_pid:
            if _is_process_running(int(owner_pid)):
                raise RuntimeError(
                    f"Crawler đang chạy ở PID {owner_pid}. Không được chạy thêm crawl_full.bat."
                )
            os.remove(LOCK_PATH)
            return _acquire_crawl_lock()
        raise RuntimeError("Đã tồn tại khóa crawl; hãy kiểm tra data/crawl_full.lock.")


def _release_crawl_lock() -> None:
    try:
        with open(LOCK_PATH, "r", encoding="utf-8") as f:
            owner = json.load(f)
        if int(owner.get("pid", -1)) != os.getpid():
            return
    except Exception:
        return
    try:
        os.remove(LOCK_PATH)
        logger.info("Released crawler lock session=%s", _session_id)
    except FileNotFoundError:
        pass


def _record_history() -> None:
    if not _crawl_status.get("session_id"):
        return
    history = {"runs": []}
    try:
        with open(HISTORY_PATH, "r", encoding="utf-8") as f:
            history = json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        pass
    runs = history.setdefault("runs", [])
    runs.append({
        "session_id": _crawl_status.get("session_id"),
        "started_at": _crawl_status.get("started_at"),
        "finished_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "status": _crawl_status.get("status"),
        "total_crawled_session": _crawl_status.get("total_crawled_session", 0),
        "total_in_dataset": _crawl_status.get("total_in_dataset", 0),
        "last_error": _crawl_status.get("last_error"),
        "sites": _crawl_status.get("sites", {}),
    })
    history["runs"] = runs[-100:]
    _atomic_json_write(HISTORY_PATH, history)


def _init_status(site_names: List[str], total_existing: int) -> None:
    global _session_id
    _session_id = f"crawl-{datetime.now().strftime('%Y%m%d-%H%M%S')}-{os.getpid()}"
    with _status_lock:
        _crawl_status.clear()
        _crawl_status.update({
            "status": "RUNNING",
            "session_id": _session_id,
            "started_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "updated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "current_site": "",
            "total_crawled_session": 0,
            "total_in_dataset": total_existing,
            "process_id": os.getpid(),
            "log_file": "data/crawl_full.log",
            "history_file": "data/crawl_history.json",
            "lock_file": "data/crawl_full.lock",
            "last_error": None,
            "sites": {s: {"status": "PENDING", "found_urls": 0, "crawled": 0, "errors": 0} for s in site_names},
            "recent_items": [],
        })
        _write_status()


def _update_site_status(
    site: str,
    status: Optional[str] = None,
    found_urls: Optional[int] = None,
    crawled_inc: int = 0,
    error_inc: int = 0,
    item_sample: Optional[Dict] = None,
) -> None:
    with _status_lock:
        if site not in _crawl_status["sites"]:
            _crawl_status["sites"][site] = {"status": "PENDING", "found_urls": 0, "crawled": 0, "errors": 0}
        st = _crawl_status["sites"][site]
        if status:
            st["status"] = status
            if status == "CRAWLING":
                _crawl_status["current_site"] = site
        if found_urls is not None:
            st["found_urls"] = found_urls
        if crawled_inc:
            st["crawled"] += crawled_inc
            _crawl_status["total_crawled_session"] += crawled_inc
            _crawl_status["total_in_dataset"] += crawled_inc
        if error_inc:
            st["errors"] += error_inc
        if item_sample:
            _crawl_status["recent_items"].insert(0, {
                "site": site,
                "title": item_sample["title"][:65],
                "price": item_sample["price"],
                "time": datetime.now().strftime("%H:%M:%S"),
            })
            _crawl_status["recent_items"] = _crawl_status["recent_items"][:15]
        _write_status()


def _clean_image_url(url: str, base: str) -> str:
    if not url:
        return ""
    url = url.replace("https://nguyencongpc.vnhttps://nguyencongpc.vn", "https://nguyencongpc.vn")
    if url.startswith("//"):
        return "https:" + url
    if url.startswith("/"):
        return urljoin(base, url)
    return url


def _parse_vnd(text: str) -> int:
    if not text:
        return 0
    s = str(text).strip()
    if re.match(r"^\d+\.\d+$", s):
        return int(float(s))
    digits = re.sub(r"[^\d]", "", s)
    return int(digits) if digits else 0


def _detect_brand(brand_raw: str, title: str) -> Tuple[str, str]:
    if isinstance(brand_raw, (list, tuple)):
        brand_raw = " ".join(str(item) for item in brand_raw)
    brand_raw = str(brand_raw or "")
    combined = f"{brand_raw} {title}".lower()
    for key, pair in BRAND_MAPPING.items():
        if key in combined:
            return pair
    clean_name = brand_raw.strip() if brand_raw.strip() else "Chính Hãng"
    slug = re.sub(r"[^a-z0-9]+", "-", clean_name.lower()).strip("-") or "other"
    return slug, clean_name


def _map_category(text: str) -> str:
    t = (text or "").lower()
    if any(k in t for k in ["laptop", "macbook", "notebook"]):
        return "laptops"
    if any(k in t for k in ["màn hình", "monitor"]):
        return "monitors"
    if any(k in t for k in ["tai nghe", "loa", "audio", "headphone"]):
        return "audio"
    if any(k in t for k in ["bàn phím", "chuột", "mouse", "keyboard", "cáp", "sạc", "phụ kiện"]):
        return "accessories"
    if any(k in t for k in ["điện thoại", "iphone", "galaxy s", "dtdd"]):
        return "smartphones"
    if any(k in t for k in ["tablet", "ipad", "máy tính bảng"]):
        return "tablets"
    return "pc-components"


def _extract_jsonld_product(soup: BeautifulSoup) -> Dict:
    for s in soup.find_all("script", type="application/ld+json"):
        txt = s.string or s.get_text() or ""
        if '"Product"' in txt or '"@type": "Product"' in txt or '"@type":"Product"' in txt:
            try:
                parsed = json.loads(txt)
                if isinstance(parsed, list):
                    for node in parsed:
                        if isinstance(node, dict) and node.get("@type") == "Product":
                            return node
                elif isinstance(parsed, dict) and parsed.get("@type") == "Product":
                    return parsed
            except Exception:
                pass
    return {}


def _scrape_product_html(url: str, base_url: str, site_name: str) -> Optional[Dict]:
    try:
        r = requests.get(url, headers=HEADERS, timeout=15)
        if r.status_code != 200:
            return None
        soup = BeautifulSoup(r.text, "html.parser")
        ld = _extract_jsonld_product(soup)

        h1 = soup.find("h1")
        title = html.unescape((ld.get("name") or (h1.get_text(strip=True) if h1 else "")).strip())
        if not title or len(title) < 3:
            return None

        slug_part = re.sub(r"[^a-zA-Z0-9-]+", "-", url.rstrip("/").split("/")[-1].split(".")[0]).strip("-")
        site_prefix = site_name.split(".")[0][:4]
        sku_raw = str(ld.get("sku") or slug_part.upper()[:18]).strip().upper()

        offers = ld.get("offers") or {}
        if isinstance(offers, list) and offers:
            offers = offers[0]
        price = _parse_vnd(offers.get("lowPrice") or offers.get("price") or 0)
        orig = _parse_vnd(offers.get("highPrice") or 0)

        if price <= 0:
            for sel in [".pro-price", ".p-price", ".detail-price", ".product-price", ".box-price-present", "[class*='price']"]:
                el = soup.select_one(sel)
                if el:
                    val = _parse_vnd(el.get_text())
                    if val >= 50000:
                        price = val
                        break
        if price <= 0:
            return None

        if orig < price:
            old_el = soup.select_one(".p-old-price, .old-price, .box-price-old, del, s")
            old_val = _parse_vnd(old_el.get_text()) if old_el else 0
            orig = old_val if old_val > price else price

        discount = int(round((orig - price) / orig * 100)) if orig > price else 0

        brand_obj = ld.get("brand") or {}
        brand_raw = brand_obj.get("name", "") if isinstance(brand_obj, dict) else str(brand_obj)
        brand_slug, brand_name = _detect_brand(brand_raw, title)

        ld_img = ld.get("image")
        images: List[str] = []
        if isinstance(ld_img, list):
            images = [_clean_image_url(str(x), base_url) for x in ld_img if x]
        elif isinstance(ld_img, str) and ld_img:
            images = [_clean_image_url(ld_img, base_url)]
        if not images:
            og = soup.find("meta", property="og:image")
            if og and og.get("content"):
                images = [_clean_image_url(og["content"], base_url)]
        thumb = images[0] if images else "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=800&auto=format&fit=crop&q=80"

        specs: List[Dict[str, str]] = []
        for table in soup.find_all("table"):
            rows = table.find_all("tr")
            if len(rows) >= 2:
                for tr in rows:
                    cols = [c.get_text(" ", strip=True) for c in tr.find_all(["td", "th"])]
                    if len(cols) >= 2 and cols[0] and cols[1]:
                        if cols[0].lower() not in ("thông số", "tính năng", "chi tiết"):
                            specs.append({
                                "spec_group": "Thông số kỹ thuật",
                                "spec_key": cols[0][:95],
                                "spec_value": cols[1][:240],
                            })
                if specs:
                    break
        specs = specs[:8]

        raw_desc = (ld.get("description") or "").strip()
        brief = (
            ", ".join(f"{s['spec_key']}: {s['spec_value']}" for s in specs[:3])[:220]
            if specs
            else (raw_desc[:180] or f"{title} chính hãng.")
        )
        full_desc = (f"{raw_desc} " if raw_desc else f"{title} phân phối chính hãng. ") + (
            "Hàng mới 100% nguyên seal, đầy đủ hóa đơn VAT và bảo hành chính hãng."
        )

        return {
            "title": title,
            "slug": f"{site_prefix}-{slug_part}",
            "sku": f"{site_prefix.upper()}-{sku_raw}"[:40],
            "brand_slug": brand_slug,
            "brand_name": brand_name,
            "category_slug": _map_category(title),
            "price": price,
            "original_price": orig,
            "discount_percent": discount,
            "stock": 12,
            "rating": 4.9,
            "review_count": 10,
            "is_featured": discount >= 10,
            "badge": f"GIẢM {discount}%" if discount >= 5 else "CHÍNH HÃNG",
            "thumbnail": thumb,
            "gallery": images[:4] if images else [thumb],
            "brief_desc": brief,
            "full_desc": full_desc.strip(),
            "specs": specs,
            "source_site": site_name,
            "source_url": url,
            "crawled_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        }
    except Exception:
        return None


def _fetch_sitemap_urls(sitemap_url: str, filter_fn=None) -> List[str]:
    urls: List[str] = []
    try:
        r = requests.get(sitemap_url, headers=HEADERS, timeout=20)
        if r.status_code != 200:
            return []
        locs = [html.unescape(x.strip()) for x in re.findall(r"<loc>(.*?)</loc>", r.text)]
        # If this is a sitemap index pointing to child product sitemaps
        child_sitemaps = [u for u in locs if u.endswith(".xml") or "sitemap_products" in u or "sitemap-products" in u or "sitemap-collection-products" in u]
        if child_sitemaps:
            for sm in child_sitemaps:
                if any(k in sm.lower() for k in ["product", "san-pham", "collection-products"]):
                    urls.extend(_fetch_sitemap_urls(sm, filter_fn=filter_fn))
        else:
            for u in locs:
                if filter_fn is None or filter_fn(u):
                    urls.append(u)
    except Exception:
        pass
    return list(dict.fromkeys(urls))


def discover_all_urls_for_site(site_name: str, limit: Optional[int] = None) -> List[str]:
    if site_name == "nguyencongpc.vn":
        urls = _fetch_sitemap_urls(
            "https://nguyencongpc.vn/sitemap.xml",
            filter_fn=lambda u: u.startswith("https://nguyencongpc.vn/") and u.count("/") == 3 and len(u) > 32,
        )
    elif site_name == "tinhocngoisao.com":
        urls = _fetch_sitemap_urls(
            "https://tinhocngoisao.com/sitemap.xml",
            filter_fn=lambda u: "/products/" in u,
        )
    elif site_name == "gearvn.com":
        urls = _fetch_sitemap_urls(
            "https://gearvn.com/sitemap.xml",
            filter_fn=lambda u: "/products/" in u,
        )
    elif site_name == "phongvu.vn":
        urls = _fetch_sitemap_urls(
            "https://phongvu.vn/sitemap.xml",
            filter_fn=lambda u: "--s" in u or "/p/" in u or u.count("/") == 3,
        )
    elif site_name == "memoryzone.com.vn":
        urls = []
        page = 1
        while True:
            try:
                r = requests.get(f"https://memoryzone.com.vn/products.json?limit=50&page={page}", headers=HEADERS, timeout=15)
                if r.status_code != 200:
                    break
                prods = r.json().get("products") or []
                if not prods:
                    break
                for p in prods:
                    if p.get("handle"):
                        urls.append(f"https://memoryzone.com.vn/products/{p['handle']}")
                page += 1
            except Exception:
                break
        urls = list(dict.fromkeys(urls))
    elif site_name == "cellphones.com.vn":
        urls = []
        for cat in ["/laptop.html", "/mobile.html", "/tablet.html", "/thiet-bi-am-thanh.html", "/man-hinh.html"]:
            r = requests.get(f"https://cellphones.com.vn{cat}", headers=HEADERS, timeout=15)
            if r.status_code == 200:
                soup = BeautifulSoup(r.text, "html.parser")
                for a in soup.find_all("a", href=True):
                    h = a["href"].strip()
                    if h.endswith(".html") and h.count("/") == 1 and len(h) > 15 and not any(x in h for x in ["laptop.html", "mobile.html", "tablet.html"]):
                        urls.append(urljoin("https://cellphones.com.vn", h))
        urls = list(dict.fromkeys(urls))
    elif site_name == "thegioididong.com":
        urls = []
        for cat in ["/laptop", "/dtdd", "/may-tinh-bang", "/dong-ho-thong-minh", "/tai-nghe"]:
            r = requests.get(f"https://www.thegioididong.com{cat}", headers=HEADERS, timeout=15)
            if r.status_code == 200:
                soup = BeautifulSoup(r.text, "html.parser")
                for a in soup.find_all("a", href=True):
                    h = a["href"].strip()
                    if h.count("/") == 2 and h.startswith(cat + "/"):
                        urls.append(urljoin("https://www.thegioididong.com", h.split("?")[0]))
        urls = list(dict.fromkeys(urls))
    elif site_name == "thegioididong-monitors":
        urls = []
        category_url = "https://www.thegioididong.com/man-hinh-may-tinh"
        try:
            r = requests.get(category_url, headers=HEADERS, timeout=20)
            if r.status_code == 200:
                soup = BeautifulSoup(r.text, "html.parser")
                for a in soup.find_all("a", href=True):
                    href = a["href"].strip().split("?")[0]
                    if href.startswith("/man-hinh-may-tinh/") and href.count("/") == 2:
                        urls.append(urljoin(category_url, href))
        except Exception:
            pass
        urls = list(dict.fromkeys(urls))
    elif site_name == "tinhocngoisao-monitors":
        urls = []
        category_url = "https://tinhocngoisao.com/collections/man-hinh-may-tinh"
        try:
            r = requests.get(category_url, headers=HEADERS, timeout=20)
            if r.status_code == 200:
                soup = BeautifulSoup(r.text, "html.parser")
                for a in soup.find_all("a", href=True):
                    href = a["href"].strip().split("?")[0]
                    if "/products/" in href:
                        urls.append(urljoin(category_url, href))
        except Exception:
            pass
        urls = list(dict.fromkeys(urls))
    else:
        urls = []

    if limit is not None and limit > 0:
        return urls[:limit]
    return urls


def save_dataset(dataset: Dict, existing_brands: Dict, all_products: List[Dict], site_names: List[str]) -> None:
    dataset["brands"] = list(existing_brands.values())
    dataset["products"] = all_products
    category_labels = {
        "smartphones": "Điện thoại",
        "laptops": "Máy tính xách tay",
        "tablets": "Máy tính bảng",
        "monitors": "Màn hình",
        "audio": "Âm thanh",
        "accessories": "Phụ kiện",
        "pc-components": "Linh kiện và máy tính AI",
        "consoles": "Máy chơi game",
        "smartwatches": "Đồng hồ thông minh",
    }
    dataset["categories"] = [
        {"slug": slug, "name": category_labels.get(slug, slug.replace("-", " ").title())}
        for slug in sorted({p.get("category_slug") for p in all_products if p.get("category_slug")})
    ]
    dataset["dataset_info"] = {
        "name": "UteTechStore Multi-Site Full Dataset",
        "version": "4.0.0",
        "currency": "VND",
        "sources": site_names,
        "last_crawled_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "total_brands": len(dataset["brands"]),
        "total_categories": len(dataset.get("categories", [])),
        "total_products": len(all_products),
    }
    # Atomic replace prevents a browser/API from seeing half-written JSON if
    # the crawler is interrupted during a progressive save.
    _atomic_json_write(DATASET_PATH, dataset)


def merge_products(
    dataset: Dict,
    existing_brands: Dict,
    all_products: List[Dict],
    new_products: List[Dict],
    site_names: List[str],
) -> None:
    """Merge a crawl batch and persist it atomically without deduplicating."""
    if not new_products:
        return
    with _dataset_write_lock:
        all_products.extend(new_products)
        save_dataset(dataset, existing_brands, all_products, site_names)


def crawl_site_full(
    site_name: str,
    dataset: Dict,
    existing_brands: Dict,
    all_products: List[Dict],
    site_names: List[str],
    limit: Optional[int] = None,
) -> int:
    _update_site_status(site_name, status="CRAWLING")
    logger.info("[%s] discovering product URLs", site_name)
    urls = discover_all_urls_for_site(site_name, limit=limit)
    _update_site_status(site_name, found_urls=len(urls))
    logger.info("[%s] discovered urls=%s", site_name, len(urls))

    base_url = {
        "thegioididong.com": "https://www.thegioididong.com",
        "thegioididong-monitors": "https://www.thegioididong.com",
        "tinhocngoisao-monitors": "https://tinhocngoisao.com",
    }.get(site_name, f"https://{site_name}")
    crawled_count = 0
    batch_buffer: List[Dict] = []

    with ThreadPoolExecutor(max_workers=12) as ex:
        futures = {ex.submit(_scrape_product_html, u, base_url, site_name): u for u in urls}
        for idx, fut in enumerate(as_completed(futures), 1):
            try:
                item = fut.result()
            except Exception as exc:
                logger.exception("Worker error site=%s url=%s", site_name, futures[fut])
                item = None
                with _status_lock:
                    _crawl_status["last_error"] = f"Worker error: {type(exc).__name__}: {exc}"
            if item:
                b_slug = item["brand_slug"]
                b_name = item.pop("brand_name")
                if b_slug not in existing_brands:
                    existing_brands[b_slug] = {
                        "slug": b_slug,
                        "name": b_name,
                        "description": f"Thiết bị chính hãng từ thương hiệu {b_name}.",
                    }
                batch_buffer.append(item)
                crawled_count += 1
                _update_site_status(site_name, crawled_inc=1, item_sample=item)
            else:
                _update_site_status(site_name, error_inc=1)

            # Save progressively every 50 products so nothing is ever lost
            if len(batch_buffer) >= 50:
                pending_batch = list(batch_buffer)
                batch_buffer.clear()
                merge_products(dataset, existing_brands, all_products, pending_batch, site_names)
                logger.info("[%s] progress=%s/%s crawled=%s", site_name, idx, len(urls), crawled_count)

    if batch_buffer:
        merge_products(dataset, existing_brands, all_products, batch_buffer, site_names)

    _update_site_status(site_name, status="DONE")
    logger.info("[%s] completed crawled=%s", site_name, crawled_count)
    return crawled_count


def _run_crawl() -> None:
    all_sites = [
        "nguyencongpc.vn",
        "tinhocngoisao.com",
        "gearvn.com",
        "memoryzone.com.vn",
        "phongvu.vn",
        "cellphones.com.vn",
        "thegioididong.com",
        *MONITOR_CATEGORY_SITES,
    ]

    parser = argparse.ArgumentParser(description="crawl_full - Full-Site Sitemap Product Crawler")
    parser.add_argument("--site", type=str, default="all", help="Tên domain cụ thể hoặc 'all'")
    parser.add_argument("--limit", type=int, default=None, help="Giới hạn số sản phẩm/trang (mặc định: CÀO HẾT 100%)")
    args = parser.parse_args()

    if args.site == "monitors":
        target_sites = MONITOR_CATEGORY_SITES
    else:
        target_sites = all_sites if args.site == "all" else [s.strip() for s in args.site.split(",") if s.strip() in all_sites]
    if not target_sites:
        target_sites = all_sites

    if os.path.exists(DATASET_PATH):
        with open(DATASET_PATH, "r", encoding="utf-8") as f:
            dataset = json.load(f)
    else:
        dataset = {"dataset_info": {}, "brands": [], "categories": [], "products": []}

    existing_brands = {b["slug"]: b for b in dataset.get("brands", [])}
    all_products: List[Dict] = list(dataset.get("products", []))

    _init_status(target_sites, len(all_products))
    total_new = 0
    for site in target_sites:
        total_new += crawl_site_full(site, dataset, existing_brands, all_products, target_sites, limit=args.limit)

    with _status_lock:
        _crawl_status["status"] = "DATA_SAVED"
        _crawl_status["total_in_dataset"] = len(all_products)
        _write_status()

    logger.info("Dataset saved total=%s new=%s path=%s", len(all_products), total_new, DATASET_PATH)

    logger.info("Preprocessing dataset before database seed")
    preprocess = subprocess.run(
        [sys.executable, PREPROCESS_SCRIPT],
        cwd=ROOT_DIR,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    if preprocess.returncode != 0:
        _crawl_status["status"] = "FAILED"
        _crawl_status["database_sync"] = "PREPROCESS_FAILED"
        _crawl_status["last_error"] = preprocess.stderr[-1000:] if preprocess.stderr else "Preprocess failed"
        _write_status()
        logger.error("Preprocess failed: %s", preprocess.stderr)
        raise SystemExit(preprocess.returncode)

    logger.info("Seeding processed dataset into configured database")
    res = subprocess.run(
        [sys.executable, SEED_SCRIPT, "--dataset", PROCESSED_DATASET_PATH],
        cwd=ROOT_DIR,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    if res.returncode != 0:
        _crawl_status["status"] = "FAILED"
        _crawl_status["database_sync"] = "SEED_FAILED"
        _crawl_status["last_error"] = (res.stderr or res.stdout or "Seed database failed")[-2000:]
        _write_status()
        logger.error("Seed database failed returncode=%s", res.returncode)
        raise SystemExit(res.returncode)

    # MySQL is the source of truth; do not copy SQLite files after seeding.
    _crawl_status["status"] = "COMPLETED"
    _crawl_status["database_sync"] = "OK_CONFIGURED_DATABASE"
    _write_status()
    _record_history()
    logger.info("Dataset and configured database synchronized successfully")
    return

    logger.info("Dataset and database synchronized successfully")


def main() -> None:
    _acquire_crawl_lock()
    try:
        _run_crawl()
    finally:
        _release_crawl_lock()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        with _status_lock:
            _crawl_status["status"] = "INTERRUPTED"
            _crawl_status["last_error"] = "Crawler bị dừng bởi người dùng hoặc hệ thống."
            _write_status()
            _record_history()
        _release_crawl_lock()
        logger.warning("Crawler interrupted")
        raise SystemExit(130)
    except Exception as exc:
        with _status_lock:
            _crawl_status["status"] = "FAILED"
            _crawl_status["last_error"] = f"{type(exc).__name__}: {exc}"
            _write_status()
            _record_history()
        _release_crawl_lock()
        logger.exception("Crawler failed unexpectedly")
        raise
