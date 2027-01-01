import os
import time
from datetime import datetime
from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from fastapi.staticfiles import StaticFiles

from core.config import settings
from core.database import Base, engine
from core.envelope import ApiResponse
from core.exceptions import AppException
from routers import (
    products, categories, bundles, orders, advisor, admin, auth,
    manager, chain_admin, stores, locations, analytics, reviews,
    user_features, operations, shipper, preorders,
)

# Create Database tables automatically on startup
Base.metadata.create_all(bind=engine)
def migrate_legacy_schema():
    """Small idempotent migration for the existing SQLite/MySQL databases."""
    from sqlalchemy import inspect, text
    tables = set(inspect(engine).get_table_names())
    additions = {
        "users": {"username": "VARCHAR(100)", "phone": "VARCHAR(30)", "avatar_url": "VARCHAR(500)", "store_id": "VARCHAR(36)", "is_verified": "BOOLEAN DEFAULT 0", "otp_code": "VARCHAR(6)", "otp_purpose": "VARCHAR(32)", "otp_expires_at": "DATETIME", "otp_attempts": "INTEGER DEFAULT 0", "otp_sent_at": "DATETIME", "token_version": "INTEGER DEFAULT 1"},
        "stores": {"latitude": "FLOAT", "longitude": "FLOAT"},
        "products": {"business_status": "VARCHAR(20) DEFAULT 'ACTIVE'", "sold_count": "INTEGER DEFAULT 0"},
        "orders": {
            "user_id": "VARCHAR(36)",
            "store_id": "VARCHAR(36)",
            "order_otp": "VARCHAR(6)",
            "shipping_priority": "VARCHAR(20) DEFAULT 'NORMAL'",
            "shipping_discount_amount": "BIGINT DEFAULT 0",
            "shipping_fee": "BIGINT DEFAULT 0",
            "app_commission_amount": "BIGINT DEFAULT 0",
            "carrier_id": "VARCHAR(36)",
            "carrier_name": "VARCHAR(120)",
            "shipper_id": "VARCHAR(36)",
            "cancelled_at": "DATETIME",
            "cancel_reason": "TEXT",
            "return_reason": "TEXT",
        },
        "reviews": {
            "store_id": "VARCHAR(36)",
            "user_id": "VARCHAR(36)",
            "review_type": "VARCHAR(20) DEFAULT 'REVIEW'",
            "media_urls": "JSON",
            "is_comment_deleted": "BOOLEAN DEFAULT 0",
            "comment_deleted_by": "VARCHAR(120)",
            "comment_deleted_at": "DATETIME",
            "reply_content": "TEXT",
            "replied_by_id": "VARCHAR(36)",
            "replied_by_name": "VARCHAR(120)",
            "replied_by_role": "VARCHAR(20)",
            "replied_at": "DATETIME",
        },
        "restock_requests": {
            "estimated_days": "INTEGER",
            "expected_arrival_at": "DATETIME",
            "arrived_at": "DATETIME",
            "admin_note": "TEXT",
            "stock_source": "VARCHAR(20)",
        },
        "pre_orders": {
            "payment_link_sent_at": "DATETIME",
            "payment_deadline_at": "DATETIME",
            "stock_source": "VARCHAR(20)",
        },
    }
    with engine.begin() as conn:
        for table, columns in additions.items():
            if table not in tables: continue
            existing = {c["name"] for c in inspect(conn).get_columns(table)}
            for name, definition in columns.items():
                if name not in existing:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {definition}"))
        if engine.dialect.name == "mysql" and "order_items" in tables:
            conn.execute(text("ALTER TABLE order_items MODIFY COLUMN product_title VARCHAR(512) NOT NULL"))
        if engine.dialect.name == "mysql" and "reviews" in tables:
            conn.execute(text("ALTER TABLE reviews MODIFY COLUMN rating INT NULL"))
            conn.execute(text("ALTER TABLE reviews MODIFY COLUMN comment TEXT NULL"))
        if engine.dialect.name == "mysql" and "restock_requests" in tables:
            conn.execute(text("ALTER TABLE restock_requests MODIFY COLUMN manager_id VARCHAR(36) NULL"))
        if "users" in tables:
            # Normalize blank phones to NULL so unique index allows legacy accounts without a phone number
            conn.execute(text("UPDATE users SET phone = NULL WHERE phone IS NOT NULL AND TRIM(phone) = ''"))
            user_indexes = inspect(conn).get_indexes("users")
            has_unique_phone = any(
                idx.get("unique") and idx.get("column_names") == ["phone"]
                for idx in user_indexes
            )
            if not has_unique_phone:
                dups = conn.execute(
                    text("SELECT phone, COUNT(*) AS cnt FROM users WHERE phone IS NOT NULL GROUP BY phone HAVING cnt > 1")
                ).fetchall()
                if not dups:
                    conn.execute(text("CREATE UNIQUE INDEX uq_users_phone ON users (phone)"))
                else:
                    print("[MIGRATION WARNING] Existing duplicate phones found, skipping uq_users_phone:", dups)

    # Backfill store coordinates for existing branches that do not yet have lat/lng
    from core.database import SessionLocal
    from core.geo import infer_store_coords
    from models.entities import Store
    db = SessionLocal()
    try:
        updated = False
        for s in db.query(Store).filter((Store.latitude == None) | (Store.longitude == None)).all():
            coords = infer_store_coords(s.code, s.name, s.address)
            if coords:
                s.latitude, s.longitude = coords
                updated = True
        if updated:
            db.commit()

        # Seed default ShippingCarriers, Promotions, Shipper account, and realistic sold_count
        from models.entities import Product, Promotion, ShippingCarrier, User
        from core.security import get_password_hash, ROLE_SHIPPER
        if db.query(ShippingCarrier).count() == 0:
            db.add_all([
                ShippingCarrier(code="GHN", name="Giao Hàng Nhanh (GHN)", base_fee=30000, express_fee=65000, estimated_days="1-2 ngày"),
                ShippingCarrier(code="GHTK", name="Giao Hàng Tiết Kiệm (GHTK)", base_fee=25000, express_fee=55000, estimated_days="2-3 ngày"),
                ShippingCarrier(code="VTP", name="Viettel Post", base_fee=28000, express_fee=60000, estimated_days="2-3 ngày"),
                ShippingCarrier(code="JT", name="J&T Express", base_fee=22000, express_fee=50000, estimated_days="2-4 ngày"),
            ])
        if db.query(Promotion).count() == 0:
            db.add_all([
                Promotion(code="UTEVIP", name="Ưu đãi thành viên VIP (-5%)", discount_type="PRODUCT_PERCENT", discount_value=5.0, app_commission_rate=5.0, min_order_amount=0, max_discount=2000000),
                Promotion(code="FREESHIP50", name="Giảm 50% phí vận chuyển", discount_type="SHIPPING_PERCENT", discount_value=50.0, app_commission_rate=4.0, min_order_amount=0, max_discount=50000),
                Promotion(code="TECH10", name="Khuyến mãi công nghệ (-10% đơn từ 10Tr)", discount_type="PRODUCT_PERCENT", discount_value=10.0, app_commission_rate=6.0, min_order_amount=10000000, max_discount=5000000),
            ])
        if not db.query(User).filter((User.email == "shipper@utetechstore.com") | (User.phone == "0909888777")).first():
            db.add(User(
                email="shipper@utetechstore.com",
                username="shipper",
                hashed_password=get_password_hash("Shipper@123"),
                full_name="Nguyễn Văn Giao (Shipper)",
                phone="0909888777",
                role=ROLE_SHIPPER,
                is_verified=True,
                is_active=True,
            ))
        # Seed baseline sold_count on top products if all are 0 so Guest/User Bestseller (>10) works immediately
        if db.query(Product).filter(Product.sold_count > 10).count() == 0:
            top_prods = db.query(Product).order_by(Product.rating.desc(), Product.price.desc()).limit(40).all()
            for idx, p in enumerate(top_prods):
                p.sold_count = max(12, 85 - idx * 2)

        # Ensure built-in demo videos are attached as Slide 1 on matching flagship products (idempotent for SQLite & MySQL)
        demo_video_rules = [
            ("%AORUS%5090%INFINITY%", "/videos/rtx-5090-aorus-infinity.mp4"),
            ("%Predator Helios 18%PH18%", "/videos/vd_review_laptop.mp4"),
            ("%Lenovo Yoga Slim 7%", "/videos/lenovo-yoga-slim-7.mp4"),
        ]
        for pattern, vid_url in demo_video_rules:
            matched_prods = db.query(Product).filter(Product.title.ilike(pattern)).all()
            for mp in matched_prods:
                cur_gal = list(mp.gallery) if isinstance(mp.gallery, list) else []
                if not cur_gal and mp.thumbnail:
                    cur_gal = [mp.thumbnail]
                if not cur_gal or cur_gal[0] != vid_url:
                    mp.gallery = [vid_url] + [g for g in cur_gal if g != vid_url]

        db.commit()
    finally:
        db.close()
migrate_legacy_schema()
# Existing installations already have the products table.
from sqlalchemy import inspect, text
with engine.begin() as connection:
    index_names = {item["name"] for item in inspect(connection).get_indexes("products")}
    if "ix_products_price_id" not in index_names:
        connection.execute(text("CREATE INDEX ix_products_price_id ON products (price, id)"))

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="Backend API chuyên nghiệp cho nền tảng thương mại điện tử công nghệ cao cấp UteTechStore.",
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    docs_url=f"{settings.API_V1_STR}/docs",
    redoc_url=f"{settings.API_V1_STR}/redoc"
)

# CORS Configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Request Timing Middleware
@app.middleware("http")
async def add_process_time_header(request: Request, call_next):
    start_time = time.time()
    response = await call_next(request)
    process_time = time.time() - start_time
    response.headers["X-Process-Time"] = f"{process_time:.4f}s"
    return response

# Custom AppException Handler
@app.exception_handler(AppException)
async def app_exception_handler(request: Request, exc: AppException):
    return JSONResponse(
        status_code=exc.status_code,
        content=ApiResponse.fail(
            code=exc.code,
            message=exc.message,
            details=exc.details
        ).model_dump()
    )

FIELD_LABELS_VI = {
    "customer_name": "Họ và tên",
    "full_name": "Họ và tên",
    "customer_email": "Email",
    "email": "Email",
    "customer_phone": "Số điện thoại",
    "phone": "Số điện thoại",
    "shipping_address": "Địa chỉ giao hàng",
    "password": "Mật khẩu",
    "current_password": "Mật khẩu hiện tại",
    "new_password": "Mật khẩu mới",
    "otp_code": "Mã OTP",
    "identifier": "Tên đăng nhập / Email",
    "title": "Tên sản phẩm",
    "sku": "Mã SKU",
    "comment": "Nội dung bình luận",
    "reply_content": "Nội dung trả lời",
    "store_id": "Chi nhánh",
    "price": "Giá bán",
    "stock": "Tồn kho",
    "quantity": "Số lượng",
    "requested_qty": "Số lượng yêu cầu",
    "items": "Danh sách sản phẩm",
    "order_status": "Trạng thái đơn hàng",
    "shipping_priority": "Mức độ ưu tiên giao hàng",
    "code": "Mã chi nhánh",
    "name": "Tên chi nhánh",
    "national_id": "Số CCCD",
    "vehicle_plate": "Biển số xe",
    "permanent_address": "Địa chỉ thường trú",
    "date_of_birth": "Ngày sinh",
    "portrait_url": "Ảnh chân dung",
}


def _translate_pydantic_error(err: dict) -> str:
    err_type = str(err.get("type", ""))
    raw_msg = str(err.get("msg", "")).replace("Value error, ", "").strip()
    loc = err.get("loc") or ()
    field_key = str(loc[-1]) if loc else ""
    field_vi = FIELD_LABELS_VI.get(field_key, field_key or "Trường dữ liệu")
    ctx = err.get("ctx") or {}

    # Preserve our custom Vietnamese ValueError messages directly
    if err_type == "value_error" and any(ord(ch) > 127 for ch in raw_msg):
        return raw_msg
    if "email" in raw_msg.lower() or (field_key in {"email", "customer_email"} and err_type == "value_error"):
        return f"{field_vi} không đúng định dạng hợp lệ (VD: ten@gmail.com)"
    if err_type == "missing":
        return f"Vui lòng nhập {field_vi}"
    if err_type == "string_too_short":
        min_len = ctx.get("min_length", "")
        return f"{field_vi} phải có ít nhất {min_len} ký tự"
    if err_type == "string_too_long":
        max_len = ctx.get("max_length", "")
        return f"{field_vi} không được vượt quá {max_len} ký tự"
    if err_type == "too_short":
        min_len = ctx.get("min_length", "")
        return f"{field_vi} phải có ít nhất {min_len} mục"
    if err_type == "string_pattern_mismatch":
        return f"{field_vi} không đúng định dạng cho phép"
    if err_type in {"int_parsing", "float_parsing", "int_type"}:
        return f"{field_vi} phải là một số hợp lệ"
    if err_type == "greater_than":
        return f"{field_vi} phải lớn hơn {ctx.get('gt', 0)}"
    if err_type == "greater_than_equal":
        return f"{field_vi} phải lớn hơn hoặc bằng {ctx.get('ge', 0)}"
    return raw_msg or "Dữ liệu gửi lên không đúng định dạng"


# Validation Error Handler
@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    errors = exc.errors()
    details = []
    first_msg = "Dữ liệu gửi lên không đúng định dạng"
    for idx, err in enumerate(errors):
        vi_msg = _translate_pydantic_error(err)
        details.append({"field": ".".join(str(loc) for loc in err["loc"]), "msg": vi_msg})
        if idx == 0 and vi_msg:
            first_msg = vi_msg
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content=ApiResponse.fail(
            code="ERR_VAL_001",
            message=first_msg,
            details=details
        ).model_dump()
    )

# Global Unhandled Exception Handler
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    import logging
    logging.getLogger("utetech.api").exception("Unhandled exception on %s %s: %s", request.method, request.url.path, exc)
    return JSONResponse(
        status_code=500,
        content=ApiResponse.fail(
            code="ERR_SYS_002",
            message="Lỗi hệ thống nội bộ không xác định. Vui lòng thử lại sau.",
            details=None
        ).model_dump()
    )

# Include Routers
app.include_router(products.router, prefix=settings.API_V1_STR)
app.include_router(categories.router, prefix=settings.API_V1_STR)
app.include_router(bundles.router, prefix=settings.API_V1_STR)
app.include_router(orders.router, prefix=settings.API_V1_STR)
app.include_router(advisor.router, prefix=settings.API_V1_STR)
app.include_router(admin.router, prefix=settings.API_V1_STR)
app.include_router(auth.router, prefix=settings.API_V1_STR)
app.include_router(manager.router, prefix=settings.API_V1_STR)
app.include_router(chain_admin.router, prefix=settings.API_V1_STR)
app.include_router(stores.router, prefix=settings.API_V1_STR)
app.include_router(locations.router, prefix=settings.API_V1_STR)
app.include_router(analytics.router, prefix=settings.API_V1_STR)
app.include_router(reviews.router, prefix=settings.API_V1_STR)
app.include_router(user_features.router, prefix=settings.API_V1_STR)
app.include_router(operations.router, prefix=settings.API_V1_STR)
app.include_router(shipper.router, prefix=settings.API_V1_STR)
app.include_router(preorders.router, prefix=settings.API_V1_STR)

UPLOADS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "uploads")
os.makedirs(os.path.join(UPLOADS_DIR, "avatars"), exist_ok=True)
os.makedirs(os.path.join(UPLOADS_DIR, "shippers"), exist_ok=True)
os.makedirs(os.path.join(UPLOADS_DIR, "products"), exist_ok=True)
app.mount("/uploads", StaticFiles(directory=UPLOADS_DIR), name="uploads")

static_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
os.makedirs(os.path.join(static_dir, "review_media"), exist_ok=True)
app.mount("/static", StaticFiles(directory=static_dir), name="static")

@app.get("/health", tags=["System"])
def health_check():
    return ApiResponse.ok(data={
        "status": "HEALTHY",
        "service": "titan-silicon-api",
        "version": settings.VERSION,
        "database_url": settings.DATABASE_URL.split("://", 1)[0],
        "timestamp": datetime.utcnow().isoformat()
    })

@app.get("/", tags=["System"])
def root():
    return ApiResponse.ok(data={
        "store": "TITAN SILICON — Apple & NVIDIA Ecosystem Flagship",
        "docs_swagger": f"{settings.API_V1_STR}/docs",
        "status": "Online"
    })
