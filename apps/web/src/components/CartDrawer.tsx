'use client';

import React from 'react';
import { X, Trash2, ShoppingBag } from 'lucide-react';
import { CartItem } from '../types';
import { formatCurrency } from './ProductCard';
import { ProductImage } from './ProductImage';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  onUpdateQuantity: (productId: string, quantity: number) => void;
  onRemoveItem: (productId: string) => void;
  onOpenCheckout: (voucher: string) => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  isOpen,
  onClose,
  items,
  onUpdateQuantity,
  onRemoveItem,
  onOpenCheckout,
}) => {
  if (!isOpen) return null;

  const subtotal = items.reduce((sum, item) => sum + item.product.price * item.quantity, 0);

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
              <span className="text-xs bg-brand-accent text-brand-dark px-2 py-0.5 rounded-full font-bold">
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
                    <div className="text-xs text-brand-slate font-semibold uppercase tracking-wider">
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
                          type="button"
                          onClick={() => onUpdateQuantity(item.product.id, item.quantity + 1)}
                          disabled={
                            item.quantity >=
                            Math.min(
                              99,
                              Math.max(Number(item.product.chain_stock ?? 0), Number(item.product.stock ?? 0)) || 99
                            )
                          }
                          className="px-2.5 py-0.5 text-xs text-brand-slate hover:text-brand-dark disabled:opacity-35 disabled:cursor-not-allowed font-semibold"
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
              {/* Price Breakdown */}
              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between text-brand-slate">
                  <span>Tạm tính ({items.reduce((s, i) => s + i.quantity, 0)} sản phẩm):</span>
                  <span className="font-semibold text-brand-dark">{formatCurrency(subtotal)}</span>
                </div>
                <div className="flex justify-between text-brand-slate">
                  <span>Mã giảm giá &amp; phí vận chuyển:</span>
                  <span className="font-medium text-brand-slate">Áp dụng ở bước đặt hàng</span>
                </div>
                <div className="flex justify-between text-base font-bold text-brand-dark pt-2.5 border-t border-brand-slate/15">
                  <span>Tổng tạm tính:</span>
                  <span className="text-lg text-brand-dark">{formatCurrency(subtotal)}</span>
                </div>
              </div>

              {/* Checkout Button */}
              <button
                onClick={() => onOpenCheckout('')}
                className="w-full py-3.5 bg-brand-accent hover:bg-brand-slate text-white text-sm font-bold rounded-lg shadow-sm transition"
              >
                Tiến hành đặt hàng • {formatCurrency(subtotal)}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
