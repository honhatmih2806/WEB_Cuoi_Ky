'use client';

import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { CartItem, Order, StoreInfo } from '../types';
import { formatCurrency } from './ProductCard';
import {
  AuthUser,
  calculateVoucherDiscount,
  fetchProfile,
  submitCheckout,
  SuggestedStore,
} from '../services/api';

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  voucherCode: string;
  authUser: AuthUser | null;
  stores: StoreInfo[];
  selectedStoreId: string;
  onSelectStore: (storeId: string) => void;
  onOrderSuccess: (order: Order) => void;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  isOpen,
  onClose,
  items,
  voucherCode,
  authUser,
  stores,
  selectedStoreId,
  onSelectStore,
  onOrderSuccess,
}) => {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    address: '',
    paymentMethod: 'BANKING_QR', // COD, BANKING_QR
    shippingPriority: 'NORMAL' as 'NORMAL' | 'EXPRESS',
    notes: '',
  });

  const [localVoucher, setLocalVoucher] = useState<string>(voucherCode || '');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [suggestedStores, setSuggestedStores] = useState<SuggestedStore[]>([]);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Reset receipt & errors on open/close and auto-fill from the signed-in account.
  useEffect(() => {
    if (!isOpen) {
      setConfirmedOrder(null);
      setErrorMsg('');
      setSuggestedStores([]);
      setCopiedCode(false);
      setLoading(false);
      return;
    }

    setConfirmedOrder(null);
    setErrorMsg('');
    setSuggestedStores([]);
    setLocalVoucher(voucherCode || '');

    if (authUser) {
      setFormData((prev) => ({
        ...prev,
        name: authUser.full_name || prev.name,
        email: authUser.email || prev.email,
      }));
      fetchProfile()
        .then((profile) => {
          setFormData((prev) => ({
            ...prev,
            name: profile.full_name || prev.name,
            email: profile.email || prev.email,
            phone: profile.phone || prev.phone,
          }));
        })
        .catch(() => {});
    }
  }, [isOpen, authUser, voucherCode]);

  if (!isOpen) return null;

  const subtotal = items.reduce((s, i) => s + i.product.price * i.quantity, 0);
  const voucherCalc = calculateVoucherDiscount(localVoucher, subtotal);
  const discount = voucherCalc.valid ? voucherCalc.discount : 0;
  const finalTotal = Math.max(0, subtotal - discount);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuggestedStores([]);
    setLoading(true);

    const payload = {
      customer_name: formData.name.trim(),
      customer_email: formData.email.trim(),
      customer_phone: formData.phone.trim(),
      shipping_address: formData.address.trim(),
      payment_method: formData.paymentMethod,
      shipping_priority: formData.shippingPriority,
      voucher_code: voucherCalc.valid && voucherCalc.code ? voucherCalc.code : undefined,
      notes: formData.notes.trim() || undefined,
      items: items.map((i) => ({ product_id: i.product.id, quantity: i.quantity })),
      store_id: selectedStoreId || undefined,
    };

    const res = await submitCheckout(payload);
    setLoading(false);

    if (res.success && res.data) {
      setConfirmedOrder(res.data);
      onOrderSuccess(res.data);
    } else {
      setErrorMsg(res.error || 'Có lỗi xảy ra khi tạo đơn hàng.');
      if (res.suggested_stores && res.suggested_stores.length > 0) {
        setSuggestedStores(res.suggested_stores);
      }
    }
  };

  const handleCopyOrderCode = () => {
    if (confirmedOrder) {
      navigator.clipboard.writeText(confirmedOrder.order_code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  return (
    <div
      onMouseDown={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-brand-dark/60 backdrop-blur-sm overflow-y-auto"
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="relative w-full max-w-2xl bg-white border border-brand-slate/20 rounded-2xl shadow-2xl overflow-hidden my-auto max-h-[94vh] flex flex-col"
      >
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-brand-slate/15 flex items-center justify-between bg-brand-dark text-white">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-white uppercase tracking-wide">
              {confirmedOrder ? 'Đặt Hàng Thành Công' : 'Thanh Toán & Xác Nhận Đơn Hàng'}
            </h2>
            <p className="text-[11px] text-brand-light/75">
              {confirmedOrder
                ? 'Đơn hàng đã được lưu vào tài khoản của bạn'
                : 'Tồn kho được giữ an toàn theo chi nhánh khi xác nhận'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-brand-navy text-brand-light hover:text-white transition"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 sm:p-7 overflow-y-auto flex-1">
          {confirmedOrder ? (
            <div className="space-y-6 text-center py-2">
              <div className="w-12 h-12 mx-auto rounded-full bg-brand-accent/20 border border-brand-accent flex items-center justify-center text-brand-dark font-bold text-lg">
                ✓
              </div>

              <div>
                <h3 className="text-lg font-bold text-brand-dark">Đơn Hàng Đã Được Tiếp Nhận!</h3>
                <p className="text-xs text-brand-slate mt-1 max-w-md mx-auto">
                  Thông tin xác nhận đã gửi tới <strong className="text-brand-dark">{confirmedOrder.customer_email}</strong>. Bạn có thể xem lại hoặc hủy đơn (khi còn chờ xác nhận) trong mục <strong className="text-brand-dark">Hồ sơ &amp; Đơn hàng</strong>.
                </p>
              </div>

              {/* Order Code Box */}
              <div className="p-4 rounded-xl bg-brand-light border border-brand-slate/15 max-w-md mx-auto space-y-2">
                <span className="text-[11px] text-brand-slate uppercase font-semibold">Mã Đơn Hàng Của Quý Khách</span>
                <div className="flex items-center justify-center gap-2">
                  <span className="text-base sm:text-lg font-mono font-bold text-brand-dark">
                    {confirmedOrder.order_code}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyOrderCode}
                    className="px-2 py-1 bg-white border border-brand-slate/30 hover:border-brand-accent text-[10px] font-semibold text-brand-dark rounded transition"
                  >
                    {copiedCode ? 'Đã sao chép' : 'Sao chép'}
                  </button>
                </div>
                <div className="flex flex-wrap justify-center gap-2 pt-1 text-[11px] text-brand-slate">
                  {confirmedOrder.store_name && (
                    <span className="px-2 py-0.5 rounded bg-white border border-brand-slate/15">
                      Chi nhánh: <strong className="text-brand-dark">{confirmedOrder.store_name}</strong>
                    </span>
                  )}
                  <span
                    className={`px-2 py-0.5 rounded font-semibold ${
                      confirmedOrder.shipping_priority === 'EXPRESS'
                        ? 'bg-amber-100 text-amber-900 border border-amber-200'
                        : 'bg-white border border-brand-slate/15 text-brand-dark'
                    }`}
                  >
                    {confirmedOrder.shipping_priority === 'EXPRESS' ? 'Giao Hỏa Tốc' : 'Giao Tiêu Chuẩn'}
                  </span>
                </div>
              </div>

              {/* Banking QR payment section if chosen */}
              {confirmedOrder.payment_method === 'BANKING_QR' && (
                <div className="p-5 rounded-xl border border-brand-slate/15 bg-white max-w-md mx-auto space-y-3 text-left">
                  <div className="text-xs font-bold text-brand-dark border-b border-brand-slate/10 pb-2">
                    Thanh Toán Chuyển Khoản Nhanh VietQR 24/7
                  </div>
                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    <img
                      src={`https://api.vietqr.io/image/970422-0988776655-compact2.jpg?amount=${confirmedOrder.final_amount}&addInfo=${confirmedOrder.order_code}&accountName=UTETECHSTORE`}
                      alt="VietQR Chuyển Khoản"
                      className="w-36 h-36 border border-brand-slate/20 rounded-lg p-1 bg-white object-contain"
                    />
                    <div className="text-xs space-y-1 text-brand-slate flex-1">
                      <div>Ngân hàng: <strong className="text-brand-dark">MB Bank</strong></div>
                      <div>Số tài khoản: <strong className="text-brand-dark font-mono">0988776655</strong></div>
                      <div>Chủ tài khoản: <strong className="text-brand-dark">UTETECHSTORE</strong></div>
                      <div>Số tiền: <strong className="text-brand-dark font-bold">{formatCurrency(confirmedOrder.final_amount)}</strong></div>
                      <div>Nội dung: <strong className="text-brand-dark font-mono">{confirmedOrder.order_code}</strong></div>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap justify-center gap-3">
                <a
                  href="/profile"
                  className="px-5 py-2.5 bg-brand-accent hover:bg-brand-accentHover text-brand-dark text-xs font-bold rounded-lg transition"
                >
                  Xem Đơn Hàng Của Tôi →
                </a>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2.5 border border-brand-slate/30 hover:border-brand-dark text-brand-dark text-xs font-semibold rounded-lg transition"
                >
                  Tiếp Tục Mua Sắm
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {errorMsg && (
                <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs space-y-2">
                  <p className="font-semibold">{errorMsg}</p>
                  {suggestedStores.length > 0 && (
                    <div className="pt-1 space-y-1.5">
                      <p className="text-[11px] text-rose-800">Chi nhánh khác đang còn đủ hàng — bấm để chuyển ngay:</p>
                      <div className="flex flex-wrap gap-2">
                        {suggestedStores.map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => {
                              onSelectStore(st.id);
                              setErrorMsg('');
                              setSuggestedStores([]);
                            }}
                            className="px-3 py-1 bg-white border border-rose-300 hover:border-brand-dark rounded-md text-[11px] font-semibold text-brand-dark"
                          >
                            Chuyển sang {st.name} (còn {st.stock})
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Branch Selector */}
              {stores.length > 0 && (
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-brand-dark uppercase tracking-wider block">
                    Chi Nhánh Xuất Kho &amp; Giao Hàng *
                  </label>
                  <select
                    value={selectedStoreId}
                    onChange={(e) => onSelectStore(e.target.value)}
                    className="w-full px-3 py-2 bg-brand-light border border-brand-slate/25 rounded-lg text-xs text-brand-dark font-medium focus:bg-white focus:border-brand-accent focus:outline-none"
                  >
                    {stores.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name} ({st.code}) — {st.address}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Customer Info */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold text-brand-dark uppercase tracking-wider">
                  Thông Tin Người Nhận Hàng
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-brand-slate block mb-1">
                      Họ và Tên *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      placeholder="Nhập họ và tên người nhận"
                      className="w-full px-3 py-2 bg-brand-light border border-brand-slate/20 rounded-lg text-xs text-brand-dark focus:bg-white focus:border-brand-accent focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-brand-slate block mb-1">
                      Số Điện Thoại Nhận Hàng *
                    </label>
                    <input
                      type="tel"
                      required
                      minLength={9}
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      placeholder="VD: 0912345678"
                      className="w-full px-3 py-2 bg-brand-light border border-brand-slate/20 rounded-lg text-xs text-brand-dark focus:bg-white focus:border-brand-accent focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-brand-slate block mb-1">
                    Email Nhận Xác Nhận &amp; Mã Đơn Hàng *
                  </label>
                  <input
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="you@example.com"
                    className="w-full px-3 py-2 bg-brand-light border border-brand-slate/20 rounded-lg text-xs text-brand-dark focus:bg-white focus:border-brand-accent focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-brand-slate block mb-1">
                    Địa Chỉ Giao Hàng Chi Tiết *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={5}
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành phố"
                    className="w-full px-3 py-2 bg-brand-light border border-brand-slate/20 rounded-lg text-xs text-brand-dark focus:bg-white focus:border-brand-accent focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-brand-slate block mb-1">
                    Ghi Chú Giao Hàng (tùy chọn)
                  </label>
                  <input
                    type="text"
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    placeholder="VD: Giao giờ hành chính, gọi trước 15 phút"
                    className="w-full px-3 py-2 bg-brand-light border border-brand-slate/20 rounded-lg text-xs text-brand-dark focus:bg-white focus:border-brand-accent focus:outline-none"
                  />
                </div>
              </div>

              {/* Voucher Switcher on Checkout */}
              <div className="space-y-2 pt-2 border-t border-brand-slate/10">
                <label className="text-xs font-bold text-brand-dark uppercase tracking-wider block">
                  Mã Giảm Giá (Voucher)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={localVoucher}
                    onChange={(e) => setLocalVoucher(e.target.value.toUpperCase())}
                    placeholder="Nhập mã UTEVIP, LUXURY hoặc UTETECHSTORE"
                    className="flex-1 min-w-[200px] px-3 py-2 bg-brand-light border border-brand-slate/20 rounded-lg text-xs uppercase text-brand-dark focus:bg-white focus:border-brand-accent focus:outline-none"
                  />
                  {['UTEVIP', 'LUXURY', 'UTETECHSTORE'].map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setLocalVoucher(localVoucher === code ? '' : code)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition ${
                        localVoucher === code
                          ? 'bg-brand-dark text-brand-accent border-brand-dark'
                          : 'bg-white text-brand-slate border-brand-slate/25 hover:border-brand-accent hover:text-brand-dark'
                      }`}
                    >
                      {code}
                    </button>
                  ))}
                </div>
                {localVoucher.trim() && !voucherCalc.valid && (
                  <p className="text-[11px] text-rose-600 font-medium">{voucherCalc.error}</p>
                )}
              </div>

              {/* Shipping Priority */}
              <div className="space-y-2.5 pt-2 border-t border-brand-slate/10">
                <h3 className="text-xs font-bold text-brand-dark uppercase tracking-wider">
                  Mức Độ Ưu Tiên Giao Hàng
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div
                    onClick={() => setFormData({ ...formData, shippingPriority: 'NORMAL' })}
                    className={`p-3 rounded-xl border cursor-pointer transition ${
                      formData.shippingPriority === 'NORMAL'
                        ? 'border-brand-accent bg-brand-accent/10 ring-1 ring-brand-accent'
                        : 'border-brand-slate/20 hover:border-brand-slate bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <strong className="text-xs font-bold text-brand-dark">Giao Tiêu Chuẩn (NORMAL)</strong>
                      <span className="text-[10px] text-emerald-700 font-semibold">Miễn phí</span>
                    </div>
                    <p className="text-[11px] text-brand-slate mt-1">Xử lý theo thứ tự thông thường (1–3 ngày).</p>
                  </div>
                  <div
                    onClick={() => setFormData({ ...formData, shippingPriority: 'EXPRESS' })}
                    className={`p-3 rounded-xl border cursor-pointer transition ${
                      formData.shippingPriority === 'EXPRESS'
                        ? 'border-amber-500 bg-amber-50/60 ring-1 ring-amber-500'
                        : 'border-brand-slate/20 hover:border-brand-slate bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <strong className="text-xs font-bold text-brand-dark">Giao Hỏa Tốc (EXPRESS)</strong>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold">
                        Ưu tiên duyệt
                      </span>
                    </div>
                    <p className="text-[11px] text-brand-slate mt-1">Ưu tiên đóng gói và giao nhanh trong ngày.</p>
                  </div>
                </div>
              </div>

              {/* Payment Methods */}
              <div className="space-y-2.5 pt-2 border-t border-brand-slate/10">
                <h3 className="text-xs font-bold text-brand-dark uppercase tracking-wider">
                  Phương Thức Thanh Toán
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div
                    onClick={() => setFormData({ ...formData, paymentMethod: 'BANKING_QR' })}
                    className={`p-3.5 rounded-xl border cursor-pointer transition ${
                      formData.paymentMethod === 'BANKING_QR'
                        ? 'border-brand-accent bg-brand-accent/10 ring-1 ring-brand-accent'
                        : 'border-brand-slate/20 hover:border-brand-slate bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <strong className="text-xs font-bold text-brand-dark">Chuyển Khoản VietQR</strong>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-brand-dark text-brand-accent">
                        Khuyên dùng
                      </span>
                    </div>
                    <p className="text-[11px] text-brand-slate mt-1">Quét mã QR nhanh qua ứng dụng ngân hàng.</p>
                  </div>

                  <div
                    onClick={() => setFormData({ ...formData, paymentMethod: 'COD' })}
                    className={`p-3.5 rounded-xl border cursor-pointer transition ${
                      formData.paymentMethod === 'COD'
                        ? 'border-brand-accent bg-brand-accent/10 ring-1 ring-brand-accent'
                        : 'border-brand-slate/20 hover:border-brand-slate bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <strong className="text-xs font-bold text-brand-dark">Thanh Toán Khi Nhận (COD)</strong>
                      <span className="text-[10px] text-brand-slate">Đồng kiểm</span>
                    </div>
                    <p className="text-[11px] text-brand-slate mt-1">Kiểm tra nguyên seal trước khi thanh toán.</p>
                  </div>
                </div>
              </div>

              {/* Price Summary & Submit */}
              <div className="pt-3 border-t border-brand-slate/15 space-y-2">
                <div className="flex justify-between text-xs text-brand-slate">
                  <span>Tạm tính ({items.reduce((s, i) => s + i.quantity, 0)} sản phẩm):</span>
                  <span className="font-semibold text-brand-dark">{formatCurrency(subtotal)}</span>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between text-xs text-emerald-700 font-semibold">
                    <span>Giảm giá voucher ({voucherCalc.code}):</span>
                    <span>-{formatCurrency(discount)}</span>
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <div>
                    <span className="text-[11px] text-brand-slate block">Tổng thanh toán thực tế:</span>
                    <span className="text-lg font-extrabold text-brand-dark">{formatCurrency(finalTotal)}</span>
                  </div>

                  <button
                    type="submit"
                    disabled={loading || items.length === 0}
                    className="px-6 py-2.5 bg-brand-accent hover:bg-brand-accentHover text-brand-dark text-xs font-bold rounded-lg shadow-sm transition disabled:opacity-50"
                  >
                    {loading ? 'Đang khóa tồn kho & tạo đơn...' : 'Xác Nhận Đặt Hàng'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
