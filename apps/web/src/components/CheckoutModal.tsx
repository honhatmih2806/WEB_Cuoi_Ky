'use client';

import React, { useState } from 'react';
import { X, Check } from 'lucide-react';
import { CartItem, Order } from '../types';
import { formatCurrency } from './ProductCard';
import { submitCheckout } from '../services/api';

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  voucherCode: string;
  onOrderSuccess: (order: Order) => void;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  isOpen,
  onClose,
  items,
  voucherCode,
  onOrderSuccess,
}) => {
  const [formData, setFormData] = useState({
    name: 'Nguyễn Văn Hùng',
    email: 'hung.nguyen@utetechstore.com',
    phone: '0988776655',
    address: 'Toà nhà Bitexco, 2 Hải Triều, P. Bến Nghé, Quận 1, TP. Hồ Chí Minh',
    paymentMethod: 'BANKING_QR', // COD, BANKING_QR
    notes: 'Giao trong giờ hành chính, gọi trước 15 phút.',
  });

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  if (!isOpen) return null;

  const subtotal = items.reduce((s, i) => s + i.product.price * i.quantity, 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);

    const payload = {
      customer_name: formData.name,
      customer_email: formData.email,
      customer_phone: formData.phone,
      shipping_address: formData.address,
      payment_method: formData.paymentMethod,
      voucher_code: voucherCode || undefined,
      notes: formData.notes,
      items: items.map((i) => ({ product_id: i.product.id, quantity: i.quantity })),
    };

    const res = await submitCheckout(payload);
    setLoading(false);

    if (res.success && res.data) {
      setConfirmedOrder(res.data);
      onOrderSuccess(res.data);
    } else {
      setErrorMsg(res.error || 'Có lỗi xảy ra khi tạo đơn hàng.');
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-brand-dark/60 backdrop-blur-sm overflow-y-auto">
      <div className="relative w-full max-w-2xl bg-white border border-brand-slate/20 rounded-2xl shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-brand-slate/15 flex items-center justify-between bg-brand-dark text-white">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-white uppercase tracking-wide">
              {confirmedOrder ? 'Đặt Hàng Thành Công' : 'Thanh Toán & Xác Nhận Đơn Hàng'}
            </h2>
            <p className="text-[11px] text-brand-light/75">
              {confirmedOrder ? 'Cảm ơn quý khách đã tin tưởng dịch vụ' : 'Hệ thống bảo mật giao dịch tiêu chuẩn PCI-DSS'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-brand-slate text-brand-light hover:text-white transition"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 sm:p-7">
          {confirmedOrder ? (
            /* Order Success Receipt View */
            <div className="space-y-6 text-center py-2">
              <div className="w-12 h-12 mx-auto rounded-full bg-brand-accent/20 border border-brand-accent flex items-center justify-center text-brand-dark font-bold text-lg">
                ✓
              </div>

              <div>
                <h3 className="text-lg font-bold text-brand-dark">
                  Đơn Hàng Đã Được Tiếp Nhận!
                </h3>
                <p className="text-xs text-brand-slate mt-1 max-w-md mx-auto">
                  Mã vận đơn đã được gửi qua email <strong className="text-brand-dark">{confirmedOrder.customer_email}</strong>. Chuyên viên sẽ gọi điện xác nhận trong 15 phút.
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
                    onClick={handleCopyOrderCode}
                    className="px-2 py-1 bg-white border border-brand-slate/30 hover:border-brand-accent text-[10px] font-semibold text-brand-dark rounded transition"
                  >
                    {copiedCode ? 'Đã sao chép' : 'Sao chép'}
                  </button>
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
                      src={`https://api.vietqr.io/image/970422-0988776655-compact2.jpg?amount=${confirmedOrder.final_amount}&addInfo=${confirmedOrder.order_code}&accountName=TECH%20STORE%20VIETNAM`}
                      alt="VietQR Chuyển Khoản"
                      className="w-36 h-36 border border-brand-slate/20 rounded-lg p-1 bg-white object-contain"
                    />

                    <div className="text-xs space-y-1 text-brand-slate flex-1">
                      <div>Ngân hàng: <strong className="text-brand-dark">MB Bank (Quân Đội)</strong></div>
                      <div>Số tài khoản: <strong className="text-brand-dark font-mono">0988776655</strong></div>
                      <div>Chủ tài khoản: <strong className="text-brand-dark">TECH STORE VIETNAM LLC</strong></div>
                      <div>Số tiền: <strong className="text-brand-dark font-bold">{formatCurrency(confirmedOrder.final_amount)}</strong></div>
                      <div>Nội dung: <strong className="text-brand-dark font-mono">{confirmedOrder.order_code}</strong></div>
                    </div>
                  </div>
                  <p className="text-[10px] text-brand-slate italic text-center">
                    Hệ thống sẽ tự động xác nhận đơn hàng ngay khi nhận được biến động số dư.
                  </p>
                </div>
              )}

              <button
                onClick={onClose}
                className="px-6 py-2.5 bg-brand-dark hover:bg-brand-slate text-white text-xs font-semibold rounded-lg transition"
              >
                Hoàn Tất &amp; Đóng
              </button>
            </div>
          ) : (
            /* Checkout Form */
            <form onSubmit={handleSubmit} className="space-y-5">
              {errorMsg && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  {errorMsg}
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
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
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
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      className="w-full px-3 py-2 bg-brand-light border border-brand-slate/20 rounded-lg text-xs text-brand-dark focus:bg-white focus:border-brand-accent focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-brand-slate block mb-1">
                    Email Nhận Hóa Đơn VAT &amp; Mã Tra Cứu *
                  </label>
                  <input
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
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
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    className="w-full px-3 py-2 bg-brand-light border border-brand-slate/20 rounded-lg text-xs text-brand-dark focus:bg-white focus:border-brand-accent focus:outline-none"
                  />
                </div>
              </div>

              {/* Payment Methods */}
              <div className="space-y-3 pt-2 border-t border-brand-slate/15">
                <h3 className="text-xs font-bold text-brand-dark uppercase tracking-wider">
                  Phương Thức Thanh Toán
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div
                    onClick={() => setFormData({ ...formData, paymentMethod: 'BANKING_QR' })}
                    className={`p-3.5 rounded-xl border cursor-pointer transition ${
                      formData.paymentMethod === 'BANKING_QR'
                        ? 'border-brand-accent bg-brand-accent/5'
                        : 'border-brand-slate/20 hover:border-brand-slate bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <strong className="text-xs font-bold text-brand-dark">Chuyển Khoản VietQR</strong>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-brand-accent text-brand-dark">
                        Khuyên dùng
                      </span>
                    </div>
                    <p className="text-[11px] text-brand-slate mt-1">
                      Quét mã QR tự động qua ứng dụng mọi ngân hàng.
                    </p>
                  </div>

                  <div
                    onClick={() => setFormData({ ...formData, paymentMethod: 'COD' })}
                    className={`p-3.5 rounded-xl border cursor-pointer transition ${
                      formData.paymentMethod === 'COD'
                        ? 'border-brand-accent bg-brand-accent/5'
                        : 'border-brand-slate/20 hover:border-brand-slate bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <strong className="text-xs font-bold text-brand-dark">Thanh Toán Khi Nhận (COD)</strong>
                      <span className="text-[10px] text-brand-slate">Đồng kiểm</span>
                    </div>
                    <p className="text-[11px] text-brand-slate mt-1">
                      Kiểm tra nguyên seal trước khi thanh toán tiền mặt.
                    </p>
                  </div>
                </div>
              </div>

              {/* Submit Action */}
              <div className="pt-3 border-t border-brand-slate/15 flex items-center justify-between">
                <div>
                  <span className="text-[11px] text-brand-slate block">Tổng thanh toán:</span>
                  <span className="text-base font-bold text-brand-dark">{formatCurrency(subtotal)}</span>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="px-6 py-2.5 bg-brand-accent hover:bg-brand-accentHover text-brand-dark text-xs font-bold rounded-lg shadow-sm transition disabled:opacity-50"
                >
                  {loading ? 'Đang tạo đơn hàng...' : 'Xác Nhận Đặt Hàng'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
