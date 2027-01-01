'use client';

import React, { useEffect, useState } from 'react';
import {
  opsCreateCarrier,
  opsCreateCategory,
  opsCreatePromotion,
  opsDeleteCarrier,
  opsDeleteCategory,
  opsDeletePromotion,
  opsFetchCarriers,
  opsFetchCategories,
  opsFetchPromotions,
  opsUpdateCarrier,
  opsUpdatePromotion,
  PromotionDTO,
  ShippingCarrierDTO,
} from '../services/api';
import { formatCurrency } from './ProductCard';

interface Props {
  token: string;
  onNotify: (msg: string, isErr?: boolean) => void;
  isAdmin?: boolean;
  branchStoreId?: string | null;
}

export const OpsManagementPanel: React.FC<Props> = ({
  token,
  onNotify,
  isAdmin = true,
  branchStoreId = null,
}) => {
  const [subTab, setSubTab] = useState<'categories' | 'promotions' | 'carriers'>(
    isAdmin ? 'categories' : 'promotions'
  );
  const [categories, setCategories] = useState<any[]>([]);
  const [promotions, setPromotions] = useState<PromotionDTO[]>([]);
  const [carriers, setCarriers] = useState<ShippingCarrierDTO[]>([]);
  const [loading, setLoading] = useState(false);

  // Forms
  const [catForm, setCatForm] = useState({ name: '', slug: '', description: '' });
  const [promoForm, setPromoForm] = useState({
    code: '',
    name: '',
    discount_type: 'PRODUCT_PERCENT' as 'PRODUCT_PERCENT' | 'SHIPPING_PERCENT' | 'FIXED_AMOUNT',
    discount_value: 5,
    app_commission_rate: 5,
    min_order_amount: 0,
    max_discount: 2000000,
  });
  const [carrierForm, setCarrierForm] = useState({
    code: '',
    name: '',
    base_fee: 30000,
    express_fee: 60000,
    estimated_days: '2-3 ngày',
  });

  const loadAll = async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [c, p, sh] = await Promise.all([
        opsFetchCategories(token),
        opsFetchPromotions(token),
        opsFetchCarriers(token),
      ]);
      setCategories(c);
      setPromotions(p);
      setCarriers(sh);
    } catch (err: any) {
      onNotify(err.message || 'Lỗi tải dữ liệu vận hành', true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  return (
    <div className="space-y-5">
      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2 bg-white p-3 rounded-xl border border-brand-slate/15 text-sm">
        {[
          { id: 'categories', label: `Quản Lý Danh Mục (${categories.length})` },
          { id: 'promotions', label: `Khuyến Mãi & Chiết Khấu App (${promotions.length})` },
          { id: 'carriers', label: `Nhà Vận Chuyển & Phí Ship (${carriers.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id as any)}
            className={`px-3.5 py-2 rounded-lg font-bold transition ${
              subTab === t.id
                ? 'bg-brand-dark text-white'
                : 'bg-brand-light text-brand-slate hover:text-brand-dark'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading && <p className="text-sm text-brand-slate">Đang đồng bộ dữ liệu...</p>}

      {/* CATEGORIES CRUD */}
      {subTab === 'categories' && (
        <div className={`grid grid-cols-1 ${isAdmin ? 'lg:grid-cols-3' : ''} gap-5`}>
          {isAdmin && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await opsCreateCategory(token, catForm);
                  setCatForm({ name: '', slug: '', description: '' });
                  onNotify('Đã thêm danh mục mới!');
                  loadAll();
                } catch (err: any) {
                  onNotify(err.message, true);
                }
              }}
              className="bg-white border border-brand-slate/15 rounded-xl p-5 space-y-3 text-sm h-fit"
            >
              <h3 className="text-base font-bold text-brand-dark">Thêm Danh Mục Mới</h3>
              <input
                required
                placeholder="Tên danh mục (VD: Gaming Gear) *"
                value={catForm.name}
                onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-brand-slate/25 bg-brand-light"
              />
              <input
                placeholder="Slug (tự tạo nếu để trống)"
                value={catForm.slug}
                onChange={(e) => setCatForm({ ...catForm, slug: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-brand-slate/25 bg-brand-light"
              />
              <textarea
                rows={2}
                placeholder="Mô tả danh mục"
                value={catForm.description}
                onChange={(e) => setCatForm({ ...catForm, description: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-brand-slate/25 bg-brand-light"
              />
              <button type="submit" className="w-full py-2 bg-brand-dark text-white font-bold rounded-lg hover:bg-brand-navy">
                + Tạo Danh Mục
              </button>
            </form>
          )}

          <div className={`${isAdmin ? 'lg:col-span-2' : ''} bg-white border border-brand-slate/15 rounded-xl p-5 overflow-x-auto`}>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h3 className="text-base font-bold text-brand-dark">Danh Sách Danh Mục ({categories.length})</h3>
              {!isAdmin && (
                <span className="text-xs px-2.5 py-1 rounded-full bg-brand-light text-brand-slate font-semibold border border-brand-slate/15">
                  Chỉ xem · Chỉ Admin hệ thống được thêm/xóa danh mục toàn chuỗi
                </span>
              )}
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-brand-slate/15 text-left text-brand-slate">
                  <th className="py-2">Tên danh mục</th>
                  <th className="py-2">Slug</th>
                  <th className="py-2 text-right">Số SP</th>
                  {isAdmin && <th className="py-2 text-right">Thao tác</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-slate/10">
                {categories.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 font-semibold text-brand-dark">{c.name}</td>
                    <td className="py-2.5 font-mono text-brand-slate">{c.slug}</td>
                    <td className="py-2.5 text-right font-bold">{c.product_count}</td>
                    {isAdmin && (
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          disabled={c.product_count > 0}
                          onClick={async () => {
                            try {
                              await opsDeleteCategory(token, c.id);
                              onNotify(`Đã xóa danh mục ${c.name}`);
                              loadAll();
                            } catch (err: any) {
                              onNotify(err.message, true);
                            }
                          }}
                          className="px-2.5 py-1 rounded border border-rose-300 text-rose-700 hover:bg-rose-50 disabled:opacity-40"
                        >
                          Xóa
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PROMOTIONS & APP COMMISSION CRUD */}
      {subTab === 'promotions' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await opsCreatePromotion(token, promoForm);
                setPromoForm({
                  code: '',
                  name: '',
                  discount_type: 'PRODUCT_PERCENT',
                  discount_value: 5,
                  app_commission_rate: 5,
                  min_order_amount: 0,
                  max_discount: 2000000,
                });
                onNotify('Đã tạo chương trình khuyến mãi mới!');
                loadAll();
              } catch (err: any) {
                onNotify(err.message, true);
              }
            }}
            className="bg-white border border-brand-slate/15 rounded-xl p-5 space-y-3 text-sm h-fit"
          >
            <h3 className="text-base font-bold text-brand-dark">Tạo Khuyến Mãi & Chiết Khấu App</h3>
            {!isAdmin && (
              <p className="text-xs text-brand-slate bg-brand-light border border-brand-slate/15 rounded-lg px-2.5 py-1.5">
                Mã bạn tạo sẽ áp dụng riêng cho chi nhánh hiện tại.
              </p>
            )}
            <input
              required
              placeholder="Mã voucher (VD: SALE15) *"
              value={promoForm.code}
              onChange={(e) => setPromoForm({ ...promoForm, code: e.target.value.toUpperCase() })}
              className="w-full px-3 py-2 rounded-lg border border-brand-slate/25 bg-brand-light font-mono"
            />
            <input
              required
              placeholder="Tên chương trình khuyến mãi *"
              value={promoForm.name}
              onChange={(e) => setPromoForm({ ...promoForm, name: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-brand-slate/25 bg-brand-light"
            />
            <select
              value={promoForm.discount_type}
              onChange={(e) => setPromoForm({ ...promoForm, discount_type: e.target.value as any })}
              className="w-full px-3 py-2 rounded-lg border border-brand-slate/25 bg-brand-light"
            >
              <option value="PRODUCT_PERCENT">Giảm % giá sản phẩm</option>
              <option value="SHIPPING_PERCENT">Giảm % phí vận chuyển</option>
              <option value="FIXED_AMOUNT">Giảm tiền cố định (VND)</option>
            </select>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs text-brand-slate font-semibold">Giá trị giảm (% hoặc đ)</label>
                <input
                  type="number"
                  min={1}
                  max={promoForm.discount_type === 'FIXED_AMOUNT' ? undefined : 100}
                  required
                  value={promoForm.discount_value}
                  onChange={(e) => setPromoForm({ ...promoForm, discount_value: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-brand-slate/25 bg-brand-light"
                />
              </div>
              <div>
                <label className="text-xs text-brand-slate font-semibold">Chiết khấu App (%)</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step="0.5"
                  required
                  value={promoForm.app_commission_rate}
                  onChange={(e) => setPromoForm({ ...promoForm, app_commission_rate: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-brand-slate/25 bg-brand-light"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs text-brand-slate font-semibold">Đơn tối thiểu (đ)</label>
                <input
                  type="number"
                  min={0}
                  value={promoForm.min_order_amount}
                  onChange={(e) => setPromoForm({ ...promoForm, min_order_amount: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-brand-slate/25 bg-brand-light"
                />
              </div>
              <div>
                <label className="text-xs text-brand-slate font-semibold">Giảm tối đa (đ)</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={promoForm.max_discount}
                  onChange={(e) => setPromoForm({ ...promoForm, max_discount: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-brand-slate/25 bg-brand-light"
                />
              </div>
            </div>
            <button type="submit" className="w-full py-2 bg-brand-dark text-white font-bold rounded-lg hover:bg-brand-navy">
              + Lưu Khuyến Mãi
            </button>
          </form>

          <div className="lg:col-span-2 bg-white border border-brand-slate/15 rounded-xl p-5 overflow-x-auto">
            <h3 className="text-base font-bold text-brand-dark mb-3">Danh Sách Khuyến Mãi & Chiết Khấu App</h3>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-brand-slate/15 text-left text-brand-slate">
                  <th className="py-2">Mã</th>
                  <th className="py-2">Chương trình</th>
                  <th className="py-2">Mức giảm</th>
                  <th className="py-2">Chiết khấu App</th>
                  <th className="py-2 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-slate/10">
                {promotions.map((p) => {
                  const canEditPromo = isAdmin || (Boolean(p.store_id) && (!branchStoreId || p.store_id === branchStoreId));
                  return (
                    <tr key={p.id}>
                      <td className="py-2.5 font-mono font-bold text-brand-dark">
                        <div>{p.code}</div>
                        <span className={`inline-block mt-0.5 text-[10px] font-sans font-semibold px-1.5 py-0.5 rounded ${p.store_id ? 'bg-[#F6EEF3] text-[#6A1E55]' : 'bg-gray-100 text-gray-600'}`}>
                          {p.store_id ? 'Riêng chi nhánh' : 'Toàn chuỗi'}
                        </span>
                      </td>
                      <td className="py-2.5">
                        <div className="font-semibold text-brand-dark">{p.name}</div>
                        <div className="text-xs text-brand-slate">
                          Đơn tối thiểu: {formatCurrency(p.min_order_amount)} · Tối đa: {formatCurrency(p.max_discount)}
                        </div>
                      </td>
                      <td className="py-2.5 font-bold text-[#6A1E55]">
                        {p.discount_type === 'SHIPPING_PERCENT'
                          ? `-${p.discount_value}% ship`
                          : p.discount_type === 'FIXED_AMOUNT'
                          ? `-${formatCurrency(p.discount_value)}`
                          : `-${p.discount_value}% SP`}
                      </td>
                      <td className="py-2.5 font-semibold text-amber-700">{p.app_commission_rate}%</td>
                      <td className="py-2.5 text-right space-x-1.5 whitespace-nowrap">
                        {canEditPromo ? (
                          <>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await opsUpdatePromotion(token, p.id, { is_active: !p.is_active });
                                  loadAll();
                                } catch (err: any) {
                                  onNotify(err?.message || 'Không thể cập nhật khuyến mãi', true);
                                }
                              }}
                              className={`px-2 py-1 rounded border text-xs font-semibold ${
                                p.is_active
                                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                                  : 'border-gray-300 bg-gray-100 text-gray-500'
                              }`}
                            >
                              {p.is_active ? 'Đang bật' : 'Đã tắt'}
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await opsDeletePromotion(token, p.id);
                                  onNotify(`Đã xóa mã ${p.code}`);
                                  loadAll();
                                } catch (err: any) {
                                  onNotify(err?.message || 'Không thể xóa mã khuyến mãi', true);
                                }
                              }}
                              className="px-2 py-1 rounded border border-rose-300 text-rose-700 hover:bg-rose-50 text-xs"
                            >
                              Xóa
                            </button>
                          </>
                        ) : (
                          <span className="text-xs text-brand-slate font-medium">
                            {p.is_active ? 'Đang bật (Admin)' : 'Đã tắt (Admin)'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SHIPPING CARRIERS CRUD */}
      {subTab === 'carriers' && (
        <div className={`grid grid-cols-1 ${isAdmin ? 'lg:grid-cols-3' : ''} gap-5`}>
          {isAdmin && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await opsCreateCarrier(token, carrierForm);
                  setCarrierForm({ code: '', name: '', base_fee: 30000, express_fee: 60000, estimated_days: '2-3 ngày' });
                  onNotify('Đã thêm nhà vận chuyển mới!');
                  loadAll();
                } catch (err: any) {
                  onNotify(err.message, true);
                }
              }}
              className="bg-white border border-brand-slate/15 rounded-xl p-5 space-y-3 text-sm h-fit"
            >
              <h3 className="text-base font-bold text-brand-dark">Thêm Nhà Vận Chuyển</h3>
              <input
                required
                placeholder="Mã (VD: NINJA) *"
                value={carrierForm.code}
                onChange={(e) => setCarrierForm({ ...carrierForm, code: e.target.value.toUpperCase() })}
                className="w-full px-3 py-2 rounded-lg border border-brand-slate/25 bg-brand-light font-mono"
              />
              <input
                required
                placeholder="Tên nhà vận chuyển (VD: Ninja Van) *"
                value={carrierForm.name}
                onChange={(e) => setCarrierForm({ ...carrierForm, name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-brand-slate/25 bg-brand-light"
              />
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs text-brand-slate font-semibold">Phí tiêu chuẩn (đ)</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={carrierForm.base_fee}
                    onChange={(e) => setCarrierForm({ ...carrierForm, base_fee: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-brand-slate/25 bg-brand-light"
                  />
                </div>
                <div>
                  <label className="text-xs text-brand-slate font-semibold">Phí hỏa tốc (đ)</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={carrierForm.express_fee}
                    onChange={(e) => setCarrierForm({ ...carrierForm, express_fee: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-brand-slate/25 bg-brand-light"
                  />
                </div>
              </div>
              <input
                required
                placeholder="Thời gian giao dự kiến (VD: 1-2 ngày)"
                value={carrierForm.estimated_days}
                onChange={(e) => setCarrierForm({ ...carrierForm, estimated_days: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-brand-slate/25 bg-brand-light"
              />
              <button type="submit" className="w-full py-2 bg-brand-dark text-white font-bold rounded-lg hover:bg-brand-navy">
                + Thêm Nhà Vận Chuyển
              </button>
            </form>
          )}

          <div className={`${isAdmin ? 'lg:col-span-2' : ''} bg-white border border-brand-slate/15 rounded-xl p-5 overflow-x-auto`}>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h3 className="text-base font-bold text-brand-dark">Danh Sách Nhà Vận Chuyển</h3>
              {!isAdmin && (
                <span className="text-xs px-2.5 py-1 rounded-full bg-brand-light text-brand-slate font-semibold border border-brand-slate/15">
                  Chỉ xem · Chỉ Admin hệ thống được cấu hình đối tác vận chuyển
                </span>
              )}
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-brand-slate/15 text-left text-brand-slate">
                  <th className="py-2">Nhà vận chuyển</th>
                  <th className="py-2 text-right">Phí tiêu chuẩn</th>
                  <th className="py-2 text-right">Phí hỏa tốc</th>
                  <th className="py-2">Dự kiến</th>
                  <th className="py-2 text-right">{isAdmin ? 'Thao tác' : 'Trạng thái'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-slate/10">
                {carriers.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5">
                      <span className="font-bold text-brand-dark">{c.name}</span>{' '}
                      <span className="font-mono text-xs text-brand-slate">({c.code})</span>
                    </td>
                    <td className="py-2.5 text-right font-semibold">{formatCurrency(c.base_fee)}</td>
                    <td className="py-2.5 text-right font-semibold text-amber-700">{formatCurrency(c.express_fee)}</td>
                    <td className="py-2.5 text-brand-slate">{c.estimated_days}</td>
                    <td className="py-2.5 text-right space-x-1.5 whitespace-nowrap">
                      {isAdmin ? (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await opsUpdateCarrier(token, c.id, { is_active: !c.is_active });
                                loadAll();
                              } catch (err: any) {
                                onNotify(err?.message || 'Không thể cập nhật nhà vận chuyển', true);
                              }
                            }}
                            className={`px-2 py-1 rounded border text-xs font-semibold ${
                              c.is_active
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                                : 'border-gray-300 bg-gray-100 text-gray-500'
                            }`}
                          >
                            {c.is_active ? 'Đang bật' : 'Tạm dừng'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await opsDeleteCarrier(token, c.id);
                                onNotify(`Đã xóa nhà vận chuyển ${c.name}`);
                                loadAll();
                              } catch (err: any) {
                                onNotify(err?.message || 'Không thể xóa nhà vận chuyển', true);
                              }
                            }}
                            className="px-2 py-1 rounded border border-rose-300 text-rose-700 hover:bg-rose-50 text-xs"
                          >
                            Xóa
                          </button>
                        </>
                      ) : (
                        <span className={`px-2 py-0.5 rounded text-xs font-semibold ${c.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>
                          {c.is_active ? 'Đang hoạt động' : 'Tạm dừng'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
