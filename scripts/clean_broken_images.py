"""Audit all product thumbnail URLs via live HTTP checks and remove products with broken/missing images."""
import os
import sqlite3
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_DB = os.path.join(ROOT_DIR, "apps", "api", "titan_silicon.db")
DEFAULT_PUBLIC_DIR = os.path.join(ROOT_DIR, "apps", "web", "public")

BAD_PATTERNS = (
    "imageobject",
    "shopee listing",
    "placeholder",
    "no-image",
    "no_image",
    "default-image",
    "data:image/svg",
    "localhost",
    "127.0.0.1",
)


def check_url(url: str, public_dir: str = DEFAULT_PUBLIC_DIR) -> tuple[bool, str]:
    if not url or not isinstance(url, str):
        return False, "empty"
    u = url.strip()
    low = u.lower()
    if any(b in low for b in BAD_PATTERNS):
        return False, "bad_pattern"
    if u.startswith("/"):
        local_path = os.path.join(public_dir, u.lstrip("/").replace("/", os.sep))
        return (True, "local_ok") if os.path.isfile(local_path) else (False, "local_missing")
    if not (low.startswith("http://") or low.startswith("https://")):
        return False, "invalid_scheme"

    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
        "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
    }
    for method in ("HEAD", "GET"):
        try:
            req = urllib.request.Request(u, headers=headers, method=method)
            with urllib.request.urlopen(req, timeout=7) as resp:
                status = resp.status
                ctype = (resp.headers.get("Content-Type") or "").lower()
                clen = resp.headers.get("Content-Length")
                if status == 200:
                    if "image/" in ctype or "octet-stream" in ctype or low.endswith((".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif")):
                        if clen is not None and int(clen) < 200:
                            return False, f"too_small_{clen}b"
                        if method == "GET" and len(resp.read(512)) < 50:
                            return False, "empty_body"
                        return True, "ok"
                    return False, f"non_image_{ctype[:30]}"
                if method == "HEAD" and status in (403, 405):
                    continue
                return False, f"http_{status}"
        except urllib.error.HTTPError as e:
            if method == "HEAD" and e.code in (403, 405):
                continue
            return False, f"http_{e.code}"
        except Exception as e:
            if method == "HEAD":
                continue
            return False, f"err_{type(e).__name__}"
    return False, "failed"


def run(db_path: str = DEFAULT_DB, public_dir: str = DEFAULT_PUBLIC_DIR):
    conn = sqlite3.connect(db_path)
    cur = conn.cursor()
    rows = cur.execute("SELECT id, sku, title, thumbnail FROM products").fetchall()
    unique_urls = {r[3] for r in rows if r[3]}
    url_results = {}
    with ThreadPoolExecutor(max_workers=24) as ex:
        futs = {ex.submit(check_url, u, public_dir): u for u in unique_urls}
        for f in as_completed(futs):
            url_results[futs[f]] = f.result()

    bad_ids = [
        pid for pid, _sku, _title, thumb in rows
        if not thumb or not thumb.strip() or not url_results.get(thumb, (False, ""))[0]
    ]
    if bad_ids:
        placeholders = ",".join("?" for _ in bad_ids)
        cur.execute(f"UPDATE order_items SET product_id = NULL WHERE product_id IN ({placeholders})", bad_ids)
        cur.execute(f"UPDATE import_items SET product_id = NULL WHERE product_id IN ({placeholders})", bad_ids)
        for tbl, col in [
            ("store_inventories", "product_id"),
            ("product_specs", "product_id"),
            ("cart_items", "product_id"),
            ("wishlists", "product_id"),
            ("recently_viewed", "product_id"),
            ("restock_requests", "product_id"),
            ("reviews", "product_id"),
            ("bundle_items", "bundle_product_id"),
            ("bundle_items", "item_product_id"),
            ("products", "id"),
        ]:
            cur.execute(f"DELETE FROM {tbl} WHERE {col} IN ({placeholders})", bad_ids)
        conn.commit()
    rem = cur.execute("SELECT COUNT(*) FROM products").fetchone()[0]
    conn.close()
    print(f"Checked {len(rows)} products, deleted {len(bad_ids)} broken-image products, {rem} remaining.")


if __name__ == "__main__":
    run()
