import argparse
import json
import os
import re
import sys
import time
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

BASE_URL = "https://nguyencongpc.vn"
HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "vi-VN,vi;q=0.9,en;q=0.8",
}

CATEGORY_SOURCES: List[Tuple[str, str]] = [
    ("/laptop", "laptops"),
    ("/cpu-bo-vi-xu-ly", "pc-components"),
    ("/vga-card-man-hinh", "pc-components"),
    ("/ram", "pc-components"),
    ("/man-hinh-may-tinh", "monitors"),
    ("/ban-phim-co", "accessories"),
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
    "lg": ("lg", "LG Electronics"),
    "logitech": ("logitech-keychron", "Logitech & Keychron"),
    "keychron": ("logitech-keychron", "Logitech & Keychron"),
    "acer": ("acer", "Acer"),
    "hp": ("hp", "HP"),
}


def _clean_image_url(url: str) -> str:
    if not url:
        return ""
    # Fix duplicated domain if present in JSON-LD
    url = url.replace("https://nguyencongpc.vnhttps://nguyencongpc.vn", "https://nguyencongpc.vn")
    url = url.replace("http://nguyencongpc.vnhttp://nguyencongpc.vn", "https://nguyencongpc.vn")
    if url.startswith("/"):
        return urljoin(BASE_URL, url)
    return url


def _parse_vnd(text: str) -> int:
    if not text:
        return 0
    digits = re.sub(r"[^\d]", "", str(text))
    return int(digits) if digits else 0


def _detect_brand(brand_raw: str, title: str) -> Tuple[str, str]:
    combined = f"{brand_raw} {title}".lower()
    for key, pair in BRAND_MAPPING.items():
        if key in combined:
            return pair
    clean_name = brand_raw.strip() if brand_raw.strip() else "Chính Hãng"
    slug = re.sub(r"[^a-z0-9]+", "-", clean_name.lower()).strip("-") or "other"
    return slug, clean_name


def fetch_category_product_urls(cat_path: str, limit: int) -> List[str]:
    url = urljoin(BASE_URL, cat_path)
    try:
        r = requests.get(url, headers=HEADERS, timeout=15)
        r.raise_for_status()
        soup = BeautifulSoup(r.text, "html.parser")
        seen = set()
        urls: List[str] = []
        for a in soup.select(".p-item a.p-name, .p-item a.p-img, .product-item a"):
            href = a.get("href", "").strip()
            if not href or href.startswith("#") or href.startswith("javascript"):
                continue
            full_url = urljoin(BASE_URL, href)
            if full_url not in seen and full_url.count("/") <= 3:
                seen.add(full_url)
                urls.append(full_url)
                if len(urls) >= limit:
                    break
        return urls
    except Exception as e:
        print(f"  [WARN] Không thể đọc danh mục {url}: {e}")
        return []


def scrape_product_page(url: str, category_slug: str) -> Optional[Dict]:
    try:
        r = requests.get(url, headers=HEADERS, timeout=15)
        if r.status_code != 200:
            return None
        soup = BeautifulSoup(r.text, "html.parser")

        # 1. Extract JSON-LD Product schema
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

        # 2. Extract Prices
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
                    if val >= 100000:
                        price = val
                        break

        if price <= 0:
            return None

        if original_price < price:
            # Look for old price tag
            old_el = soup.select_one(".p-old-price, .old-price, del, s")
            old_val = _parse_vnd(old_el.get_text()) if old_el else 0
            original_price = old_val if old_val > price else price

        discount_percent = (
            int(round((original_price - price) / original_price * 100))
            if original_price > price
            else 0
        )

        # 3. Brand detection
        brand_obj = ld_data.get("brand") or {}
        brand_raw = brand_obj.get("name", "") if isinstance(brand_obj, dict) else str(brand_obj)
        brand_slug, brand_name = _detect_brand(brand_raw, title)

        # 4. Images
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

        # 5. Specifications Table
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

        # 6. Descriptions
        raw_desc = (ld_data.get("description") or "").strip()
        if specs:
            top_specs_text = ", ".join(f"{s['spec_key']}: {s['spec_value']}" for s in specs[:3])
            brief_desc = top_specs_text[:220]
        else:
            brief_desc = raw_desc[:180] if raw_desc else f"{title} chính hãng bảo hành đầy đủ."

        full_desc = (
            f"{raw_desc} " if raw_desc else f"{title} là sản phẩm phần cứng chính hãng. "
        ) + (
            "Sản phẩm mới 100% nguyên hộp, đầy đủ hóa đơn VAT và chế độ bảo hành theo tiêu chuẩn nhà sản xuất."
        )

        agg = ld_data.get("aggregateRating") or {}
        try:
            rating = float(agg.get("ratingValue") or 4.9)
        except Exception:
            rating = 4.9
        try:
            review_count = int(agg.get("reviewCount") or 12)
        except Exception:
            review_count = 12

        return {
            "title": title,
            "slug": slug,
            "sku": sku,
            "brand_slug": brand_slug,
            "brand_name": brand_name,
            "category_slug": category_slug,
            "price": price,
            "original_price": original_price,
            "discount_percent": discount_percent,
            "stock": 12,
            "rating": rating,
            "review_count": review_count,
            "is_featured": discount_percent >= 10,
            "badge": f"GIẢM {discount_percent}%" if discount_percent >= 5 else "CHÍNH HÃNG",
            "thumbnail": thumbnail,
            "gallery": images[:4] if images else [thumbnail],
            "brief_desc": brief_desc,
            "full_desc": full_desc.strip(),
            "specs": specs,
            "source_url": url,
            "crawled_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        }
    except Exception as e:
        print(f"  [WARN] Lỗi khi cào {url}: {e}")
        return None


def run_crawl_cycle(limit_per_category: int = 4) -> int:
    print(f"\n[{datetime.now().strftime('%H:%M:%S')}] 🚀 Bắt đầu cào dữ liệu từ nguyencongpc.vn ...")

    if os.path.exists(DATASET_PATH):
        with open(DATASET_PATH, "r", encoding="utf-8") as f:
            dataset = json.load(f)
    else:
        dataset = {"dataset_info": {}, "brands": [], "categories": [], "products": []}

    existing_brands = {b["slug"]: b for b in dataset.get("brands", [])}
    existing_products_by_slug = {p["slug"]: p for p in dataset.get("products", [])}
    existing_skus = {p["sku"]: p["slug"] for p in dataset.get("products", [])}

    targets: List[Tuple[str, str]] = list(PINNED_URLS)
    for cat_path, cat_slug in CATEGORY_SOURCES:
        cat_urls = fetch_category_product_urls(cat_path, limit=limit_per_category)
        for u in cat_urls:
            targets.append((u, cat_slug))

    # Deduplicate while preserving order
    unique_targets: List[Tuple[str, str]] = []
    seen_urls = set()
    for u, c in targets:
        if u not in seen_urls:
            seen_urls.add(u)
            unique_targets.append((u, c))

    added_or_updated = 0
    for idx, (prod_url, cat_slug) in enumerate(unique_targets, 1):
        item = scrape_product_page(prod_url, cat_slug)
        if not item:
            continue

        b_slug = item["brand_slug"]
        b_name = item.pop("brand_name")
        if b_slug not in existing_brands:
            existing_brands[b_slug] = {
                "slug": b_slug,
                "name": b_name,
                "description": f"Thiết bị chính hãng từ thương hiệu {b_name}.",
            }

        # Ensure unique SKU
        if item["sku"] in existing_skus and existing_skus[item["sku"]] != item["slug"]:
            item["sku"] = f"{item['sku']}-{idx}"

        existing_products_by_slug[item["slug"]] = item
        existing_skus[item["sku"]] = item["slug"]
        added_or_updated += 1
        print(f"  [{idx}/{len(unique_targets)}] ✓ {item['title'][:55]} | {item['price']:,}đ")
        time.sleep(0.35)

    dataset["brands"] = list(existing_brands.values())
    dataset["products"] = list(existing_products_by_slug.values())
    dataset["dataset_info"] = {
        "name": "UteTechStore Official Electronics Catalog Dataset",
        "version": "1.1.0",
        "currency": "VND",
        "last_crawled_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "total_brands": len(dataset["brands"]),
        "total_categories": len(dataset.get("categories", [])),
        "total_products": len(dataset["products"]),
    }

    with open(DATASET_PATH, "w", encoding="utf-8") as f:
        json.dump(dataset, f, ensure_ascii=False, indent=2)

    print(f"💾 Đã lưu {len(dataset['products'])} sản phẩm vào {DATASET_PATH}")

    # Tự động nạp lại vào CSDL SQLite
    import subprocess
    res = subprocess.run([sys.executable, SEED_SCRIPT], cwd=ROOT_DIR)
    if res.returncode == 0:
        # Sync DB sang apps/api
        src_db = os.path.join(ROOT_DIR, "titan_silicon.db")
        dst_db = os.path.join(ROOT_DIR, "apps", "api", "titan_silicon.db")
        if os.path.exists(src_db):
            import shutil
            shutil.copy2(src_db, dst_db)
        print("✅ Đã đồng bộ dữ liệu mới vào Website Database thành công!")
    return added_or_updated


def main():
    parser = argparse.ArgumentParser(description="1-Click & 24h Crawler for nguyencongpc.vn")
    parser.add_argument("--limit", type=int, default=4, help="Số sản phẩm lấy mỗi danh mục (mặc định 4)")
    parser.add_argument("--loop-24h", action="store_true", help="Chạy liên tục trong 24 giờ")
    parser.add_argument("--interval-hours", type=float, default=2.0, help="Khoảng nghỉ giữa mỗi lần cào (giờ)")
    args = parser.parse_args()

    if not args.loop_24h:
        run_crawl_cycle(limit_per_category=args.limit)
        return

    end_time = datetime.now() + timedelta(hours=24)
    print(f"🔄 Bắt đầu chế độ cào liên tục 24h (kết thúc lúc {end_time.strftime('%Y-%m-%d %H:%M:%S')})...")
    while datetime.now() < end_time:
        try:
            run_crawl_cycle(limit_per_category=args.limit)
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
