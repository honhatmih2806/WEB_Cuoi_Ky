'use client';

import React, { useEffect, useState } from 'react';
import { Order, UserProfile } from '../../types';
import {
  cancelMyOrder,
  changePassword,
  fetchMyOrders,
  fetchProfile,
  getStoredAuth,
  updateProfile,
} from '../../services/api';
import { formatCurrency } from '../../components/ProductCard';
import { getOrderStatusMeta, OrderStatusProgress } from '../../components/OrderStatusProgress';
import { sanitizePhoneInput, validateVietnamesePhone } from '../../services/validation';

export default function UserProfilePage() {
  const [activeTab, setActiveTab] = useState<'orders' | 'info' | 'password'>('orders');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [notSignedIn, setNotSignedIn] = useState(false);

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

  // Review modal state
  const [reviewTarget, setReviewTarget] = useState<{
    orderCode: string;
    productId: string;
    productTitle: string;
  } | null>(null);
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [reviewComment, setReviewComment] = useState<string>('');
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
      const [me, myOrders] = await Promise.all([fetchProfile(), fetchMyOrders()]);
      setProfile(me);
      setFullName(me.full_name || '');
      setPhone(me.phone || '');
      setOrders(myOrders);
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
    if (reviewComment.trim().length < 3) {
      notify('Vui lòng nhập bình luận ít nhất 3 ký tự', true);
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
        body: JSON.stringify({ rating: reviewRating, comment: reviewComment.trim() }),
      });
      const json = await res.json();
      if (!res.ok || json?.success === false) {
        throw new Error(json?.error?.message || 'Không thể gửi đánh giá');
      }
      setReviewedMap((prev) => ({ ...prev, [`${reviewTarget.orderCode}:${reviewTarget.productId}`]: true }));
      notify('Cảm ơn bạn đã đánh giá sản phẩm! Đánh giá đã được ghi nhận.');
      setReviewTarget(null);
      setReviewRating(5);
      setReviewComment('');
    } catch (err: any) {
      notify(err?.message || 'Lỗi gửi đánh giá sản phẩm', true);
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
            {orders.length === 0 ? (
              <div className="bg-white border border-brand-slate/15 rounded-2xl p-10 text-center space-y-3 shadow-sm">
                <h2 className="text-base font-bold text-brand-dark">Bạn chưa có đơn hàng nào</h2>
                <p className="text-xs text-brand-slate">
                  Các đơn hàng bạn đặt sẽ tự động lưu tại đây để tiện theo dõi trạng thái và hủy đơn khi cần.
                </p>
                <a
                  href="/"
                  className="inline-block px-5 py-2.5 bg-brand-accent hover:bg-brand-accentHover text-brand-dark text-xs font-bold rounded-lg transition"
                >
                  Khám phá sản phẩm ngay
                </a>
              </div>
            ) : (
              orders.map((ord) => {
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
                <label className="block font-semibold text-brand-slate mb-1">Bình luận chi tiết</label>
                <textarea
                  required
                  minLength={3}
                  rows={3}
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Chia sẻ trải nghiệm thực tế về sản phẩm, đóng gói, tốc độ giao hàng..."
                  className="w-full px-3 py-2 bg-brand-light border border-brand-slate/25 rounded-lg text-brand-dark focus:bg-white focus:outline-none focus:border-brand-accent"
                />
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
