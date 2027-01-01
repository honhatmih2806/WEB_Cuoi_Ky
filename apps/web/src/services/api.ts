import { Product, Category, Brand, Order, AdvisorRecommendation, StoreInfo, UserProfile } from '../types';
import { SNAPSHOT_PRODUCTS, SNAPSHOT_CATEGORIES } from './snapshotFallback';
import { withCatalogMetadata, withCatalogMetadataList } from './catalogMetadata';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

export function calculateVoucherDiscount(
  voucherCode: string,
  subtotal: number
): { valid: boolean; code: string; discount: number; error?: string } {
  const code = (voucherCode || '').trim().toUpperCase();
  if (!code) return { valid: true, code: '', discount: 0 };
  if (code === 'UTEVIP' || code === 'TITANVIP') {
    return { valid: true, code, discount: Math.min(Math.round(subtotal * 0.05), 2_000_000) };
  }
  if (code === 'LUXURY' || code === 'SYNERGY') {
    return { valid: true, code, discount: Math.min(Math.round(subtotal * 0.10), 5_000_000) };
  }
  if (code === 'UTETECHSTORE') {
    if (subtotal < 20_000_000) {
      return {
        valid: false,
        code,
        discount: 0,
        error: 'Mã UTETECHSTORE áp dụng cho đơn hàng từ 20.000.000đ trở lên.',
      };
    }
    return { valid: true, code, discount: 1_000_000 };
  }
  return {
    valid: false,
    code,
    discount: 0,
    error: 'Mã không hợp lệ. Gợi ý: UTEVIP (giảm 5%, tối đa 2tr), LUXURY (giảm 10%, tối đa 5tr), UTETECHSTORE (giảm 1tr cho đơn ≥ 20tr).',
  };
}

export function isJwtExpired(token?: string | null): boolean {
  if (!token || typeof token !== 'string') return true;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return true;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded));
    if (typeof payload?.exp !== 'number') return true;
    // Treat token as expired 10s before exact boundary to avoid edge races
    return Date.now() >= (payload.exp - 10) * 1000;
  } catch {
    return true;
  }
}

export function clearStoredAuth(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem('utetech_auth');
    window.localStorage.removeItem('utetech_admin_token');
  } catch {}
}

export function getStoredAuth(): AuthUser | null {
  if (typeof window === 'undefined') return null;
  try {
    window.localStorage.removeItem('utetech_admin_token');
    const raw = window.localStorage.getItem('utetech_auth');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthUser;
    if (!parsed?.access_token || isJwtExpired(parsed.access_token)) {
      window.localStorage.removeItem('utetech_auth');
      return null;
    }
    return parsed;
  } catch {
    clearStoredAuth();
    return null;
  }
}

export async function verifyStoredAuth(): Promise<AuthUser | null> {
  const stored = getStoredAuth();
  if (!stored) return null;
  try {
    const res = await fetch(`${API_BASE_URL}/auth/me`, {
      headers: { Authorization: `Bearer ${stored.access_token}` },
      cache: 'no-store',
    });
    if (res.status === 401 || res.status === 403) {
      clearStoredAuth();
      return null;
    }
    if (!res.ok) return stored;
    const json = await res.json();
    if (!json?.success || !json?.data) {
      clearStoredAuth();
      return null;
    }
    const synced: AuthUser = {
      ...stored,
      user_id: json.data.id || stored.user_id,
      email: json.data.email || stored.email,
      full_name: json.data.full_name || stored.full_name,
      role: json.data.role || stored.role,
      store_id: json.data.store_id ?? null,
      avatar_url: json.data.avatar_url ?? null,
    };
    try {
      window.localStorage.setItem('utetech_auth', JSON.stringify(synced));
    } catch {}
    return synced;
  } catch {
    return stored;
  }
}

function getAuthHeader(): Record<string, string> {
  const auth = getStoredAuth();
  if (auth?.access_token) {
    return { Authorization: `Bearer ${auth.access_token}` };
  }
  return {};
}

export interface StoreShortageItem {
  product_id: string;
  product_title: string;
  required_qty: number;
  available_stock: number;
  business_status: string;
  reason: string;
}

export interface StoreAvailabilityItem {
  id: string;
  code: string;
  name: string;
  address: string;
  phone?: string;
  can_fulfill: boolean;
  status_label: string;
  distance_km?: number | null;
  is_recommended?: boolean;
  shortages: StoreShortageItem[];
}

export interface GloballyUnavailableProduct {
  product_id: string;
  product_title: string;
  required_qty: number;
  max_available_stock: number;
  reason: string;
}

export interface StoreAvailabilityResponse {
  any_store_available: boolean;
  recommended_store_id?: string | null;
  routing_note?: string | null;
  location_matched?: boolean;
  globally_unavailable_products: GloballyUnavailableProduct[];
  stores: StoreAvailabilityItem[];
}

export interface LocationOption {
  code: number;
  name: string;
}

export async function fetchProvinces(): Promise<LocationOption[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/locations/provinces`, { cache: 'force-cache' });
    if (!res.ok) return [];
    const json = await res.json();
    return json.data || [];
  } catch {
    return [];
  }
}

export async function fetchDistricts(provinceCode: number): Promise<LocationOption[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/locations/provinces/${provinceCode}/districts`, { cache: 'force-cache' });
    if (!res.ok) return [];
    const json = await res.json();
    return json.data || [];
  } catch {
    return [];
  }
}

export async function fetchWards(districtCode: number): Promise<LocationOption[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/locations/districts/${districtCode}/wards`, { cache: 'force-cache' });
    if (!res.ok) return [];
    const json = await res.json();
    return json.data || [];
  } catch {
    return [];
  }
}

export async function fetchStores(): Promise<StoreInfo[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/stores`, { cache: 'no-store' });
    if (!res.ok) return [];
    const json = await res.json();
    return json.data || [];
  } catch {
    return [];
  }
}

export async function checkStoreAvailability(
  items: { product_id: string; quantity: number }[],
  location?: { province_name?: string; district_name?: string },
  preorderCode?: string
): Promise<StoreAvailabilityResponse | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/stores/availability`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items,
        province_name: location?.province_name || undefined,
        district_name: location?.district_name || undefined,
        preorder_code: preorderCode || undefined,
      }),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json.success ? json.data : null;
  } catch {
    return null;
  }
}

export async function fetchProducts(params: {
  brand_slug?: string;
  category_slug?: string;
  store_id?: string;
  query?: string;
  min_price?: number;
  max_price?: number;
  is_featured?: boolean;
  is_bundle?: boolean;
  sort_by?: string;
  page?: number;
  page_size?: number;
} = {}): Promise<{ data: Product[]; total: number; page: number; page_size: number; is_fallback?: boolean }> {
  const page = params.page || 1;
  const pageSize = params.page_size || 24;
  try {
    const url = new URL(`${API_BASE_URL}/products`);
    if (params.brand_slug && params.brand_slug !== 'all') url.searchParams.set('brand_slug', params.brand_slug);
    if (params.category_slug && params.category_slug !== 'all') url.searchParams.set('category_slug', params.category_slug);
    if (params.store_id) url.searchParams.set('store_id', params.store_id);
    if (params.query) url.searchParams.set('query', params.query);
    if (params.min_price !== undefined) url.searchParams.set('min_price', String(params.min_price));
    if (params.max_price !== undefined) url.searchParams.set('max_price', String(params.max_price));
    if (params.is_featured !== undefined) url.searchParams.set('is_featured', String(params.is_featured));
    if (params.is_bundle !== undefined) url.searchParams.set('is_bundle', String(params.is_bundle));
    if (params.sort_by) url.searchParams.set('sort_by', params.sort_by);
    url.searchParams.set('page', String(page));
    url.searchParams.set('page_size', String(pageSize));

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);
    const res = await fetch(url.toString(), { cache: 'no-store', signal: controller.signal });
    clearTimeout(timeoutId);

    if (!res.ok) throw new Error('API fetch failed');
    const json = await res.json();
    return {
      data: withCatalogMetadataList((json.data || []).map((product: Product) => ({
        ...product,
        marketplace_source: product.source_url ? { label: product.seller_name || 'Shopee listing', url: product.source_url, note: product.source_note } : undefined,
      }))),
      total: json.meta?.total ?? (json.data ? json.data.length : 0),
      page: json.meta?.page ?? page,
      page_size: json.meta?.page_size ?? pageSize,
      is_fallback: false,
    };
  } catch (err) {
    // Graceful fallback to rich local catalog
    let list = [...SNAPSHOT_PRODUCTS];

    if (params.brand_slug && params.brand_slug !== 'all') {
      const bSlug = params.brand_slug.toLowerCase();
      list = list.filter((p) => (p.brand_name || '').toLowerCase().includes(bSlug));
    }

    if (params.category_slug && params.category_slug !== 'all') {
      const cSlug = params.category_slug.toLowerCase();
      if (cSlug === 'laptops') list = list.filter((p) => p.category_name?.includes('Laptops'));
      else if (cSlug === 'smartphones') list = list.filter((p) => p.category_name?.includes('Điện Thoại'));
      else if (cSlug === 'tablets') list = list.filter((p) => p.category_name?.includes('Bảng'));
      else if (cSlug === 'audio') list = list.filter((p) => p.category_name?.includes('Âm Thanh'));
      else if (cSlug === 'monitors') list = list.filter((p) => p.category_name?.includes('Màn Hình'));
      else if (cSlug === 'pc-components') list = list.filter((p) => p.category_name?.includes('Linh Kiện'));
      else if (cSlug === 'memory') list = list.filter((p) => p.category_name?.includes('RAM') || p.category_name?.includes('Bộ nhớ'));
      else if (cSlug === 'consoles') list = list.filter((p) => p.category_name?.includes('Máy Chơi Game'));
      else if (cSlug === 'accessories') list = list.filter((p) => p.category_name?.includes('Phụ Kiện'));
      else if (cSlug === 'bundles') list = list.filter((p) => p.is_bundle);
    }

    if (params.query) {
      const q = params.query.toLowerCase().trim();
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          (p.brand_name || '').toLowerCase().includes(q)
      );
    }

    if (params.min_price !== undefined) {
      list = list.filter((p) => p.price >= params.min_price!);
    }
    if (params.max_price !== undefined) {
      list = list.filter((p) => p.price <= params.max_price!);
    }

    if (params.sort_by === 'price_asc') {
      list.sort((a, b) => a.price - b.price);
    } else if (params.sort_by === 'price_desc') {
      list.sort((a, b) => b.price - a.price);
    } else if (params.sort_by === 'rating') {
      list.sort((a, b) => b.rating - a.rating);
    }

    const start = (page - 1) * pageSize;
    return {
      data: withCatalogMetadataList(list.slice(start, start + pageSize)),
      total: list.length,
      page,
      page_size: pageSize,
      is_fallback: true,
    };
  }
}

export async function fetchProductBySlug(slug: string, storeId?: string): Promise<Product | null> {
  try {
    const url = new URL(`${API_BASE_URL}/products/${slug}`);
    if (storeId) url.searchParams.set('store_id', storeId);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);
    const res = await fetch(url.toString(), { cache: 'no-store', signal: controller.signal });
    clearTimeout(timeoutId);

    if (!res.ok) throw new Error('API fetch failed');
    const json = await res.json();
    return json.data ? withCatalogMetadata({
      ...json.data,
      marketplace_source: json.data.source_url ? { label: json.data.seller_name || 'Shopee listing', url: json.data.source_url, note: json.data.source_note } : undefined,
    }) : null;
  } catch (err) {
    const found = SNAPSHOT_PRODUCTS.find((p) => p.slug === slug);
    return found ? withCatalogMetadata(found) : null;
  }
}

export async function fetchCategories(): Promise<Category[]> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2000);
    const res = await fetch(`${API_BASE_URL}/categories`, { cache: 'no-store', signal: controller.signal });
    clearTimeout(timeoutId);

    if (!res.ok) throw new Error('API fetch failed');
    const json = await res.json();
    return json.data || [];
  } catch (err) {
    return SNAPSHOT_CATEGORIES;
  }
}

export async function fetchBrands(): Promise<Brand[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/brands`, { cache: 'no-store' });
    if (!res.ok) return [];
    const json = await res.json();
    return json.data || [];
  } catch (err) {
    return [];
  }
}

export interface SuggestedStore {
  id: string;
  code: string;
  name: string;
  stock: number;
}

export async function submitCheckout(payload: {
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  shipping_address: string;
  payment_method: string;
  shipping_priority?: 'NORMAL' | 'EXPRESS';
  voucher_code?: string;
  notes?: string;
  items: { product_id: string; quantity: number }[];
  store_id?: string;
  preorder_code?: string;
}): Promise<{ success: boolean; data?: Order; error?: string; suggested_stores?: SuggestedStore[] }> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);
    const res = await fetch(`${API_BASE_URL}/orders/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    const json = await res.json();
    if (!res.ok || !json.success) {
      return {
        success: false,
        error: json.error?.message || 'Lỗi server',
        suggested_stores: json.error?.details?.suggested_stores || undefined,
      };
    }
    return { success: true, data: json.data };
  } catch (err: any) {
    return { success: false, error: err.message || 'Chưa nhận được xác nhận từ máy chủ. Hãy kiểm tra lịch sử đơn hàng trước khi thử lại.' };
  }
}

export async function fetchMyOrders(): Promise<Order[]> {
  const res = await fetch(`${API_BASE_URL}/orders/my-orders`, {
    headers: { ...getAuthHeader() },
    cache: 'no-store',
  });
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json?.error?.message || 'Không thể tải danh sách đơn hàng');
  }
  return json.data || [];
}

export async function cancelMyOrder(orderId: string, reason?: string): Promise<Order> {
  const res = await fetch(`${API_BASE_URL}/orders/${encodeURIComponent(orderId)}/cancel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
    body: JSON.stringify({ reason: reason?.trim() || undefined }),
  });
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json?.error?.message || 'Không thể hủy đơn hàng');
  }
  return json.data;
}

export async function fetchProfile(): Promise<UserProfile> {
  const res = await fetch(`${API_BASE_URL}/auth/me`, {
    headers: { ...getAuthHeader() },
    cache: 'no-store',
  });
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json?.error?.message || 'Không thể tải thông tin tài khoản');
  }
  return json.data;
}

export async function updateProfile(payload: { full_name: string; phone?: string }): Promise<UserProfile> {
  const res = await fetch(`${API_BASE_URL}/auth/profile`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json?.error?.message || 'Không thể cập nhật hồ sơ');
  }
  return json.data;
}

export async function uploadMyAvatar(
  file: File,
  tokenOverride?: string
): Promise<{ avatar_url: string; message: string }> {
  const token = tokenOverride || getStoredAuth()?.access_token;
  if (!token) throw new Error('Vui lòng đăng nhập để tải ảnh đại diện');
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(`${API_BASE_URL}/auth/avatar`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json?.error?.message || 'Không thể tải lên ảnh đại diện');
  }
  try {
    const saved = getStoredAuth();
    if (saved) {
      window.localStorage.setItem(
        'utetech_auth',
        JSON.stringify({ ...saved, avatar_url: json.data.avatar_url })
      );
    }
  } catch {}
  return json.data;
}

export async function deleteMyAvatar(
  tokenOverride?: string
): Promise<{ avatar_url: null; message: string }> {
  const token = tokenOverride || getStoredAuth()?.access_token;
  if (!token) throw new Error('Vui lòng đăng nhập');
  const res = await fetch(`${API_BASE_URL}/auth/avatar`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json?.error?.message || 'Không thể gỡ ảnh đại diện');
  }
  try {
    const saved = getStoredAuth();
    if (saved) {
      window.localStorage.setItem(
        'utetech_auth',
        JSON.stringify({ ...saved, avatar_url: null })
      );
    }
  } catch {}
  return json.data;
}

export async function changePassword(current_password: string, new_password: string): Promise<{ message: string }> {
  const res = await fetch(`${API_BASE_URL}/auth/change-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
    body: JSON.stringify({ current_password, new_password }),
  });
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json?.error?.message || 'Không thể đổi mật khẩu');
  }
  return json.data;
}

export async function trackOrder(orderCode: string): Promise<{ success: boolean; data?: Order; error?: string }> {
  try {
    const authHeaders = getAuthHeader();
    if (!authHeaders.Authorization) {
      return { success: false, error: 'Vui lòng đăng nhập để tra cứu đơn hàng của bạn.' };
    }
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(`${API_BASE_URL}/orders/track/${encodeURIComponent(orderCode)}`, {
      headers: { ...authHeaders },
      cache: 'no-store',
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error?.message || 'Không tìm thấy đơn hàng');
    }
    return { success: true, data: json.data };
  } catch (err: any) {
    return { success: false, error: err.message || 'Không thể tra cứu đơn hàng.' };
  }
}

export async function getAdvisorRecommendation(payload: {
  use_case: string;
  budget_range: string;
  primary_focus: string;
}): Promise<AdvisorRecommendation | null> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2000);
    const res = await fetch(`${API_BASE_URL}/advisor/recommend`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    const json = await res.json();
    if (!res.ok || !json.success) throw new Error('API failed');
    return json.data || null;
  } catch (err) {
    // Intelligent local recommendation fallback
    if (payload.use_case === 'DEEP_LEARNING') {
      return {
        title: 'Trạm Huấn Luyện AI & Quản Trị Mô Hình Di Động',
        subtitle: 'Tối ưu hóa huấn luyện LLM cục bộ, suy luận phân tán & giám sát từ xa',
        matched_iphone: SNAPSHOT_PRODUCTS.find((p) => p.category_name === 'Điện thoại'),
        matched_nvidia: SNAPSHOT_PRODUCTS.find((p) => p.brand_name === 'NVIDIA'),
        synergy_bundle: undefined,
        synergy_reason:
          'Sự kết hợp giữa 32GB GDDR7 kiến trúc NVIDIA Blackwell và vi xử lý Apple A18 Pro 3nm cho phép chạy trực tiếp các mô hình LLaMA-3 70B nội bộ mà không cần thuê đám mây.',
        benchmark_scores: {
          'Năng lực AI TOPS': '3,300 TOPS Blackwell + Neural Engine',
          'Tốc độ suy luận LLM': '115 tokens/giây (LLaMA-3 8B FP16)',
          'Dung lượng VRAM': '32GB GDDR7 bus 512-bit',
        },
        total_savings_vnd: 12990000,
      };
    } else if (payload.use_case === '4K_PRORES_CINEMA') {
      return {
        title: 'Studio Điện Ảnh Di Động & Hậu Kỳ Đồ Họa 8K',
        subtitle: 'Quy trình làm phim chuẩn Academy: Ghi hình Apple Log, Dựng phim DaVinci Studio',
        matched_iphone: SNAPSHOT_PRODUCTS.find((p) => p.category_name === 'Điện thoại'),
        matched_nvidia: SNAPSHOT_PRODUCTS.find((p) => p.brand_name === 'NVIDIA'),
        synergy_bundle: undefined,
        synergy_reason:
          'Quay phim 4K 120fps Dolby Vision Apple Log trực tiếp vào SSD qua cổng Type-C Thunderbolt 5 trên iPhone. Chuyển ngay footage vào trạm GPU để giải mã bằng Dual NVENC AV1 nhanh hơn 3.2 lần.',
        benchmark_scores: {
          'Thời gian xuất file 4K 10 phút': '1 phút 12 giây (Dual NVENC)',
          'Độ sâu màu sắc': '10-bit 4:2:2 Apple Log Cinema',
          'Luồng ProRes đồng thời': '8 luồng 4K không giật lag',
        },
        total_savings_vnd: 12990000,
      };
    } else {
      return {
        title: 'Gaming Đỉnh Cao 4K & Trạm Streamer Chuyên Nghiệp',
        subtitle: 'Full Path Tracing Max Settings kết hợp Webcam Continuity Studio 4K',
        matched_iphone: SNAPSHOT_PRODUCTS.find((p) => p.category_name === 'Điện thoại'),
        matched_nvidia: SNAPSHOT_PRODUCTS.find((p) => p.brand_name === 'NVIDIA'),
        synergy_reason:
          'GPU NVIDIA GeForce RTX kích hoạt công nghệ DLSS 4 và Ray Reconstruction cho trải nghiệm game 4K mượt mà trên 144 FPS. iPhone đóng vai trò webcam studio 4K chất lượng điện ảnh.',
        benchmark_scores: {
          'Khung hình Cyberpunk 4K': '144+ FPS Max Path Tracing',
          'Chất lượng hình ảnh': '4K HDR 60fps Studio Facecam',
          'Khử ồn thông minh': 'NVIDIA Broadcast AI Voice',
        },
        total_savings_vnd: 9990000,
      };
    }
  }
}


// --- Admin & Warehouse DSA APIs ---

export interface AuthUser {
  access_token: string;
  token_type: string;
  user_id: string;
  email: string;
  full_name: string;
  role: 'SUPERADMIN' | 'ADMIN' | 'MANAGER' | 'SHIPPER' | 'USER';
  store_id?: string | null;
  avatar_url?: string | null;
  requires_verification?: boolean;
  email_sent?: boolean;
  dev_otp?: string | null;
}

export async function loginUser(email: string, password: string): Promise<AuthUser> {
  const res = await fetch(`${API_BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email.trim(), password }),
  });
  const json = await res.json();
  if (!res.ok || !json.success) {
    const err = new Error(json?.error?.message || 'Đăng nhập thất bại') as Error & { code?: string };
    err.code = json?.error?.code;
    throw err;
  }
  return json.data;
}

export async function registerUser(email: string, password: string, full_name: string, phone?: string): Promise<AuthUser> {
  const res = await fetch(`${API_BASE_URL}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email.trim(), password, full_name: full_name.trim(), phone }),
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Đăng ký thất bại');
  return json.data;
}

export async function verifyOtp(email: string, otp_code: string): Promise<AuthUser> {
  const res = await fetch(`${API_BASE_URL}/auth/verify-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email.trim(), otp_code: otp_code.trim() }),
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'OTP không hợp lệ');
  return json.data;
}

export async function resendOtp(email: string): Promise<{ email: string; email_sent: boolean; dev_otp?: string | null; message: string }> {
  const res = await fetch(`${API_BASE_URL}/auth/resend-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email.trim() }),
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể gửi lại mã OTP');
  return json.data;
}

export async function requestPasswordReset(identifier: string): Promise<{ masked_email: string; email_sent: boolean; dev_otp?: string | null; message: string }> {
  const res = await fetch(`${API_BASE_URL}/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: identifier.trim() }),
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể gửi mã OTP đặt lại mật khẩu');
  return json.data;
}

export async function confirmPasswordReset(identifier: string, otp_code: string, new_password: string): Promise<{ email: string; message: string }> {
  const res = await fetch(`${API_BASE_URL}/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      identifier: identifier.trim(),
      otp_code: otp_code.trim(),
      new_password,
    }),
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể đặt lại mật khẩu');
  return json.data;
}

export async function fetchAdminDashboard(token: string) {
  const res = await fetch(`${API_BASE_URL}/admin/dashboard`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Lỗi tải thống kê');
  return json.data;
}

export async function fetchAdminWarehouse(
  token: string,
  query = '',
  sortBy = 'stock_asc',
  page = 1,
  pageSize = 50,
  stockFilter = 'ALL'
): Promise<{
  items: any[];
  total: number;
  page: number;
  page_size: number;
  out_of_stock_count: number;
  low_stock_count: number;
  alert_count: number;
  restock_shortage_count: number;
}> {
  const url = new URL(`${API_BASE_URL}/admin/warehouse`);
  if (query.trim()) url.searchParams.set('query', query.trim());
  url.searchParams.set('sort_by', sortBy);
  if (stockFilter && stockFilter !== 'ALL') url.searchParams.set('stock_filter', stockFilter);
  url.searchParams.set('page', String(page));
  url.searchParams.set('page_size', String(pageSize));
  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Lỗi tải kho hàng');
  const items = json.data || [];
  return {
    items,
    total: json.meta?.total ?? items.length,
    page: json.meta?.page ?? page,
    page_size: json.meta?.page_size ?? pageSize,
    out_of_stock_count: json.meta?.out_of_stock_count ?? 0,
    low_stock_count: json.meta?.low_stock_count ?? 0,
    alert_count: json.meta?.alert_count ?? 0,
    restock_shortage_count: json.meta?.restock_shortage_count ?? 0,
  };
}

export interface AdminProductSpecInput {
  spec_group: string;
  spec_key: string;
  spec_value: string;
  order_index?: number;
}

export interface UploadedProductMediaItem {
  url: string;
  media_type: 'image' | 'video';
  filename: string;
  size: number;
}

export async function uploadAdminProductMedia(
  token: string,
  files: File[]
): Promise<UploadedProductMediaItem[]> {
  const form = new FormData();
  files.forEach((f) => form.append('files', f));
  const res = await fetch(`${API_BASE_URL}/admin/products/upload-media`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json?.error?.message || 'Không thể tải lên hình ảnh / video sản phẩm');
  }
  return Array.isArray(json.data?.items) ? json.data.items : [];
}

export async function createAdminProduct(token: string, payload: {
  title: string;
  sku: string;
  brand_slug: string;
  category_slug: string;
  price: number;
  original_price?: number;
  stock: number;
  thumbnail?: string;
  gallery?: string[];
  brief_desc?: string;
  full_desc?: string;
  badge?: string;
  specifications?: AdminProductSpecInput[];
  store_allocations?: { store_id: string; stock: number; business_status?: string }[];
}) {
  const res = await fetch(`${API_BASE_URL}/admin/products`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể thêm sản phẩm');
  return json.data;
}

export async function fetchAdminProductDetails(token: string, productId: string) {
  const res = await fetch(`${API_BASE_URL}/admin/products/${productId}/details`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json?.error?.message || 'Không thể tải chi tiết sản phẩm');
  }
  return json.data;
}

export async function updateAdminProductDetails(
  token: string,
  productId: string,
  payload: {
    title?: string;
    brand_slug?: string;
    category_slug?: string;
    price?: number;
    original_price?: number;
    badge?: string;
    thumbnail?: string;
    gallery?: string[];
    brief_desc?: string;
    full_desc?: string;
    specifications?: AdminProductSpecInput[];
  }
) {
  const res = await fetch(`${API_BASE_URL}/admin/products/${productId}/details`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json?.error?.message || 'Không thể cập nhật chi tiết sản phẩm');
  }
  return json.data;
}

export async function updateAdminProductStock(
  token: string,
  productId: string,
  payload: { stock?: number; price?: number; original_price?: number }
) {
  const res = await fetch(`${API_BASE_URL}/admin/products/${productId}/stock`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể cập nhật tồn kho');
  return json.data;
}

export async function deleteAdminProduct(token: string, productId: string) {
  const res = await fetch(`${API_BASE_URL}/admin/products/${productId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể xóa sản phẩm');
  return json.data;
}

export async function fetchAdminOrders(token: string) {
  const res = await fetch(`${API_BASE_URL}/admin/orders`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Lỗi tải đơn hàng');
  return json.data;
}

export async function updateAdminOrderStatus(token: string, orderId: string, orderStatus: string) {
  const res = await fetch(`${API_BASE_URL}/admin/orders/${orderId}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ order_status: orderStatus }),
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể cập nhật trạng thái đơn');
  return json.data;
}


export async function fetchAdminCrawlStatus(token: string) {
  const res = await fetch(`${API_BASE_URL}/admin/crawl-status`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Lỗi tải tiến độ cào');
  return json.data;
}

// ==================== USER FEATURES: ADDRESSES, DB CART, WISHLIST, RECENTLY VIEWED, RETURNS ====================

export interface UserAddressDTO {
  id: string;
  recipient_name: string;
  phone: string;
  province_name?: string | null;
  district_name?: string | null;
  ward_name?: string | null;
  street_detail?: string | null;
  full_address: string;
  is_default: boolean;
  created_at?: string | null;
}

export interface PromotionDTO {
  id: string;
  code: string;
  name: string;
  discount_type: 'PRODUCT_PERCENT' | 'SHIPPING_PERCENT' | 'FIXED_AMOUNT';
  discount_value: number;
  app_commission_rate: number;
  min_order_amount: number;
  max_discount: number;
  store_id?: string | null;
  is_active?: boolean;
}

export interface ShippingCarrierDTO {
  id: string;
  code: string;
  name: string;
  base_fee: number;
  express_fee: number;
  estimated_days: string;
  is_active?: boolean;
}

export const API_ORIGIN = API_BASE_URL.replace(/\/api\/v1\/?$/, '');

export async function fetchUserAddresses(): Promise<UserAddressDTO[]> {
  const res = await fetch(`${API_BASE_URL}/user/addresses`, { headers: getAuthHeader(), cache: 'no-store' });
  const json = await res.json();
  return json?.success ? (json.data || []) : [];
}

export async function createUserAddress(payload: Omit<UserAddressDTO, 'id' | 'created_at'>): Promise<UserAddressDTO> {
  const res = await fetch(`${API_BASE_URL}/user/addresses`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể lưu địa chỉ');
  return json.data;
}

export async function setDefaultUserAddress(addressId: string) {
  const res = await fetch(`${API_BASE_URL}/user/addresses/${addressId}/default`, {
    method: 'PATCH',
    headers: getAuthHeader(),
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể đặt mặc định');
  return json.data;
}

export async function deleteUserAddress(addressId: string) {
  const res = await fetch(`${API_BASE_URL}/user/addresses/${addressId}`, {
    method: 'DELETE',
    headers: getAuthHeader(),
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể xóa địa chỉ');
  return json.data;
}

export async function fetchDbCart(): Promise<{ id: string; product: Product; quantity: number }[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/user/cart`, { headers: getAuthHeader(), cache: 'no-store' });
    if (!res.ok) return [];
    const json = await res.json();
    return json?.success ? (json.data || []) : [];
  } catch {
    return [];
  }
}

export async function syncDbCart(items: { product_id: string; quantity: number }[]) {
  try {
    const res = await fetch(`${API_BASE_URL}/user/cart/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify({ items }),
    });
    if (!res.ok) return [];
    const json = await res.json();
    return json?.success ? (json.data || []) : [];
  } catch {
    return [];
  }
}

export async function upsertDbCartItem(product_id: string, quantity: number) {
  try {
    const res = await fetch(`${API_BASE_URL}/user/cart/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify({ product_id, quantity }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.success ? json.data : null;
  } catch {
    return null;
  }
}

export async function removeDbCartItem(product_id: string) {
  try {
    const res = await fetch(`${API_BASE_URL}/user/cart/items/${product_id}`, {
      method: 'DELETE',
      headers: getAuthHeader(),
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.success ? json.data : null;
  } catch {
    return null;
  }
}

export async function clearDbCart() {
  try {
    await fetch(`${API_BASE_URL}/user/cart`, { method: 'DELETE', headers: getAuthHeader() });
  } catch {}
}

export async function fetchWishlist(): Promise<{ ids: string[]; products: Product[] }> {
  try {
    const res = await fetch(`${API_BASE_URL}/user/wishlist`, { headers: getAuthHeader(), cache: 'no-store' });
    if (!res.ok) return { ids: [], products: [] };
    const json = await res.json();
    return json?.success ? json.data : { ids: [], products: [] };
  } catch {
    return { ids: [], products: [] };
  }
}

export async function toggleWishlistProduct(productId: string): Promise<{ product_id: string; liked: boolean }> {
  const res = await fetch(`${API_BASE_URL}/user/wishlist/toggle/${productId}`, {
    method: 'POST',
    headers: getAuthHeader(),
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Vui lòng đăng nhập để yêu thích sản phẩm');
  return json.data;
}

export async function fetchRecentlyViewed(): Promise<Product[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/user/recently-viewed`, { headers: getAuthHeader(), cache: 'no-store' });
    if (!res.ok) return [];
    const json = await res.json();
    return json?.success ? (json.data || []) : [];
  } catch {
    return [];
  }
}

export async function recordRecentlyViewed(productId: string) {
  try {
    await fetch(`${API_BASE_URL}/user/recently-viewed/${productId}`, {
      method: 'POST',
      headers: getAuthHeader(),
    });
  } catch {}
}

export async function uploadReviewMedia(file: File): Promise<{ url: string; content_type: string }> {
  const fd = new FormData();
  fd.append('file', file);
  const res = await fetch(`${API_BASE_URL}/products/reviews/upload-media`, {
    method: 'POST',
    headers: getAuthHeader(),
    body: fd,
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể tải tệp lên');
  return json.data;
}

export async function requestOrderReturn(orderId: string, reason: string) {
  const res = await fetch(`${API_BASE_URL}/orders/${orderId}/return-request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
    body: JSON.stringify({ reason }),
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể gửi yêu cầu trả hàng');
  return json.data;
}

export async function fetchActivePromotions(): Promise<PromotionDTO[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/promotions/active`, { cache: 'no-store' });
    const json = await res.json();
    return json?.success ? (json.data || []) : [];
  } catch {
    return [];
  }
}

export async function fetchActiveCarriers(): Promise<ShippingCarrierDTO[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/carriers/active`, { cache: 'no-store' });
    const json = await res.json();
    return json?.success ? (json.data || []) : [];
  } catch {
    return [];
  }
}

// ==================== OPS CRUD (CATEGORIES, PROMOTIONS, CARRIERS, SHIPPERS) ====================

export async function opsFetchCategories(token: string) {
  const res = await fetch(`${API_BASE_URL}/ops/categories`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
  const json = await res.json();
  return json?.success ? (json.data || []) : [];
}
export async function opsCreateCategory(token: string, payload: { name: string; slug?: string; description?: string; icon?: string }) {
  const res = await fetch(`${API_BASE_URL}/ops/categories`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể tạo danh mục');
  return json.data;
}
export async function opsUpdateCategory(token: string, id: string, payload: { name?: string; description?: string; icon?: string }) {
  const res = await fetch(`${API_BASE_URL}/ops/categories/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể cập nhật danh mục');
  return json.data;
}
export async function opsDeleteCategory(token: string, id: string) {
  const res = await fetch(`${API_BASE_URL}/ops/categories/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể xóa danh mục');
  return json.data;
}

export async function opsFetchPromotions(token: string): Promise<PromotionDTO[]> {
  const res = await fetch(`${API_BASE_URL}/ops/promotions`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
  const json = await res.json();
  return json?.success ? (json.data || []) : [];
}
export async function opsCreatePromotion(token: string, payload: any) {
  const res = await fetch(`${API_BASE_URL}/ops/promotions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể tạo khuyến mãi');
  return json.data;
}
export async function opsUpdatePromotion(token: string, id: string, payload: any) {
  const res = await fetch(`${API_BASE_URL}/ops/promotions/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể cập nhật khuyến mãi');
  return json.data;
}
export async function opsDeletePromotion(token: string, id: string) {
  const res = await fetch(`${API_BASE_URL}/ops/promotions/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể xóa khuyến mãi');
  return json.data;
}

export async function opsFetchCarriers(token: string): Promise<ShippingCarrierDTO[]> {
  const res = await fetch(`${API_BASE_URL}/ops/carriers`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
  const json = await res.json();
  return json?.success ? (json.data || []) : [];
}
export async function opsCreateCarrier(token: string, payload: any) {
  const res = await fetch(`${API_BASE_URL}/ops/carriers`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể tạo nhà vận chuyển');
  return json.data;
}
export async function opsUpdateCarrier(token: string, id: string, payload: any) {
  const res = await fetch(`${API_BASE_URL}/ops/carriers/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể cập nhật nhà vận chuyển');
  return json.data;
}
export async function opsDeleteCarrier(token: string, id: string) {
  const res = await fetch(`${API_BASE_URL}/ops/carriers/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể xóa nhà vận chuyển');
  return json.data;
}

export async function opsFetchShippers(
  token: string,
  storeId?: string
): Promise<{
  id: string;
  full_name: string;
  email: string;
  phone?: string;
  store_id?: string | null;
  store_code?: string | null;
  store_name?: string | null;
}[]> {
  const url = new URL(`${API_BASE_URL}/ops/shippers`);
  if (storeId) url.searchParams.set('store_id', storeId);
  const res = await fetch(url.toString(), { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
  const json = await res.json();
  return json?.success ? (json.data || []) : [];
}

export async function opsAssignShipper(token: string, orderId: string, shipperId: string | null) {
  const res = await fetch(`${API_BASE_URL}/ops/orders/${orderId}/assign-shipper`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ shipper_id: shipperId }),
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể phân công shipper');
  return json.data;
}

// ==================== SHIPPER PORTAL ====================

export interface ShipperProfileDTO {
  user_id: string;
  username?: string | null;
  full_name: string;
  email: string;
  phone?: string | null;
  role: string;
  avatar_url?: string | null;
  is_active: boolean;
  created_at?: string | null;
  store_id?: string | null;
  store_code?: string | null;
  store_name?: string | null;
  store_address?: string | null;
  store_phone?: string | null;
  can_edit_store: boolean;
  application?: {
    id: string;
    date_of_birth?: string | null;
    permanent_address: string;
    national_id: string;
    vehicle_type: string;
    vehicle_plate: string;
    work_shift: string;
    experience_note?: string | null;
    portrait_url?: string | null;
    status: string;
    review_note?: string | null;
    reviewed_by_name?: string | null;
    reviewed_by_role?: string | null;
    reviewed_at?: string | null;
    created_at?: string | null;
  } | null;
}

export async function uploadShipperPortrait(file: File): Promise<{ url: string }> {
  const fd = new FormData();
  fd.append('file', file);
  const res = await fetch(`${API_BASE_URL}/shipper/upload-portrait`, {
    method: 'POST',
    body: fd,
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể tải lên ảnh chân dung');
  return json.data;
}

export async function submitShipperApplication(payload: {
  full_name: string;
  email: string;
  phone: string;
  password: string;
  date_of_birth?: string;
  permanent_address: string;
  national_id: string;
  vehicle_type: 'MOTORBIKE' | 'TRUCK';
  vehicle_plate: string;
  work_shift: 'FULL_TIME' | 'PART_TIME';
  experience_note?: string;
  store_id: string;
  portrait_url: string;
}) {
  const res = await fetch(`${API_BASE_URL}/shipper/apply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể nộp hồ sơ ứng tuyển');
  return json.data;
}

export async function fetchShipperProfile(token: string): Promise<ShipperProfileDTO> {
  const res = await fetch(`${API_BASE_URL}/shipper/me`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể tải thông tin hồ sơ Shipper');
  return json.data;
}

export async function fetchShipperOrders(token: string, status?: string): Promise<Order[]> {
  const url = new URL(`${API_BASE_URL}/shipper/orders`);
  if (status) url.searchParams.set('status', status);
  const res = await fetch(url.toString(), { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể tải danh sách đơn giao');
  return json.data || [];
}

export async function fetchShipperStats(token: string) {
  const res = await fetch(`${API_BASE_URL}/shipper/stats`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể tải thống kê shipper');
  return json.data;
}

export async function updateShipperOrderStatus(token: string, orderId: string, order_status: string, note?: string) {
  const res = await fetch(`${API_BASE_URL}/shipper/orders/${orderId}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ order_status, note }),
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể cập nhật trạng thái giao hàng');
  return json.data;
}
