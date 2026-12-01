"""
UteTechStore - Unified Full-Site Multi-Store Crawler (Single File)
Supports 7 Vietnamese Electronics & PC Stores:
  1. nguyencongpc.vn
  2. memoryzone.com.vn
  3. tinhocngoisao.com
  4. gearvn.com
  5. phongvu.vn
  6. cellphones.com.vn
  7. thegioididong.com

All crawled products are appended into data/products_dataset.json (with source_site & source_url).
Real-time progress is written to data/crawl_status.json for live terminal & /admin UI monitoring.
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta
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
SEED_SCRIPT = os.path.join(ROOT_DIR, "scripts", "seed_products.py")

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

_status_lock = threading.Lock()
_crawl_status: Dict = {}


def _write_status() -> None:
    os.makedirs(os.path.dirname(STATUS_PATH), exist_ok=True)
    _crawl_status["updated_at"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    with open(STATUS_PATH, "w", encoding="utf-8") as f:
        json.dump(_crawl_status, f, ensure_ascii=False, indent=2)


def _init_status(site_names: List[str], total_existing: int) -> None:
    with _status_lock:
        _crawl_status.clear()
        _crawl_status.update({
            "status": "RUNNING",
            "started_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "updated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "current_site": "",
            "total_crawled_session": 0,
            "total_in_dataset": total_existing,
            "sites": {
                s: {"status": "PENDING", "found_urls": 0, "crawled": 0, "errors": 0}
                for s in site_names
            },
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


def _scrape_generic_product_html(url: str, base_url: str, site_name: str, default_cat: str) -> Optional[Dict]:
    try:
        r = requests.get(url, headers=HEADERS, timeout=15)
        if r.status_code != 200:
            return None
        soup = BeautifulSoup(r.text, "html.parser")
        ld = _extract_jsonld_product(soup)

        h1 = soup.find("h1")
        title = (ld.get("name") or (h1.get_text(strip=True) if h1 else "")).strip()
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
            "category_slug": _map_category(f"{default_cat} {title}"),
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


def _discover_urls_paginated(
    base_url: str,
    cat_paths: List[Tuple[str, str]],
    link_predicate,
    max_pages: Optional[int],
) -> List[Tuple[str, str]]:
    seen = set()
    results: List[Tuple[str, str]] = []
    for cat_path, cat_slug in cat_paths:
        page = 1
        while True:
            if max_pages is not None and page > max_pages:
                break
            sep = "&" if "?" in cat_path else "?"
            page_url = f"{urljoin(base_url, cat_path)}{sep}page={page}"
            try:
                r = requests.get(page_url, headers=HEADERS, timeout=15)
                if r.status_code != 200:
                    break
                soup = BeautifulSoup(r.text, "html.parser")
                new_count = 0
                for a in soup.find_all("a", href=True):
                    href = a["href"].strip()
                    if link_predicate(href):
                        full = urljoin(base_url, href).split("?")[0]
                        if full not in seen:
                            seen.add(full)
                            results.append((full, cat_slug))
                            new_count += 1
                if new_count == 0:
                    break
                page += 1
            except Exception:
                break
    return results


def crawl_memoryzone(max_pages: Optional[int]) -> List[Dict]:
    site = "memoryzone.com.vn"
    _update_site_status(site, status="CRAWLING")
    items: List[Dict] = []
    page = 1
    while True:
        if max_pages is not None and page > max_pages:
            break
        url = f"https://memoryzone.com.vn/products.json?limit=50&page={page}"
        try:
            r = requests.get(url, headers=HEADERS, timeout=15)
            if r.status_code != 200:
                break
            prods = r.json().get("products") or []
            if not prods:
                break
            _update_site_status(site, found_urls=len(items) + len(prods))
            for p in prods:
                v0 = (p.get("variants") or [{}])[0]
                price = _parse_vnd(v0.get("price") or 0)
                if price <= 0:
                    continue
                orig = max(price, _parse_vnd(v0.get("compare_at_price") or 0))
                disc = int(round((orig - price) / orig * 100)) if orig > price else 0
                title = (p.get("title") or "").strip()
                handle = (p.get("handle") or "").strip()
                if not title or not handle:
                    continue
                b_slug, b_name = _detect_brand(p.get("vendor") or "", title)
                imgs = [_clean_image_url(im.get("src", ""), "https://memoryzone.com.vn") for im in (p.get("images") or []) if im.get("src")]
                thumb = imgs[0] if imgs else "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=800&auto=format&fit=crop&q=80"
                body = BeautifulSoup(p.get("body_html") or "", "html.parser").get_text(" ", strip=True)
                sku_raw = (v0.get("sku") or handle.upper()[:20]).strip().upper()
                item = {
                    "title": title,
                    "slug": f"mz-{handle}",
                    "sku": f"MZ-{sku_raw}"[:40],
                    "brand_slug": b_slug,
                    "brand_name": b_name,
                    "category_slug": _map_category(f"{p.get('product_type', '')} {title}"),
                    "price": price,
                    "original_price": orig,
                    "discount_percent": disc,
                    "stock": 15,
                    "rating": 4.9,
                    "review_count": 10,
                    "is_featured": disc >= 10,
                    "badge": f"GIẢM {disc}%" if disc >= 5 else "CHÍNH HÃNG",
                    "thumbnail": thumb,
                    "gallery": imgs[:4] if imgs else [thumb],
                    "brief_desc": body[:180] if body else f"{title} chính hãng.",
                    "full_desc": (body[:500] + " Hàng mới 100% nguyên seal, đầy đủ VAT.").strip(),
                    "specs": [{"spec_group": "Thông tin", "spec_key": "Thương hiệu", "spec_value": b_name}],
                    "source_site": site,
                    "source_url": f"https://memoryzone.com.vn/products/{handle}",
                    "crawled_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                }
                items.append(item)
                _update_site_status(site, crawled_inc=1, item_sample=item)
            page += 1
            time.sleep(0.2)
        except Exception:
            _update_site_status(site, error_inc=1)
            break
    _update_site_status(site, status="DONE")
    return items


def crawl_html_site(
    site_name: str,
    base_url: str,
    cat_paths: List[Tuple[str, str]],
    link_predicate,
    max_pages: Optional[int],
    pinned: Optional[List[Tuple[str, str]]] = None,
) -> List[Dict]:
    _update_site_status(site_name, status="CRAWLING")
    targets = list(pinned or [])
    discovered = _discover_urls_paginated(base_url, cat_paths, link_predicate, max_pages=max_pages)
    seen = set()
    unique_targets: List[Tuple[str, str]] = []
    for u, c in targets + discovered:
        if u not in seen:
            seen.add(u)
            unique_targets.append((u, c))

    _update_site_status(site_name, found_urls=len(unique_targets))
    print(f"  [{site_name}] Tìm thấy {len(unique_targets)} sản phẩm. Đang cào chi tiết...")

    results: List[Dict] = []
    with ThreadPoolExecutor(max_workers=8) as ex:
        futures = {ex.submit(_scrape_generic_product_html, u, base_url, site_name, c): (u, c) for u, c in unique_targets}
        for fut in as_completed(futures):
            item = fut.result()
            if item:
                results.append(item)
                _update_site_status(site_name, crawled_inc=1, item_sample=item)
            else:
                _update_site_status(site_name, error_inc=1)
    _update_site_status(site_name, status="DONE")
    print(f"  [{site_name}] Hoàn tất: +{len(results)} sản phẩm.")
    return results


def run_crawl_cycle(max_pages: Optional[int] = None) -> int:
    site_names = [
        "nguyencongpc.vn",
        "memoryzone.com.vn",
        "tinhocngoisao.com",
        "gearvn.com",
        "phongvu.vn",
        "cellphones.com.vn",
        "thegioididong.com",
    ]

    if os.path.exists(DATASET_PATH):
        with open(DATASET_PATH, "r", encoding="utf-8") as f:
            dataset = json.load(f)
    else:
        dataset = {"dataset_info": {}, "brands": [], "categories": [], "products": []}

    existing_brands = {b["slug"]: b for b in dataset.get("brands", [])}
    all_products: List[Dict] = list(dataset.get("products", []))

    _init_status(site_names, len(all_products))
    print(f"\n[{datetime.now().strftime('%H:%M:%S')}] 🚀 Bắt đầu cào FULL DATA 7 trang web vào data/products_dataset.json ...")

    newly_crawled: List[Dict] = []

    # 1. NguyenCongPC
    newly_crawled.extend(crawl_html_site(
        "nguyencongpc.vn",
        "https://nguyencongpc.vn",
        [
            ("/laptop", "laptops"),
            ("/cpu-bo-vi-xu-ly", "pc-components"),
            ("/vga-card-man-hinh", "pc-components"),
            ("/mainboard-bo-mach-chu", "pc-components"),
            ("/ram", "pc-components"),
            ("/man-hinh-may-tinh", "monitors"),
            ("/ban-phim-co", "accessories"),
        ],
        lambda h: h.startswith("/") and h.count("/") == 1 and len(h) > 10 and not any(x in h for x in ["tin-tuc", "buildpc", "lien-he", "gioi-thieu"]),
        max_pages,
        pinned=[("https://nguyencongpc.vn/laptop-asus-tuf-gaming-a15-fa506ncg-hn390w", "laptops")],
    ))

    # 2. MemoryZone
    newly_crawled.extend(crawl_memoryzone(max_pages))

    # 3. TinHocNgoiSao
    newly_crawled.extend(crawl_html_site(
        "tinhocngoisao.com",
        "https://tinhocngoisao.com",
        [
            ("/collections/cpu-bo-vi-xu-ly", "pc-components"),
            ("/collections/vga-card-man-hinh", "pc-components"),
            ("/collections/ram-bo-nho-trong", "pc-components"),
            ("/collections/o-cung-ssd", "pc-components"),
            ("/collections/man-hinh-may-tinh", "monitors"),
            ("/collections/laptop", "laptops"),
        ],
        lambda h: "/products/" in h,
        max_pages,
    ))

    # 4. GearVN
    newly_crawled.extend(crawl_html_site(
        "gearvn.com",
        "https://gearvn.com",
        [
            ("/collections/laptop-gaming", "laptops"),
            ("/collections/vga-card-man-hinh", "pc-components"),
            ("/collections/cpu-bo-vi-xu-ly", "pc-components"),
            ("/collections/man-hinh", "monitors"),
            ("/collections/ban-phim-may-tinh", "accessories"),
        ],
        lambda h: "/products/" in h,
        max_pages,
    ))

    # 5. PhongVu
    newly_crawled.extend(crawl_html_site(
        "phongvu.vn",
        "https://phongvu.vn",
        [
            ("/c/laptop", "laptops"),
            ("/c/man-hinh-may-tinh", "monitors"),
            ("/c/linh-kien-may-tinh", "pc-components"),
        ],
        lambda h: "--s" in h,
        max_pages,
    ))

    # 6. CellphoneS
    newly_crawled.extend(crawl_html_site(
        "cellphones.com.vn",
        "https://cellphones.com.vn",
        [
            ("/laptop.html", "laptops"),
            ("/mobile.html", "smartphones"),
            ("/tablet.html", "tablets"),
            ("/thiet-bi-am-thanh.html", "audio"),
        ],
        lambda h: h.endswith(".html") and h.count("/") == 1 and len(h) > 15 and not any(x in h for x in ["laptop.html", "mobile.html", "tablet.html", "sforum"]),
        max_pages,
    ))

    # 7. TheGioiDiDong
    newly_crawled.extend(crawl_html_site(
        "thegioididong.com",
        "https://www.thegioididong.com",
        [
            ("/laptop", "laptops"),
            ("/dtdd", "smartphones"),
            ("/may-tinh-bang", "tablets"),
            ("/dong-ho-thong-minh", "smartwatches"),
        ],
        lambda h: h.count("/") == 2 and any(h.startswith(p) for p in ["/laptop/", "/dtdd/", "/may-tinh-bang/", "/dong-ho-thong-minh/"]),
        max_pages,
    ))

    # Append thẳng vào products_dataset.json theo yêu cầu (chưa xóa trùng, để lọc sau)
    for item in newly_crawled:
        b_slug = item["brand_slug"]
        b_name = item.pop("brand_name")
        if b_slug not in existing_brands:
            existing_brands[b_slug] = {
                "slug": b_slug,
                "name": b_name,
                "description": f"Thiết bị chính hãng từ thương hiệu {b_name}.",
            }
        all_products.append(item)

    dataset["brands"] = list(existing_brands.values())
    dataset["products"] = all_products
    dataset["dataset_info"] = {
        "name": "UteTechStore Multi-Site Full Dataset",
        "version": "3.0.0",
        "currency": "VND",
        "sources": site_names,
        "last_crawled_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "total_brands": len(dataset["brands"]),
        "total_categories": len(dataset.get("categories", [])),
        "total_products": len(all_products),
    }

    with open(DATASET_PATH, "w", encoding="utf-8") as f:
        json.dump(dataset, f, ensure_ascii=False, indent=2)

    with _status_lock:
        _crawl_status["status"] = "COMPLETED"
        _crawl_status["total_in_dataset"] = len(all_products)
        _write_status()

    print(f"\n💾 Đã ghi tổng cộng {len(all_products)} sản phẩm vào {DATASET_PATH}")

    res = subprocess.run([sys.executable, SEED_SCRIPT], cwd=ROOT_DIR)
    if res.returncode == 0:
        src_db = os.path.join(ROOT_DIR, "titan_silicon.db")
        dst_db = os.path.join(ROOT_DIR, "apps", "api", "titan_silicon.db")
        if os.path.exists(src_db):
            shutil.copy2(src_db, dst_db)
        print("✅ Đã đồng bộ dữ liệu lên Website Database!")
    return len(newly_crawled)


def main():
    parser = argparse.ArgumentParser(description="Single-File Multi-Site Full Crawler (7 Vietnamese Tech Stores)")
    parser.add_argument("--max-pages", type=int, default=None, help="Giới hạn trang/danh mục (mặc định: cào FULL)")
    parser.add_argument("--loop-24h", action="store_true", help="Chạy liên tục trong 24 giờ")
    parser.add_argument("--interval-hours", type=float, default=4.0, help="Chu kỳ lặp lại (giờ)")
    args = parser.parse_args()

    if not args.loop_24h:
        run_crawl_cycle(max_pages=args.max_pages)
        return

    end_time = datetime.now() + timedelta(hours=24)
    print(f"🔄 Bắt đầu chế độ cào FULL liên tục 24h (kết thúc lúc {end_time.strftime('%Y-%m-%d %H:%M:%S')})...")
    while datetime.now() < end_time:
        try:
            run_crawl_cycle(max_pages=args.max_pages)
        except Exception as e:
            print(f"[ERROR] Lỗi chu kỳ cào: {e}")
        remaining = (end_time - datetime.now()).total_seconds()
        if remaining <= 0:
            break
        sleep_sec = min(args.interval_hours * 3600, remaining)
        print(f"⏳ Chờ {sleep_sec/60:.0f} phút cho chu kỳ tiếp theo...")
        time.sleep(sleep_sec)


if __name__ == "__main__":
    main()
