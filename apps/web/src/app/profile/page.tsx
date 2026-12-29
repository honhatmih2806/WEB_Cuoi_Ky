'use client';

import React, { useEffect, useState } from 'react';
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
import { getOrderStatusMeta, OrderStatusProgress } from '../../components/OrderStatusProgress';
import { sanitizePhoneInput, validateVietnamesePhone } from '../../services/validation';

export default function UserProfilePage() {
  const [activeTab, setActiveTab] = useState<'orders' | 'addresses' | 'saved' | 'info' | 'password'>('orders');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('ALL');
  const [addresses, setAddresses] = useState<UserAddressDTO[]>([]);
  const [wishlistProducts, setWishlistProducts] = useState<Product[]>([]);
  const [recentlyViewed, setRecentlyViewed] = useState<Product[]>([]);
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

  const loadAll = async () => {
    setLoading(true);
    try {
      const stored = getStoredAuth();
      if (!stored) {
        setNotSignedIn(true);
        setLoading(false);
        return;
      }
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
    } catch (err: any) {
      if (String(err.message).includes('đăng nhập') || String(err.message).includes('Token')) {
        localStorage.removeItem('utetech_auth');
        setNotSignedIn(true);
      } else {
        notify(err.message || 'Không thể tải dữ liệu hồ sơ', true);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg('');
    try {
      const updated = await updateProfile({ full_name: fullName.trim(), phone: phone.trim() || undefined });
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
    if (reviewComment.trim().length < 50) {
      notify(`Bình luận phải có tối thiểu 50 ký tự (hiện tại ${reviewComment.trim().length}/50 ký tự)`, true);
      return;
    }
    setBusy(true);
    try {
      const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';
      const res = await fetch(`${apiBase}/products/${reviewTarget.productId}/reviews`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${stored.access_token}`,
        },
        body: JSON.stringify({
          rating: reviewRating,
          comment: reviewComment.trim(),
          media_urls: reviewMediaUrls,
        }),
      });
      const json = await res.json();
      if (!res.ok || json?.success === false) {
        throw new Error(json?.error?.message || 'Không thể gửi đánh giá');
      }
      setReviewedMap((prev) => ({ ...prev, [`${reviewTarget.orderCode}:${reviewTarget.productId}`]: true }));
      notify('Cảm ơn bạn đã đánh giá sản phẩm! Đánh giá kèm ảnh/video đã được ghi nhận.');
      setReviewTarget(null);
      setReviewRating(5);
      setReviewComment('');
      setReviewMediaUrls([]);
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
    if (newPass !== confirmPass) {
      notify('Mật khẩu xác nhận không khớp với mật khẩu mới', true);
      return;
    }
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await changePassword(currentPass, newPass);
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
      <main className="min-h-screen bg-brand-light flex items-center justify-center p-4">
        <p className="text-xs text-brand-slate animate-pulse">Đang tải hồ sơ tài khoản...</p>
      </main>
    );
  }

  if (notSignedIn || !profile) {
    return (
      <main className="min-h-screen bg-brand-light flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-brand-slate/20 rounded-2xl p-8 text-center space-y-4 shadow-sm">
          <span className="inline-block text-[10px] font-bold tracking-widest uppercase px-2.5 py-1 bg-brand-dark text-brand-accent rounded">
            TÀI KHOẢN KHÁCH HÀNG
          </span>
          <h1 className="text-xl font-extrabold text-brand-dark">Vui lòng đăng nhập</h1>
          <p className="text-xs text-brand-slate leading-relaxed">
            Đăng nhập tài khoản UteTechStore để xem thông tin cá nhân, theo dõi toàn bộ đơn hàng đã đặt và hủy đơn khi cần.
          </p>
          <a
            href="/"
            className="inline-block w-full py-2.5 bg-brand-accent hover:bg-brand-accentHover text-brand-dark text-xs font-bold rounded-lg transition"
          >
            Quay về Trang Chủ để Đăng Nhập
          </a>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-brand-light text-brand-dark">
      {/* Header */}
      <header className="bg-brand-dark text-white border-b border-brand-navy sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <a
              href="/"
              className="w-8 h-8 rounded-lg bg-brand-accent text-brand-dark font-black text-xs flex items-center justify-center"
            >
              UTE
            </a>
            <div>
              <h1 className="text-sm font-bold text-white">Hồ Sơ &amp; Đơn Hàng Của Tôi</h1>
              <p className="text-[11px] text-brand-light/75">
                {profile.full_name} · {profile.email} ({profile.role})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(profile.role === 'ADMIN' || profile.role === 'SUPERADMIN') && (
              <a
                href="/admin"
                className="px-3 py-1.5 text-xs font-semibold bg-brand-navy text-brand-accent border border-brand-slate/40 rounded-lg hover:bg-brand-slate/40"
              >
                Trang Admin
              </a>
            )}
            {profile.role === 'MANAGER' && (
              <a
                href="/manager"
                className="px-3 py-1.5 text-xs font-semibold bg-brand-navy text-brand-accent border border-brand-slate/40 rounded-lg hover:bg-brand-slate/40"
              >
                Trang Manager
              </a>
            )}
            <a
              href="/"
              className="px-3 py-1.5 text-xs font-medium border border-brand-slate/50 text-brand-light rounded-lg hover:bg-brand-navy"
            >
              Về Cửa Hàng
            </a>
            <button
              onClick={handleLogout}
              className="px-3 py-1.5 text-xs font-semibold bg-brand-navy hover:bg-brand-slate text-white rounded-lg"
            >
              Đăng Xuất
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="bg-white text-brand-dark border-t border-brand-slate/15">
          <div className="max-w-5xl mx-auto px-4 flex gap-6 text-xs font-semibold overflow-x-auto no-scrollbar">
            {[
              { id: 'orders', label: `Đơn Hàng Đã Đặt (${orders.length})` },
              { id: 'addresses', label: `Sổ Địa Chỉ (${addresses.length})` },
              { id: 'saved', label: `Yêu Thích (${wishlistProducts.length}) & Đã Xem` },
              { id: 'info', label: 'Thông Tin Tài Khoản' },
              { id: 'password', label: 'Đổi Mật Khẩu' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`py-3 border-b-2 transition whitespace-nowrap ${
                  activeTab === tab.id
                    ? 'border-brand-accent text-brand-dark font-bold'
                    : 'border-transparent text-brand-slate hover:text-brand-dark'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
        {toast && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium">
            {toast}
          </div>
        )}
        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
            {errorMsg}
          </div>
        )}

        {/* TAB 1: ORDERS */}
        {activeTab === 'orders' && (
          <div className="space-y-4">
            {/* Order Status Filter Pills */}
            <div className="flex flex-wrap gap-2 bg-white p-3 rounded-xl border border-brand-slate/15 text-xs">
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
                      ? 'bg-brand-dark text-brand-accent'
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
                <h2 className="text-base font-bold text-brand-dark">Không có đơn hàng ở trạng thái này</h2>
                <p className="text-xs text-brand-slate">
                  Các đơn hàng bạn đặt sẽ tự động lưu tại đây để tiện theo dõi trạng thái, đánh giá hoặc yêu cầu hoàn trả.
                </p>
                <a
                  href="/"
                  className="inline-block px-5 py-2.5 bg-brand-accent hover:bg-brand-accentHover text-brand-dark text-xs font-bold rounded-lg transition"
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
                          <span className="text-sm font-mono font-extrabold text-brand-dark">{ord.order_code}</span>
                          {ord.shipping_priority === 'EXPRESS' && (
                            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200 text-[10px] font-bold">
                              HỎA TỐC
                            </span>
                          )}
                          <span className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${meta.badgeClass}`}>
                            {meta.label}
                          </span>
                        </div>
                        <p className="text-[11px] text-brand-slate">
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
                            className="px-3.5 py-1.5 rounded-lg border border-rose-300 text-rose-700 hover:bg-rose-50 text-xs font-semibold transition"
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
                            className="px-3.5 py-1.5 rounded-lg border border-orange-300 text-orange-700 hover:bg-orange-50 text-xs font-semibold transition"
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
                    <div className="divide-y divide-brand-slate/10 text-xs">
                      {ord.items.map((it) => {
                        const reviewKey = `${ord.order_code}:${it.product_id || ''}`;
                        const isReviewed = Boolean(reviewedMap[reviewKey]);
                        return (
                          <div key={it.id} className="py-2.5 flex flex-wrap justify-between items-center gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="font-semibold text-brand-dark">{it.product_title}</div>
                              <div className="text-[11px] text-brand-slate">
                                Đơn giá: {formatCurrency(it.unit_price)} × {it.quantity}
                              </div>
                            </div>
                            <div className="flex items-center gap-3 shrink-0">
                              {ord.order_status !== 'CANCELLED' && it.product_id && (
                                isReviewed ? (
                                  <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
                                    ✓ Đã đánh giá
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReviewTarget({
                                        orderCode: ord.order_code,
                                        productId: it.product_id!,
                                        productTitle: it.product_title,
                                      });
                                      setReviewRating(5);
                                      setReviewComment('');
                                    }}
                                    className="px-3 py-1 rounded-lg bg-brand-accent/15 hover:bg-brand-accent border border-brand-accent/40 text-brand-dark text-[11px] font-bold transition"
                                  >
                                    ★ Đánh giá
                                  </button>
                                )
                              )}
                              <div className="font-bold text-brand-dark whitespace-nowrap">{formatCurrency(it.subtotal)}</div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Shipping & Totals */}
                    <div className="pt-3 border-t border-brand-slate/10 flex flex-col sm:flex-row sm:items-end justify-between gap-3 text-xs">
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
                        <div className="text-base font-extrabold text-brand-dark">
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

        {/* TAB 2: PROFILE INFO */}
        {activeTab === 'info' && (
          <div className="bg-white border border-brand-slate/15 rounded-2xl p-6 max-w-xl space-y-5 shadow-sm">
            <div>
              <h2 className="text-base font-bold text-brand-dark">Thông Tin Tài Khoản</h2>
              <p className="text-xs text-brand-slate mt-0.5">
                Thông tin này sẽ tự động điền vào biểu mẫu khi bạn đặt hàng.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-brand-light border border-brand-slate/15 text-xs">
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

            <form onSubmit={handleSaveProfile} className="space-y-4 text-xs">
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
                  maxLength={10}
                  value={phone}
                  onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
                  placeholder="VD: 0912345678"
                  className="w-full px-3.5 py-2.5 bg-brand-light border border-brand-slate/25 rounded-lg font-mono text-brand-dark focus:bg-white focus:outline-none focus:border-brand-accent"
                />
                {phone.length > 0 && !validateVietnamesePhone(phone).valid && (
                  <p className="text-[11px] text-rose-600 mt-1">{validateVietnamesePhone(phone).error}</p>
                )}
              </div>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2.5 bg-brand-accent hover:bg-brand-accentHover text-brand-dark font-bold rounded-lg transition disabled:opacity-50"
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
              <h2 className="text-base font-bold text-brand-dark">Đổi Mật Khẩu</h2>
              <p className="text-xs text-brand-slate mt-0.5">Mật khẩu mới cần tối thiểu 8 ký tự.</p>
            </div>
            <form onSubmit={handleChangePassword} className="space-y-4 text-xs">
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
                className="px-5 py-2.5 bg-brand-accent hover:bg-brand-accentHover text-brand-dark font-bold rounded-lg transition disabled:opacity-50"
              >
                {busy ? 'Đang cập nhật...' : 'Cập Nhật Mật Khẩu'}
              </button>
            </form>
          </div>
        )}
      </div>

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
              <p className="text-[10px] uppercase tracking-wider text-brand-accent font-bold">Đơn {reviewTarget.orderCode}</p>
              <h3 className="text-sm font-bold mt-0.5">Đánh Giá Mức Độ Hài Lòng</h3>
            </div>
            <form onSubmit={handleSubmitReview} className="p-6 space-y-4 text-xs">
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
                  <label className="font-semibold text-brand-slate">Bình luận chi tiết (tối thiểu 50 ký tự)</label>
                  <span
                    className={`text-[11px] font-bold ${
                      reviewComment.trim().length >= 50 ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {reviewComment.trim().length}/50 ký tự
                  </span>
                </div>
                <textarea
                  required
                  minLength={50}
                  rows={4}
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Chia sẻ chi tiết trải nghiệm thực tế về sản phẩm, hiệu năng, đóng gói, tốc độ giao hàng (ít nhất 50 ký tự)..."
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
                  className="block w-full text-[11px] text-brand-slate file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-brand-dark file:text-white file:font-semibold"
                />
                {uploadingMedia && <p className="text-[11px] text-teal-700 mt-1">Đang tải ảnh/video lên...</p>}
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
                            className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-600 text-white text-[10px] font-bold"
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
                  className="px-5 py-2 bg-brand-accent hover:bg-brand-accentHover text-brand-dark font-bold rounded-lg disabled:opacity-50"
                >
                  {busy ? 'Đang gửi...' : 'Gửi Đánh Giá'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

        {/* TAB: ADDRESS BOOK */}
        {activeTab === 'addresses' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-brand-slate/15 rounded-2xl p-6 space-y-4 shadow-sm">
              <h2 className="text-sm font-bold text-brand-dark">Thêm Địa Chỉ Nhận Hàng Mới</h2>
              <form onSubmit={handleCreateAddress} className="space-y-3 text-xs">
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
              <h2 className="text-sm font-bold text-brand-dark">Danh Sách Địa Chỉ Đã Lưu ({addresses.length})</h2>
              {addresses.length === 0 ? (
                <p className="text-xs text-brand-slate">Bạn chưa lưu địa chỉ nhận hàng nào.</p>
              ) : (
                addresses.map((a) => (
                  <div key={a.id} className="p-3.5 rounded-xl border border-brand-slate/15 bg-brand-light/40 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-brand-dark">
                        {a.recipient_name} · {a.phone}
                      </span>
                      {a.is_default && (
                        <span className="px-2 py-0.5 rounded bg-brand-dark text-brand-accent text-[10px] font-bold">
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
                          className="px-2.5 py-1 rounded border border-teal-300 text-teal-800 hover:bg-teal-50 text-[11px] font-semibold"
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
                        className="px-2.5 py-1 rounded border border-rose-300 text-rose-700 hover:bg-rose-50 text-[11px] font-semibold"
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
              <h2 className="text-sm font-bold text-brand-dark">Sản Phẩm Yêu Thích ({wishlistProducts.length})</h2>
              {wishlistProducts.length === 0 ? (
                <p className="text-xs text-brand-slate">Chưa có sản phẩm yêu thích nào. Bấm biểu tượng ♥ trên thẻ sản phẩm ở trang chủ để lưu.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {wishlistProducts.map((p) => (
                    <div key={p.id} className="p-3 rounded-xl border border-brand-slate/15 flex gap-3 items-center">
                      <img src={p.thumbnail} alt={p.title} className="w-16 h-16 object-contain bg-brand-light rounded p-1" />
                      <div className="min-w-0 flex-1 text-xs">
                        <a href={`/?product=${p.slug}`} className="font-bold text-brand-dark hover:text-teal-700 line-clamp-2">
                          {p.title}
                        </a>
                        <div className="font-extrabold text-teal-700 mt-1">{formatCurrency(p.price)}</div>
                        <button
                          type="button"
                          onClick={async () => {
                            await toggleWishlistProduct(p.id);
                            setWishlistProducts((prev) => prev.filter((item) => item.id !== p.id));
                            notify('Đã bỏ khỏi danh sách yêu thích');
                          }}
                          className="mt-1 text-[11px] text-rose-600 hover:underline font-semibold"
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
              <h2 className="text-sm font-bold text-brand-dark">Sản Phẩm Đã Xem Gần Đây ({recentlyViewed.length})</h2>
              {recentlyViewed.length === 0 ? (
                <p className="text-xs text-brand-slate">Chưa có lịch sử xem sản phẩm.</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {recentlyViewed.map((p) => (
                    <a
                      key={p.id}
                      href={`/?product=${p.slug}`}
                      className="p-3 rounded-xl border border-brand-slate/15 hover:border-brand-accent bg-brand-light/40 text-xs transition"
                    >
                      <img src={p.thumbnail} alt={p.title} className="w-full h-24 object-contain mb-2" />
                      <div className="font-semibold text-brand-dark line-clamp-2">{p.title}</div>
                      <div className="font-bold text-teal-700 mt-1">{formatCurrency(p.price)}</div>
                    </a>
                  ))}
                </div>
              )}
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
              <h3 className="text-sm font-bold">Yêu Cầu Trả Hàng - Hoàn Tiền ({returnTarget.order_code})</h3>
            </div>
            <form onSubmit={handleConfirmReturnOrder} className="p-6 space-y-4 text-xs">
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
              <h3 className="text-sm font-bold">Xác Nhận Hủy Đơn {cancelTarget.order_code}</h3>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-xs text-brand-slate leading-relaxed">
                Đơn hàng sẽ chuyển sang trạng thái <strong className="text-brand-dark">Đã hủy (CANCELLED)</strong> và số lượng sản phẩm sẽ được hoàn trả ngay về kho của chi nhánh.
              </p>
              <form onSubmit={handleConfirmCancelOrder} className="space-y-3 text-xs">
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
