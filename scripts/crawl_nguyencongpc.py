import argparse
import json
import os
import re
import shutil
import subprocess
import sys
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
SEED_SCRIPT = os.path.join(ROOT_DIR, "scripts", "seed_products.py")

NCPC_BASE_URL = "https://nguyencongpc.vn"
MEMORYZONE_BASE_URL = "https://memoryzone.com.vn"

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "vi-VN,vi;q=0.9,en;q=0.8",
}

NCPC_CATEGORIES: List[Tuple[str, str]] = [
    ("/laptop", "laptops"),
    ("/cpu-bo-vi-xu-ly", "pc-components"),
    ("/vga-card-man-hinh", "pc-components"),
    ("/mainboard-bo-mach-chu", "pc-components"),
    ("/ram", "pc-components"),
    ("/o-cung-ssd-hdd", "pc-components"),
    ("/nguon-may-tinh", "pc-components"),
    ("/vo-case", "pc-components"),
    ("/man-hinh-may-tinh", "monitors"),
    ("/ban-phim-co", "accessories"),
    ("/chuot-gaming", "accessories"),
    ("/tai-nghe-gaming", "audio"),
]

PINNED_URLS: List[Tuple[str, str]] = [
    ("https://nguyencongpc.vn/laptop-asus-tuf-gaming-a15-fa506ncg-hn390w", "laptops"),
]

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
}


def _clean_image_url(url: str, base: str = NCPC_BASE_URL) -> str:
    if not url:
        return ""
    url = url.replace("https://nguyencongpc.vnhttps://nguyencongpc.vn", "https://nguyencongpc.vn")
    url = url.replace("http://nguyencongpc.vnhttp://nguyencongpc.vn", "https://nguyencongpc.vn")
    if url.startswith("//"):
        return "https:" + url
    if url.startswith("/"):
        return urljoin(base, url)
    return url


def _parse_vnd(text: str) -> int:
    if not text:
        return 0
    # Handle float strings like "26590000.0" from JSON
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


def _map_category_from_text(text: str) -> str:
    t = (text or "").lower()
    if any(k in t for k in ["laptop", "macbook", "notebook"]):
        return "laptops"
    if any(k in t for k in ["màn hình", "monitor"]):
        return "monitors"
    if any(k in t for k in ["tai nghe", "loa", "audio", "headphone", "speaker"]):
        return "audio"
    if any(k in t for k in ["bàn phím", "chuột", "mouse", "keyboard", "cáp", "sạc", "balo", "túi", "phụ kiện"]):
        return "accessories"
    if any(k in t for k in ["điện thoại", "iphone", "galaxy s"]):
        return "smartphones"
    if any(k in t for k in ["tablet", "ipad"]):
        return "tablets"
    return "pc-components"


def fetch_ncpc_category_all_pages(cat_path: str, max_pages: Optional[int] = None) -> List[str]:
    seen = set()
    all_urls: List[str] = []
    page = 1
    while True:
        if max_pages is not None and page > max_pages:
            break
        page_url = f"{urljoin(NCPC_BASE_URL, cat_path)}?page={page}"
        try:
            r = requests.get(page_url, headers=HEADERS, timeout=15)
            if r.status_code != 200:
                break
            soup = BeautifulSoup(r.text, "html.parser")
            items = soup.select(".product-item a, .p-item a.p-name, .p-item a.p-img")
            new_on_page = 0
            for a in items:
                href = a.get("href", "").strip()
                if not href or href.startswith("#") or href.startswith("javascript"):
                    continue
                full_url = urljoin(NCPC_BASE_URL, href).split("?")[0]
                if full_url not in seen and full_url.count("/") <= 3:
                    seen.add(full_url)
                    all_urls.append(full_url)
                    new_on_page += 1
            if new_on_page == 0:
                break
            page += 1
        except Exception as e:
            print(f"  [WARN] Lỗi đọc trang {page_url}: {e}")
            break
    return all_urls


def scrape_ncpc_product(url: str, category_slug: str) -> Optional[Dict]:
    try:
        r = requests.get(url, headers=HEADERS, timeout=15)
        if r.status_code != 200:
            return None
        soup = BeautifulSoup(r.text, "html.parser")

        ld_data: Dict = {}
        for s in soup.find_all("script", type="application/ld+json"):
            txt = s.string or s.get_text() or ""
            if '"Product"' in txt or '"@type": "Product"' in txt:
                try:
                    parsed = json.loads(txt)
                    if isinstance(parsed, dict) and parsed.get("@type") == "Product":
                        ld_data = parsed
                        break
                except Exception:
                    pass

        h1 = soup.find("h1")
        title = (ld_data.get("name") or (h1.get_text(strip=True) if h1 else "")).strip()
        if not title:
            return None

        slug = url.rstrip("/").split("/")[-1]
        sku = str(ld_data.get("sku") or slug.upper()[:24]).strip().upper()

        offers = ld_data.get("offers") or {}
        if isinstance(offers, list) and offers:
            offers = offers[0]
        price = _parse_vnd(offers.get("lowPrice") or offers.get("price") or 0)
        original_price = _parse_vnd(offers.get("highPrice") or 0)

        if price <= 0:
            for sel in [".pro-price", ".p-price", ".detail-price", "[class*='price']"]:
                el = soup.select_one(sel)
                if el:
                    val = _parse_vnd(el.get_text())
                    if val >= 50000:
                        price = val
                        break
        if price <= 0:
            return None

        if original_price < price:
            old_el = soup.select_one(".p-old-price, .old-price, del, s")
            old_val = _parse_vnd(old_el.get_text()) if old_el else 0
            original_price = old_val if old_val > price else price

        discount_percent = (
            int(round((original_price - price) / original_price * 100))
            if original_price > price
            else 0
        )

        brand_obj = ld_data.get("brand") or {}
        brand_raw = brand_obj.get("name", "") if isinstance(brand_obj, dict) else str(brand_obj)
        brand_slug, brand_name = _detect_brand(brand_raw, title)

        ld_image = ld_data.get("image")
        images: List[str] = []
        if isinstance(ld_image, list):
            images = [_clean_image_url(x) for x in ld_image if x]
        elif isinstance(ld_image, str) and ld_image:
            images = [_clean_image_url(ld_image)]
        if not images:
            img_el = soup.select_one(".product-image img, .p-img img, img")
            if img_el and img_el.get("src"):
                images = [_clean_image_url(img_el["src"])]

        thumbnail = images[0] if images else "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=800&auto=format&fit=crop&q=80"

        specs: List[Dict[str, str]] = []
        for table in soup.find_all("table"):
            rows = table.find_all("tr")
            if len(rows) >= 3:
                for tr in rows:
                    cols = [c.get_text(" ", strip=True) for c in tr.find_all(["td", "th"])]
                    if len(cols) >= 2:
                        k, v = cols[0].strip(), cols[1].strip()
                        if k and v and k.lower() not in ("thông số", "tính năng", "chi tiết"):
                            specs.append({
                                "spec_group": "Thông số kỹ thuật",
                                "spec_key": k[:95],
                                "spec_value": v[:240],
                            })
                if specs:
                    break
        specs = specs[:8]

        raw_desc = (ld_data.get("description") or "").strip()
        if specs:
            brief_desc = ", ".join(f"{s['spec_key']}: {s['spec_value']}" for s in specs[:3])[:220]
        else:
            brief_desc = raw_desc[:180] if raw_desc else f"{title} chính hãng bảo hành đầy đủ."

        full_desc = (
            f"{raw_desc} " if raw_desc else f"{title} là sản phẩm phần cứng chính hãng từ nguồn NguyenCongPC. "
        ) + "Sản phẩm mới 100% nguyên hộp, đầy đủ hóa đơn VAT và bảo hành chính hãng."

        return {
            "title": title,
            "slug": f"ncpc-{slug}",
            "sku": f"NC-{sku}"[:40],
            "brand_slug": brand_slug,
            "brand_name": brand_name,
            "category_slug": category_slug,
            "price": price,
            "original_price": original_price,
            "discount_percent": discount_percent,
            "stock": 12,
            "rating": 4.9,
            "review_count": 15,
            "is_featured": discount_percent >= 10,
            "badge": f"GIẢM {discount_percent}%" if discount_percent >= 5 else "CHÍNH HÃNG",
            "thumbnail": thumbnail,
            "gallery": images[:4] if images else [thumbnail],
            "brief_desc": brief_desc,
            "full_desc": full_desc.strip(),
            "specs": specs,
            "source_site": "nguyencongpc.vn",
            "source_url": url,
            "crawled_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        }
    except Exception:
        return None


def crawl_memoryzone_all_pages(max_pages: Optional[int] = None) -> List[Dict]:
    items: List[Dict] = []
    page = 1
    while True:
        if max_pages is not None and page > max_pages:
            break
        url = f"{MEMORYZONE_BASE_URL}/products.json?limit=50&page={page}"
        try:
            r = requests.get(url, headers=HEADERS, timeout=15)
            if r.status_code != 200:
                break
            data = r.json()
            prods = data.get("products") or []
            if not prods:
                break
            for p in prods:
                variants = p.get("variants") or []
                v0 = variants[0] if variants else {}
                price = _parse_vnd(v0.get("price") or 0)
                if price <= 0:
                    continue
                orig = _parse_vnd(v0.get("compare_at_price") or 0)
                if orig < price:
                    orig = price
                discount = int(round((orig - price) / orig * 100)) if orig > price else 0

                title = (p.get("title") or "").strip()
                handle = (p.get("handle") or "").strip()
                if not title or not handle:
                    continue

                vendor = (p.get("vendor") or "").strip()
                brand_slug, brand_name = _detect_brand(vendor, title)
                cat_slug = _map_category_from_text(f"{p.get('product_type', '')} {title}")

                imgs = [_clean_image_url(im.get("src", ""), MEMORYZONE_BASE_URL) for im in (p.get("images") or []) if im.get("src")]
                thumbnail = imgs[0] if imgs else "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=800&auto=format&fit=crop&q=80"

                body_text = BeautifulSoup(p.get("body_html") or "", "html.parser").get_text(" ", strip=True)
                brief_desc = body_text[:180] if body_text else f"{title} chính hãng."
                full_desc = (body_text[:600] + " ") if body_text else f"{title} phân phối chính hãng. "
                full_desc += "Hàng mới 100% nguyên seal, đầy đủ hóa đơn VAT và bảo hành chính hãng."

                sku_raw = (v0.get("sku") or handle.upper()[:20]).strip().upper()
                items.append({
                    "title": title,
                    "slug": f"mz-{handle}",
                    "sku": f"MZ-{sku_raw}"[:40],
                    "brand_slug": brand_slug,
                    "brand_name": brand_name,
                    "category_slug": cat_slug,
                    "price": price,
                    "original_price": orig,
                    "discount_percent": discount,
                    "stock": 15,
                    "rating": 4.9,
                    "review_count": 10,
                    "is_featured": discount >= 10,
                    "badge": f"GIẢM {discount}%" if discount >= 5 else "CHÍNH HÃNG",
                    "thumbnail": thumbnail,
                    "gallery": imgs[:4] if imgs else [thumbnail],
                    "brief_desc": brief_desc,
                    "full_desc": full_desc.strip(),
                    "specs": [
                        {"spec_group": "Thông tin chung", "spec_key": "Thương hiệu", "spec_value": brand_name},
                        {"spec_group": "Thông tin chung", "spec_key": "Phân loại", "spec_value": p.get("product_type") or cat_slug},
                    ],
                    "source_site": "memoryzone.com.vn",
                    "source_url": f"{MEMORYZONE_BASE_URL}/products/{handle}",
                    "crawled_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                })
            print(f"  [MemoryZone] Trang {page}: +{len(prods)} sản phẩm")
            page += 1
            time.sleep(0.25)
        except Exception as e:
            print(f"  [WARN] Lỗi MemoryZone trang {page}: {e}")
            break
    return items


def run_crawl_cycle(max_pages: Optional[int] = None) -> int:
    mode_label = f"tối đa {max_pages} trang/danh mục" if max_pages else "FULL SITE (tất cả thư mục & phân trang)"
    print(f"\n[{datetime.now().strftime('%H:%M:%S')}] 🚀 Bắt đầu cào dữ liệu [{mode_label}] ...")

    if os.path.exists(DATASET_PATH):
        with open(DATASET_PATH, "r", encoding="utf-8") as f:
            dataset = json.load(f)
    else:
        dataset = {"dataset_info": {}, "brands": [], "categories": [], "products": []}

    existing_brands = {b["slug"]: b for b in dataset.get("brands", [])}
    existing_products_by_slug = {p["slug"]: p for p in dataset.get("products", [])}
    existing_skus = {p["sku"]: p["slug"] for p in dataset.get("products", [])}

    # 1. Thu thập toàn bộ URL qua tất cả danh mục & các trang của NguyenCongPC
    ncpc_targets: List[Tuple[str, str]] = list(PINNED_URLS)
    for cat_path, cat_slug in NCPC_CATEGORIES:
        cat_urls = fetch_ncpc_category_all_pages(cat_path, max_pages=max_pages)
        print(f"  [NguyenCongPC] {cat_path}: tìm thấy {len(cat_urls)} sản phẩm")
        for u in cat_urls:
            ncpc_targets.append((u, cat_slug))

    unique_ncpc: List[Tuple[str, str]] = []
    seen_urls = set()
    for u, c in ncpc_targets:
        if u not in seen_urls:
            seen_urls.add(u)
            unique_ncpc.append((u, c))

    print(f"📡 Đang tải chi tiết {len(unique_ncpc)} sản phẩm từ NguyenCongPC (đa luồng)...")
    crawled_items: List[Dict] = []
    with ThreadPoolExecutor(max_workers=8) as executor:
        futures = {executor.submit(scrape_ncpc_product, u, c): (u, c) for u, c in unique_ncpc}
        done_count = 0
        for future in as_completed(futures):
            done_count += 1
            res = future.result()
            if res:
                crawled_items.append(res)
            if done_count % 25 == 0 or done_count == len(unique_ncpc):
                print(f"  -> Tiến độ NguyenCongPC: {done_count}/{len(unique_ncpc)} ({len(crawled_items)} hợp lệ)")

    # 2. Cào toàn bộ MemoryZone (Haravan JSON API nhiều trang)
    print("📡 Đang cào dữ liệu từ MemoryZone (tất cả trang)...")
    mz_items = crawl_memoryzone_all_pages(max_pages=max_pages)
    crawled_items.extend(mz_items)

    # 3. Hợp nhất vào Dataset
    for idx, item in enumerate(crawled_items, 1):
        b_slug = item["brand_slug"]
        b_name = item.pop("brand_name")
        if b_slug not in existing_brands:
            existing_brands[b_slug] = {
                "slug": b_slug,
                "name": b_name,
                "description": f"Thiết bị chính hãng từ thương hiệu {b_name}.",
            }
        if item["sku"] in existing_skus and existing_skus[item["sku"]] != item["slug"]:
            item["sku"] = f"{item['sku']}-{idx}"
        existing_products_by_slug[item["slug"]] = item
        existing_skus[item["sku"]] = item["slug"]

    dataset["brands"] = list(existing_brands.values())
    dataset["products"] = list(existing_products_by_slug.values())
    dataset["dataset_info"] = {
        "name": "UteTechStore Multi-Site Electronics Catalog Dataset",
        "version": "2.0.0",
        "currency": "VND",
        "sources": ["nguyencongpc.vn", "memoryzone.com.vn"],
        "last_crawled_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "total_brands": len(dataset["brands"]),
        "total_categories": len(dataset.get("categories", [])),
        "total_products": len(dataset["products"]),
    }

    with open(DATASET_PATH, "w", encoding="utf-8") as f:
        json.dump(dataset, f, ensure_ascii=False, indent=2)

    print(f"💾 Đã lưu tổng cộng {len(dataset['products'])} sản phẩm vào {DATASET_PATH}")

    res = subprocess.run([sys.executable, SEED_SCRIPT], cwd=ROOT_DIR)
    if res.returncode == 0:
        src_db = os.path.join(ROOT_DIR, "titan_silicon.db")
        dst_db = os.path.join(ROOT_DIR, "apps", "api", "titan_silicon.db")
        if os.path.exists(src_db):
            shutil.copy2(src_db, dst_db)
        print("✅ Đã đồng bộ toàn bộ dữ liệu mới vào Website Database!")
    return len(crawled_items)


def main():
    parser = argparse.ArgumentParser(description="Full-Site Multi-Page Crawler (NguyenCongPC + MemoryZone)")
    parser.add_argument("--max-pages", type=int, default=None, help="Giới hạn số trang mỗi danh mục (bỏ trống = cào FULL tất cả trang)")
    parser.add_argument("--loop-24h", action="store_true", help="Chạy liên tục trong 24 giờ")
    parser.add_argument("--interval-hours", type=float, default=4.0, help="Chu kỳ lặp lại (giờ)")
    args = parser.parse_args()

    if not args.loop_24h:
        run_crawl_cycle(max_pages=args.max_pages)
        return

    end_time = datetime.now() + timedelta(hours=24)
    print(f"🔄 Bắt đầu chế độ cào FULL SITE liên tục 24h (kết thúc lúc {end_time.strftime('%Y-%m-%d %H:%M:%S')})...")
    while datetime.now() < end_time:
        try:
            run_crawl_cycle(max_pages=args.max_pages)
        except Exception as e:
            print(f"[ERROR] Chu kỳ cào gặp lỗi: {e}")

        remaining = (end_time - datetime.now()).total_seconds()
        if remaining <= 0:
            break
        sleep_sec = min(args.interval_hours * 3600, remaining)
        print(f"⏳ Chờ {sleep_sec/60:.0f} phút cho chu kỳ cập nhật tiếp theo...")
        time.sleep(sleep_sec)

    print("🏁 Hoàn tất chu kỳ cào dữ liệu 24 giờ!")


if __name__ == "__main__":
    main()
