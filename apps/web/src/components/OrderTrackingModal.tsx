'use client';

import React, { useEffect, useState } from 'react';
import { Lock, X, Search } from 'lucide-react';
import { Order } from '../types';
import { formatCurrency } from './ProductCard';
import { ProductImage } from './ProductImage';
import { AuthUser, cancelMyOrder, fetchMyOrders, trackOrder } from '../services/api';
import { getOrderStatusMeta, OrderStatusProgress } from './OrderStatusProgress';

interface OrderTrackingModalProps {
  isOpen: boolean;
  onClose: () => void;
  authUser?: AuthUser | null;
  onOpenLogin?: () => void;
  onSelectProductSlug?: (slug: string, storeId?: string | null) => void;
}

export const OrderTrackingModal: React.FC<OrderTrackingModalProps> = ({
  isOpen,
  onClose,
  authUser,
  onOpenLogin,
  onSelectProductSlug,
}) => {
  const [orderCode, setOrderCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [order, setOrder] = useState<Order | null>(null);
  const [myOrders, setMyOrders] = useState<Order[]>([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    if (!isOpen || !authUser) {
      setOrder(null);
      setOrderCode('');
      setMyOrders([]);
      setErrorMsg('');
      return;
    }
    setErrorMsg('');
    fetchMyOrders()
      .then(setMyOrders)
      .catch(() => setMyOrders([]));
  }, [isOpen, authUser]);

  if (!isOpen) return null;

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderCode.trim()) return;
    setLoading(true);
    setErrorMsg('');
    setOrder(null);

    const res = await trackOrder(orderCode.trim());
    setLoading(false);
    if (res.success && res.data) {
      setOrder(res.data);
    } else {
      setErrorMsg(res.error || 'Không tìm thấy đơn hàng với mã này trong hệ thống.');
    }
  };

  const handleCancelCurrentOrder = async () => {
    if (!order || cancelling) return;
    if (!confirm(`Bạn chắc chắn muốn hủy đơn hàng ${order.order_code}? Tồn kho sẽ được hoàn trả lại cho chi nhánh.`)) return;
    setCancelling(true);
    setErrorMsg('');
    try {
      const updated = await cancelMyOrder(order.id);
      setOrder(updated);
      setMyOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
    } catch (err: any) {
      setErrorMsg(err.message || 'Không thể hủy đơn hàng');
    } finally {
      setCancelling(false);
    }
  };

  const statusMeta = order ? getOrderStatusMeta(order.order_status) : null;

  return (
    <div
      onMouseDown={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-brand-dark/60 backdrop-blur-sm overflow-y-auto"
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="relative w-full max-w-xl bg-white border border-brand-slate/20 rounded-2xl shadow-xl overflow-hidden my-auto max-h-[92vh] flex flex-col"
      >
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-brand-slate/15 flex items-center justify-between bg-brand-dark text-white">
          <div>
            <h2 className="text-sm font-bold text-white uppercase tracking-wide">
              Tra Cứu Vận Đơn &amp; Trạng Thái
            </h2>
            <p className="text-[11px] text-brand-light/75">
              {authUser
                ? 'Chọn đơn hàng gần đây của bạn hoặc nhập mã vận đơn của bạn'
                : 'Yêu cầu đăng nhập để bảo vệ thông tin cá nhân và đơn hàng'}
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
        <div className="p-5 sm:p-7 space-y-5 overflow-y-auto flex-1">
          {!authUser ? (
            <div className="py-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-brand-light border border-brand-slate/20 mx-auto flex items-center justify-center text-brand-dark">
                <Lock className="w-6 h-6 text-brand-accent" />
              </div>
              <div className="space-y-1.5 max-w-sm mx-auto">
                <h3 className="text-sm font-bold text-brand-dark">
                  Vui lòng đăng nhập để tra cứu đơn hàng
                </h3>
                <p className="text-xs text-brand-slate leading-relaxed">
                  Để bảo vệ thông tin cá nhân (Họ tên, Số điện thoại, Địa chỉ giao hàng), hệ thống chỉ cho phép tài khoản chủ đơn hàng xem chi tiết vận đơn.
                </p>
              </div>
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg border border-brand-slate/25 text-xs font-semibold text-brand-slate hover:bg-brand-light transition"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    if (onOpenLogin) onOpenLogin();
                  }}
                  className="px-5 py-2 rounded-lg bg-brand-accent hover:bg-brand-accentHover text-brand-dark text-xs font-bold transition"
                >
                  Đăng nhập ngay
                </button>
              </div>
            </div>
          ) : (
            <>
          <form onSubmit={handleTrack} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-brand-slate/70 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={orderCode}
                onChange={(e) => setOrderCode(e.target.value)}
                placeholder="Nhập mã đơn hàng (VD: ORD-2026-XXXXX)"
                className="w-full pl-9 pr-3 py-2 bg-brand-light border border-brand-slate/20 rounded-lg text-xs text-brand-dark uppercase focus:outline-none focus:border-brand-accent focus:bg-white font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 bg-brand-accent hover:bg-brand-accentHover text-brand-dark text-xs font-bold rounded-lg transition"
            >
              {loading ? 'Đang tìm...' : 'Tra Cứu'}
            </button>
          </form>

          {/* Signed-in user's recent orders quick selector */}
          {authUser && myOrders.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-brand-slate uppercase tracking-wider">
                  Đơn hàng gần đây của bạn ({myOrders.length})
                </span>
                <a href="/profile" className="text-[11px] font-semibold text-brand-dark hover:text-brand-accent underline">
                  Mở trang Hồ sơ →
                </a>
              </div>
              <div className="flex flex-wrap gap-2">
                {myOrders.slice(0, 6).map((o) => {
                  const m = getOrderStatusMeta(o.order_status);
                  const isSelected = order?.id === o.id;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => {
                        setOrder(o);
                        setOrderCode(o.order_code);
                        setErrorMsg('');
                      }}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-mono transition ${
                        isSelected
                          ? 'bg-brand-dark text-brand-accent border-brand-dark font-bold'
                          : 'bg-brand-light text-brand-dark border-brand-slate/20 hover:border-brand-accent'
                      }`}
                    >
                      {o.order_code} · <span className="font-sans">{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              {errorMsg}
            </div>
          )}

          {order && statusMeta && (
            <div className="p-5 rounded-xl bg-brand-light border border-brand-slate/15 space-y-4">
              <div className="flex justify-between items-start gap-3">
                <div>
                  <span className="text-[10px] text-brand-slate font-semibold uppercase">Mã đơn hàng:</span>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-sm font-bold text-brand-dark font-mono">{order.order_code}</span>
                    {order.shipping_priority === 'EXPRESS' && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200 text-[10px] font-bold">
                        HỎA TỐC
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-brand-slate mt-0.5">Thời gian tạo: {order.created_at}</div>
                  {order.store_name && (
                    <div className="text-[11px] text-brand-slate mt-0.5">
                      Chi nhánh xử lý: <strong className="text-brand-dark">{order.store_name}</strong>
                    </div>
                  )}
                </div>
                <span className={`px-2.5 py-1 rounded-md text-xs font-semibold border ${statusMeta.badgeClass}`}>
                  {statusMeta.label}
                </span>
              </div>

              {/* Dynamic 4-Step Progress Bar */}
              <OrderStatusProgress
                status={order.order_status}
                cancelledAt={order.cancelled_at}
                cancelReason={order.cancel_reason}
              />

              <div className="text-xs space-y-1 text-brand-slate">
                <p>Khách hàng: <strong className="text-brand-dark">{order.customer_name}</strong></p>
                <p>Số điện thoại: <strong className="text-brand-dark">{order.customer_phone}</strong></p>
                <p>Địa chỉ nhận: <strong className="text-brand-dark">{order.shipping_address}</strong></p>
                <p>Phương thức: <strong className="text-brand-dark">{order.payment_method}</strong></p>
              </div>

              {/* Items List */}
              <div className="border-t border-brand-slate/15 pt-3 space-y-2">
                <span className="text-[11px] font-bold text-brand-dark uppercase">Sản Phẩm Trong Đơn</span>
                <div className="space-y-1.5">
                  {order.items?.map((it, idx) => (
                    <div key={idx} className="flex justify-between items-center gap-3 text-xs py-1.5 border-b border-brand-slate/10 last:border-0">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {it.product_thumbnail && (
                          <ProductImage
                            src={it.product_thumbnail}
                            alt={it.product_title}
                            className="w-9 h-9 rounded-md bg-white border border-brand-slate/15 p-0.5 object-contain shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          {it.product_slug ? (
                            <a
                              href={`/?product=${encodeURIComponent(it.product_slug)}`}
                              onClick={(e) => {
                                if (onSelectProductSlug && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
                                  e.preventDefault();
                                  onSelectProductSlug(it.product_slug!, order.store_id);
                                }
                              }}
                              className="font-semibold text-brand-dark hover:text-brand-accent hover:underline underline-offset-2 transition inline-flex items-center gap-1"
                              title="Bấm để xem chi tiết mặt hàng đã đặt"
                            >
                              <span>{it.product_title}</span>
                              <span className="text-[11px] text-brand-accent shrink-0">↗</span>
                            </a>
                          ) : (
                            <div className="font-semibold text-brand-dark">{it.product_title}</div>
                          )}
                          <div className="text-[10px] text-brand-slate">Số lượng: {it.quantity}</div>
                        </div>
                      </div>
                      <div className="font-bold text-brand-dark shrink-0">{formatCurrency(it.subtotal)}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-1 pt-2 border-t border-brand-slate/15 text-xs">
                {order.discount_amount > 0 && (
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>Giảm giá ({order.voucher_code}):</span>
                    <span>-{formatCurrency(order.discount_amount)}</span>
                  </div>
                )}
                <div className="flex justify-between items-center">
                  <span className="text-brand-slate">Tổng thanh toán:</span>
                  <span className="text-base font-bold text-brand-dark">{formatCurrency(order.final_amount)}</span>
                </div>
              </div>

              {authUser && order.order_status === 'PENDING' && (
                <div className="pt-2 border-t border-brand-slate/15 flex justify-end">
                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={handleCancelCurrentOrder}
                    className="px-4 py-2 rounded-lg border border-rose-300 bg-white text-rose-700 hover:bg-rose-50 text-xs font-semibold transition disabled:opacity-50"
                  >
                    {cancelling ? 'Đang hủy đơn...' : 'Hủy Đơn Hàng (Hoàn kho)'}
                  </button>
                </div>
              )}
            </div>
          )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
