"""Normalize, classify and deduplicate the crawled product dataset.

The raw crawler output is never overwritten. The processed catalog is written
to data/processed/products_processed.json and is the dataset used for seeding.
"""

import argparse
import copy
import html
import json
import re
import unicodedata
from datetime import datetime
from pathlib import Path


ROOT_DIR = Path(__file__).resolve().parents[1]
RAW_PATH = ROOT_DIR / "data" / "products_dataset.json"
DEFAULT_OUTPUT = ROOT_DIR / "data" / "processed" / "products_processed.json"


def repair_text(value: object) -> str:
    text = str(value or "")
    for _ in range(3):
        unescaped = html.unescape(text)
        if unescaped == text:
            break
        text = unescaped
    text = text.replace("\xa0", " ")
    text = re.sub(r"\s+", " ", text).strip()
    # Repair the common UTF-8-as-Latin-1 corruption found in scraped titles.
    for _ in range(2):
        if not re.search(r"[ÃÂàáâãäåæçèéêëìíîïðñòóôõö÷ùúûüýþÿ]", text, re.I):
            break
        try:
            repaired = text.encode("latin1").decode("utf-8")
        except (UnicodeEncodeError, UnicodeDecodeError):
            break
        if repaired == text:
            break
        text = repaired
    return text


def ascii_key(value: str) -> str:
    value = unicodedata.normalize("NFKD", value)
    return "".join(c for c in value if not unicodedata.combining(c)).lower()


def normalized_title(title: str) -> str:
    text = ascii_key(repair_text(title))
    text = re.sub(r"\b(chinh hang|chinh hang viet nam|new|moi|gia re|bao hanh)\b", " ", text)
    text = re.sub(r"[^a-z0-9]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def first_match(patterns: list[str], text: str) -> str | None:
    for pattern in patterns:
        match = re.search(pattern, text, re.I)
        if match:
            return re.sub(r"\s+", " ", match.group(0)).strip()
    return None


def add_attribute(specs: list[dict], group: str, key: str, value: str | None) -> None:
    if not value:
        return
    if any(s.get("spec_group") == group and s.get("spec_key") == key for s in specs):
        return
    specs.append({"spec_group": group, "spec_key": key, "spec_value": value})


def classify_product(product: dict) -> dict:
    item = copy.deepcopy(product)
    title = repair_text(item.get("title"))
    brief = repair_text(item.get("brief_desc"))
    full = repair_text(item.get("full_desc"))
    item["title"] = title
    item["brief_desc"] = brief
    item["full_desc"] = full
    item["brand_slug"] = repair_text(item.get("brand_slug")) or "other"
    item["category_slug"] = repair_text(item.get("category_slug")) or "pc-components"

    specs: list[dict] = []
    for spec in item.get("specs") or []:
        key = repair_text(spec.get("spec_key"))
        value = repair_text(spec.get("spec_value"))
        if key and value:
            specs.append({
                "spec_group": repair_text(spec.get("spec_group")) or "Thông số kỹ thuật",
                "spec_key": key,
                "spec_value": value,
            })

    searchable = f"{title} {brief} {full} " + " ".join(
        f"{s['spec_key']} {s['spec_value']}" for s in specs
    )
    category = item["category_slug"]
    if category == "pc-components" and re.search(r"\b(ram|ddr[345]|so[- ]?dimm|dimm)\b", searchable, re.I):
        category = "memory"
        item["category_slug"] = category

    if category == "memory":
        add_attribute(specs, "Phân loại chuẩn hóa", "Dung lượng", first_match([r"\b\d+\s*(?:x\s*)?\d+\s*GB\b", r"\b\d+\s*GB\b"], searchable))
        add_attribute(specs, "Phân loại chuẩn hóa", "Chuẩn RAM", first_match([r"\bDDR[345](?:\s*L)?\b", r"\bLPDDR[345X]+\b"], searchable))
        add_attribute(specs, "Phân loại chuẩn hóa", "Bus RAM", first_match([r"\b\d{3,5}\s*(?:MHz|MT/s)\b", r"\bPC[34]\d{4,5}\b"], searchable))
        add_attribute(specs, "Phân loại chuẩn hóa", "Dạng RAM", first_match([r"\bSO[- ]?DIMM\b", r"\bDIMM\b", r"\bUDIMM\b"], searchable))
    elif category == "smartphones":
        add_attribute(specs, "Phân loại chuẩn hóa", "Hãng", repair_text(item.get("brand_slug")))
        add_attribute(specs, "Phân loại chuẩn hóa", "Bộ nhớ trong", first_match([r"\b\d+\s*(?:GB|TB)\b"], searchable))
        add_attribute(specs, "Phân loại chuẩn hóa", "RAM", first_match([r"\b\d+\s*GB\s*RAM\b", r"RAM\s*\d+\s*GB"], searchable))
        add_attribute(specs, "Phân loại chuẩn hóa", "Mạng", first_match([r"\b5G\b", r"\b4G\b", r"\bLTE\b"], searchable))
        add_attribute(specs, "Phân loại chuẩn hóa", "Hệ điều hành", first_match([r"\biOS\b", r"\bAndroid\b"], searchable))
        add_attribute(specs, "Phân loại chuẩn hóa", "Công nghệ màn hình", first_match([r"\bOLED\b", r"\bAMOLED\b", r"\bLTPO\b", r"\bLCD\b"], searchable))
    elif category == "laptops":
        add_attribute(specs, "Phân loại chuẩn hóa", "CPU", first_match([r"Ryzen\s+[3579][^,|)]{0,30}", r"Core\s+(?:i[3579]|Ultra\s+[3579])[^,|)]{0,25}", r"Apple\s+M[1-4][^,|)]{0,15}"], searchable))
        add_attribute(specs, "Phân loại chuẩn hóa", "GPU", first_match([r"RTX\s+\d{3,4}(?:\s*Ti|\s*SUPER)?", r"RTX\s*\d{3,4}", r"Radeon\s+[^,|)]{0,20}"], searchable))
        add_attribute(specs, "Phân loại chuẩn hóa", "RAM", first_match([r"\b\d+\s*GB\s*(?:DDR\d)?\s*(?:RAM)?\b"], searchable))
        add_attribute(specs, "Phân loại chuẩn hóa", "Lưu trữ", first_match([r"\b\d+\s*(?:GB|TB)\s*(?:SSD|NVMe|HDD)\b"], searchable))
        add_attribute(specs, "Phân loại chuẩn hóa", "Kích thước màn hình", first_match([r"\b\d{2}(?:\.\d)?\s*(?:inch|\")\b"], searchable))
    elif category == "monitors":
        add_attribute(specs, "Phân loại chuẩn hóa", "Kích thước", first_match([r"\b\d{2}(?:\.\d)?\s*(?:inch|\")\b"], searchable))
        add_attribute(specs, "Phân loại chuẩn hóa", "Độ phân giải", first_match([r"\b(?:4K|8K|QHD|WQHD|FHD|Full HD|1920x1080|2560x1440|3840x2160)\b"], searchable))
        add_attribute(specs, "Phân loại chuẩn hóa", "Tần số quét", first_match([r"\b\d{2,3}\s*Hz\b"], searchable))
        add_attribute(specs, "Phân loại chuẩn hóa", "Tấm nền", first_match([r"\b(?:IPS|VA|TN|OLED|Mini[- ]?LED)\b"], searchable))
    else:
        add_attribute(specs, "Phân loại chuẩn hóa", "Hãng", repair_text(item.get("brand_slug")))

    item["specs"] = specs
    item["normalized_title"] = normalized_title(title)
    item["data_status"] = "processed"
    return item


def duplicate_key(product: dict) -> str:
    source_url = repair_text(product.get("source_url"))
    if source_url:
        return f"url:{source_url.rstrip('/').lower()}"
    return "product:{}:{}:{}".format(
        product.get("brand_slug") or "other",
        product.get("category_slug") or "other",
        product.get("normalized_title") or normalized_title(product.get("title")),
    )


def choose_cheapest(products: list[dict]) -> list[dict]:
    grouped: dict[str, dict] = {}
    counts: dict[str, int] = {}
    for product in products:
        key = duplicate_key(product)
        counts[key] = counts.get(key, 0) + 1
        price = int(product.get("price") or 0)
        current = grouped.get(key)
        if current is None or (price > 0 and price < int(current.get("price") or 0)):
            grouped[key] = product

    result = []
    for key, product in grouped.items():
        item = copy.deepcopy(product)
        item["duplicate_count"] = counts[key]
        item["selected_reason"] = "lowest_price" if counts[key] > 1 else "unique_record"
        result.append(item)
    return result


def ensure_unique_internal_skus(products: list[dict]) -> None:
    """Make processed records safe for the database's unique SKU constraint."""
    used: set[str] = set()
    for product in products:
        original = repair_text(product.get("sku")).upper()
        base = original or f"PROC-{normalized_title(product.get('title'))[:36].upper().replace(' ', '-') }"
        candidate = base[:60]
        suffix = 2
        if candidate in used:
            product["source_sku"] = original
        while candidate in used:
            candidate = f"{base[:54]}-{suffix}"
            suffix += 1
        product["sku"] = candidate
        used.add(candidate)


def main() -> None:
    parser = argparse.ArgumentParser(description="Normalize and classify crawled products")
    parser.add_argument("--input", default=str(RAW_PATH))
    parser.add_argument("--output", default=str(DEFAULT_OUTPUT))
    args = parser.parse_args()

    with open(args.input, "r", encoding="utf-8") as handle:
        raw = json.load(handle)
    processed = choose_cheapest([classify_product(p) for p in raw.get("products", [])])
    ensure_unique_internal_skus(processed)
    dataset = copy.deepcopy(raw)
    dataset["products"] = processed
    category_labels = {
        "smartphones": ("Điện thoại", "Điện thoại thông minh và thiết bị di động."),
        "laptops": ("Máy tính xách tay", "Laptop và máy tính xách tay."),
        "tablets": ("Máy tính bảng", "Tablet và iPad."),
        "monitors": ("Màn hình", "Màn hình văn phòng, đồ họa và gaming."),
        "audio": ("Âm thanh", "Tai nghe, loa và thiết bị âm thanh."),
        "accessories": ("Phụ kiện", "Phụ kiện công nghệ."),
        "pc-components": ("Linh kiện và máy tính AI", "Linh kiện máy tính và thiết bị AI."),
        "consoles": ("Máy chơi game", "Console và thiết bị chơi game."),
        "smartwatches": ("Đồng hồ thông minh", "Thiết bị đeo thông minh."),
        "memory": ("RAM & Bộ nhớ", "RAM được phân loại theo chuẩn, bus, dung lượng và dạng module."),
    }
    present_slugs = sorted({p.get("category_slug") for p in processed if p.get("category_slug")})
    dataset["categories"] = [
        {"slug": slug, "name": category_labels.get(slug, (slug.replace("-", " ").title(), ""))[0], "description": category_labels.get(slug, ("", ""))[1]}
        for slug in present_slugs
    ]
    info = dataset.setdefault("dataset_info", {})
    info["name"] = "UteTechStore Processed Product Catalog"
    info["version"] = "5.0.0"
    info["processed_at"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    info["raw_product_count"] = len(raw.get("products", []))
    info["total_products"] = len(processed)
    info["duplicate_policy"] = "Giữ bản ghi có giá thấp nhất trong nhóm sản phẩm trùng."
    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    temporary = output.with_suffix(output.suffix + ".tmp")
    with temporary.open("w", encoding="utf-8") as handle:
        json.dump(dataset, handle, ensure_ascii=False, indent=2)
    temporary.replace(output)
    print(json.dumps({
        "input_products": len(raw.get("products", [])),
        "processed_products": len(processed),
        "duplicates_removed": len(raw.get("products", [])) - len(processed),
        "output": str(output),
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
