import uuid
from datetime import datetime
from sqlalchemy import (
    Column, String, Text, Boolean, Integer, BigInteger, Float, DateTime, ForeignKey, JSON,
    UniqueConstraint
)
from sqlalchemy.orm import relationship
from core.database import Base

def generate_uuid() -> str:
    return str(uuid.uuid4())


class User(Base):
    __tablename__ = "users"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    email = Column(String(255), unique=True, nullable=False, index=True)
    username = Column(String(100), unique=True, nullable=True, index=True)
    hashed_password = Column(String(255), nullable=False)
    full_name = Column(String(150), nullable=False)
    phone = Column(String(30), unique=True, nullable=True, index=True)
    avatar_url = Column(String(500), nullable=True)
    role = Column(String(20), nullable=False, default="USER", index=True)
    store_id = Column(String(36), ForeignKey("stores.id", ondelete="SET NULL"), nullable=True)
    is_verified = Column(Boolean, nullable=False, default=False)
    otp_code = Column(String(6), nullable=True)
    otp_purpose = Column(String(32), nullable=True)
    otp_expires_at = Column(DateTime, nullable=True)
    otp_attempts = Column(Integer, nullable=False, default=0)
    otp_sent_at = Column(DateTime, nullable=True)
    token_version = Column(Integer, nullable=False, default=1)
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    store = relationship("Store", back_populates="users", foreign_keys=[store_id])

class Store(Base):
    __tablename__ = "stores"
    id = Column(String(36), primary_key=True, default=generate_uuid)
    code = Column(String(30), unique=True, nullable=False, index=True)
    name = Column(String(150), nullable=False)
    address = Column(Text, nullable=False, default="")
    phone = Column(String(30), nullable=True)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    users = relationship("User", back_populates="store", foreign_keys="User.store_id")
    inventories = relationship("StoreInventory", back_populates="store", cascade="all, delete-orphan")

class Brand(Base):
    __tablename__ = "brands"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    name = Column(String(100), nullable=False)
    slug = Column(String(100), unique=True, nullable=False, index=True)
    logo_url = Column(String(500), nullable=True)
    description = Column(Text, nullable=True)

    products = relationship("Product", back_populates="brand", cascade="all, delete-orphan")


class Category(Base):
    __tablename__ = "categories"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    name = Column(String(100), nullable=False)
    slug = Column(String(100), unique=True, nullable=False, index=True)
    description = Column(Text, nullable=True)
    icon = Column(String(50), nullable=True)

    products = relationship("Product", back_populates="category", cascade="all, delete-orphan")


class Product(Base):
    __tablename__ = "products"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    brand_id = Column(String(36), ForeignKey("brands.id", ondelete="SET NULL"), nullable=True)
    category_id = Column(String(36), ForeignKey("categories.id", ondelete="SET NULL"), nullable=True)
    
    title = Column(String(512), nullable=False, index=True)
    slug = Column(String(255), unique=True, nullable=False, index=True)
    sku = Column(String(64), unique=True, nullable=False)
    
    price = Column(BigInteger, nullable=False)              # Giá bán thực tế (VND)
    original_price = Column(BigInteger, nullable=False)     # Giá niêm yết (VND)
    discount_percent = Column(Integer, default=0)
    
    thumbnail = Column(String(500), nullable=False)
    gallery = Column(JSON, default=list)                   # Danh sách ảnh phụ
    brief_desc = Column(Text, nullable=True)
    full_desc = Column(Text, nullable=True)
    
    stock = Column(Integer, default=10)
    sold_count = Column(Integer, default=0)
    rating = Column(Float, default=0.0)
    review_count = Column(Integer, default=0)
    
    is_featured = Column(Boolean, default=False)
    is_bundle = Column(Boolean, default=False)
    badge = Column(String(50), nullable=True)               # e.g., "HOT", "NEW", "AI TOP", "TIẾT KIỆM 12%"
    seller_name = Column(String(255), nullable=True)
    source_url = Column(String(1000), nullable=True)
    source_type = Column(String(50), nullable=True)
    source_note = Column(Text, nullable=True)
    availability = Column(String(30), nullable=True)
    business_status = Column(String(20), nullable=False, default="ACTIVE", index=True)
    observed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    # Relationships
    brand = relationship("Brand", back_populates="products")
    category = relationship("Category", back_populates="products")
    specifications = relationship("ProductSpecification", back_populates="product", cascade="all, delete-orphan", order_by="ProductSpecification.order_index")
    reviews = relationship("Review", back_populates="product", cascade="all, delete-orphan")
    bundle_items = relationship("BundleItem", foreign_keys="BundleItem.bundle_product_id", back_populates="bundle", cascade="all, delete-orphan")


class ProductSpecification(Base):
    __tablename__ = "product_specs"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    spec_group = Column(String(100), nullable=False)       # Hiệu năng, Màn hình, AI & Đồ họa...
    spec_key = Column(String(100), nullable=False)         # Chip, VRAM, CUDA...
    spec_value = Column(String(255), nullable=False)       # A18 Pro, 24GB GDDR6X...
    order_index = Column(Integer, default=0)

    product = relationship("Product", back_populates="specifications")


class BundleItem(Base):
    __tablename__ = "bundle_items"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    bundle_product_id = Column(String(36), ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    item_product_id = Column(String(36), ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    quantity = Column(Integer, default=1)

    bundle = relationship("Product", foreign_keys=[bundle_product_id], back_populates="bundle_items")
    item = relationship("Product", foreign_keys=[item_product_id])


class Order(Base):
    __tablename__ = "orders"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    order_code = Column(String(50), unique=True, nullable=False, index=True)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    store_id = Column(String(36), ForeignKey("stores.id", ondelete="SET NULL"), nullable=True, index=True)
    customer_name = Column(String(150), nullable=False)
    customer_email = Column(String(255), nullable=False)
    customer_phone = Column(String(30), nullable=False)
    shipping_address = Column(Text, nullable=False)
    
    payment_method = Column(String(50), default="COD")     # COD, BANKING_QR, INSTALLMENT_0
    order_status = Column(String(50), default="PENDING")   # PENDING, PROCESSING, SHIPPED, DELIVERED, CANCELLED
    shipping_priority = Column(String(20), nullable=False, default="NORMAL", index=True)  # NORMAL, EXPRESS
    
    total_amount = Column(BigInteger, nullable=False)
    discount_amount = Column(BigInteger, default=0)
    shipping_discount_amount = Column(BigInteger, default=0)
    shipping_fee = Column(BigInteger, default=0)
    final_amount = Column(BigInteger, nullable=False)
    app_commission_amount = Column(BigInteger, default=0)
    voucher_code = Column(String(50), nullable=True)
    carrier_id = Column(String(36), nullable=True)
    carrier_name = Column(String(120), nullable=True)
    shipper_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    notes = Column(Text, nullable=True)
    order_otp = Column(String(6), nullable=True)
    cancelled_at = Column(DateTime, nullable=True)
    cancel_reason = Column(Text, nullable=True)
    return_reason = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    items = relationship("OrderItem", back_populates="order", cascade="all, delete-orphan")
    user = relationship("User", foreign_keys=[user_id])
    store = relationship("Store", foreign_keys=[store_id])
    shipper = relationship("User", foreign_keys=[shipper_id])

class StoreInventory(Base):
    __tablename__ = "store_inventories"
    id = Column(String(36), primary_key=True, default=generate_uuid)
    store_id = Column(String(36), ForeignKey("stores.id", ondelete="CASCADE"), nullable=False)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    stock = Column(Integer, nullable=False, default=0)
    business_status = Column(String(20), nullable=False, default="ACTIVE", index=True)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)
    store = relationship("Store", back_populates="inventories")
    product = relationship("Product")
    __table_args__ = (UniqueConstraint("store_id", "product_id", name="uq_store_product_inventory"),)

class ImportBatch(Base):
    __tablename__ = "import_batches"
    id = Column(String(36), primary_key=True, default=generate_uuid)
    batch_code = Column(String(60), unique=True, nullable=False, index=True)
    source_name = Column(String(255), nullable=False)
    total_items = Column(Integer, nullable=False, default=0)
    category_summary = Column(JSON, nullable=False, default=dict)
    status = Column(String(30), nullable=False, default="COMPLETED")
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    items = relationship("ImportItem", back_populates="batch", cascade="all, delete-orphan")

class ImportItem(Base):
    __tablename__ = "import_items"
    id = Column(String(36), primary_key=True, default=generate_uuid)
    batch_id = Column(String(36), ForeignKey("import_batches.id", ondelete="CASCADE"), nullable=False)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="SET NULL"), nullable=True)
    sku = Column(String(64), nullable=False, index=True)
    product_title = Column(String(512), nullable=False)
    category_name = Column(String(150), nullable=True)
    previous_price = Column(BigInteger, nullable=True)
    new_price = Column(BigInteger, nullable=False)
    price_diff = Column(Float, nullable=True)
    price_diff_percent = Column(Float, nullable=True)
    quantity_added = Column(Integer, nullable=False, default=0)
    batch = relationship("ImportBatch", back_populates="items")

class RestockRequest(Base):
    __tablename__ = "restock_requests"
    id = Column(String(36), primary_key=True, default=generate_uuid)
    store_id = Column(String(36), ForeignKey("stores.id", ondelete="CASCADE"), nullable=False)
    manager_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    requested_qty = Column(Integer, nullable=False)
    status = Column(String(20), nullable=False, default="PENDING", index=True)  # PENDING | IN_TRANSIT | APPROVED | REJECTED
    stock_source = Column(String(20), nullable=True)  # CENTRAL | SUPPLIER
    note = Column(Text, nullable=True)
    estimated_days = Column(Integer, nullable=True)
    expected_arrival_at = Column(DateTime, nullable=True)
    arrived_at = Column(DateTime, nullable=True)
    admin_note = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class OrderItem(Base):
    __tablename__ = "order_items"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    order_id = Column(String(36), ForeignKey("orders.id", ondelete="CASCADE"), nullable=False)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="SET NULL"), nullable=True)
    
    product_title = Column(String(512), nullable=False)
    product_sku = Column(String(64), nullable=False)
    unit_price = Column(BigInteger, nullable=False)
    quantity = Column(Integer, default=1)
    subtotal = Column(BigInteger, nullable=False)

    order = relationship("Order", back_populates="items")
    product = relationship("Product")


class Review(Base):
    __tablename__ = "reviews"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True)
    store_id = Column(String(36), ForeignKey("stores.id", ondelete="SET NULL"), nullable=True, index=True)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    author_name = Column(String(100), nullable=False)
    review_type = Column(String(20), nullable=False, default="REVIEW", index=True)  # REVIEW | QA
    rating = Column(Integer, nullable=True, default=None)  # 1..5 for verified purchase REVIEW; NULL for QA
    comment = Column(Text, nullable=True)
    media_urls = Column(JSON, default=list)
    is_comment_deleted = Column(Boolean, nullable=False, default=False)
    comment_deleted_by = Column(String(120), nullable=True)
    comment_deleted_at = Column(DateTime, nullable=True)
    verified_purchase = Column(Boolean, default=False)
    reply_content = Column(Text, nullable=True)
    replied_by_id = Column(String(36), nullable=True)
    replied_by_name = Column(String(120), nullable=True)
    replied_by_role = Column(String(20), nullable=True)
    replied_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    product = relationship("Product", back_populates="reviews")
    store = relationship("Store")


class UserAddress(Base):
    __tablename__ = "user_addresses"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    recipient_name = Column(String(150), nullable=False)
    phone = Column(String(30), nullable=False)
    province_name = Column(String(120), nullable=True)
    district_name = Column(String(120), nullable=True)
    ward_name = Column(String(120), nullable=True)
    street_detail = Column(String(255), nullable=True)
    full_address = Column(Text, nullable=False)
    is_default = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class CartItem(Base):
    __tablename__ = "cart_items"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    quantity = Column(Integer, nullable=False, default=1)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)
    product = relationship("Product")
    __table_args__ = (UniqueConstraint("user_id", "product_id", name="uq_user_cart_product"),)


class Wishlist(Base):
    __tablename__ = "wishlists"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    product = relationship("Product")
    __table_args__ = (UniqueConstraint("user_id", "product_id", name="uq_user_wishlist_product"),)


class RecentlyViewed(Base):
    __tablename__ = "recently_viewed"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    viewed_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    product = relationship("Product")
    __table_args__ = (UniqueConstraint("user_id", "product_id", name="uq_user_viewed_product"),)


class Promotion(Base):
    __tablename__ = "promotions"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    code = Column(String(50), unique=True, nullable=False, index=True)
    name = Column(String(200), nullable=False)
    discount_type = Column(String(30), nullable=False, default="PRODUCT_PERCENT")  # PRODUCT_PERCENT, SHIPPING_PERCENT, FIXED_AMOUNT
    discount_value = Column(Float, nullable=False, default=5.0)
    app_commission_rate = Column(Float, nullable=False, default=5.0)  # % chiết khấu app cho shop
    min_order_amount = Column(BigInteger, nullable=False, default=0)
    max_discount = Column(BigInteger, nullable=False, default=2000000)
    store_id = Column(String(36), ForeignKey("stores.id", ondelete="SET NULL"), nullable=True)
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class ShippingCarrier(Base):
    __tablename__ = "shipping_carriers"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    code = Column(String(40), unique=True, nullable=False, index=True)
    name = Column(String(150), nullable=False)
    base_fee = Column(BigInteger, nullable=False, default=30000)
    express_fee = Column(BigInteger, nullable=False, default=60000)
    estimated_days = Column(String(60), nullable=False, default="2-3 ngày")
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class ShipperApplication(Base):
    __tablename__ = "shipper_applications"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    store_id = Column(String(36), ForeignKey("stores.id", ondelete="SET NULL"), nullable=True, index=True)
    full_name = Column(String(150), nullable=False)
    email = Column(String(255), nullable=False, index=True)
    phone = Column(String(30), nullable=False)
    date_of_birth = Column(String(20), nullable=True)
    permanent_address = Column(Text, nullable=False)
    national_id = Column(String(20), unique=True, nullable=False, index=True)  # Số CCCD 12 số
    vehicle_type = Column(String(30), nullable=False, default="MOTORBIKE")  # MOTORBIKE | TRUCK
    vehicle_plate = Column(String(30), nullable=False)
    work_shift = Column(String(30), nullable=False, default="FULL_TIME")  # FULL_TIME | PART_TIME
    experience_note = Column(Text, nullable=True)
    portrait_url = Column(String(500), nullable=True)
    status = Column(String(20), nullable=False, default="PENDING", index=True)  # PENDING | APPROVED | REJECTED
    review_note = Column(Text, nullable=True)
    reviewed_by_id = Column(String(36), nullable=True)
    reviewed_by_name = Column(String(120), nullable=True)
    reviewed_by_role = Column(String(20), nullable=True)
    reviewed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    user = relationship("User", foreign_keys=[user_id])
    store = relationship("Store", foreign_keys=[store_id])


class InventoryLog(Base):
    __tablename__ = "inventory_logs"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    action_type = Column(String(40), nullable=False, index=True)  # CREATE_PRODUCT, STOCK_IN, STOCK_ADJUST, RESTOCK_APPROVE, RESTOCK_REJECT, STORE_ALLOCATE, STORE_UNASSIGN, DELETE_PRODUCT, AUTO_IMPORT
    actor_id = Column(String(36), nullable=True)
    actor_name = Column(String(150), nullable=True)
    actor_email = Column(String(255), nullable=True)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="SET NULL"), nullable=True, index=True)
    product_sku = Column(String(64), nullable=True, index=True)
    product_title = Column(String(512), nullable=True)
    store_id = Column(String(36), ForeignKey("stores.id", ondelete="SET NULL"), nullable=True, index=True)
    store_code = Column(String(30), nullable=True)
    store_name = Column(String(150), nullable=True)
    quantity_delta = Column(Integer, nullable=False, default=0)
    prev_central_stock = Column(Integer, nullable=True)
    new_central_stock = Column(Integer, nullable=True)
    prev_price = Column(BigInteger, nullable=True)
    new_price = Column(BigInteger, nullable=True)
    note = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)


class PreOrder(Base):
    __tablename__ = "pre_orders"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    preorder_code = Column(String(40), unique=True, nullable=False, index=True)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    store_id = Column(String(36), ForeignKey("stores.id", ondelete="CASCADE"), nullable=False, index=True)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True)
    quantity = Column(Integer, nullable=False, default=1)
    customer_name = Column(String(150), nullable=False)
    customer_email = Column(String(255), nullable=False)
    customer_phone = Column(String(30), nullable=True)
    note = Column(Text, nullable=True)
    status = Column(String(32), nullable=False, default="PENDING_MANAGER", index=True)
    # PENDING_MANAGER -> FORWARDED_TO_ADMIN -> ADMIN_APPROVED_ETA -> CUSTOMER_NOTIFIED_ETA -> ARRIVED_AT_BRANCH -> READY_TO_PAY -> COMPLETED | REJECTED | CANCELLED
    stock_source = Column(String(20), nullable=True)  # CENTRAL | SUPPLIER
    estimated_days = Column(Integer, nullable=True)
    expected_arrival_at = Column(DateTime, nullable=True)
    arrived_at = Column(DateTime, nullable=True)
    payment_link_sent_at = Column(DateTime, nullable=True)
    payment_deadline_at = Column(DateTime, nullable=True)
    payment_token = Column(String(64), nullable=True, index=True)
    converted_order_id = Column(String(36), ForeignKey("orders.id", ondelete="SET NULL"), nullable=True)
    converted_order_code = Column(String(50), nullable=True)
    manager_note = Column(Text, nullable=True)
    admin_note = Column(Text, nullable=True)
    reject_reason = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    user = relationship("User", foreign_keys=[user_id])
    store = relationship("Store", foreign_keys=[store_id])
    product = relationship("Product", foreign_keys=[product_id])


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    notif_type = Column(String(40), nullable=False, default="INFO", index=True)
    title = Column(String(255), nullable=False)
    message = Column(Text, nullable=False)
    action_url = Column(String(500), nullable=True)
    action_label = Column(String(120), nullable=True)
    related_id = Column(String(36), nullable=True)
    is_read = Column(Boolean, nullable=False, default=False, index=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)
