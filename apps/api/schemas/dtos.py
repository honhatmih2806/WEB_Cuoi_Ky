from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field, EmailStr, field_validator
from core.validators import validate_vietnamese_address, validate_vietnamese_phone

class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=8)
    full_name: str = Field(..., min_length=2, max_length=150)
    phone: str

    @field_validator("phone")
    @classmethod
    def check_required_phone(cls, v: str) -> str:
        return validate_vietnamese_phone(v)

class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1)

class VerifyOtpRequest(BaseModel):
    email: EmailStr
    otp_code: str = Field(..., min_length=6, max_length=6)

class ResendOtpRequest(BaseModel):
    email: EmailStr

class ForgotPasswordRequest(BaseModel):
    identifier: str = Field(..., min_length=2, max_length=255)

class ResetPasswordRequest(BaseModel):
    identifier: str = Field(..., min_length=2, max_length=255)
    otp_code: str = Field(..., min_length=6, max_length=6)
    new_password: str = Field(..., min_length=8, max_length=128)

class UpdateProfileRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    phone: Optional[str] = Field(default=None, max_length=30)

    @field_validator("phone")
    @classmethod
    def check_optional_phone(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not v.strip():
            return None
        return validate_vietnamese_phone(v)

class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1)
    new_password: str = Field(..., min_length=8, max_length=128)

class CancelOrderRequest(BaseModel):
    reason: Optional[str] = Field(default=None, max_length=500)

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user_id: str
    email: EmailStr
    full_name: str
    role: str
    store_id: Optional[str] = None
    avatar_url: Optional[str] = None
    requires_verification: bool = False
    email_sent: bool = False
    dev_otp: Optional[str] = None

# Base & Reference Schemas
class BrandDTO(BaseModel):
    id: str
    name: str
    slug: str
    logo_url: Optional[str] = None
    description: Optional[str] = None

    class Config:
        from_attributes = True

class CategoryDTO(BaseModel):
    id: str
    name: str
    slug: str
    description: Optional[str] = None
    icon: Optional[str] = None
    product_count: int = 0

    class Config:
        from_attributes = True

class SpecificationDTO(BaseModel):
    id: Optional[str] = None
    spec_group: str
    spec_key: str
    spec_value: str
    order_index: int = 0

    class Config:
        from_attributes = True

class ReviewDTO(BaseModel):
    id: str
    product_id: Optional[str] = None
    store_id: Optional[str] = None
    store_code: Optional[str] = None
    store_name: Optional[str] = None
    author_name: str
    review_type: str = "REVIEW"
    rating: Optional[int] = None
    comment: Optional[str] = None
    media_urls: List[str] = []
    is_comment_deleted: bool = False
    comment_deleted_by: Optional[str] = None
    comment_deleted_at: Optional[str] = None
    verified_purchase: bool = False
    reply_content: Optional[str] = None
    replied_by_name: Optional[str] = None
    replied_by_role: Optional[str] = None
    replied_at: Optional[str] = None
    created_at: str

    class Config:
        from_attributes = True

# Product Schemas
class ProductListItemDTO(BaseModel):
    id: str
    title: str
    slug: str
    sku: str
    price: int
    original_price: int
    discount_percent: int
    thumbnail: str
    brief_desc: Optional[str] = None
    stock: int
    chain_stock: int = 0
    sold_count: int = 0
    rating: float
    review_count: int
    is_featured: bool
    is_bundle: bool
    badge: Optional[str] = None
    brand_name: Optional[str] = None
    category_name: Optional[str] = None
    key_specs: Dict[str, str] = {}
    seller_name: Optional[str] = None
    source_url: Optional[str] = None
    source_type: Optional[str] = None
    source_note: Optional[str] = None
    availability: Optional[str] = None
    business_status: str = "ACTIVE"
    observed_at: Optional[str] = None

    class Config:
        from_attributes = True

class ProductDetailDTO(ProductListItemDTO):
    gallery: List[str] = []
    full_desc: Optional[str] = None
    specifications: List[SpecificationDTO] = []
    reviews: List[ReviewDTO] = []
    bundle_components: List[ProductListItemDTO] = []

    class Config:
        from_attributes = True

# Cart & Order Schemas
class CartItemInput(BaseModel):
    product_id: str
    quantity: int = Field(default=1, ge=1)

class CheckoutInput(BaseModel):
    customer_name: str = Field(..., min_length=2)
    customer_email: EmailStr
    customer_phone: str
    shipping_address: str
    payment_method: str = Field(default="COD") # COD, BANKING_QR, INSTALLMENT_0
    shipping_priority: str = Field(default="NORMAL", pattern="^(NORMAL|EXPRESS)$")
    voucher_code: Optional[str] = None
    carrier_id: Optional[str] = None
    notes: Optional[str] = None
    items: List[CartItemInput] = Field(..., min_items=1)
    store_id: Optional[str] = None
    preorder_code: Optional[str] = None

    @field_validator("customer_phone")
    @classmethod
    def check_customer_phone(cls, v: str) -> str:
        return validate_vietnamese_phone(v)

    @field_validator("shipping_address")
    @classmethod
    def check_shipping_address(cls, v: str) -> str:
        return validate_vietnamese_address(v)

class OrderItemDTO(BaseModel):
    id: str
    product_id: Optional[str]
    product_title: str
    product_sku: str
    product_slug: Optional[str] = None
    product_thumbnail: Optional[str] = None
    unit_price: int
    quantity: int
    subtotal: int

    class Config:
        from_attributes = True

class OrderDTO(BaseModel):
    id: str
    order_code: str
    store_id: Optional[str] = None
    store_name: Optional[str] = None
    customer_name: str
    customer_email: str
    customer_phone: str
    shipping_address: str
    payment_method: str
    order_status: str
    shipping_priority: str = "NORMAL"
    total_amount: int
    discount_amount: int
    shipping_fee: int = 0
    final_amount: int
    app_commission_amount: int = 0
    voucher_code: Optional[str] = None
    carrier_id: Optional[str] = None
    carrier_name: Optional[str] = None
    shipper_id: Optional[str] = None
    shipper_name: Optional[str] = None
    notes: Optional[str] = None
    cancelled_at: Optional[str] = None
    cancel_reason: Optional[str] = None
    return_reason: Optional[str] = None
    created_at: str
    items: List[OrderItemDTO] = []

    class Config:
        from_attributes = True

# AI Synergy Advisor Schemas
class AdvisorRequest(BaseModel):
    use_case: str = Field(default="DEEP_LEARNING") # DEEP_LEARNING, 4K_PRORES_CINEMA, GAMING_STREAMING, MOBILE_EDGE_AI
    budget_range: str = Field(default="HIGH")       # MID, HIGH, ULTRA
    primary_focus: str = Field(default="BOTH")      # IPHONE, NVIDIA, BOTH

class AdvisorRecommendationDTO(BaseModel):
    title: str
    subtitle: str
    matched_iphone: Optional[ProductListItemDTO] = None
    matched_nvidia: Optional[ProductListItemDTO] = None
    synergy_bundle: Optional[ProductListItemDTO] = None
    synergy_reason: str
    benchmark_scores: Dict[str, Any]
    total_savings_vnd: int
