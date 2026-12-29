"""Re-classify mislabeled products into accurate categories and repair UTF-8 mojibake."""
import os
import re
import sqlite3
import uuid

DEFAULT_DB = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "apps",
    "api",
    "titan_silicon.db",
)

STD_CATS = [
    ("laptops", "Máy tính xách tay", "Laptop văn phòng, lập trình, gaming và workstation"),
    ("pc-components", "Linh kiện và máy tính AI", "Card đồ họa RTX, CPU, Mainboard, PC Workstation & AI"),
    ("memory", "RAM & Bộ nhớ", "RAM DDR4/DDR5, Ổ cứng SSD NVMe tốc độ cao"),
    ("monitors", "Màn hình", "Màn hình đồ họa chuẩn màu, màn hình Gaming tần số quét cao"),
    ("smartphones", "Điện thoại", "Điện thoại thông minh chính hãng cao cấp"),
    ("tablets", "Máy tính bảng", "iPad, máy tính bảng học tập và sáng tạo"),
    ("audio", "Âm thanh", "Tai nghe, loa Bluetooth, loa kiểm âm và hệ thống âm thanh"),
    ("accessories", "Phụ kiện cao cấp", "Chuột, bàn phím cơ, nguồn, vỏ case, tản nhiệt và phụ kiện"),
]


def fix_mojibake_deep(text: str):
    if not text or not isinstance(text, str):
        return text
    cur = text
    for _ in range(2):
        changed = False
        for enc in ("latin1", "cp1252"):
            try:
                cand = cur.encode(enc).decode("utf-8")
                if cand != cur:
                    cur = cand
                    changed = True
                    break
            except Exception:
                pass
        if not changed:
            break
    if any(m in cur for m in ("Ã", "Ä", "á»", "áº", "Æ°", "Æ¡")):
        def _fix_tok(m):
            tok = m.group(0)
            for enc in ("latin1", "cp1252"):
                try:
                    cand = tok.encode(enc).decode("utf-8")
                    if cand != tok:
                        return cand
                except Exception:
                    pass
            return tok
        cur = re.sub(r"\S+", _fix_tok, cur)
    return cur


def classify_product(title: str) -> str:
    t = (title or "").lower()
    if any(k in t for k in ("loa ", "loa bluetooth", "loa kiểm âm", "loa karaoke", "tai nghe", "airpods", "headphone", "earbuds", "soundbar", "marshall", "thonet & vander", "alpha works", "sound blaster")):
        return "audio"
    if any(k in t for k in ("ipad", "máy tính bảng", "galaxy tab", "matepad", "xiaomi pad", "redmi pad", "tablet")):
        return "tablets"
    if any(k in t for k in ("điện thoại", "iphone", "samsung galaxy s", "samsung galaxy z", "samsung galaxy a", "xiaomi 1", "xiaomi redmi", "oppo ", "honor ", "motorola ", "google pixel", "vivo ", "realme ", "rog phone")) and not any(ex in t for ex in ("ốp lưng", "cường lực", "cáp ", "củ sạc", "dán màn hình", "tai nghe", "đồng hồ", "loa ")):
        return "smartphones"
    if any(k in t for k in ("ram ", "ram laptop", "bộ nhớ trong", "ddr4", "ddr5", "ổ cứng", "ssd ", "nvme", "m.2 nvme", "hdd ")) and not any(ex in t for ex in ("laptop ", "macbook", "mainboard", "bo mạch", "card màn hình", "vga", "rtx", "pc ", "workstation", "màn hình", "điện thoại", "iphone")):
        return "memory"
    if any(k in t for k in ("màn hình", "monitor")) and not any(ex in t for ex in ("card màn hình", "vga", "geforce", "rtx", "gtx", "radeon", "laptop", "arm màn hình", "giá treo", "kính cường lực", "dán màn hình")):
        return "monitors"
    if any(k in t for k in ("laptop", "macbook", "thinkpad", "zenbook", "vivobook", "ideapad", "inspiron", "latitude", "probook", "elitebook", "surface laptop", "surface pro")) and not any(ex in t for ex in ("ram laptop", "sạc laptop", "pin laptop", "balo", "túi chống sốc", "đế tản nhiệt")):
        return "laptops"
    if any(k in t for k in ("card màn hình", "vga", "geforce", "rtx ", "gtx ", "radeon", "cpu ", "bộ vi xử lý", "intel core", "amd ryzen", "mainboard", "bo mạch chủ", "jetson", "workstation", "expertcenter", "máy tính để bàn", "pc gaming", "pc ")):
        return "pc-components"
    if any(k in t for k in ("chuột", "bàn phím", "keyboard", "mouse", "pad chuột", "lót chuột", "tản nhiệt", "quạt ", "vỏ case", "case ", "nguồn máy tính", "psu", "đồng hồ", "amazfit", "webcam", "ghế ", "arm ", "giá đỡ", "cáp ", "hub ", "sạc ", "balo", "túi ", "microphone", "micro ")):
        return "accessories"
    return "pc-components"


def run(db_path: str = DEFAULT_DB):
    conn = sqlite3.connect(db_path)
    cur = conn.cursor()

    for table, cols in [
        ("products", ["title", "brief_desc", "full_desc", "badge"]),
        ("order_items", ["product_title"]),
        ("reviews", ["comment"]),
        ("product_specs", ["spec_group", "spec_key", "spec_value"]),
    ]:
        for row in cur.execute(f"SELECT id, {', '.join(cols)} FROM {table}").fetchall():
            rid, vals = row[0], list(row[1:])
            new_vals = [fix_mojibake_deep(v) for v in vals]
            if new_vals != vals:
                cur.execute(
                    f"UPDATE {table} SET {', '.join(f'{c} = ?' for c in cols)} WHERE id = ?",
                    (*new_vals, rid),
                )

    cat_id_by_slug = {}
    for slug, name, desc in STD_CATS:
        row = cur.execute("SELECT id FROM categories WHERE slug = ?", (slug,)).fetchone()
        if row:
            cat_id_by_slug[slug] = row[0]
        else:
            cid = str(uuid.uuid4())
            cur.execute("INSERT INTO categories (id, name, slug, description) VALUES (?, ?, ?, ?)", (cid, name, slug, desc))
            cat_id_by_slug[slug] = cid

    reclassified = 0
    for pid, title, old_cid in cur.execute("SELECT id, title, category_id FROM products").fetchall():
        new_cid = cat_id_by_slug[classify_product(title)]
        if new_cid != old_cid:
            cur.execute("UPDATE products SET category_id = ? WHERE id = ?", (new_cid, pid))
            reclassified += 1

    conn.commit()
    conn.close()
    print(f"Done. Reclassified {reclassified} products and repaired UTF-8 mojibake.")


if __name__ == "__main__":
    run()
