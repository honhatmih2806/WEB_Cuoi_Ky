export interface Specification {
  id?: string;
  spec_group: string;
  spec_key: string;
  spec_value: string;
  order_index?: number;
}

export interface Review {
  id: string;
  product_id?: string;
  store_id?: string | null;
  store_code?: string | null;
  store_name?: string | null;
  author_name: string;
  review_type?: 'REVIEW' | 'QA' | string;
  rating: number | null;
  comment: string | null;
  media_urls?: string[];
  is_comment_deleted?: boolean;
  comment_deleted_by?: string | null;
  comment_deleted_at?: string | null;
  verified_purchase: boolean;
  reply_content?: string | null;
  replied_by_name?: string | null;
  replied_by_role?: string | null;
  replied_at?: string | null;
  created_at: string;
}

export interface StoreRatingSummary {
  store_id: string;
  store_code: string;
  store_name: string;
  avg_rating: number;
  rating_count: number;
  qa_count: number;
}

export interface Product {
  business_status?: 'ACTIVE' | 'PAUSED' | 'DISCONTINUED';
  id: string;
  title: string;
  slug: string;
  sku: string;
  official_source?: {
    label: string;
    url: string;
    kind: 'manufacturer' | 'authorized-distributor' | 'internal';
  };
  data_status?: 'verified' | 'needs_review';
  availability?: 'listed' | 'sold_out' | 'preorder' | 'not_reported';
  marketplace_source?: {
    label: string;
    url: string;
    note?: string;
  };
  seller_name?: string;
  source_url?: string;
  source_type?: string;
  source_note?: string;
  observed_at?: string;
  price: number;
  original_price: number;
  discount_percent: number;
  thumbnail: string;
  brief_desc?: string;
  full_desc?: string;
  stock: number;
  chain_stock?: number;
  sold_count?: number;
  rating: number;
  review_count: number;
  is_featured: boolean;
  is_bundle: boolean;
  badge?: string;
  brand_name?: string;
  category_name?: string;
  key_specs?: Record<string, string>;
  gallery?: string[];
  specifications?: Specification[];
  reviews?: Review[];
  bundle_components?: Product[];
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  icon?: string;
  product_count: number;
}

export interface Brand {
  id: string;
  name: string;
  slug: string;
  logo_url?: string;
  description?: string;
}

export interface CartItem {
  product: Product;
  quantity: number;
}

export interface OrderItem {
  id: string;
  product_id?: string;
  product_title: string;
  product_sku: string;
  product_slug?: string | null;
  product_thumbnail?: string | null;
  unit_price: number;
  quantity: number;
  subtotal: number;
}

export interface StoreInfo {
  id: string;
  code: string;
  name: string;
  address: string;
  phone?: string | null;
  is_active: boolean;
}

export interface UserProfile {
  id: string;
  username?: string | null;
  email: string;
  full_name: string;
  phone?: string | null;
  avatar_url?: string | null;
  role: 'SUPERADMIN' | 'ADMIN' | 'MANAGER' | 'SHIPPER' | 'USER';
  store_id?: string | null;
  is_verified: boolean;
  created_at?: string | null;
}

export interface Order {
  id: string;
  order_code: string;
  store_id?: string | null;
  store_name?: string | null;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  shipping_address: string;
  payment_method: string;
  order_status: string;
  shipping_priority?: 'NORMAL' | 'EXPRESS' | string;
  total_amount: number;
  discount_amount: number;
  shipping_fee?: number;
  final_amount: number;
  app_commission_amount?: number;
  voucher_code?: string;
  carrier_id?: string | null;
  carrier_name?: string | null;
  shipper_id?: string | null;
  shipper_name?: string | null;
  notes?: string;
  cancelled_at?: string | null;
  cancel_reason?: string | null;
  return_reason?: string | null;
  created_at: string;
  items: OrderItem[];
}

export interface AdvisorRecommendation {
  title: string;
  subtitle: string;
  matched_iphone?: Product;
  matched_nvidia?: Product;
  synergy_bundle?: Product;
  synergy_reason: string;
  benchmark_scores: Record<string, any>;
  total_savings_vnd: number;
}
