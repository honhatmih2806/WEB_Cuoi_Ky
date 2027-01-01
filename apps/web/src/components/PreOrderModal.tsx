'use client';

import React, { useEffect, useState } from 'react';
import { CalendarClock, CheckCircle2, Store as StoreIcon, X } from 'lucide-react';
import { Product, StoreInfo } from '../types';
import { AuthUser } from '../services/api';
import { sanitizePhoneInput, validateVietnamesePhone } from '../services/validation';
import { formatCurrency } from './ProductCard';
import { ProductImage } from './ProductImage';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

interface PreOrderModalProps {
  isOpen: boolean;
  product: Product | null;
  stores: StoreInfo[];
  selectedStoreId: string;
  authUser: AuthUser | null;
  onClose: () => void;
  onSuccess?: (preorderCode: string) => void;
}

export function PreOrderModal({
  isOpen,
  product,
  stores,
  selectedStoreId,
  authUser,
  onClose,
  onSuccess,
}: PreOrderModalProps) {
  const [storeId, setStoreId] = useState<string>(selectedStoreId || stores[0]?.id || '');
  const [quantity, setQuantity] = useState<number>(1);
  const [phone, setPhone] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [createdCode, setCreatedCode] = useState<string>('');

  useEffect(() => {
    if (isOpen) {
      setStoreId(selectedStoreId || stores[0]?.id || '');
      setQuantity(1);
      setPhone((authUser as any)?.phone || '');
      setNote('');
      setErrorMsg('');
      setCreatedCode('');
    }
  }, [isOpen, selectedStoreId, stores, authUser, product?.id]);

  if (!isOpen || !product) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authUser?.access_token) {
      setErrorMsg('Vui lòng đăng nhập để đặt trước sản phẩm.');
      return;
    }
    if (!storeId) {
      setErrorMsg('Vui lòng chọn chi nhánh muốn đặt trước.');
      return;
    }
    const cleanPhone = sanitizePhoneInput(phone);
    if (cleanPhone) {
      const phoneCheck = validateVietnamesePhone(cleanPhone);
      if (!phoneCheck.valid) {
        setErrorMsg(phoneCheck.error || 'Số điện thoại liên hệ không hợp lệ (10 số di động VN).');
        return;
      }
    }
    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await fetch(`${API_BASE}/preorders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authUser.access_token}`,
        },
        body: JSON.stringify({
          product_id: product.id,
          store_id: storeId,
          quantity: Math.max(1, Number(quantity) || 1),
          customer_phone: cleanPhone || null,
          note: note.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || 'Không thể gửi yêu cầu đặt trước');
      }
      const code = json.data?.preorder_code || '';
      setCreatedCode(code);
      onSuccess?.(code);
    } catch (err: any) {
      setErrorMsg(err.message || 'Lỗi gửi yêu cầu đặt trước');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-brand-slate/20 w-full max-w-lg shadow-2xl overflow-hidden">
        <div className="px-5 py-4 bg-brand-dark text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CalendarClock className="w-5 h-5 text-brand-accent" />
            <div>
              <h3 className="text-sm font-extrabold">Đặt Trước Sản Phẩm (Pre-Order)</h3>
              <p className="text-[11px] text-brand-light/75">
                Giữ suất ưu tiên khi sản phẩm tạm hết hàng tại chi nhánh
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-brand-navy text-brand-light/80 hover:text-white"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Product Preview */}
          <div className="flex items-center gap-3 p-3 rounded-xl bg-brand-light border border-brand-slate/15">
            <div className="w-16 h-16 rounded-lg bg-white border border-brand-slate/15 p-1.5 flex items-center justify-center shrink-0">
              <ProductImage src={product.thumbnail} alt={product.title} className="w-full h-full object-contain" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-mono text-brand-slate">{product.sku}</div>
              <div className="text-sm font-bold text-brand-dark line-clamp-2">{product.title}</div>
              <div className="text-sm font-extrabold text-teal-700 mt-0.5">{formatCurrency(product.price)}</div>
            </div>
          </div>

          {createdCode ? (
            <div className="space-y-4 text-center py-2">
              <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <h4 className="text-base font-extrabold text-brand-dark">Đã Gửi Yêu Cầu Đặt Trước!</h4>
                <p className="text-xs text-brand-slate">
                  Mã đặt trước của bạn: <strong className="font-mono text-brand-dark">{createdCode}</strong>
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-left text-xs text-teal-900 space-y-1">
                <p className="font-bold">Quy trình tiếp theo:</p>
                <p>1. Quản lý chi nhánh tiếp nhận và chuyển yêu cầu lên Kho Tổng (Admin).</p>
                <p>2. Cửa hàng gửi thông báo + Email báo chính xác số ngày hàng về dự kiến.</p>
                <p>3. Ngay khi hàng về kho, bạn nhận thông báo + Email kèm <strong>Link Thanh Toán trực tiếp</strong>.</p>
              </div>
              <div className="flex gap-2">
                <a
                  href="/profile?tab=preorders"
                  className="flex-1 py-2.5 rounded-xl bg-brand-dark hover:bg-brand-navy text-white text-xs font-bold text-center transition"
                >
                  Theo dõi Đơn Đặt Trước →
                </a>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl border border-brand-slate/25 text-xs font-semibold text-brand-dark hover:bg-brand-light"
                >
                  Đóng
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
              {errorMsg && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-medium">
                  {errorMsg}
                </div>
              )}

              <div>
                <label className="block font-bold text-brand-dark mb-1">
                  <StoreIcon className="w-3.5 h-3.5 inline mr-1 text-brand-accent" />
                  Chi nhánh nhận hàng đặt trước *
                </label>
                <select
                  required
                  value={storeId}
                  onChange={(e) => setStoreId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-brand-slate/25 bg-white text-xs font-semibold text-brand-dark focus:outline-none focus:border-brand-accent"
                >
                  {stores.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name} ({st.code}) — {st.address}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-brand-dark mb-1">Số lượng đặt trước *</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-3 py-2 rounded-lg border border-brand-slate/25 font-bold text-brand-dark"
                  />
                </div>
                <div>
                  <label className="block font-bold text-brand-dark mb-1">Số điện thoại liên hệ</label>
                  <input
                    type="tel"
                    maxLength={15}
                    placeholder="VD: 0912345678"
                    value={phone}
                    onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-brand-slate/25 text-brand-dark"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-brand-dark mb-1">Ghi chú cho cửa hàng (tùy chọn)</label>
                <textarea
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="VD: Gọi trước khi hàng về, giữ màu gốc..."
                  className="w-full px-3 py-2 rounded-lg border border-brand-slate/25 text-brand-dark"
                />
              </div>

              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200/80 text-[11px] text-amber-900 leading-relaxed">
                <strong>Lưu ý:</strong> Đặt trước hoàn toàn miễn phí — bạn chỉ thanh toán khi hàng đã về kho chi nhánh và nhận được <strong>Link Thanh Toán</strong> qua thông báo Web &amp; Email ({authUser?.email}). Sau khi nhận Link Thanh Toán, vui lòng hoàn tất trong vòng <strong>7 ngày</strong> (quá 7 ngày cửa hàng có quyền hủy suất đặt trước và mở bán lại).
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl border border-brand-slate/25 text-brand-dark font-semibold hover:bg-brand-light"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-xl bg-brand-dark hover:bg-brand-navy text-brand-accent font-extrabold transition disabled:opacity-50"
                >
                  {submitting ? 'Đang gửi yêu cầu...' : 'Xác Nhận Đặt Trước'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
