'use client';

import React, { useEffect, useState } from 'react';
import { BarChart3, Globe2, PackageCheck, RefreshCw, Store as StoreIcon, TrendingUp } from 'lucide-react';
import { formatCurrency } from './ProductCard';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

interface AnalyticsPayload {
  scope: {
    role: string;
    store_id: string | null;
    store_name: string;
    store_code: string;
    days: number;
  };
  summary: {
    total_revenue: number;
    total_cost: number;
    total_profit: number;
    profit_margin_pct: number;
    total_orders: number;
    active_orders: number;
    completed_orders: number;
    cancelled_orders: number;
    avg_order_value: number;
    avg_daily_revenue: number;
    total_units_sold?: number;
  };
  trend: { date: string; revenue: number; profit: number; orders: number }[];
  by_store: {
    store_id: string;
    store_code: string;
    store_name: string;
    revenue: number;
    profit: number;
    margin_pct: number;
    orders: number;
  }[];
  by_category: {
    category_name: string;
    revenue: number;
    profit: number;
    units: number;
    share_pct: number;
  }[];
  top_products: { sku: string; title: string; units: number; revenue: number; profit: number }[];
  top_products_by_units?: { sku: string; title: string; units: number; revenue: number; profit: number }[];
  by_region?: { region_name: string; macro_region: string; orders: number; units: number; revenue: number; share_pct: number }[];
  by_macro_region?: { macro_region: string; orders: number; units: number; revenue: number; share_pct: number }[];
  by_status: { status: string; count: number; amount: number }[];
  review_summary: {
    total_reviews: number;
    avg_rating: number;
    satisfaction_pct: number;
    distribution: Record<string, number>;
  };
  stores: { id: string; code: string; name: string }[];
}

function formatCompactVnd(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)} tỷ`;
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1)} tr`;
  if (abs >= 1_000) return `${Math.round(value / 1_000)}k`;
  return `${value}đ`;
}

const MACRO_COLORS: Record<string, string> = {
  'Miền Nam': '#0D9488',
  'Miền Bắc': '#0F172A',
  'Miền Trung': '#F59E0B',
  'Khác': '#94A3B8',
};

const STATUS_META: Record<string, { label: string; color: string }> = {
  PENDING: { label: 'Chờ xác nhận', color: 'bg-amber-500' },
  PROCESSING: { label: 'Đang đóng gói', color: 'bg-sky-600' },
  SHIPPED: { label: 'Đang giao hàng', color: 'bg-indigo-600' },
  DELIVERED: { label: 'Hoàn tất', color: 'bg-emerald-600' },
  CANCELLED: { label: 'Đã hủy', color: 'bg-rose-500' },
};

export const AdminRevenueDashboard: React.FC<{
  token: string;
  lockedStoreId?: string;
  mode?: 'admin' | 'manager';
}> = ({ token, lockedStoreId, mode = 'admin' }) => {
  const isManagerMode = mode === 'manager';
  const [days, setDays] = useState<number>(0);
  const [selectedStoreId, setSelectedStoreId] = useState<string>(lockedStoreId || '');
  const [productSortMode, setProductSortMode] = useState<'units' | 'revenue'>('units');
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');

  const effectiveStoreFilter = isManagerMode ? (lockedStoreId || '') : selectedStoreId;

  const loadAnalytics = async (d = days, sId = effectiveStoreFilter) => {
    setLoading(true);
    setError('');
    try {
      const url = new URL(`${API_BASE}/analytics/revenue-profit`);
      url.searchParams.set('days', String(d));
      if (sId) url.searchParams.set('store_id', sId);
      const res = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || 'Không thể tải dữ liệu biểu đồ doanh thu');
      }
      setData(json.data);
    } catch (err: any) {
      setError(err.message || 'Lỗi tải dữ liệu thống kê');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) loadAnalytics(days, effectiveStoreFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, days, effectiveStoreFilter]);

  if (loading && !data) {
    return (
      <div className="bg-white border border-brand-slate/15 rounded-2xl p-12 text-center text-xs text-brand-slate">
        Đang tổng hợp biểu đồ doanh thu, sản phẩm bán chạy và khu vực tiêu thụ...
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 text-xs text-rose-800 flex items-center justify-between gap-4">
        <span>{error}</span>
        <button
          type="button"
          onClick={() => loadAnalytics(days, selectedStoreId)}
          className="px-3.5 py-2 bg-rose-700 text-white font-semibold rounded-lg"
        >
          Thử lại
        </button>
      </div>
    );
  }

  if (!data) return null;

  const { summary, by_store, trend, by_category, by_status } = data;
  const topProducts =
    productSortMode === 'units'
      ? data.top_products_by_units || data.top_products
      : data.top_products;
  const regions = data.by_region || [];
  const macroRegions = data.by_macro_region || [];

  const maxStoreRev = Math.max(1, ...by_store.map((s) => s.revenue));
  const maxTrendRev = Math.max(1, ...trend.map((t) => t.revenue));
  const maxProdMetric = Math.max(
    1,
    ...topProducts.map((p) => (productSortMode === 'units' ? p.units : p.revenue))
  );
  const maxRegionRev = Math.max(1, ...regions.map((r) => r.revenue));
  const totalStatusCount = Math.max(1, by_status.reduce((s, x) => s + x.count, 0));

  // Build SVG Donut segments for Macro Regions (Miền Nam / Bắc / Trung)
  const donutRadius = 48;
  const donutCircumference = 2 * Math.PI * donutRadius;
  let cumulativePct = 0;
  const donutSegments = macroRegions.map((m) => {
    const pct = Math.max(0, m.share_pct);
    const dashLen = (pct / 100) * donutCircumference;
    const offset = -((cumulativePct / 100) * donutCircumference);
    cumulativePct += pct;
    return {
      ...m,
      color: MACRO_COLORS[m.macro_region] || '#64748B',
      dashArray: `${dashLen} ${donutCircumference - dashLen}`,
      dashOffset: offset,
    };
  });

  return (
    <div className="space-y-6">
      {/* Header Controls Bar */}
      <div className="bg-white border border-brand-slate/15 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-brand-accent">
            {isManagerMode ? 'PHÂN TÍCH KINH DOANH CHI NHÁNH' : 'PHÂN TÍCH KINH DOANH TOÀN CHUỖI'}
          </span>
          <h2 className="text-base font-extrabold text-brand-dark mt-0.5">
            Biểu Đồ Doanh Thu, Sản Phẩm Bán Chạy &amp; Vùng Tiêu Thụ
          </h2>
          <p className="text-xs text-brand-slate">
            Phạm vi: <strong className="text-brand-dark">{data.scope.store_name}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="inline-flex rounded-lg border border-brand-slate/20 bg-brand-light p-0.5">
            {[
              { d: 7, label: '7 ngày' },
              { d: 30, label: '30 ngày' },
              { d: 90, label: '90 ngày' },
              { d: 0, label: 'Tất cả' },
            ].map((opt) => (
              <button
                key={opt.d}
                type="button"
                onClick={() => setDays(opt.d)}
                className={`px-2.5 py-1.5 rounded-md font-semibold transition ${
                  days === opt.d
                    ? 'bg-brand-dark text-white shadow-sm'
                    : 'text-brand-slate hover:text-brand-dark'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {!isManagerMode && (
            <select
              aria-label="Lọc biểu đồ theo cửa hàng"
              value={selectedStoreId}
              onChange={(e) => setSelectedStoreId(e.target.value)}
              className="px-3 py-2 border border-brand-slate/25 rounded-lg bg-white text-xs font-semibold text-brand-dark focus:outline-none focus:border-brand-accent"
            >
              <option value="">Tất cả cửa hàng</option>
              {data.stores.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name} ({st.code})
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => loadAnalytics(days, effectiveStoreFilter)}
            className="px-3 py-2 border border-brand-slate/25 bg-white hover:bg-brand-light rounded-lg text-xs font-semibold text-brand-dark inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Làm mới
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-brand-dark text-white rounded-2xl p-4 xl:p-5 border border-brand-navy shadow-sm min-w-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-brand-accent">
            TỔNG DOANH THU THỰC TẾ
          </span>
          <p className="text-lg 2xl:text-xl font-extrabold tabular-nums mt-2 truncate" title={formatCurrency(summary.total_revenue)}>
            {formatCurrency(summary.total_revenue)}
          </p>
          <p className="text-[11px] text-brand-light/75 mt-1">
            {summary.active_orders} đơn hợp lệ · {summary.cancelled_orders} đơn đã hủy
          </p>
        </div>

        <div className="bg-white rounded-2xl p-4 xl:p-5 border border-brand-slate/15 shadow-sm min-w-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
            LỢI NHUẬN GỘP ƯỚC TÍNH
          </span>
          <p className="text-lg 2xl:text-xl font-extrabold tabular-nums text-brand-dark mt-2 truncate" title={formatCurrency(summary.total_profit)}>
            {formatCurrency(summary.total_profit)}
          </p>
          <p className="text-[11px] text-emerald-700 font-semibold mt-1">
            Biên lợi nhuận: {summary.profit_margin_pct}%
          </p>
        </div>

        <div className="bg-white rounded-2xl p-4 xl:p-5 border border-brand-slate/15 shadow-sm min-w-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-brand-slate">
            GIÁ TRỊ ĐƠN TRUNG BÌNH (AOV)
          </span>
          <p className="text-lg 2xl:text-xl font-extrabold tabular-nums text-brand-dark mt-2 truncate" title={formatCurrency(summary.avg_order_value)}>
            {formatCurrency(summary.avg_order_value)}
          </p>
          <p className="text-[11px] text-brand-slate mt-1">
            TB/ngày có đơn: {formatCompactVnd(summary.avg_daily_revenue)}
          </p>
        </div>

        <div className="bg-white rounded-2xl p-4 xl:p-5 border border-brand-slate/15 shadow-sm min-w-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-brand-slate">
            SẢN LƯỢNG TIÊU THỤ &amp; HÀI LÒNG
          </span>
          <p className="text-lg 2xl:text-xl font-extrabold tabular-nums text-brand-dark mt-2">
            {summary.total_units_sold ?? summary.active_orders}{' '}
            <span className="text-xs font-normal text-brand-slate">sản phẩm</span>
          </p>
          <p className="text-[11px] text-brand-slate mt-1">
            Hoàn tất: {summary.completed_orders}/{summary.total_orders} đơn · Đánh giá:{' '}
            {data.review_summary.total_reviews > 0 ? `${data.review_summary.avg_rating}★` : 'Chưa có'}
          </p>
        </div>
      </div>

      {/* ROW 1: STORE REVENUE BAR CHART + DAILY TREND SVG CHART */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Chart 1: Revenue by Store */}
        <div className="bg-white border border-brand-slate/15 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-gray-100 pb-3">
            <div className="flex items-center gap-2">
              <StoreIcon className="w-4 h-4 text-brand-accent" />
              <div>
                <h3 className="text-sm font-bold text-brand-dark">Biểu Đồ Doanh Thu Các Cửa Hàng</h3>
                <p className="text-[11px] text-brand-slate">So sánh doanh thu, lợi nhuận và số đơn giữa các cơ sở</p>
              </div>
            </div>
            <div className="flex items-center gap-3 text-[10px] font-semibold">
              <span className="inline-flex items-center gap-1 text-brand-dark">
                <span className="w-2.5 h-2.5 rounded-sm bg-brand-dark" /> Doanh thu
              </span>
              <span className="inline-flex items-center gap-1 text-teal-700">
                <span className="w-2.5 h-2.5 rounded-sm bg-teal-500" /> Lợi nhuận
              </span>
            </div>
          </div>

          {by_store.length === 0 ? (
            <p className="text-xs text-brand-slate py-8 text-center">Chưa có dữ liệu cửa hàng.</p>
          ) : (
            <div className="space-y-4">
              {/* Vertical Column SVG Chart */}
              <div className="w-full overflow-x-auto">
                <svg
                  viewBox={`0 0 ${Math.max(380, by_store.length * 105)} 195`}
                  className="w-full h-48"
                  role="img"
                  aria-label="Biểu đồ cột doanh thu theo từng cửa hàng"
                >
                  {[0, 0.25, 0.5, 0.75, 1].map((step) => {
                    const y = 150 - step * 125;
                    return (
                      <g key={step}>
                        <line x1="8" y1={y} x2={Math.max(372, by_store.length * 105 - 8)} y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
                      </g>
                    );
                  })}
                  {by_store.map((st, idx) => {
                    const xBase = 24 + idx * 100;
                    const revH = Math.max(st.revenue > 0 ? 6 : 2, (st.revenue / maxStoreRev) * 125);
                    const profH = Math.max(st.profit > 0 ? 4 : 1, (st.profit / maxStoreRev) * 125);
                    return (
                      <g key={st.store_id}>
                        <rect
                          x={xBase}
                          y={150 - revH}
                          width="28"
                          height={revH}
                          rx="5"
                          fill="#0F172A"
                        />
                        <rect
                          x={xBase + 32}
                          y={150 - profH}
                          width="22"
                          height={profH}
                          rx="5"
                          fill="#14B8A6"
                        />
                        <text x={xBase + 27} y={144 - revH} textAnchor="middle" fontSize="9" fontWeight="700" fill="#0F172A">
                          {st.revenue > 0 ? formatCompactVnd(st.revenue) : '0đ'}
                        </text>
                        <text x={xBase + 27} y="168" textAnchor="middle" fontSize="10" fontWeight="700" fill="#334155">
                          {st.store_code}
                        </text>
                        <text x={xBase + 27} y="182" textAnchor="middle" fontSize="9" fill="#64748B">
                          {st.orders} đơn
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Store Details Breakdown */}
              <div className="divide-y divide-gray-100 border-t border-gray-100 pt-2">
                {by_store.map((st) => {
                  const share = summary.total_revenue > 0 ? Math.round((st.revenue / summary.total_revenue) * 1000) / 10 : 0;
                  return (
                    <div key={st.store_id} className="py-2 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <span className="font-bold text-brand-dark">{st.store_name}</span>{' '}
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-brand-light text-brand-slate">
                          {st.store_code}
                        </span>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-bold text-brand-dark">
                          {formatCurrency(st.revenue)}{' '}
                          <span className="text-[10px] font-semibold text-teal-700">({share}%)</span>
                        </div>
                        <div className="text-[10px] text-brand-slate">
                          Lợi nhuận: {formatCompactVnd(st.profit)} · {st.orders} đơn
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Chart 2: Daily Revenue & Profit Trend */}
        <div className="bg-white border border-brand-slate/15 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-gray-100 pb-3">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-brand-accent" />
              <div>
                <h3 className="text-sm font-bold text-brand-dark">Xu Hướng Doanh Thu Theo Ngày</h3>
                <p className="text-[11px] text-brand-slate">Biến động doanh thu và lợi nhuận theo từng ngày phát sinh đơn</p>
              </div>
            </div>
            <span className="text-[11px] font-semibold text-brand-slate">{trend.length} ngày có đơn</span>
          </div>

          {trend.length === 0 ? (
            <div className="py-12 text-center text-xs text-brand-slate">
              Chưa phát sinh đơn hàng hợp lệ trong khoảng thời gian này.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="w-full overflow-x-auto">
                <svg
                  viewBox={`0 0 ${Math.max(380, trend.length * 76)} 195`}
                  className="w-full h-48"
                  role="img"
                  aria-label="Biểu đồ xu hướng doanh thu theo ngày"
                >
                  {[0, 0.25, 0.5, 0.75, 1].map((step) => {
                    const y = 150 - step * 120;
                    return (
                      <line
                        key={step}
                        x1="8"
                        y1={y}
                        x2={Math.max(372, trend.length * 76 - 8)}
                        y2={y}
                        stroke="#E2E8F0"
                        strokeDasharray="3 3"
                      />
                    );
                  })}
                  {trend.map((pt, idx) => {
                    const x = 22 + idx * 72;
                    const revH = Math.max(6, (pt.revenue / maxTrendRev) * 120);
                    const profH = Math.max(4, (pt.profit / maxTrendRev) * 120);
                    const shortDate = pt.date.slice(5).split('-').reverse().join('/');
                    return (
                      <g key={pt.date}>
                        <rect x={x} y={150 - revH} width="22" height={revH} rx="4" fill="#1E293B" />
                        <rect x={x + 25} y={150 - profH} width="16" height={profH} rx="4" fill="#0D9488" />
                        <text x={x + 20} y={144 - revH} textAnchor="middle" fontSize="9" fontWeight="700" fill="#0F172A">
                          {formatCompactVnd(pt.revenue)}
                        </text>
                        <text x={x + 20} y="168" textAnchor="middle" fontSize="10" fontWeight="600" fill="#475569">
                          {shortDate}
                        </text>
                        <text x={x + 20} y="182" textAnchor="middle" fontSize="9" fill="#64748B">
                          {pt.orders} đơn
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Order Status Funnel */}
              <div className="border-t border-gray-100 pt-3 space-y-2">
                <span className="text-[11px] font-bold uppercase text-brand-slate block">
                  Phân bổ trạng thái đơn hàng
                </span>
                <div className="w-full h-3 rounded-full overflow-hidden flex bg-gray-100">
                  {by_status.map((st) => {
                    const pct = (st.count / totalStatusCount) * 100;
                    const meta = STATUS_META[st.status] || { label: st.status, color: 'bg-gray-400' };
                    return (
                      <div
                        key={st.status}
                        style={{ width: `${pct}%` }}
                        className={meta.color}
                        title={`${meta.label}: ${st.count} đơn`}
                      />
                    );
                  })}
                </div>
                <div className="flex flex-wrap gap-3 text-[11px] text-brand-slate pt-0.5">
                  {by_status.map((st) => {
                    const meta = STATUS_META[st.status] || { label: st.status, color: 'bg-gray-400' };
                    return (
                      <span key={st.status} className="inline-flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-full ${meta.color}`} />
                        <span>
                          {meta.label}: <strong className="text-brand-dark">{st.count}</strong>
                        </span>
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ROW 2: TOP SELLING PRODUCTS + TOP CONSUMING REGIONS */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Chart 3: Best-Selling Products Across All Stores */}
        <div className="bg-white border border-brand-slate/15 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
            <div className="flex items-center gap-2">
              <PackageCheck className="w-4 h-4 text-brand-accent" />
              <div>
                <h3 className="text-sm font-bold text-brand-dark">Biểu Đồ Sản Phẩm Bán Chạy Nhất Toàn Chuỗi</h3>
                <p className="text-[11px] text-brand-slate">Tổng hợp lượng tiêu thụ thực tế trên tất cả cửa hàng</p>
              </div>
            </div>
            <div className="inline-flex rounded-lg border border-brand-slate/20 bg-brand-light p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setProductSortMode('units')}
                className={`px-2.5 py-1 rounded font-semibold ${
                  productSortMode === 'units' ? 'bg-brand-dark text-white' : 'text-brand-slate'
                }`}
              >
                Theo số lượng
              </button>
              <button
                type="button"
                onClick={() => setProductSortMode('revenue')}
                className={`px-2.5 py-1 rounded font-semibold ${
                  productSortMode === 'revenue' ? 'bg-brand-dark text-white' : 'text-brand-slate'
                }`}
              >
                Theo doanh thu
              </button>
            </div>
          </div>

          {topProducts.length === 0 ? (
            <p className="text-xs text-brand-slate py-8 text-center">Chưa có sản phẩm bán ra trong kỳ này.</p>
          ) : (
            <div className="space-y-3.5">
              {topProducts.map((prod, idx) => {
                const metric = productSortMode === 'units' ? prod.units : prod.revenue;
                const widthPct = Math.max(8, Math.round((metric / maxProdMetric) * 100));
                return (
                  <div key={`${prod.sku}-${idx}`} className="space-y-1">
                    <div className="flex items-start justify-between gap-3 text-xs">
                      <div className="min-w-0 flex items-center gap-2">
                        <span
                          className={`w-5 h-5 rounded-full text-[10px] font-extrabold flex items-center justify-center shrink-0 ${
                            idx === 0
                              ? 'bg-brand-accent text-brand-dark'
                              : idx === 1
                              ? 'bg-brand-dark text-white'
                              : 'bg-brand-light text-brand-slate'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <span className="font-semibold text-brand-dark truncate" title={prod.title}>
                          {prod.title}
                        </span>
                      </div>
                      <span className="shrink-0 font-bold text-brand-dark whitespace-nowrap">
                        {prod.units} máy · <span className="text-teal-700">{formatCompactVnd(prod.revenue)}</span>
                      </span>
                    </div>
                    <div className="w-full h-2.5 bg-brand-light rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${widthPct}%`,
                          background: idx === 0 ? 'linear-gradient(90deg, #0F172A, #14B8A6)' : '#1E293B',
                        }}
                      />
                    </div>
                    <div className="flex justify-between text-[10px] text-brand-slate">
                      <span className="font-mono">SKU: {prod.sku}</span>
                      <span>Lợi nhuận ước tính: {formatCompactVnd(prod.profit)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Chart 4: Top Consuming Regions & 3-Region Donut */}
        <div className="bg-white border border-brand-slate/15 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-gray-100 pb-3">
            <div className="flex items-center gap-2">
              <Globe2 className="w-4 h-4 text-brand-accent" />
              <div>
                <h3 className="text-sm font-bold text-brand-dark">Biểu Đồ Vùng Tiêu Thụ Nhiều Nhất</h3>
                <p className="text-[11px] text-brand-slate">Phân tích sức mua theo 3 miền và từng Tỉnh / Thành phố nhận hàng</p>
              </div>
            </div>
            <span className="text-[11px] font-semibold text-brand-slate">{regions.length} khu vực</span>
          </div>

          {regions.length === 0 ? (
            <p className="text-xs text-brand-slate py-8 text-center">Chưa có dữ liệu vùng tiêu thụ.</p>
          ) : (
            <div className="space-y-5">
              {/* 3-Region Donut Chart + Legend */}
              <div className="flex flex-col sm:flex-row items-center gap-5 p-3.5 rounded-xl bg-brand-light/70 border border-brand-slate/10">
                <svg viewBox="0 0 120 120" className="w-28 h-28 shrink-0" role="img" aria-label="Biểu đồ tròn tỷ trọng 3 miền">
                  <circle cx="60" cy="60" r={donutRadius} fill="none" stroke="#E2E8F0" strokeWidth="16" />
                  <g transform="rotate(-90 60 60)">
                    {donutSegments.map((seg) => (
                      <circle
                        key={seg.macro_region}
                        cx="60"
                        cy="60"
                        r={donutRadius}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth="16"
                        strokeDasharray={seg.dashArray}
                        strokeDashoffset={seg.dashOffset}
                      />
                    ))}
                  </g>
                  <text x="60" y="57" textAnchor="middle" fontSize="11" fontWeight="800" fill="#0F172A">
                    {regions.length}
                  </text>
                  <text x="60" y="70" textAnchor="middle" fontSize="8" fill="#64748B">
                    Tỉnh/TP
                  </text>
                </svg>

                <div className="flex-1 w-full space-y-2 text-xs">
                  {macroRegions.map((m) => (
                    <div key={m.macro_region} className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 font-semibold text-brand-dark">
                        <span
                          className="w-3 h-3 rounded-sm shrink-0"
                          style={{ backgroundColor: MACRO_COLORS[m.macro_region] || '#64748B' }}
                        />
                        {m.macro_region}
                      </span>
                      <span className="font-bold text-brand-dark">
                        {m.share_pct}%{' '}
                        <span className="font-normal text-brand-slate">
                          ({m.orders} đơn · {formatCompactVnd(m.revenue)})
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Province/City Consumption Horizontal Bar Chart */}
              <div className="space-y-3">
                {regions.map((reg, idx) => {
                  const pctBar = Math.max(8, Math.round((reg.revenue / maxRegionRev) * 100));
                  return (
                    <div key={reg.region_name} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-bold text-brand-dark truncate">
                            {idx + 1}. {reg.region_name}
                          </span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-brand-light text-brand-slate shrink-0">
                            {reg.macro_region}
                          </span>
                        </div>
                        <span className="font-bold text-brand-dark shrink-0">
                          {formatCompactVnd(reg.revenue)}{' '}
                          <span className="text-[10px] text-teal-700">({reg.share_pct}%)</span>
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-brand-light rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${pctBar}%`,
                            backgroundColor: MACRO_COLORS[reg.macro_region] || '#0D9488',
                          }}
                        />
                      </div>
                      <div className="text-[10px] text-brand-slate">
                        {reg.orders} đơn hàng · {reg.units} sản phẩm tiêu thụ
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ROW 3: CATEGORY BREAKDOWN */}
      {by_category.length > 0 && (
        <div className="bg-white border border-brand-slate/15 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
            <BarChart3 className="w-4 h-4 text-brand-accent" />
            <div>
              <h3 className="text-sm font-bold text-brand-dark">Doanh Thu Theo Nhóm Danh Mục Sản Phẩm</h3>
              <p className="text-[11px] text-brand-slate">Đóng góp doanh thu và số lượng bán của từng danh mục linh kiện</p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {by_category.map((cat) => (
              <div key={cat.category_name} className="p-3.5 rounded-xl bg-brand-light/70 border border-brand-slate/10 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-brand-dark truncate">{cat.category_name}</span>
                  <span className="text-[11px] font-extrabold text-teal-700">{cat.share_pct}%</span>
                </div>
                <div className="w-full h-2 bg-white rounded-full overflow-hidden">
                  <div className="h-full bg-brand-accent rounded-full" style={{ width: `${Math.max(5, cat.share_pct)}%` }} />
                </div>
                <div className="flex justify-between text-[11px] text-brand-slate">
                  <span>{cat.units} sản phẩm</span>
                  <strong className="text-brand-dark">{formatCompactVnd(cat.revenue)}</strong>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
