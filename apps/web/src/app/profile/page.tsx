'use client';

import React, { useEffect, useState } from 'react';
import {
  CalendarClock,
  Camera,
  EyeOff,
  Heart,
  KeyRound,
  MapPin,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Star,
  Store as StoreIcon,
  User as UserIcon,
  X,
} from 'lucide-react';
import { Order, Product, UserProfile } from '../../types';
import {
  API_ORIGIN,
  cancelMyOrder,
  changePassword,
  createUserAddress,
  deleteUserAddress,
  fetchDistricts,
  fetchMyOrders,
  fetchProfile,
  fetchProvinces,
  fetchRecentlyViewed,
  fetchUserAddresses,
  fetchWards,
  fetchWishlist,
  getStoredAuth,
  LocationOption,
  requestOrderReturn,
  setDefaultUserAddress,
  toggleWishlistProduct,
  updateProfile,
  uploadReviewMedia,
  UserAddressDTO,
} from '../../services/api';
import { formatCurrency } from '../../components/ProductCard';
import { ProductImage } from '../../components/ProductImage';
import { getOrderStatusMeta, OrderStatusProgress } from '../../components/OrderStatusProgress';
import { AvatarUploadModal, UserAvatar } from '../../components/UserAvatar';
import { NotificationBell } from '../../components/NotificationBell';
import { sanitizePhoneInput, validateStreetAddress, validateVietnamesePhone } from '../../services/validation';
import { usePortalUrls } from '../../services/portalUrls';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

interface MyReviewItem {
  id: string;
  product_id: string;
  product_title?: string;
  product_sku?: string;
  product_slug?: string;
  product_thumbnail?: string;
  store_id: string | null;
  store_code: string | null;
  store_name: string | null;
  author_name: string;
  review_type: 'REVIEW' | 'QA' | string;
  rating: number | null;
  comment: string | null;
  is_comment_deleted: boolean;
  reply_content: string | null;
  replied_by_name: string | null;
  replied_by_role: string | null;
  replied_at: string | null;
  created_at: string;
}

interface MyReviewSummary {
  total: number;
  replied_count: number;
  pending_count: number;
  reviews_count: number;
  qa_count: number;
}

interface MyPreOrderItem {
  id: string;
  preorder_code: string;
  product_id: string;
  product_title: string;
  product_sku: string;
  product_slug: string;
  product_price: number;
  product_thumbnail: string;
  store_id: string;
  store_code: string;
  store_name: string;
  quantity: number;
  status: string;
  customer_note?: string | null;
  manager_note?: string | null;
  admin_note?: string | null;
  estimated_days?: number | null;
  expected_arrival_at?: string | null;
  arrived_at?: string | null;
  payment_link_sent_at?: string | null;
  payment_deadline_at?: string | null;
  is_payment_overdue?: boolean;
  days_remaining?: number;
  reject_reason?: string | null;
  converted_order_code?: string | null;
  payment_url?: string | null;
  created_at?: string | null;
}

const PREORDER_STATUS_UI: Record<string, { label: string; cls: string; step: number }> = {
  PENDING_MANAGER: {
    label: 'Chờ Manager chi nhánh tiếp nhận',
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
    step: 1,
  },
  FORWARDED_TO_ADMIN: {
    label: 'Manager đã chuyển lên Kho Tổng (Admin)',
    cls: 'bg-blue-50 text-blue-800 border-blue-200',
    step: 1,
  },
  ADMIN_APPROVED_ETA: {
    label: 'Admin đã duyệt · Chờ chi nhánh báo ngày',
    cls: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    step: 2,
  },
  CUSTOMER_NOTIFIED_ETA: {
    label: 'Đã chốt ngày hàng về dự kiến',
    cls: 'bg-sky-50 text-sky-800 border-sky-200',
    step: 2,
  },
  ARRIVED_AT_BRANCH: {
    label: 'Hàng đã về chi nhánh · Chờ gửi Link thanh toán',
    cls: 'bg-teal-50 text-teal-800 border-teal-200',
    step: 3,
  },
  READY_TO_PAY: {
    label: 'Hàng đã về! Sẵn sàng thanh toán',
    cls: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    step: 4,
  },
  COMPLETED: {
    label: 'Đã thanh toán hoàn tất',
    cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    step: 4,
  },
  REJECTED: {
    label: 'Từ chối',
    cls: 'bg-rose-50 text-rose-700 border-rose-200',
    step: 0,
  },
  CANCELLED: {
    label: 'Đã hủy',
    cls: 'bg-slate-100 text-slate-600 border-slate-200',
    step: 0,
  },
};

export default function UserProfilePage() {
  const portalUrls = usePortalUrls();
  const [activeTab, setActiveTab] = useState<'orders' | 'preorders' | 'qa' | 'addresses' | 'saved' | 'info' | 'password'>('orders');
  const [sidebarMode, setSidebarMode] = useState<'expanded' | 'collapsed' | 'hidden'>('expanded');

  const updateSidebarMode = (mode: 'expanded' | 'collapsed' | 'hidden') => {
    setSidebarMode(mode);
    try {
      localStorage.setItem('utetech_profile_sidebar_mode', mode);
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    try {
      const savedMode = localStorage.getItem('utetech_profile_sidebar_mode');
      if (savedMode === 'expanded' || savedMode === 'collapsed' || savedMode === 'hidden') {
        setSidebarMode(savedMode);
      }
    } catch {
      // ignore storage errors
    }
  }, []);
  const [authToken, setAuthToken] = useState<string>('');
  const [myPreOrders, setMyPreOrders] = useState<MyPreOrderItem[]>([]);
  const [loadingPreOrders, setLoadingPreOrders] = useState<boolean>(false);
  const [focusedPreOrderId, setFocusedPreOrderId] = useState<string>('');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('ALL');
  const [addresses, setAddresses] = useState<UserAddressDTO[]>([]);
  const [wishlistProducts, setWishlistProducts] = useState<Product[]>([]);
  const [recentlyViewed, setRecentlyViewed] = useState<Product[]>([]);
  const [myReviews, setMyReviews] = useState<MyReviewItem[]>([]);
  const [myReviewSummary, setMyReviewSummary] = useState<MyReviewSummary>({
    total: 0,
    replied_count: 0,
    pending_count: 0,
    reviews_count: 0,
    qa_count: 0,
  });
  const [qaFilter, setQaFilter] = useState<'ALL' | 'REPLIED' | 'PENDING' | 'REVIEW' | 'QA'>('ALL');
  const [loadingQa, setLoadingQa] = useState<boolean>(false);
  const [loading, setLoading] = useState(true);
  const [notSignedIn, setNotSignedIn] = useState(false);

  // Address form states
  const [provinces, setProvinces] = useState<LocationOption[]>([]);
  const [districts, setDistricts] = useState<LocationOption[]>([]);
  const [wards, setWards] = useState<LocationOption[]>([]);
  const [addrForm, setAddrForm] = useState({
    recipient_name: '',
    phone: '',
    province_code: '',
    district_code: '',
    ward_code: '',
    street_detail: '',
    is_default: false,
  });

  // Return/Refund modal state
  const [returnTarget, setReturnTarget] = useState<Order | null>(null);
  const [returnReason, setReturnReason] = useState('');

  // Profile edit form
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [showAvatarModal, setShowAvatarModal] = useState(false);

  // Change password form
  const [currentPass, setCurrentPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');

  // Cancel modal state
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [busy, setBusy] = useState(false);

  // Review modal state (>= 50 chars + images/videos)
  const [reviewTarget, setReviewTarget] = useState<{
    orderCode: string;
    storeId?: string | null;
    storeName?: string | null;
    productId: string;
    productTitle: string;
  } | null>(null);
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [reviewComment, setReviewComment] = useState<string>('');
  const [reviewMediaUrls, setReviewMediaUrls] = useState<string[]>([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [reviewedMap, setReviewedMap] = useState<Record<string, boolean>>({});

  const [toast, setToast] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const notify = (msg: string, isErr = false) => {
    if (isErr) {
      setErrorMsg(msg);
      setTimeout(() => setErrorMsg(''), 4000);
    } else {
      setToast(msg);
      setTimeout(() => setToast(''), 3500);
    }
  };

  const loadMyReviews = async (tokenOverride?: string) => {
    const tokenToUse = tokenOverride || getStoredAuth()?.access_token;
    if (!tokenToUse) return;
    setLoadingQa(true);
    try {
      const res = await fetch(`${API_BASE}/reviews/my`, {
        headers: { Authorization: `Bearer ${tokenToUse}` },
        cache: 'no-store',
      });
      const json = await res.json();
      if (res.ok && json?.success && json.data) {
        const list = Array.isArray(json.data.items) ? json.data.items : [];
        setMyReviews(list);
        // Hydrate reviewedMap from persistent star ratings so F5 does not re-enable "★ Đánh giá"
        setReviewedMap((prev) => {
          const next = { ...prev };
          list.forEach((rv: any) => {
            if (rv.rating != null && rv.product_id) {
              next[`prod:${rv.product_id}:${rv.store_id || ''}`] = true;
              next[`prod:${rv.product_id}`] = true;
            }
          });
          return next;
        });
        setMyReviewSummary(
          json.data.summary || {
            total: 0,
            replied_count: 0,
            pending_count: 0,
            reviews_count: 0,
            qa_count: 0,
          }
        );
      }
    } catch {
      // non-blocking
    } finally {
      setLoadingQa(false);
    }
  };

  const loadMyPreOrders = async (tokenOverride?: string) => {
    const tokenToUse = tokenOverride || getStoredAuth()?.access_token;
    if (!tokenToUse) return;
    setLoadingPreOrders(true);
    try {
      const res = await fetch(`${API_BASE}/preorders/my`, {
        headers: { Authorization: `Bearer ${tokenToUse}` },
        cache: 'no-store',
      });
      const json = await res.json();
      if (res.ok && json?.success) {
        setMyPreOrders(Array.isArray(json.data) ? json.data : []);
      }
    } catch {
      // non-blocking
    } finally {
      setLoadingPreOrders(false);
    }
  };

  const handleCancelPreOrder = async (po: MyPreOrderItem) => {
    const tokenToUse = authToken || getStoredAuth()?.access_token;
    if (!tokenToUse) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/preorders/${po.id}/cancel`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenToUse}` },
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Không thể hủy đơn đặt trước');
      }
      notify(`Đã hủy yêu cầu đặt trước ${po.preorder_code}.`);
      await loadMyPreOrders(tokenToUse);
    } catch (err: any) {
      notify(err.message || 'Lỗi hủy đặt trước', true);
    } finally {
      setBusy(false);
    }
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      const stored = getStoredAuth();
      if (!stored) {
        setNotSignedIn(true);
        setLoading(false);
        return;
      }
      setAuthToken(stored.access_token);
      const [me, myOrders, myAddrs, myWish, myViewed, provs] = await Promise.all([
        fetchProfile(),
        fetchMyOrders(),
        fetchUserAddresses(),
        fetchWishlist(),
        fetchRecentlyViewed(),
        fetchProvinces(),
      ]);
      setProfile(me);
      setFullName(me.full_name || '');
      setPhone(me.phone || '');
      setOrders(myOrders);
      setAddresses(myAddrs);
      setWishlistProducts(myWish.products || []);
      setRecentlyViewed(myViewed || []);
      setProvinces(provs || []);
      setAddrForm((prev) => ({ ...prev, recipient_name: me.full_name || '', phone: me.phone || '' }));
      setNotSignedIn(false);
      loadMyReviews(stored.access_token);
      loadMyPreOrders(stored.access_token);
    } catch (err: any) {
      const msg = String(err?.message || '');
      const lower = msg.toLowerCase();
      if (
        lower.includes('đăng nhập') ||
        lower.includes('token') ||
        lower.includes('hết hạn') ||
        lower.includes('không còn hoạt động') ||
        lower.includes('bị khóa') ||
        lower.includes('401') ||
        lower.includes('403')
      ) {
        localStorage.removeItem('utetech_auth');
        setAuthToken('');
        setProfile(null);
        setNotSignedIn(true);
        setErrorMsg(msg || 'Phiên đăng nhập đã hết hạn hoặc tài khoản không còn hoạt động. Vui lòng đăng nhập lại.');
      } else {
        notify(msg || 'Không thể tải dữ liệu hồ sơ', true);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get('tab');
      const focusParam = params.get('focus');
      if (focusParam) {
        setFocusedPreOrderId(focusParam);
      }
      if (
        tabParam === 'qa' ||
        tabParam === 'preorders' ||
        tabParam === 'orders' ||
        tabParam === 'addresses' ||
        tabParam === 'saved' ||
        tabParam === 'info' ||
        tabParam === 'password'
      ) {
        setActiveTab(tabParam);
      }
    }
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedPhone = phone.trim();
    if (profile?.phone && !trimmedPhone) {
      notify('Không thể xóa trắng số điện thoại của tài khoản đã đăng ký SĐT.', true);
      return;
    }
    if (trimmedPhone) {
      const phoneCheck = validateVietnamesePhone(trimmedPhone);
      if (!phoneCheck.valid) {
        notify(phoneCheck.error || 'Số điện thoại không hợp lệ', true);
        return;
      }
    }
    setBusy(true);
    setErrorMsg('');
    try {
      const updated = await updateProfile({ full_name: fullName.trim(), phone: trimmedPhone || undefined });
      setProfile(updated);
      try {
        const saved = JSON.parse(localStorage.getItem('utetech_auth') || '{}');
        if (saved?.access_token) {
          saved.full_name = updated.full_name;
          localStorage.setItem('utetech_auth', JSON.stringify(saved));
        }
      } catch {}
      notify('Đã cập nhật thông tin tài khoản thành công!');
    } catch (err: any) {
      notify(err.message || 'Không thể cập nhật thông tin', true);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    const stored = getStoredAuth();
    if (!stored?.access_token) {
      notify('Vui lòng đăng nhập lại để gửi đánh giá', true);
      return;
    }
    if (reviewComment.trim().length < 3) {
      notify(`Bình luận phải có tối thiểu 3 ký tự (hiện tại ${reviewComment.trim().length}/3 ký tự)`, true);
      return;
    }
    setBusy(true);
    try {
      const endpoint = reviewTarget.storeId
        ? `${API_BASE}/reviews/product/${reviewTarget.productId}`
        : `${API_BASE}/products/${reviewTarget.productId}/reviews`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${stored.access_token}`,
        },
        body: JSON.stringify({
          store_id: reviewTarget.storeId || undefined,
          rating: reviewRating,
          comment: reviewComment.trim(),
          media_urls: reviewMediaUrls,
        }),
      });
      const json = await res.json();
      if (!res.ok || json?.success === false) {
        throw new Error(json?.error?.message || 'Không thể gửi đánh giá');
      }
      setReviewedMap((prev) => ({
        ...prev,
        [`${reviewTarget.orderCode}:${reviewTarget.productId}`]: true,
        [`prod:${reviewTarget.productId}:${reviewTarget.storeId || ''}`]: true,
        [`prod:${reviewTarget.productId}`]: true,
      }));
      notify('Cảm ơn bạn đã đánh giá sao vàng cho sản phẩm! Đánh giá đã được ghi nhận.');
      setReviewTarget(null);
      setReviewRating(5);
      setReviewComment('');
      setReviewMediaUrls([]);
      loadMyReviews(stored.access_token);
    } catch (err: any) {
      notify(err?.message || 'Lỗi gửi đánh giá sản phẩm', true);
    } finally {
      setBusy(false);
    }
  };

  const handleUploadReviewFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploadingMedia(true);
    try {
      const uploaded: string[] = [];
      for (const f of Array.from(files).slice(0, 5 - reviewMediaUrls.length)) {
        const res = await uploadReviewMedia(f);
        uploaded.push(res.url);
      }
      setReviewMediaUrls((prev) => [...prev, ...uploaded].slice(0, 5));
    } catch (err: any) {
      notify(err.message || 'Lỗi tải ảnh/video', true);
    } finally {
      setUploadingMedia(false);
      e.target.value = '';
    }
  };

  const handleCreateAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    const pName = provinces.find((p) => String(p.code) === addrForm.province_code)?.name || '';
    const dName = districts.find((d) => String(d.code) === addrForm.district_code)?.name || '';
    const wName = wards.find((w) => String(w.code) === addrForm.ward_code)?.name || '';
    if (!pName || !dName || !wName || !addrForm.street_detail.trim()) {
      notify('Vui lòng chọn đầy đủ Tỉnh/Thành, Quận/Huyện, Phường/Xã và số nhà', true);
      return;
    }
    const phoneCheck = validateVietnamesePhone(addrForm.phone);
    if (!phoneCheck.valid) {
      notify(phoneCheck.error || 'Số điện thoại nhận hàng không hợp lệ', true);
      return;
    }
    const streetCheck = validateStreetAddress(addrForm.street_detail);
    if (!streetCheck.valid) {
      notify(streetCheck.error || 'Địa chỉ số nhà/tên đường không hợp lệ', true);
      return;
    }
    setBusy(true);
    try {
      await createUserAddress({
        recipient_name: addrForm.recipient_name.trim(),
        phone: addrForm.phone.trim(),
        province_name: pName,
        district_name: dName,
        ward_name: wName,
        street_detail: addrForm.street_detail.trim(),
        full_address: [addrForm.street_detail.trim(), wName, dName, pName].join(', '),
        is_default: addrForm.is_default,
      });
      setAddresses(await fetchUserAddresses());
      setAddrForm((prev) => ({ ...prev, street_detail: '', is_default: false }));
      notify('Đã thêm địa chỉ nhận hàng mới!');
    } catch (err: any) {
      notify(err.message || 'Không thể lưu địa chỉ', true);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmReturnOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnTarget) return;
    setBusy(true);
    try {
      const updated = await requestOrderReturn(returnTarget.id, returnReason);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      setReturnTarget(null);
      setReturnReason('');
      notify(`Đã gửi yêu cầu Trả hàng - Hoàn tiền cho đơn ${updated.order_code}.`);
    } catch (err: any) {
      notify(err.message || 'Không thể gửi yêu cầu trả hàng', true);
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (currentPass === newPass) {
      notify('Mật khẩu mới phải khác mật khẩu hiện tại', true);
      return;
    }
    if (newPass !== confirmPass) {
      notify('Mật khẩu xác nhận không khớp với mật khẩu mới', true);
      return;
    }
    setBusy(true);
    setErrorMsg('');
    try {
      const res: any = await changePassword(currentPass, newPass);
      if (res?.access_token) {
        try {
          const saved = getStoredAuth();
          if (saved) {
            saved.access_token = res.access_token;
            localStorage.setItem('utetech_auth', JSON.stringify(saved));
            setAuthToken(res.access_token);
          }
        } catch {}
      }
      setCurrentPass('');
      setNewPass('');
      setConfirmPass('');
      notify(res.message || 'Đổi mật khẩu thành công!');
    } catch (err: any) {
      notify(err.message || 'Không thể đổi mật khẩu', true);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmCancelOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const updated = await cancelMyOrder(cancelTarget.id, cancelReason);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      setCancelTarget(null);
      setCancelReason('');
      notify(`Đã hủy đơn ${updated.order_code} và hoàn trả tồn kho về chi nhánh.`);
    } catch (err: any) {
      notify(err.message || 'Không thể hủy đơn hàng', true);
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('utetech_auth');
    localStorage.removeItem('utetech_admin_token');
    window.location.href = '/';
  };

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center p-4">
        <p className="text-sm text-brand-slate animate-pulse">Đang tải hồ sơ tài khoản...</p>
      </main>
    );
  }

  if (notSignedIn || !profile) {
    return (
      <main className="min-h-screen flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-brand-slate/20 rounded-2xl p-8 text-center space-y-4 shadow-sm">
          <span className="inline-block text-xs font-bold tracking-widest uppercase px-2.5 py-1 bg-brand-dark text-white rounded">
            TÀI KHOẢN KHÁCH HÀNG
          </span>
          <h1 className="text-xl font-extrabold text-brand-dark">Vui lòng đăng nhập</h1>
          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
              {errorMsg}
            </div>
          )}
          <p className="text-sm text-brand-slate leading-relaxed">
            Đăng nhập tài khoản ProtechStore để xem thông tin cá nhân, theo dõi toàn bộ đơn hàng đã đặt và hủy đơn khi cần.
          </p>
          <a
            href="/"
            className="inline-block w-full py-2.5 bg-brand-accent hover:bg-brand-accentHover text-white text-sm font-bold rounded-lg transition"
          >
            Quay về Trang Chủ để Đăng Nhập
          </a>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen text-brand-dark">
      {/* Header */}
      <header className="bg-brand-dark text-white border-b border-brand-navy sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-4 lg:px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() =>
                updateSidebarMode(
                  sidebarMode === 'hidden'
                    ? 'expanded'
                    : sidebarMode === 'expanded'
                    ? 'collapsed'
                    : 'hidden'
                )
              }
              className="p-2 rounded-lg border border-brand-slate/40 bg-brand-navy hover:bg-brand-slate/40 hover:border-brand-accent text-brand-light transition"
              title={
                sidebarMode === 'expanded'
                  ? 'Thu gọn thanh danh mục'
                  : sidebarMode === 'collapsed'
                  ? 'Ẩn hoàn toàn thanh danh mục'
                  : 'Hiện thanh danh mục tài khoản'
              }
              aria-label="Đổi chế độ thanh danh mục"
            >
              {sidebarMode === 'hidden' ? (
                <Menu className="w-4 h-4 text-brand-accent" />
              ) : sidebarMode === 'collapsed' ? (
                <PanelLeftOpen className="w-4 h-4 text-brand-accent" />
              ) : (
                <PanelLeftClose className="w-4 h-4 text-brand-light" />
              )}
            </button>
            <a
              href="/"
              className="inline-flex items-center hover:scale-105 transition-transform shrink-0"
              title="Về trang chủ ProtechStore"
            >
              <img
                src="/images/logo-p.jpg"
                alt="ProtechStore Logo"
                className="w-9 h-9 rounded-lg object-cover border border-brand-accent/40 shadow-sm"
              />
            </a>
            <button
              type="button"
              onClick={() => setShowAvatarModal(true)}
              className="relative group rounded-full focus:outline-none"
              title="Bấm để thay đổi ảnh đại diện"
            >
              <UserAvatar name={profile.full_name} avatarUrl={profile.avatar_url} size="md" />
              <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-brand-accent text-white flex items-center justify-center shadow">
                <Camera className="w-2.5 h-2.5" />
              </span>
            </button>
            <div>
              <h1 className="text-base font-bold text-white">Hồ Sơ &amp; Đơn Hàng Của Tôi</h1>
              <p className="text-xs text-brand-light/75">
                {profile.full_name} · {profile.email} ({profile.role})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {sidebarMode === 'hidden' && (
              <button
                type="button"
                onClick={() => updateSidebarMode('expanded')}
                className="px-3 py-1.5 text-xs font-bold bg-brand-accent text-white rounded-lg hover:bg-brand-accentHover transition inline-flex items-center gap-1.5"
              >
                <Menu className="w-3.5 h-3.5" />
                Hiện Menu
              </button>
            )}
            {(profile.role === 'ADMIN' || profile.role === 'SUPERADMIN') && (
              <a
                href={portalUrls.admin}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 text-sm font-semibold bg-brand-navy text-white border border-brand-slate/40 rounded-lg hover:bg-brand-slate/40"
              >
                Trang Admin
              </a>
            )}
            {profile.role === 'MANAGER' && (
              <a
                href={portalUrls.manager}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 text-sm font-semibold bg-brand-navy text-white border border-brand-slate/40 rounded-lg hover:bg-brand-slate/40"
              >
                Trang Manager
              </a>
            )}
            {profile.role === 'SHIPPER' && (
              <a
                href={portalUrls.shipper}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 text-sm font-semibold bg-brand-navy text-white border border-brand-slate/40 rounded-lg hover:bg-brand-slate/40"
              >
                Cổng Shipper
              </a>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-brand-slate/50 text-brand-light rounded-lg hover:bg-brand-navy hover:text-brand-accent transition"
              title="Tải lại trang"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Tải lại</span>
            </button>
            {authToken && (
              <NotificationBell
                token={authToken}
                variant="dark"
                onActionClick={(notif) => {
                  const t = (notif.notif_type || '').toUpperCase();
                  const url = (notif.action_url || '').trim();
                  // Let cross-portal notifications (admin/manager/shipper/checkout) navigate to their own portal
                  if (
                    url.startsWith('/admin') ||
                    url.startsWith('/manager') ||
                    url.startsWith('/shipper') ||
                    t === 'PREORDER_PAY_LINK' ||
                    url.includes('preorder=')
                  ) {
                    return false;
                  }
                  if (url.includes('tab=preorders') || t.startsWith('PREORDER_')) {
                    setActiveTab('preorders');
                    if (notif.related_id) {
                      setFocusedPreOrderId(notif.related_id);
                      setTimeout(() => {
                        document.getElementById(`my-preorder-${notif.related_id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      }, 250);
                      setTimeout(() => setFocusedPreOrderId(''), 4000);
                    }
                    loadMyPreOrders(authToken);
                    return true;
                  }
                  if (url.includes('tab=orders') || t.startsWith('ORDER_')) {
                    setActiveTab('orders');
                    return true;
                  }
                  if (url.includes('tab=qa') || t.startsWith('REVIEW_') || t.startsWith('QA_')) {
                    setActiveTab('qa');
                    loadMyReviews(authToken);
                    return true;
                  }
                  return false;
                }}
              />
            )}
            <a
              href="/"
              className="px-3 py-1.5 text-sm font-medium border border-brand-slate/50 text-brand-light rounded-lg hover:bg-brand-navy"
            >
              Về Cửa Hàng
            </a>
            <button
              onClick={handleLogout}
              className="px-3 py-1.5 text-sm font-semibold bg-brand-navy hover:bg-brand-slate text-white rounded-lg"
            >
              Đăng Xuất
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-[1440px] mx-auto px-4 lg:px-6 py-6 flex flex-col lg:flex-row gap-6 items-start">
        {/* Left Vertical Collapsible Sidebar Navigation (Expanded / Collapsed Icon Rail / Hidden) */}
        {sidebarMode !== 'hidden' && (
          <aside
            className={`shrink-0 bg-white border border-brand-slate/15 rounded-2xl shadow-sm lg:sticky lg:top-20 transition-all duration-200 ${
              sidebarMode === 'collapsed'
                ? 'w-full lg:w-[76px] p-2'
                : 'w-full lg:w-64 xl:w-72 p-3'
            }`}
          >
            <div
              className={`pb-2.5 mb-2 border-b border-brand-slate/10 flex items-center ${
                sidebarMode === 'collapsed' ? 'justify-center gap-1 pt-1' : 'justify-between px-2 pt-1'
              }`}
            >
              {sidebarMode === 'expanded' && (
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-brand-slate truncate">
                    Danh Mục Tài Khoản
                  </span>
                  <span className="text-[10px] font-semibold text-[#6A1E55] bg-[#F6EEF3] border border-brand-accent/40 px-1.5 py-0.5 rounded shrink-0">
                    7 mục
                  </span>
                </div>
              )}
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => updateSidebarMode(sidebarMode === 'expanded' ? 'collapsed' : 'expanded')}
                  className="p-1.5 rounded-lg text-brand-slate hover:text-brand-dark hover:bg-brand-light transition"
                  title={sidebarMode === 'expanded' ? 'Thu gọn chỉ hiện icon' : 'Mở rộng thanh danh mục'}
                  aria-label={sidebarMode === 'expanded' ? 'Thu gọn menu' : 'Mở rộng menu'}
                >
                  {sidebarMode === 'expanded' ? (
                    <PanelLeftClose className="w-3.5 h-3.5" />
                  ) : (
                    <PanelLeftOpen className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => updateSidebarMode('hidden')}
                  className="p-1.5 rounded-lg text-brand-slate hover:text-rose-700 hover:bg-rose-50 transition"
                  title="Ẩn hoàn toàn thanh danh mục"
                  aria-label="Ẩn thanh danh mục"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <nav
              className={
                sidebarMode === 'collapsed'
                  ? 'flex flex-row lg:flex-col gap-1 overflow-x-auto lg:overflow-visible no-scrollbar justify-start lg:items-center'
                  : 'flex flex-col gap-1'
              }
              aria-label="Điều hướng tài khoản khách hàng"
            >
              {(() => {
                const readyPreOrdersCount = myPreOrders.filter((p) => p.status === 'READY_TO_PAY').length;
                const navItems: Array<{
                  id: 'orders' | 'preorders' | 'qa' | 'addresses' | 'saved' | 'info' | 'password';
                  index: string;
                  label: string;
                  subtitle: string;
                  icon: React.ComponentType<{ className?: string }>;
                  badge?: string;
                  badgeType: 'accent' | 'warn' | 'neutral';
                }> = [
                  {
                    id: 'orders',
                    index: '01',
                    label: 'Đơn Hàng Đã Đặt',
                    subtitle: 'Theo dõi, nhận hàng & đánh giá',
                    icon: ShoppingBag,
                    badge: String(orders.length),
                    badgeType: 'neutral',
                  },
                  {
                    id: 'preorders',
                    index: '02',
                    label: 'Đặt Trước (Pre-Order)',
                    subtitle: 'Tiến độ nhập hàng & link thanh toán',
                    icon: CalendarClock,
                    badge:
                      readyPreOrdersCount > 0
                        ? `${readyPreOrdersCount} sẵn sàng TT`
                        : String(myPreOrders.length),
                    badgeType: readyPreOrdersCount > 0 ? 'warn' : 'neutral',
                  },
                  {
                    id: 'qa',
                    index: '03',
                    label: 'Hỏi Đáp & Phản Hồi',
                    subtitle: 'Câu hỏi, đánh giá & trả lời cửa hàng',
                    icon: MessageSquare,
                    badge:
                      myReviewSummary.replied_count > 0
                        ? `${myReviewSummary.replied_count} phản hồi`
                        : String(myReviewSummary.total),
                    badgeType: myReviewSummary.replied_count > 0 ? 'accent' : 'neutral',
                  },
                  {
                    id: 'addresses',
                    index: '04',
                    label: 'Sổ Địa Chỉ',
                    subtitle: 'Địa chỉ giao hàng & mặc định',
                    icon: MapPin,
                    badge: String(addresses.length),
                    badgeType: 'neutral',
                  },
                  {
                    id: 'saved',
                    index: '05',
                    label: 'Yêu Thích & Đã Xem',
                    subtitle: 'Sản phẩm đã lưu & xem gần đây',
                    icon: Heart,
                    badge: String(wishlistProducts.length),
                    badgeType: 'neutral',
                  },
                  {
                    id: 'info',
                    index: '06',
                    label: 'Thông Tin Tài Khoản',
                    subtitle: 'Họ tên, SĐT & ảnh đại diện',
                    icon: UserIcon,
                    badgeType: 'neutral',
                  },
                  {
                    id: 'password',
                    index: '07',
                    label: 'Đổi Mật Khẩu',
                    subtitle: 'Bảo mật tài khoản đăng nhập',
                    icon: KeyRound,
                    badgeType: 'neutral',
                  },
                ];

                return navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  const hasAlertDot =
                    (item.badgeType === 'warn' || item.badgeType === 'accent') &&
                    item.badge &&
                    item.badge !== '0';

                  if (sidebarMode === 'collapsed') {
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveTab(item.id)}
                        title={`${item.index}. ${item.label}${item.badge ? ` (${item.badge})` : ''}`}
                        aria-label={`${item.index}. ${item.label}`}
                        className={`relative w-11 h-11 rounded-xl transition flex items-center justify-center shrink-0 ${
                          isActive
                            ? 'bg-brand-dark text-brand-accent shadow-sm'
                            : 'text-brand-slate hover:bg-brand-light hover:text-brand-dark'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        {hasAlertDot && (
                          <span
                            className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ring-2 ring-white ${
                              item.badgeType === 'warn' ? 'bg-amber-500' : 'bg-teal-500'
                            }`}
                          />
                        )}
                      </button>
                    );
                  }

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={`w-full text-left px-3 py-2.5 rounded-xl transition flex items-center gap-3 group ${
                        isActive
                          ? 'bg-brand-dark text-white shadow-sm'
                          : 'text-brand-dark hover:bg-brand-light'
                      }`}
                    >
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition ${
                          isActive
                            ? 'bg-brand-accent text-white'
                            : 'bg-brand-light text-brand-slate group-hover:bg-white group-hover:text-brand-dark'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span
                            className={`text-xs font-bold truncate ${
                              isActive ? 'text-white' : 'text-brand-dark'
                            }`}
                          >
                            {item.index}. {item.label}
                          </span>
                          {item.badge !== undefined && (
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${
                                isActive
                                  ? 'bg-brand-accent/20 text-brand-accent'
                                  : item.badgeType === 'accent'
                                  ? 'bg-teal-50 text-teal-700 border border-teal-200/70'
                                  : item.badgeType === 'warn'
                                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                  : 'bg-gray-100 text-brand-slate'
                              }`}
                            >
                              {item.badge}
                            </span>
                          )}
                        </div>
                        <p
                          className={`text-[10px] truncate mt-0.5 ${
                            isActive ? 'text-brand-light/75' : 'text-brand-slate'
                          }`}
                        >
                          {item.subtitle}
                        </p>
                      </div>
                    </button>
                  );
                });
              })()}
            </nav>
          </aside>
        )}

        {/* Main Content */}
        <div className="flex-1 min-w-0 w-full space-y-6">
        {toast && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 font-medium flex items-center justify-between gap-3">
            <span>{toast}</span>
            <button
              type="button"
              onClick={() => setToast('')}
              aria-label="Đóng thông báo"
              className="p-1 rounded hover:bg-emerald-200/60 text-emerald-800 shrink-0 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-700 font-medium flex items-center justify-between gap-3">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg('')}
              aria-label="Đóng cảnh báo"
              className="p-1 rounded hover:bg-rose-200/60 text-rose-700 shrink-0 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* TAB: PRE-ORDERS */}
        {activeTab === 'preorders' && (
          <div className="space-y-4">
            <div className="bg-white border border-brand-slate/15 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3 shadow-sm">
              <div>
                <h2 className="text-base font-extrabold text-brand-dark">Đơn Đặt Trước (Pre-Order)</h2>
                <p className="text-xs text-brand-slate mt-0.5">
                  Theo dõi tiến độ nhập hàng từ Chi nhánh &amp; Kho Tổng. Khi hàng về, nút <strong>Thanh Toán Ngay</strong> sẽ kích hoạt tại đây và gửi kèm qua Email.
                </p>
              </div>
              <button
                type="button"
                onClick={() => loadMyPreOrders()}
                disabled={loadingPreOrders}
                className="px-3.5 py-2 rounded-lg border border-brand-slate/25 text-xs font-semibold text-brand-dark hover:bg-brand-light transition"
              >
                {loadingPreOrders ? 'Đang tải...' : 'Làm mới'}
              </button>
            </div>

            {myPreOrders.length === 0 ? (
              <div className="bg-white border border-brand-slate/15 rounded-2xl p-10 text-center space-y-3 shadow-sm">
                <h3 className="text-base font-bold text-brand-dark">Chưa có yêu cầu đặt trước nào</h3>
                <p className="text-xs text-brand-slate max-w-md mx-auto">
                  Khi gặp sản phẩm đang hết hàng tại chi nhánh, bạn có thể bấm nút <strong>Đặt trước</strong> để cửa hàng ưu tiên nhập hàng và thông báo ngay khi hàng về.
                </p>
                <a
                  href="/"
                  className="inline-block px-5 py-2.5 bg-brand-accent hover:bg-brand-accentHover text-brand-dark text-xs font-bold rounded-lg transition"
                >
                  Khám phá sản phẩm ngay
                </a>
              </div>
            ) : (
              myPreOrders.map((po) => {
                const st = PREORDER_STATUS_UI[po.status] || {
                  label: po.status,
                  cls: 'bg-slate-100 text-slate-700 border-slate-200',
                  step: 1,
                };
                const canCancel = !['COMPLETED', 'CANCELLED', 'REJECTED'].includes(po.status);
                return (
                  <div
                    key={po.id}
                    id={`my-preorder-${po.id}`}
                    className={`rounded-2xl p-5 space-y-4 shadow-sm border transition-all duration-300 ${
                      focusedPreOrderId === po.id
                        ? 'bg-teal-50/60 border-brand-accent ring-2 ring-brand-accent'
                        : po.status === 'READY_TO_PAY'
                        ? 'bg-white border-emerald-400 ring-1 ring-emerald-200'
                        : 'bg-white border-brand-slate/15'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-16 h-16 rounded-xl bg-brand-light border border-brand-slate/15 p-1.5 flex items-center justify-center shrink-0">
                          <ProductImage src={po.product_thumbnail} alt={po.product_title} className="w-full h-full object-contain" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-extrabold text-brand-dark">{po.preorder_code}</span>
                            <span className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${st.cls}`}>
                              {st.label}
                            </span>
                          </div>
                          <a
                            href={`/?product=${encodeURIComponent(po.product_slug)}`}
                            className="text-sm font-bold text-brand-dark hover:text-teal-700 transition line-clamp-1 mt-1 block"
                          >
                            {po.product_title}
                          </a>
                          <p className="text-xs text-brand-slate mt-0.5">
                            Chi nhánh: <strong className="text-brand-dark">{po.store_name}</strong> · SL:{' '}
                            <strong className="text-brand-dark">{po.quantity}</strong> · Đơn giá:{' '}
                            <strong className="text-teal-700">{formatCurrency(po.product_price)}</strong> · Ngày tạo: {po.created_at}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {po.status === 'READY_TO_PAY' && (
                          <a
                            href={`/?preorder=${encodeURIComponent(po.preorder_code)}`}
                            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-sm transition"
                          >
                            Thanh Toán Ngay →
                          </a>
                        )}
                        {po.status === 'COMPLETED' && po.converted_order_code && (
                          <span className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
                            Đơn hàng: <span className="font-mono">{po.converted_order_code}</span>
                          </span>
                        )}
                        {canCancel && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleCancelPreOrder(po)}
                            className="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold transition"
                          >
                            Hủy đặt trước
                          </button>
                        )}
                      </div>
                    </div>

                    {/* 4-Step Progress Bar */}
                    {st.step > 0 && (
                      <div className="grid grid-cols-4 gap-2 pt-1 text-[11px]">
                        {[
                          { idx: 1, label: '1. Tiếp nhận & Chuyển kho' },
                          { idx: 2, label: '2. Xác nhận ngày về' },
                          { idx: 3, label: '3. Hàng đã về chi nhánh' },
                          { idx: 4, label: '4. Thanh toán đơn' },
                        ].map((s) => (
                          <div
                            key={s.idx}
                            className={`px-2.5 py-1.5 rounded-lg border font-semibold text-center ${
                              st.step >= s.idx
                                ? 'bg-brand-dark text-brand-accent border-brand-dark'
                                : 'bg-brand-light text-brand-slate border-brand-slate/15'
                            }`}
                          >
                            {s.label}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* ETA / Payment Deadline / Notes */}
                    {(po.estimated_days || po.expected_arrival_at || po.payment_deadline_at || po.reject_reason || po.manager_note || po.admin_note) && (
                      <div className="p-3 rounded-xl bg-brand-light/70 border border-brand-slate/15 text-xs space-y-1">
                        {po.estimated_days && (
                          <div className="text-sky-900 font-semibold">
                            Thời gian hàng về dự kiến: <strong>{po.estimated_days} ngày</strong>
                            {po.expected_arrival_at ? ` (dự kiến ${po.expected_arrival_at})` : ''}
                          </div>
                        )}
                        {po.arrived_at && (
                          <div className="text-emerald-800 font-semibold">
                            Hàng đã nhập kho chi nhánh lúc: <strong>{po.arrived_at}</strong>
                          </div>
                        )}
                        {po.status === 'READY_TO_PAY' && po.payment_deadline_at && (
                          <div
                            className={`font-semibold ${
                              po.is_payment_overdue ? 'text-rose-700' : 'text-amber-800'
                            }`}
                          >
                            {po.is_payment_overdue
                              ? `⚠ Đã quá hạn thanh toán 7 ngày (${po.payment_deadline_at}) — Quản lý chi nhánh có quyền hủy suất đặt trước bất cứ lúc nào.`
                              : `⏱ Hạn thanh toán (7 ngày): ${po.payment_deadline_at} (còn ${po.days_remaining ?? 0} ngày — quá hạn chi nhánh có quyền hủy suất đặt trước).`}
                          </div>
                        )}
                        {po.reject_reason && (
                          <div className="text-rose-700 font-semibold">
                            Lý do hủy / từ chối: <span>{po.reject_reason}</span>
                          </div>
                        )}
                        {po.manager_note && (
                          <div className="text-brand-slate">
                            Phản hồi chi nhánh: <span className="text-brand-dark">{po.manager_note}</span>
                          </div>
                        )}
                        {po.admin_note && !po.manager_note && (
                          <div className="text-brand-slate">
                            Ghi chú kho tổng: <span className="text-brand-dark">{po.admin_note}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* TAB 1: ORDERS */}
        {activeTab === 'orders' && (
          <div className="space-y-4">
            {/* Order Status Filter Pills */}
            <div className="flex flex-wrap gap-2 bg-white p-3 rounded-xl border border-brand-slate/15 text-sm">
              {[
                { id: 'ALL', label: `Tất cả (${orders.length})` },
                { id: 'PENDING', label: 'Đơn mới' },
                { id: 'PROCESSING', label: 'Đã xác nhận' },
                { id: 'SHIPPED', label: 'Đang giao' },
                { id: 'DELIVERED', label: 'Đã giao' },
                { id: 'RETURN', label: 'Trả hàng - Hoàn tiền' },
                { id: 'CANCELLED', label: 'Đã hủy' },
              ].map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setOrderStatusFilter(st.id)}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                    orderStatusFilter === st.id
                      ? 'bg-brand-dark text-white'
                      : 'bg-brand-light text-brand-slate hover:text-brand-dark'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            {orders.filter((o) =>
              orderStatusFilter === 'ALL'
                ? true
                : orderStatusFilter === 'RETURN'
                ? o.order_status === 'RETURN_REQUESTED' || o.order_status === 'RETURNED'
                : o.order_status === orderStatusFilter
            ).length === 0 ? (
              <div className="bg-white border border-brand-slate/15 rounded-2xl p-10 text-center space-y-3 shadow-sm">
                <h2 className="text-lg font-bold text-brand-dark">Không có đơn hàng ở trạng thái này</h2>
                <p className="text-sm text-brand-slate">
                  Các đơn hàng bạn đặt sẽ tự động lưu tại đây để tiện theo dõi trạng thái, đánh giá hoặc yêu cầu hoàn trả.
                </p>
                <a
                  href="/"
                  className="inline-block px-5 py-2.5 bg-brand-accent hover:bg-brand-accentHover text-white text-sm font-bold rounded-lg transition"
                >
                  Khám phá sản phẩm ngay
                </a>
              </div>
            ) : (
              orders
                .filter((o) =>
                  orderStatusFilter === 'ALL'
                    ? true
                    : orderStatusFilter === 'RETURN'
                    ? o.order_status === 'RETURN_REQUESTED' || o.order_status === 'RETURNED'
                    : o.order_status === orderStatusFilter
                )
                .map((ord) => {
                const meta = getOrderStatusMeta(ord.order_status);
                return (
                  <div key={ord.id} className="bg-white border border-brand-slate/15 rounded-2xl p-5 sm:p-6 space-y-4 shadow-sm">
                    <div className="flex flex-wrap justify-between items-start gap-3">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-mono font-extrabold text-brand-dark">{ord.order_code}</span>
                          {ord.shipping_priority === 'EXPRESS' && (
                            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200 text-xs font-bold">
                              HỎA TỐC
                            </span>
                          )}
                          <span className={`px-2 py-0.5 rounded border text-xs font-semibold ${meta.badgeClass}`}>
                            {meta.label}
                          </span>
                        </div>
                        <p className="text-xs text-brand-slate">
                          Ngày đặt: {ord.created_at}
                          {ord.store_name ? ` · Chi nhánh: ${ord.store_name}` : ''}
                          {` · Thanh toán: ${ord.payment_method}`}
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {ord.order_status === 'PENDING' && (
                          <button
                            onClick={() => {
                              setCancelTarget(ord);
                              setCancelReason('');
                            }}
                            className="px-3.5 py-1.5 rounded-lg border border-rose-300 text-rose-700 hover:bg-rose-50 text-sm font-semibold transition"
                          >
                            Hủy Đơn Hàng
                          </button>
                        )}
                        {ord.order_status === 'DELIVERED' && (
                          <button
                            onClick={() => {
                              setReturnTarget(ord);
                              setReturnReason('');
                            }}
                            className="px-3.5 py-1.5 rounded-lg border border-orange-300 text-orange-700 hover:bg-orange-50 text-sm font-semibold transition"
                          >
                            Yêu Cầu Trả Hàng - Hoàn Tiền
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Dynamic Progress */}
                    <OrderStatusProgress
                      status={ord.order_status}
                      cancelledAt={ord.cancelled_at}
                      cancelReason={ord.cancel_reason}
                    />

                    {/* Items (SKU hidden on customer view) */}
                    <div className="divide-y divide-brand-slate/10 text-sm">
                      {ord.items.map((it) => {
                        const reviewKey = `${ord.order_code}:${it.product_id || ''}`;
                        const prodStoreKey = it.product_id ? `prod:${it.product_id}:${ord.store_id || ''}` : '';
                        const prodAnyKey = it.product_id ? `prod:${it.product_id}` : '';
                        const isReviewed = Boolean(
                          reviewedMap[reviewKey] ||
                            (prodStoreKey && reviewedMap[prodStoreKey]) ||
                            (!ord.store_id && prodAnyKey && reviewedMap[prodAnyKey])
                        );
                        return (
                          <div key={it.id} className="py-2.5 flex flex-wrap justify-between items-center gap-3">
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              {it.product_thumbnail && (
                                it.product_slug ? (
                                  <a
                                    href={`/?product=${encodeURIComponent(it.product_slug)}`}
                                    className="w-11 h-11 rounded-lg bg-brand-light border border-brand-slate/15 p-1 shrink-0 flex items-center justify-center hover:border-brand-accent transition"
                                    title="Xem chi tiết sản phẩm đã đặt"
                                  >
                                    <ProductImage
                                      src={it.product_thumbnail}
                                      alt={it.product_title}
                                      className="max-w-full max-h-full object-contain"
                                    />
                                  </a>
                                ) : (
                                  <div className="w-11 h-11 rounded-lg bg-brand-light border border-brand-slate/15 p-1 shrink-0 flex items-center justify-center">
                                    <ProductImage
                                      src={it.product_thumbnail}
                                      alt={it.product_title}
                                      className="max-w-full max-h-full object-contain"
                                    />
                                  </div>
                                )
                              )}
                              <div className="min-w-0 flex-1">
                                {it.product_slug ? (
                                  <a
                                    href={`/?product=${encodeURIComponent(it.product_slug)}`}
                                    className="font-semibold text-brand-dark hover:text-brand-accent hover:underline underline-offset-2 transition inline-flex items-center gap-1"
                                    title="Bấm để xem chi tiết mặt hàng đã đặt"
                                  >
                                    <span>{it.product_title}</span>
                                    <span className="text-xs text-brand-accent shrink-0">↗</span>
                                  </a>
                                ) : (
                                  <div className="font-semibold text-brand-dark">{it.product_title}</div>
                                )}
                                <div className="text-xs text-brand-slate">
                                  Đơn giá: {formatCurrency(it.unit_price)} × {it.quantity}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-3 shrink-0">
                              {ord.order_status === 'DELIVERED' && it.product_id ? (
                                isReviewed ? (
                                  <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">
                                    ✓ Đã đánh giá
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReviewTarget({
                                        orderCode: ord.order_code,
                                        storeId: ord.store_id,
                                        storeName: ord.store_name,
                                        productId: it.product_id!,
                                        productTitle: it.product_title,
                                      });
                                      setReviewRating(5);
                                      setReviewComment('');
                                      setReviewMediaUrls([]);
                                    }}
                                    className="px-3 py-1 rounded-lg bg-brand-accent hover:bg-brand-accentHover border border-brand-accent text-white text-xs font-bold transition shadow-sm"
                                  >
                                    ★ Đánh giá
                                  </button>
                                )
                              ) : ord.order_status !== 'CANCELLED' && it.product_id ? (
                                <span
                                  className="px-2.5 py-1 rounded-lg bg-brand-light border border-brand-slate/20 text-brand-slate text-xs"
                                  title="Bạn chỉ có thể đánh giá sao vàng sau khi đơn hàng được giao thành công"
                                >
                                  Đánh giá sau khi nhận hàng
                                </span>
                              ) : null}
                              <div className="font-bold text-brand-dark whitespace-nowrap">{formatCurrency(it.subtotal)}</div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Shipping & Totals */}
                    <div className="pt-3 border-t border-brand-slate/10 flex flex-col sm:flex-row sm:items-end justify-between gap-3 text-sm">
                      <div className="text-brand-slate space-y-0.5">
                        <div>Người nhận: <strong className="text-brand-dark">{ord.customer_name}</strong> ({ord.customer_phone})</div>
                        <div>Địa chỉ: {ord.shipping_address}</div>
                      </div>
                      <div className="text-right space-y-0.5">
                        {ord.discount_amount > 0 && (
                          <div className="text-emerald-700 font-semibold">
                            Voucher {ord.voucher_code}: -{formatCurrency(ord.discount_amount)}
                          </div>
                        )}
                        <div className="text-lg font-extrabold text-brand-dark">
                          Tổng cộng: {formatCurrency(ord.final_amount)}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* TAB 2: USER Q&A & REPLIES INBOX */}
        {activeTab === 'qa' && (() => {
          const visibleMine = myReviews.filter((item) => {
            const hasReply = Boolean(item.reply_content && item.reply_content.trim());
            const isStar = item.rating !== null && item.rating !== undefined;
            if (qaFilter === 'REPLIED') return hasReply;
            if (qaFilter === 'PENDING') return !hasReply;
            if (qaFilter === 'REVIEW') return isStar;
            if (qaFilter === 'QA') return !isStar;
            return true;
          });

          return (
            <div className="space-y-5">
              {/* Top Header + Summary KPIs */}
              <div className="bg-white border border-brand-slate/15 rounded-2xl p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-brand-accent">
                    HỘP THƯ TƯ VẤN &amp; ĐÁNH GIÁ CỦA BẠN
                  </span>
                  <h2 className="text-lg font-extrabold text-brand-dark mt-0.5">
                    Hỏi Đáp &amp; Phản Hồi Từ Quản Lý / Admin
                  </h2>
                  <p className="text-sm text-brand-slate mt-0.5">
                    Theo dõi toàn bộ câu hỏi đáp, đánh giá sao bạn đã gửi và nhận tin nhắn giải đáp trực tiếp từ cửa hàng.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => loadMyReviews()}
                  className="px-3.5 py-2 border border-brand-slate/25 bg-white hover:bg-brand-light rounded-lg text-sm font-semibold text-brand-dark inline-flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingQa ? 'animate-spin' : ''}`} />
                  Làm mới
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-white border border-brand-slate/15 rounded-xl p-4 shadow-sm">
                  <span className="text-xs font-bold uppercase tracking-wider text-brand-slate">
                    Tổng câu hỏi &amp; đánh giá
                  </span>
                  <p className="text-xl font-extrabold text-brand-dark mt-1">{myReviewSummary.total}</p>
                  <p className="text-xs text-brand-slate mt-0.5">
                    {myReviewSummary.reviews_count} đánh giá sao · {myReviewSummary.qa_count} hỏi đáp
                  </p>
                </div>
                <div className="bg-[#F6EEF3] border border-brand-accent/40 rounded-xl p-4 shadow-sm">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#6A1E55]">
                    Đã nhận phản hồi từ cửa hàng
                  </span>
                  <p className="text-xl font-extrabold text-[#6A1E55] mt-1">{myReviewSummary.replied_count}</p>
                  <p className="text-xs text-[#6A1E55] mt-0.5">
                    Tin nhắn trả lời từ Admin / Manager
                  </p>
                </div>
                <div className="bg-white border border-brand-slate/15 rounded-xl p-4 shadow-sm">
                  <span className="text-xs font-bold uppercase tracking-wider text-amber-700">
                    Đang chờ phản hồi
                  </span>
                  <p className="text-xl font-extrabold text-brand-dark mt-1">{myReviewSummary.pending_count}</p>
                  <p className="text-xs text-brand-slate mt-0.5">
                    Chi nhánh sẽ giải đáp trong thời gian sớm nhất
                  </p>
                </div>
              </div>

              {/* Filter Pills */}
              <div className="flex flex-wrap items-center gap-1.5 text-sm">
                {[
                  { id: 'ALL' as const, label: `Tất cả (${myReviewSummary.total})` },
                  { id: 'REPLIED' as const, label: `Đã có phản hồi (${myReviewSummary.replied_count})` },
                  { id: 'PENDING' as const, label: `Chờ phản hồi (${myReviewSummary.pending_count})` },
                  { id: 'QA' as const, label: `Hỏi đáp (${myReviewSummary.qa_count})` },
                  { id: 'REVIEW' as const, label: `Đánh giá sao (${myReviewSummary.reviews_count})` },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setQaFilter(opt.id)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition ${
                      qaFilter === opt.id
                        ? 'bg-brand-dark text-white border-brand-dark'
                        : 'bg-white text-brand-slate border-brand-slate/20 hover:border-brand-accent hover:text-brand-dark'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* Messages List */}
              {visibleMine.length === 0 ? (
                <div className="bg-white border border-brand-slate/15 rounded-2xl p-10 text-center space-y-3 shadow-sm">
                  <MessageSquare className="w-8 h-8 text-brand-slate/50 mx-auto" />
                  <h3 className="text-base font-bold text-brand-dark">
                    {myReviewSummary.total === 0
                      ? 'Bạn chưa gửi câu hỏi đáp hay đánh giá nào'
                      : 'Không có mục nào khớp với bộ lọc hiện tại'}
                  </h3>
                  <p className="text-sm text-brand-slate max-w-md mx-auto">
                    Khi bạn đặt câu hỏi tư vấn hoặc gửi đánh giá sao trên bất kỳ sản phẩm nào, tin nhắn phản hồi từ Quản lý chi nhánh hoặc Admin sẽ tự động hiển thị tại đây.
                  </p>
                  {myReviewSummary.total === 0 && (
                    <a
                      href="/"
                      className="inline-block px-5 py-2.5 bg-brand-accent hover:bg-brand-accentHover text-white text-sm font-bold rounded-lg transition"
                    >
                      Khám phá sản phẩm
                    </a>
                  )}
                </div>
              ) : (
                <div className="space-y-3.5">
                  {visibleMine.map((item) => {
                    const isStar = item.rating !== null && item.rating !== undefined;
                    const hasReply = Boolean(item.reply_content && item.reply_content.trim());

                    return (
                      <div
                        key={item.id}
                        className="bg-white border border-brand-slate/15 rounded-2xl p-5 shadow-sm space-y-3 text-sm"
                      >
                        {/* Product + Store Header */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-brand-slate/10 pb-3">
                          <div className="flex items-center gap-3 min-w-0">
                            {item.product_thumbnail && (
                              <ProductImage
                                src={item.product_thumbnail}
                                alt={item.product_title || 'Sản phẩm'}
                                className="w-12 h-12 rounded-lg object-contain bg-brand-light border border-brand-slate/15 p-1 shrink-0"
                              />
                            )}
                            <div className="min-w-0">
                              <p className="font-bold text-brand-dark truncate">
                                {item.product_title || 'Sản phẩm ProtechStore'}
                              </p>
                              <div className="flex flex-wrap items-center gap-2 mt-1">
                                <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded bg-brand-light text-brand-dark border border-brand-slate/15">
                                  <StoreIcon className="w-3 h-3 text-brand-accent" />
                                  {item.store_name || 'Toàn hệ thống'}
                                  {item.store_code ? ` (${item.store_code})` : ''}
                                </span>
                                {isStar ? (
                                  <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                    <ShieldCheck className="w-3 h-3" />
                                    Đánh giá sao
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200">
                                    <MessageSquare className="w-3 h-3" />
                                    Hỏi đáp
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`text-xs font-bold px-2 py-1 rounded ${
                                hasReply
                                  ? 'bg-[#F6EEF3] text-[#6A1E55] border border-brand-accent/40'
                                  : 'bg-amber-50 text-amber-800 border border-amber-200'
                              }`}
                            >
                              {hasReply ? 'Đã có phản hồi' : 'Chờ phản hồi'}
                            </span>
                            {item.product_slug && (
                              <a
                                href={`/?product=${encodeURIComponent(item.product_slug)}`}
                                className="px-2.5 py-1 rounded-lg border border-brand-slate/25 hover:border-brand-accent text-xs font-semibold text-brand-dark transition"
                              >
                                Xem sản phẩm →
                              </a>
                            )}
                          </div>
                        </div>

                        {/* User's own stars + question/comment */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-brand-slate">
                              Nội dung bạn đã gửi:
                            </span>
                            <span className="text-xs text-brand-slate">{item.created_at}</span>
                          </div>

                          {isStar && (
                            <div className="flex items-center gap-0.5">
                              {[1, 2, 3, 4, 5].map((n) => (
                                <Star
                                  key={n}
                                  className={`w-4 h-4 ${
                                    n <= (item.rating || 0)
                                      ? 'fill-amber-400 text-amber-400'
                                      : 'text-gray-200 fill-gray-200'
                                  }`}
                                />
                              ))}
                              <span className="ml-1 text-xs font-bold text-amber-700">
                                {item.rating}/5 sao
                              </span>
                            </div>
                          )}

                          {item.is_comment_deleted ? (
                            <p className="text-xs italic text-brand-slate bg-brand-light border border-dashed border-brand-slate/25 rounded-lg px-3 py-2">
                              Nội dung bình luận đã được quản trị viên gỡ bỏ (số sao đánh giá của bạn vẫn được giữ nguyên).
                            </p>
                          ) : (
                            <p className="text-brand-dark leading-relaxed whitespace-pre-line bg-brand-light/60 border border-brand-slate/10 rounded-xl px-3.5 py-2.5">
                              {item.comment}
                            </p>
                          )}
                        </div>

                        {/* Admin / Manager Reply Box */}
                        {hasReply ? (
                          <div className="ml-3 sm:ml-5 pl-3.5 border-l-2 border-brand-accent bg-[#F6EEF3] rounded-r-xl p-3.5 space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-bold uppercase px-2 py-0.5 rounded bg-brand-dark text-white">
                                  {item.replied_by_role === 'ADMIN'
                                    ? 'Phản hồi từ Admin'
                                    : 'Phản hồi từ Quản lý chi nhánh'}
                                </span>
                                {item.replied_by_name && (
                                  <span className="font-bold text-brand-dark">{item.replied_by_name}</span>
                                )}
                              </div>
                              {item.replied_at && (
                                <span className="text-xs text-brand-slate">{item.replied_at}</span>
                              )}
                            </div>
                            <p className="text-sm text-brand-dark leading-relaxed whitespace-pre-line">
                              {item.reply_content}
                            </p>
                          </div>
                        ) : (
                          <div className="ml-3 sm:ml-5 px-3 py-2 rounded-lg bg-amber-50/60 border border-amber-200/70 text-xs text-amber-800">
                            Đang chờ Quản lý chi nhánh hoặc Admin phản hồi câu hỏi của bạn...
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {/* TAB 3: PROFILE INFO */}
        {activeTab === 'info' && (
          <div className="bg-white border border-brand-slate/15 rounded-2xl p-6 max-w-xl space-y-5 shadow-sm">
            <div>
              <h2 className="text-lg font-bold text-brand-dark">Thông Tin Tài Khoản</h2>
              <p className="text-sm text-brand-slate mt-0.5">
                Thông tin này sẽ tự động điền vào biểu mẫu khi bạn đặt hàng.
              </p>
            </div>

            {/* Avatar Section */}
            <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bg-brand-light border border-brand-slate/15">
              <div className="flex items-center gap-3.5">
                <UserAvatar name={profile.full_name} avatarUrl={profile.avatar_url} size="lg" />
                <div className="text-sm">
                  <p className="font-bold text-brand-dark">Ảnh đại diện tài khoản</p>
                  <p className="text-xs text-brand-slate mt-0.5">
                    Hỗ trợ JPG, PNG, WEBP, GIF (tối đa 5MB).
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAvatarModal(true)}
                className="px-3.5 py-2 rounded-lg bg-brand-dark hover:bg-brand-navy text-white text-sm font-bold inline-flex items-center gap-1.5 transition"
              >
                <Camera className="w-3.5 h-3.5 text-brand-accent" />
                {profile.avatar_url ? 'Đổi ảnh đại diện' : 'Thêm ảnh đại diện'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-brand-light border border-brand-slate/15 text-sm">
              <div>
                <span className="text-brand-slate block">Email đăng nhập</span>
                <strong className="text-brand-dark break-all">{profile.email}</strong>
              </div>
              <div>
                <span className="text-brand-slate block">Tên tài khoản (Username)</span>
                <strong className="text-brand-dark font-mono">{profile.username || '—'}</strong>
              </div>
              <div>
                <span className="text-brand-slate block">Vai trò</span>
                <strong className="text-brand-dark">{profile.role}</strong>
              </div>
              <div>
                <span className="text-brand-slate block">Xác thực Email OTP</span>
                <strong className={profile.is_verified ? 'text-emerald-700' : 'text-amber-700'}>
                  {profile.is_verified ? 'Đã xác thực' : 'Chưa xác thực'}
                </strong>
              </div>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4 text-sm">
              <div>
                <label className="block font-semibold text-brand-slate mb-1">Họ và Tên *</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-brand-light border border-brand-slate/25 rounded-lg text-brand-dark focus:bg-white focus:outline-none focus:border-brand-accent"
                />
              </div>
              <div>
                <label className="block font-semibold text-brand-slate mb-1">Số Điện Thoại (10 chữ số)</label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={15}
                  value={phone}
                  onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
                  placeholder="VD: 0912345678"
                  className="w-full px-3.5 py-2.5 bg-brand-light border border-brand-slate/25 rounded-lg font-mono text-brand-dark focus:bg-white focus:outline-none focus:border-brand-accent"
                />
                {phone.length > 0 && !validateVietnamesePhone(phone).valid && (
                  <p className="text-xs text-rose-600 mt-1">{validateVietnamesePhone(phone).error}</p>
                )}
                <p className="text-xs text-brand-slate mt-1">
                  Mỗi số điện thoại chỉ được gắn với 1 tài khoản duy nhất trong hệ thống.
                </p>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2.5 bg-brand-accent hover:bg-brand-accentHover text-white font-bold rounded-lg transition disabled:opacity-50"
              >
                {busy ? 'Đang lưu...' : 'Lưu Thay Đổi'}
              </button>
            </form>
          </div>
        )}

        {/* TAB 3: CHANGE PASSWORD */}
        {activeTab === 'password' && (
          <div className="bg-white border border-brand-slate/15 rounded-2xl p-6 max-w-xl space-y-5 shadow-sm">
            <div>
              <h2 className="text-lg font-bold text-brand-dark">Đổi Mật Khẩu</h2>
              <p className="text-sm text-brand-slate mt-0.5">Mật khẩu mới cần tối thiểu 8 ký tự.</p>
            </div>
            <form onSubmit={handleChangePassword} className="space-y-4 text-sm">
              <div>
                <label className="block font-semibold text-brand-slate mb-1">Mật khẩu hiện tại *</label>
                <input
                  type="password"
                  required
                  value={currentPass}
                  onChange={(e) => setCurrentPass(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-brand-light border border-brand-slate/25 rounded-lg text-brand-dark focus:bg-white focus:outline-none focus:border-brand-accent"
                />
              </div>
              <div>
                <label className="block font-semibold text-brand-slate mb-1">Mật khẩu mới *</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPass}
                  onChange={(e) => setNewPass(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-brand-light border border-brand-slate/25 rounded-lg text-brand-dark focus:bg-white focus:outline-none focus:border-brand-accent"
                />
              </div>
              <div>
                <label className="block font-semibold text-brand-slate mb-1">Xác nhận mật khẩu mới *</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPass}
                  onChange={(e) => setConfirmPass(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-brand-light border border-brand-slate/25 rounded-lg text-brand-dark focus:bg-white focus:outline-none focus:border-brand-accent"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2.5 bg-brand-accent hover:bg-brand-accentHover text-white font-bold rounded-lg transition disabled:opacity-50"
              >
                {busy ? 'Đang cập nhật...' : 'Cập Nhật Mật Khẩu'}
              </button>
            </form>
          </div>
        )}

        {/* TAB: ADDRESS BOOK */}
        {activeTab === 'addresses' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-brand-slate/15 rounded-2xl p-6 space-y-4 shadow-sm">
              <h2 className="text-base font-bold text-brand-dark">Thêm Địa Chỉ Nhận Hàng Mới</h2>
              <form onSubmit={handleCreateAddress} className="space-y-3 text-sm">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    required
                    placeholder="Tên người nhận *"
                    value={addrForm.recipient_name}
                    onChange={(e) => setAddrForm({ ...addrForm, recipient_name: e.target.value })}
                    className="px-3 py-2 rounded-lg border border-brand-slate/25 bg-brand-light"
                  />
                  <input
                    required
                    placeholder="Số điện thoại (10 số) *"
                    value={addrForm.phone}
                    onChange={(e) => setAddrForm({ ...addrForm, phone: sanitizePhoneInput(e.target.value) })}
                    className="px-3 py-2 rounded-lg border border-brand-slate/25 bg-brand-light"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    required
                    value={addrForm.province_code}
                    onChange={async (e) => {
                      const code = e.target.value;
                      setAddrForm({ ...addrForm, province_code: code, district_code: '', ward_code: '' });
                      setDistricts(code ? await fetchDistricts(Number(code)) : []);
                      setWards([]);
                    }}
                    className="px-2.5 py-2 rounded-lg border border-brand-slate/25 bg-brand-light"
                  >
                    <option value="">Tỉnh / TP *</option>
                    {provinces.map((p) => (
                      <option key={p.code} value={p.code}>{p.name}</option>
                    ))}
                  </select>
                  <select
                    required
                    value={addrForm.district_code}
                    onChange={async (e) => {
                      const code = e.target.value;
                      setAddrForm({ ...addrForm, district_code: code, ward_code: '' });
                      setWards(code ? await fetchWards(Number(code)) : []);
                    }}
                    className="px-2.5 py-2 rounded-lg border border-brand-slate/25 bg-brand-light"
                  >
                    <option value="">Quận / Huyện *</option>
                    {districts.map((d) => (
                      <option key={d.code} value={d.code}>{d.name}</option>
                    ))}
                  </select>
                  <select
                    required
                    value={addrForm.ward_code}
                    onChange={(e) => setAddrForm({ ...addrForm, ward_code: e.target.value })}
                    className="px-2.5 py-2 rounded-lg border border-brand-slate/25 bg-brand-light"
                  >
                    <option value="">Phường / Xã *</option>
                    {wards.map((w) => (
                      <option key={w.code} value={w.code}>{w.name}</option>
                    ))}
                  </select>
                </div>
                <input
                  required
                  placeholder="Số nhà, tên đường cụ thể *"
                  value={addrForm.street_detail}
                  onChange={(e) => setAddrForm({ ...addrForm, street_detail: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-brand-slate/25 bg-brand-light"
                />
                <label className="flex items-center gap-2 text-brand-slate">
                  <input
                    type="checkbox"
                    checked={addrForm.is_default}
                    onChange={(e) => setAddrForm({ ...addrForm, is_default: e.target.checked })}
                  />
                  Đặt làm địa chỉ nhận hàng mặc định
                </label>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 bg-brand-dark hover:bg-brand-navy text-white font-bold rounded-lg disabled:opacity-50"
                >
                  + Lưu Địa Chỉ Nhận Hàng
                </button>
              </form>
            </div>

            <div className="bg-white border border-brand-slate/15 rounded-2xl p-6 space-y-3 shadow-sm">
              <h2 className="text-base font-bold text-brand-dark">Danh Sách Địa Chỉ Đã Lưu ({addresses.length})</h2>
              {addresses.length === 0 ? (
                <p className="text-sm text-brand-slate">Bạn chưa lưu địa chỉ nhận hàng nào.</p>
              ) : (
                addresses.map((a) => (
                  <div key={a.id} className="p-3.5 rounded-xl border border-brand-slate/15 bg-brand-light/40 space-y-1.5 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-brand-dark">
                        {a.recipient_name} · {a.phone}
                      </span>
                      {a.is_default && (
                        <span className="px-2 py-0.5 rounded bg-brand-dark text-white text-xs font-bold">
                          Mặc định
                        </span>
                      )}
                    </div>
                    <p className="text-brand-slate">{a.full_address}</p>
                    <div className="flex gap-2 pt-1">
                      {!a.is_default && (
                        <button
                          type="button"
                          onClick={async () => {
                            await setDefaultUserAddress(a.id);
                            setAddresses(await fetchUserAddresses());
                            notify('Đã đặt làm địa chỉ mặc định');
                          }}
                          className="px-2.5 py-1 rounded border border-brand-accent/40 text-[#6A1E55] hover:bg-[#F6EEF3] text-xs font-semibold"
                        >
                          Đặt mặc định
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteUserAddress(a.id);
                          setAddresses(await fetchUserAddresses());
                          notify('Đã xóa địa chỉ');
                        }}
                        className="px-2.5 py-1 rounded border border-rose-300 text-rose-700 hover:bg-rose-50 text-xs font-semibold"
                      >
                        Xóa
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* TAB: WISHLIST & RECENTLY VIEWED */}
        {activeTab === 'saved' && (
          <div className="space-y-6">
            <div className="bg-white border border-brand-slate/15 rounded-2xl p-6 space-y-4 shadow-sm">
              <h2 className="text-base font-bold text-brand-dark">Sản Phẩm Yêu Thích ({wishlistProducts.length})</h2>
              {wishlistProducts.length === 0 ? (
                <p className="text-sm text-brand-slate">Chưa có sản phẩm yêu thích nào. Bấm biểu tượng ♥ trên thẻ sản phẩm ở trang chủ để lưu.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {wishlistProducts.map((p) => (
                    <div key={p.id} className="p-3 rounded-xl border border-brand-slate/15 flex gap-3 items-center">
                      <ProductImage src={p.thumbnail} alt={p.title} className="w-16 h-16 object-contain bg-brand-light rounded p-1 shrink-0" />
                      <div className="min-w-0 flex-1 text-sm">
                        <a href={`/?product=${p.slug}`} className="font-bold text-brand-dark hover:text-[#6A1E55] line-clamp-2">
                          {p.title}
                        </a>
                        <div className="font-extrabold text-[#6A1E55] mt-1">{formatCurrency(p.price)}</div>
                        <button
                          type="button"
                          onClick={async () => {
                            await toggleWishlistProduct(p.id);
                            setWishlistProducts((prev) => prev.filter((item) => item.id !== p.id));
                            notify('Đã bỏ khỏi danh sách yêu thích');
                          }}
                          className="mt-1 text-xs text-rose-600 hover:underline font-semibold"
                        >
                          Bỏ yêu thích
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-brand-slate/15 rounded-2xl p-6 space-y-4 shadow-sm">
              <h2 className="text-base font-bold text-brand-dark">Sản Phẩm Đã Xem Gần Đây ({recentlyViewed.length})</h2>
              {recentlyViewed.length === 0 ? (
                <p className="text-sm text-brand-slate">Chưa có lịch sử xem sản phẩm.</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {recentlyViewed.map((p) => (
                    <a
                      key={p.id}
                      href={`/?product=${p.slug}`}
                      className="p-3 rounded-xl border border-brand-slate/15 hover:border-brand-accent bg-brand-light/40 text-sm transition"
                    >
                      <ProductImage src={p.thumbnail} alt={p.title} className="w-full h-24 object-contain mb-2" />
                      <div className="font-semibold text-brand-dark line-clamp-2">{p.title}</div>
                      <div className="font-bold text-[#6A1E55] mt-1">{formatCurrency(p.price)}</div>
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
        </div>
      </div>

      <AvatarUploadModal
        isOpen={showAvatarModal}
        onClose={() => setShowAvatarModal(false)}
        currentAvatarUrl={profile.avatar_url}
        fullName={profile.full_name}
        role={profile.role}
        onUpdated={(nextUrl) => {
          setProfile((prev) => (prev ? { ...prev, avatar_url: nextUrl } : prev));
          notify(nextUrl ? 'Đã cập nhật ảnh đại diện thành công!' : 'Đã gỡ ảnh đại diện.');
        }}
      />

      {/* Product Review & Satisfaction Modal */}
      {reviewTarget && (
        <div
          className="fixed inset-0 z-50 bg-brand-dark/60 backdrop-blur-sm flex items-center justify-center p-4"
          onMouseDown={() => setReviewTarget(null)}
        >
          <div
            className="bg-white rounded-2xl border border-brand-slate/20 w-full max-w-md overflow-hidden shadow-2xl"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-brand-dark text-white">
              <p className="text-xs uppercase tracking-wider text-brand-accent font-bold">Đơn {reviewTarget.orderCode}</p>
              <h3 className="text-base font-bold mt-0.5">Đánh Giá Mức Độ Hài Lòng</h3>
            </div>
            <form onSubmit={handleSubmitReview} className="p-6 space-y-4 text-sm">
              <div className="p-3 rounded-lg bg-brand-light border border-brand-slate/15 font-semibold text-brand-dark">
                {reviewTarget.productTitle}
              </div>

              <div>
                <label className="block font-semibold text-brand-slate mb-2">Mức độ hài lòng của bạn:</label>
                <div className="flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setReviewRating(star)}
                      className={`w-10 h-10 rounded-lg border text-lg font-bold transition ${
                        star <= reviewRating
                          ? 'bg-amber-400 border-amber-500 text-white shadow-sm'
                          : 'bg-brand-light border-brand-slate/20 text-brand-slate hover:border-amber-400'
                      }`}
                    >
                      ★
                    </button>
                  ))}
                  <span className="ml-2 font-bold text-brand-dark">
                    {['', 'Rất không hài lòng', 'Không hài lòng', 'Bình thường', 'Hài lòng', 'Rất hài lòng'][reviewRating]}
                  </span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-brand-slate">Bình luận chi tiết (tối thiểu 3 ký tự)</label>
                  <span
                    className={`text-xs font-bold ${
                      reviewComment.trim().length >= 3 ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {reviewComment.trim().length} ký tự
                  </span>
                </div>
                <textarea
                  required
                  minLength={3}
                  rows={4}
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Chia sẻ trải nghiệm thực tế về sản phẩm, hiệu năng, đóng gói, tốc độ giao hàng (ít nhất 3 ký tự)..."
                  className="w-full px-3 py-2 bg-brand-light border border-brand-slate/25 rounded-lg text-brand-dark focus:bg-white focus:outline-none focus:border-brand-accent"
                />
              </div>

              <div>
                <label className="block font-semibold text-brand-slate mb-1">
                  Đính kèm hình ảnh / video thực tế (tối đa 5 tệp)
                </label>
                <input
                  type="file"
                  accept="image/*,video/*"
                  multiple
                  disabled={uploadingMedia || reviewMediaUrls.length >= 5}
                  onChange={handleUploadReviewFile}
                  className="block w-full text-xs text-brand-slate file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-brand-dark file:text-white file:font-semibold"
                />
                {uploadingMedia && <p className="text-xs text-[#6A1E55] mt-1">Đang tải ảnh/video lên...</p>}
                {reviewMediaUrls.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {reviewMediaUrls.map((u, idx) => {
                      const full = u.startsWith('http') ? u : `${API_ORIGIN}${u}`;
                      const isVid = /\.(mp4|webm|mov|ogg)$/i.test(u);
                      return (
                        <div key={idx} className="relative">
                          {isVid ? (
                            <video src={full} className="w-20 h-16 rounded border object-cover bg-black" />
                          ) : (
                            <img src={full} alt="" className="w-16 h-16 rounded border object-cover" />
                          )}
                          <button
                            type="button"
                            onClick={() => setReviewMediaUrls((prev) => prev.filter((_, i) => i !== idx))}
                            className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-600 text-white text-xs font-bold"
                          >
                            ×
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReviewTarget(null)}
                  className="px-4 py-2 border border-brand-slate/30 rounded-lg hover:bg-brand-light"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2 bg-brand-accent hover:bg-brand-accentHover text-white font-bold rounded-lg disabled:opacity-50"
                >
                  {busy ? 'Đang gửi...' : 'Gửi Đánh Giá'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Return/Refund Request Modal */}
      {returnTarget && (
        <div
          className="fixed inset-0 z-50 bg-brand-dark/60 backdrop-blur-sm flex items-center justify-center p-4"
          onMouseDown={() => setReturnTarget(null)}
        >
          <div
            className="bg-white rounded-2xl border border-brand-slate/20 w-full max-w-md overflow-hidden shadow-2xl"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-brand-dark text-white">
              <h3 className="text-base font-bold">Yêu Cầu Trả Hàng - Hoàn Tiền ({returnTarget.order_code})</h3>
            </div>
            <form onSubmit={handleConfirmReturnOrder} className="p-6 space-y-4 text-sm">
              <p className="text-brand-slate">
                Vui lòng mô tả lý do trả hàng/hoàn tiền. Cửa hàng sẽ kiểm tra và duyệt hoàn tiền cho bạn trong 24h.
              </p>
              <textarea
                required
                minLength={10}
                rows={3}
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
                placeholder="VD: Sản phẩm lỗi kỹ thuật, móp hộp khi vận chuyển, không đúng cấu hình..."
                className="w-full px-3 py-2 bg-brand-light border border-brand-slate/25 rounded-lg text-brand-dark"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReturnTarget(null)}
                  className="px-4 py-2 border border-brand-slate/30 rounded-lg"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white font-bold rounded-lg disabled:opacity-50"
                >
                  {busy ? 'Đang gửi...' : 'Gửi Yêu Cầu Hoàn Tiền'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cancel Order Confirmation Modal */}
      {cancelTarget && (
        <div
          className="fixed inset-0 z-50 bg-brand-dark/60 backdrop-blur-sm flex items-center justify-center p-4"
          onMouseDown={() => setCancelTarget(null)}
        >
          <div
            className="bg-white rounded-2xl border border-brand-slate/20 w-full max-w-md overflow-hidden shadow-2xl"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-brand-dark text-white">
              <h3 className="text-base font-bold">Xác Nhận Hủy Đơn {cancelTarget.order_code}</h3>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-sm text-brand-slate leading-relaxed">
                Đơn hàng sẽ chuyển sang trạng thái <strong className="text-brand-dark">Đã hủy (CANCELLED)</strong> và số lượng sản phẩm sẽ được hoàn trả ngay về kho của chi nhánh.
              </p>
              <form onSubmit={handleConfirmCancelOrder} className="space-y-3 text-sm">
                <div>
                  <label className="block font-semibold text-brand-slate mb-1">Lý do hủy đơn (tùy chọn)</label>
                  <textarea
                    rows={3}
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="VD: Đổi ý, muốn chọn cấu hình khác hoặc đổi chi nhánh..."
                    className="w-full px-3 py-2 bg-brand-light border border-brand-slate/25 rounded-lg text-brand-dark focus:bg-white focus:outline-none focus:border-brand-accent"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setCancelTarget(null)}
                    className="px-4 py-2 border border-brand-slate/30 rounded-lg hover:bg-brand-light"
                  >
                    Giữ Lại Đơn
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded-lg disabled:opacity-50"
                  >
                    {busy ? 'Đang hủy...' : 'Xác Nhận Hủy Đơn'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
