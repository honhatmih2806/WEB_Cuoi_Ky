import json
import argparse
import json
import os
import sys
import uuid
from datetime import datetime

# Disable Cython C-extension for SQLAlchemy compatibility on Windows
os.environ["DISABLE_SQLALCHEMY_CEXT"] = "1"
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
RAW_DATASET_PATH = os.path.join(ROOT_DIR, "data", "products_dataset.json")
PROCESSED_DATASET_PATH = os.path.join(ROOT_DIR, "data", "processed", "products_processed.json")
DATASET_PATH = PROCESSED_DATASET_PATH if os.path.exists(PROCESSED_DATASET_PATH) else RAW_DATASET_PATH
sys.path.append(os.path.join(ROOT_DIR, "apps", "api"))

from core.database import SessionLocal, engine, Base
from models.entities import Brand, Category, Product, ProductSpecification, BundleItem, Review, Store, StoreInventory, User
from core.security import get_password_hash
from sqlalchemy import inspect, text


def seed():
    if not os.path.exists(DATASET_PATH):
        raise FileNotFoundError(f"Không tìm thấy file Dataset tại: {DATASET_PATH}")

    with open(DATASET_PATH, "r", encoding="utf-8") as f:
        dataset = json.load(f)

    print(f"📦 [seed_products] Đang nạp dữ liệu từ {DATASET_PATH} ...")
    Base.metadata.create_all(bind=engine)
    with engine.begin() as conn:
        existing_columns = {column["name"] for column in inspect(conn).get_columns("products")}
        if engine.dialect.name == "mysql":
            conn.execute(text("ALTER TABLE products MODIFY COLUMN title VARCHAR(512) NOT NULL"))
        for column, sql_type in {
            "seller_name": "VARCHAR(255)",
            "source_url": "VARCHAR(1000)",
            "source_type": "VARCHAR(50)",
            "source_note": "TEXT",
            "availability": "VARCHAR(30)",
            "observed_at": "DATETIME",
        }.items():
            if column not in existing_columns:
                conn.execute(text(f"ALTER TABLE products ADD COLUMN {column} {sql_type}"))
    db = SessionLocal()

    try:
        # Xóa dữ liệu cũ
        db.query(BundleItem).delete()
        db.query(Review).delete()
        db.query(ProductSpecification).delete()
        db.query(StoreInventory).delete()
        db.query(Product).delete()
        db.query(Category).delete()
        db.query(Brand).delete()
        db.commit()
        stores = {}
        for code, name, address in [("CN-Q1", "UteTechStore Quận 1", "TP. Hồ Chí Minh"), ("CN-THUDUC", "UteTechStore Thủ Đức", "TP. Hồ Chí Minh"), ("CN-HANOI", "UteTechStore Hà Nội", "Hà Nội")]:
            row = db.query(Store).filter(Store.code == code).first() or Store(code=code, name=name, address=address, is_active=True)
            db.add(row); db.flush(); stores[code] = row
        accounts = [("admin", "admin@utetechstore.local", "ADMIN", None, "utetech2026", "Quản trị viên"), ("manager_q1", "manager.q1@utetechstore.local", "MANAGER", stores["CN-Q1"].id, "123456", "Manager Quận 1"), ("manager_td", "manager.td@utetechstore.local", "MANAGER", stores["CN-THUDUC"].id, "123456", "Manager Thủ Đức"), ("khachhang1", "khachhang1@utetechstore.local", "USER", None, "123456", "Khách hàng mẫu")]
        accounts = [("admin", "admin@utetechstore.com", "ADMIN", None, "utetech2026", "Admin"), ("manager_q1", "manager.q1@utetechstore.com", "MANAGER", stores["CN-Q1"].id, "123456", "Manager Q1"), ("manager_td", "manager.td@utetechstore.com", "MANAGER", stores["CN-THUDUC"].id, "123456", "Manager Thu Duc"), ("khachhang1", "khachhang1@utetechstore.com", "USER", None, "123456", "Khach hang")]
        for username, email, role, store_id, password, full_name in accounts:
            user = db.query(User).filter(User.email == email).first() or db.query(User).filter(User.username == username).first() or User(username=username, email=email, hashed_password=get_password_hash(password), full_name=full_name, role=role, store_id=store_id, is_verified=True, is_active=True)
            user.username = username; user.email = email
            user.hashed_password = get_password_hash(password); user.role = role; user.full_name = full_name
            user.store_id = store_id; user.is_verified = True; db.add(user)
        db.flush()
        for product in db.query(Product).all():
            for store in stores.values():
                inv = db.query(StoreInventory).filter(StoreInventory.store_id == store.id, StoreInventory.product_id == product.id).first()
                if not inv: db.add(StoreInventory(store_id=store.id, product_id=product.id, stock=max(0, product.stock // 2), business_status="ACTIVE"))
        db.commit()
        print("✅ Đã seed 3 chi nhánh, tài khoản mẫu và tồn kho đa chi nhánh.")

        # 1. Nạp Brands
        brand_map = {}
        for b_item in dataset.get("brands", []):
            b = Brand(
                id=str(uuid.uuid4()),
                name=b_item["name"],
                slug=b_item["slug"],
                logo_url="https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=300&auto=format&fit=crop&q=80",
                description=b_item.get("description", ""),
            )
            db.add(b)
            brand_map[b_item["slug"]] = b
        db.commit()

        # 2. Nạp Categories
        category_map = {}
        for c_item in dataset.get("categories", []):
            c = Category(
                id=str(uuid.uuid4()),
                name=c_item["name"],
                slug=c_item["slug"],
                description=c_item.get("description", ""),
                icon=c_item["slug"],
            )
            db.add(c)
            category_map[c_item["slug"]] = c
        db.commit()

        # 3. Nạp Products & Specifications (Datasheet) - an toàn khi dataset có bản ghi trùng lặp
        created_count = 0
        seen_slugs = set()
        seen_skus = set()
        for p_item in dataset.get("products", []):
            slug_val = p_item["slug"]
            sku_val = p_item["sku"]
            if slug_val in seen_slugs or sku_val in seen_skus:
                continue
            seen_slugs.add(slug_val)
            seen_skus.add(sku_val)

            b_obj = brand_map.get(p_item.get("brand_slug"))
            c_obj = category_map.get(p_item.get("category_slug"))

            p = Product(
                id=str(uuid.uuid4()),
                title=p_item["title"],
                slug=p_item["slug"],
                sku=p_item["sku"],
                brand_id=b_obj.id if b_obj else None,
                category_id=c_obj.id if c_obj else None,
                price=p_item["price"],
                original_price=p_item.get("original_price", p_item["price"]),
                discount_percent=p_item.get("discount_percent", 0),
                thumbnail=p_item["thumbnail"],
                gallery=p_item.get("gallery", [p_item["thumbnail"]]),
                brief_desc=p_item.get("brief_desc", ""),
                full_desc=p_item.get("full_desc", ""),
                stock=p_item.get("stock", 10),
                rating=p_item.get("rating", 5.0),
                review_count=p_item.get("review_count", 0),
                is_featured=p_item.get("is_featured", False),
                is_bundle=(p_item.get("category_slug") == "bundles"),
                badge=p_item.get("badge"),
                seller_name=p_item.get("seller_name"),
                source_url=p_item.get("source_url"),
                source_type=p_item.get("source_type"),
                source_note=p_item.get("source_note"),
                availability=p_item.get("availability"),
                observed_at=datetime.strptime(p_item["observed_at"], "%Y-%m-%d") if p_item.get("observed_at") else None,
                created_at=datetime.utcnow(),
            )
            db.add(p)
            db.flush()

            for idx, spec in enumerate(p_item.get("specs", [])):
                s = ProductSpecification(
                    id=str(uuid.uuid4()),
                    product_id=p.id,
                    spec_group=spec["spec_group"],
                    spec_key=spec["spec_key"],
                    spec_value=spec["spec_value"],
                    order_index=idx,
                )
                db.add(s)

            created_count += 1

        for product in db.query(Product).all():
            for store in stores.values():
                inv = db.query(StoreInventory).filter(StoreInventory.store_id == store.id, StoreInventory.product_id == product.id).first()
                if not inv: db.add(StoreInventory(store_id=store.id, product_id=product.id, stock=max(0, product.stock // 2), business_status="ACTIVE"))

        db.commit()
        print(f"✅ Đã nạp thành công {created_count} sản phẩm từ Dataset vào CSDL!")
    except Exception as e:
        db.rollback()
        print(f"❌ Lỗi khi nạp dữ liệu: {e}")
        raise e
    finally:
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Seed a product dataset into MySQL")
    parser.add_argument("--dataset", default=None, help="Path to dataset JSON")
    args = parser.parse_args()
    if args.dataset:
        DATASET_PATH = args.dataset
    seed()
