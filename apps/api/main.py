import time
from datetime import datetime
from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError

from core.config import settings
from core.database import Base, engine
from core.envelope import ApiResponse
from core.exceptions import AppException
from routers import products, categories, bundles, orders, advisor, admin, auth, manager, chain_admin, stores

# Create Database tables automatically on startup
Base.metadata.create_all(bind=engine)
def migrate_legacy_schema():
    """Small idempotent migration for the existing SQLite/MySQL databases."""
    from sqlalchemy import inspect, text
    tables = set(inspect(engine).get_table_names())
    additions = {
        "users": {"username": "VARCHAR(100)", "phone": "VARCHAR(30)", "store_id": "VARCHAR(36)", "is_verified": "BOOLEAN DEFAULT 0", "otp_code": "VARCHAR(6)", "otp_expires_at": "DATETIME"},
        "products": {"business_status": "VARCHAR(20) DEFAULT 'ACTIVE'"},
        "orders": {
            "user_id": "VARCHAR(36)",
            "store_id": "VARCHAR(36)",
            "order_otp": "VARCHAR(6)",
            "shipping_priority": "VARCHAR(20) DEFAULT 'NORMAL'",
            "cancelled_at": "DATETIME",
            "cancel_reason": "TEXT",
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

# Validation Error Handler
@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    errors = exc.errors()
    details = [{"field": ".".join(str(loc) for loc in err["loc"]), "msg": err["msg"]} for err in errors]
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content=ApiResponse.fail(
            code="ERR_VAL_001",
            message="Dữ liệu gửi lên không đúng định dạng",
            details=details
        ).model_dump()
    )

# Global Unhandled Exception Handler
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    return JSONResponse(
        status_code=500,
        content=ApiResponse.fail(
            code="ERR_SYS_002",
            message="Lỗi hệ thống nội bộ không xác định",
            details=str(exc)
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
