'use client';

import React, { useState } from 'react';
import { X, Trash2, ShoppingBag } from 'lucide-react';
import { CartItem } from '../types';
import { formatCurrency } from './ProductCard';
import { ProductImage } from './ProductImage';
import { calculateVoucherDiscount } from '../services/api';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  onUpdateQuantity: (productId: string, quantity: number) => void;
  onRemoveItem: (productId: string) => void;
  onOpenCheckout: (voucher: string) => void;
}

const VOUCHER_PRESETS = [
  { code: 'UTEVIP', label: 'UTEVIP (-5%)' },
  { code: 'LUXURY', label: 'LUXURY (-10%)' },
  { code: 'UTETECHSTORE', label: 'UTETECHSTORE (-1Tr đơn ≥20Tr)' },
];

export const CartDrawer: React.FC<CartDrawerProps> = ({
  isOpen,
  onClose,
  items,
  onUpdateQuantity,
  onRemoveItem,
  onOpenCheckout,
}) => {
  const [voucherCode, setVoucherCode] = useState<string>('');
  const [appliedVoucher, setAppliedVoucher] = useState<string>('');
  const [voucherError, setVoucherError] = useState<string>('');

  if (!isOpen) return null;

  const subtotal = items.reduce((sum, item) => sum + item.product.price * item.quantity, 0);

  // Unified voucher discount calculation (synced 1:1 with Backend orders.py)
  const voucherCalc = calculateVoucherDiscount(appliedVoucher, subtotal);
  const discount = voucherCalc.valid ? voucherCalc.discount : 0;
  const finalTotal = Math.max(0, subtotal - discount);

  const applyCode = (rawCode: string) => {
    setVoucherError('');
    const code = rawCode.trim().toUpperCase();
    setVoucherCode(code);
    if (!code) {
      setAppliedVoucher('');
      return;
    }
    const res = calculateVoucherDiscount(code, subtotal);
    if (res.valid) {
      setAppliedVoucher(res.code);
    } else {
      setAppliedVoucher('');
      setVoucherError(res.error || 'Mã không hợp lệ.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="absolute inset-0 bg-brand-dark/60 backdrop-blur-sm transition-opacity"
      />

      <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-md bg-white border-l border-brand-slate/20 shadow-2xl flex flex-col justify-between">
          {/* Header */}
          <div className="p-5 border-b border-brand-slate/15 flex items-center justify-between bg-brand-dark text-white">
            <div className="flex items-center gap-2.5">
              <ShoppingBag className="w-4 h-4 text-brand-accent" />
              <h2 className="text-sm font-bold text-white uppercase tracking-wide">
                Giỏ Hàng Mua Sắm
              </h2>
              <span className="text-[11px] bg-brand-accent text-brand-dark px-2 py-0.5 rounded-full font-bold">
                {items.length} món
              </span>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-brand-navy text-brand-light hover:text-white transition"
              aria-label="Đóng"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Cart Item List */}
          <div className="p-5 flex-1 overflow-y-auto divide-y divide-brand-slate/10 space-y-4">
            {items.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-8 space-y-3">
                <div className="w-14 h-14 rounded-2xl bg-brand-light flex items-center justify-center text-brand-slate">
                  <ShoppingBag className="w-6 h-6" />
                </div>
                <h3 className="text-sm font-bold text-brand-dark">Giỏ hàng của bạn đang trống</h3>
                <p className="text-xs text-brand-slate max-w-xs">
                  Khám phá các thiết bị điện tử cao cấp MacBook, iPhone, RTX, màn hình và linh kiện PC để thêm vào giỏ.
                </p>
                <button
                  onClick={onClose}
                  className="mt-2 px-4 py-2 bg-brand-accent hover:bg-brand-accentHover text-xs font-bold text-brand-dark rounded-lg transition"
                >
                  Tiếp tục xem sản phẩm
                </button>
              </div>
            ) : (
              items.map((item) => (
                <div key={item.product.id} className="pt-4 first:pt-0 flex gap-3.5 items-start">
                  {/* Thumbnail */}
                  <div className="w-20 h-20 rounded-lg bg-brand-light border border-brand-slate/15 p-2 flex-shrink-0 flex items-center justify-center">
                    <ProductImage
                      src={item.product.thumbnail}
                      alt={item.product.title}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="text-[10px] text-brand-slate font-semibold uppercase tracking-wider">
                      {item.product.brand_name || 'CHÍNH HÃNG'}
                    </div>
                    <h4 className="text-xs font-semibold text-brand-dark line-clamp-2 leading-snug">
                      {item.product.title}
                    </h4>
                    <div className="text-xs font-bold text-brand-dark">
                      {formatCurrency(item.product.price)}
                    </div>

                    {/* Stepper & Remove */}
                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-center border border-brand-slate/25 rounded bg-white">
                        <button
                          onClick={() => onUpdateQuantity(item.product.id, item.quantity - 1)}
                          className="px-2.5 py-0.5 text-xs text-brand-slate hover:text-brand-dark font-semibold"
                        >
                          -
                        </button>
                        <span className="px-2 text-xs font-bold text-brand-dark min-w-6 text-center">
                          {item.quantity}
                        </span>
                        <button
                          onClick={() => onUpdateQuantity(item.product.id, item.quantity + 1)}
                          className="px-2.5 py-0.5 text-xs text-brand-slate hover:text-brand-dark font-semibold"
                        >
                          +
                        </button>
                      </div>

                      <button
                        onClick={() => onRemoveItem(item.product.id)}
                        className="text-brand-slate/60 hover:text-rose-600 p-1 transition"
                        title="Xóa khỏi giỏ"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Footer & Checkout Action */}
          {items.length > 0 && (
            <div className="p-5 border-t border-brand-slate/15 bg-brand-light space-y-4">
              {/* Voucher Code Box */}
              <div className="space-y-2">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={voucherCode}
                    onChange={(e) => setVoucherCode(e.target.value)}
                    placeholder="Nhập mã ưu đãi (UTEVIP, LUXURY, UTETECHSTORE)"
                    className="flex-1 px-3 py-1.5 bg-white border border-brand-slate/25 rounded-lg text-xs uppercase placeholder-brand-slate/50 text-brand-dark focus:outline-none focus:border-brand-accent"
                  />
                  <button
                    type="button"
                    onClick={() => applyCode(voucherCode)}
                    className="px-3.5 py-1.5 bg-brand-dark hover:bg-brand-navy text-white text-xs font-semibold rounded-lg transition"
                  >
                    Áp dụng
                  </button>
                </div>

                {/* Quick Voucher Chips */}
                <div className="flex flex-wrap gap-1.5">
                  {VOUCHER_PRESETS.map((v) => {
                    const active = appliedVoucher === v.code;
                    return (
                      <button
                        key={v.code}
                        type="button"
                        onClick={() => applyCode(active ? '' : v.code)}
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold border transition ${
                          active
                            ? 'bg-brand-dark text-brand-accent border-brand-dark'
                            : 'bg-white text-brand-slate border-brand-slate/20 hover:border-brand-accent hover:text-brand-dark'
                        }`}
                      >
                        {v.label}
                      </button>
                    );
                  })}
                </div>

                {appliedVoucher && voucherCalc.valid && (
                  <p className="text-[11px] text-emerald-700 font-semibold">
                    Đã kích hoạt mã {appliedVoucher} (-{formatCurrency(discount)})
                  </p>
                )}
                {voucherError && (
                  <p className="text-[11px] text-rose-600 font-medium">{voucherError}</p>
                )}
              </div>

              {/* Price Breakdown */}
              <div className="space-y-1.5 text-xs border-t border-brand-slate/15 pt-3">
                <div className="flex justify-between text-brand-slate">
                  <span>Tạm tính ({items.reduce((s, i) => s + i.quantity, 0)} sản phẩm):</span>
                  <span className="font-semibold text-brand-dark">{formatCurrency(subtotal)}</span>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>Ưu đãi voucher ({appliedVoucher}):</span>
                    <span>-{formatCurrency(discount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-brand-slate">
                  <span>Vận chuyển bảo hiểm:</span>
                  <span className="font-semibold text-brand-dark">Miễn phí toàn quốc</span>
                </div>
                <div className="flex justify-between text-sm font-bold text-brand-dark pt-2 border-t border-brand-slate/15">
                  <span>Tổng thanh toán:</span>
                  <span className="text-base text-brand-dark">{formatCurrency(finalTotal)}</span>
                </div>
              </div>

              {/* Checkout Button */}
              <button
                onClick={() => onOpenCheckout(voucherCalc.valid ? appliedVoucher : '')}
                className="w-full py-3 bg-brand-accent hover:bg-brand-accentHover text-brand-dark text-xs font-bold rounded-lg shadow-sm transition"
              >
                Tiến hành đặt hàng • {formatCurrency(finalTotal)}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
