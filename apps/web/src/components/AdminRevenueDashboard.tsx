'use client';

import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Globe2,
  PackageCheck,
  RefreshCw,
  Store as StoreIcon,
  TrendingUp,
} from 'lucide-react';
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
  by_region?: {
    region_name: string;
    macro_region: string;
    orders: number;
    units: number;
    revenue: number;
    share_pct: number;
  }[];
  by_macro_region?: {
    macro_region: string;
    orders: number;
    units: number;
    revenue: number;
    share_pct: number;
  }[];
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

const STATUS_META: Record<string, { label: string; color: string; pill: string }> = {
  PENDING: { label: 'Chờ xác nhận', color: 'bg-amber-500', pill: 'bg-amber-50 text-amber-800 border-amber-200' },
  PROCESSING: { label: 'Đang đóng gói', color: 'bg-sky-600', pill: 'bg-sky-50 text-sky-800 border-sky-200' },
  SHIPPED: { label: 'Đang giao hàng', color: 'bg-indigo-600', pill: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  DELIVERED: { label: 'Hoàn tất', color: 'bg-emerald-600', pill: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  CANCELLED: { label: 'Đã hủy', color: 'bg-rose-500', pill: 'bg-rose-50 text-rose-800 border-rose-200' },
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
  const [hoveredStoreId, setHoveredStoreId] = useState<string | null>(null);
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);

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
      <div className="bg-white border border-brand-slate/15 rounded-2xl p-12 text-center text-sm text-brand-slate">
        Đang tổng hợp biểu đồ doanh thu, sản phẩm bán chạy và khu vực tiêu thụ...
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 text-sm text-rose-800 flex items-center justify-between gap-4">
        <span>{error}</span>
        <button
          type="button"
          onClick={() => loadAnalytics(days, selectedStoreId)}
          className="px-4 py-2 bg-rose-700 text-white font-semibold rounded-lg"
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

  const hoveredStore = by_store.find((s) => s.store_id === hoveredStoreId) || null;
  const hoveredDay = trend.find((t) => t.date === hoveredDate) || null;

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

  // Geometry helpers for evenly spaced SVG charts with left Y-axis
  const yAxisLeft = 64;
  const storeSvgW = Math.max(460, yAxisLeft + by_store.length * 130 + 24);
  const storePlotW = storeSvgW - yAxisLeft - 16;
  const storeSlotW = by_store.length > 0 ? storePlotW / by_store.length : storePlotW;

  const trendSvgW = Math.max(460, yAxisLeft + trend.length * 90 + 24);
  const trendPlotW = trendSvgW - yAxisLeft - 16;
  const trendSlotW = trend.length > 0 ? trendPlotW / trend.length : trendPlotW;
  const chartBottomY = 172;
  const chartTopY = 26;
  const chartH = chartBottomY - chartTopY;

  const trendPoints = trend.map((pt, idx) => {
    const cx = yAxisLeft + idx * trendSlotW + trendSlotW / 2;
    const revY = chartBottomY - Math.max(6, (pt.revenue / maxTrendRev) * chartH);
    const profY = chartBottomY - Math.max(4, (pt.profit / maxTrendRev) * chartH);
    const shortDate = pt.date.slice(5).split('-').reverse().join('/');
    return { ...pt, cx, revY, profY, shortDate };
  });

  const revPolyline = trendPoints.map((p) => `${p.cx},${p.revY}`).join(' ');
  const profPolyline = trendPoints.map((p) => `${p.cx},${p.profY}`).join(' ');
  const revAreaPath =
    trendPoints.length >= 2
      ? `M ${trendPoints[0].cx} ${chartBottomY} ` +
        trendPoints.map((p) => `L ${p.cx} ${p.revY}`).join(' ') +
        ` L ${trendPoints[trendPoints.length - 1].cx} ${chartBottomY} Z`
      : '';

  return (
    <div className="space-y-6">
      {/* Header Controls Bar */}
      <div className="bg-white border border-brand-slate/15 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-brand-accent">
            {isManagerMode ? 'PHÂN TÍCH KINH DOANH CHI NHÁNH' : 'PHÂN TÍCH KINH DOANH TOÀN CHUỖI'}
          </span>
          <h2 className="text-lg sm:text-xl font-extrabold text-brand-dark mt-0.5">
            Biểu Đồ Doanh Thu, Sản Phẩm Bán Chạy &amp; Vùng Tiêu Thụ
          </h2>
          <p className="text-sm text-brand-slate mt-0.5">
            Phạm vi: <strong className="text-brand-dark">{data.scope.store_name}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-sm">
          <div className="inline-flex rounded-xl border border-brand-slate/20 bg-brand-light p-1">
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
                className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition ${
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
              className="px-3.5 py-2 border border-brand-slate/25 rounded-xl bg-white text-sm font-semibold text-brand-dark focus:outline-none focus:border-brand-accent"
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
            className="px-3.5 py-2 border border-brand-slate/25 bg-white hover:bg-brand-light rounded-xl text-sm font-semibold text-brand-dark inline-flex items-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Làm mới
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-brand-dark text-white rounded-2xl p-5 border border-brand-navy shadow-sm min-w-0">
          <span className="text-xs font-bold uppercase tracking-wider text-brand-accent">
            TỔNG DOANH THU THỰC TẾ
          </span>
          <p
            className="text-xl 2xl:text-2xl font-extrabold tabular-nums mt-2 truncate"
            title={formatCurrency(summary.total_revenue)}
          >
            {formatCurrency(summary.total_revenue)}
          </p>
          <p className="text-xs text-brand-light/80 mt-1.5">
            {summary.active_orders} đơn hợp lệ · {summary.cancelled_orders} đơn đã hủy
          </p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-brand-slate/15 shadow-sm min-w-0">
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
            LỢI NHUẬN GỘP ƯỚC TÍNH
          </span>
          <p
            className="text-xl 2xl:text-2xl font-extrabold tabular-nums text-brand-dark mt-2 truncate"
            title={formatCurrency(summary.total_profit)}
          >
            {formatCurrency(summary.total_profit)}
          </p>
          <p className="text-xs text-emerald-700 font-semibold mt-1.5">
            Biên lợi nhuận: {summary.profit_margin_pct}%
          </p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-brand-slate/15 shadow-sm min-w-0">
          <span className="text-xs font-bold uppercase tracking-wider text-brand-slate">
            GIÁ TRỊ ĐƠN TRUNG BÌNH (AOV)
          </span>
          <p
            className="text-xl 2xl:text-2xl font-extrabold tabular-nums text-brand-dark mt-2 truncate"
            title={formatCurrency(summary.avg_order_value)}
          >
            {formatCurrency(summary.avg_order_value)}
          </p>
          <p className="text-xs text-brand-slate mt-1.5">
            TB/ngày có đơn: {formatCompactVnd(summary.avg_daily_revenue)}
          </p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-brand-slate/15 shadow-sm min-w-0">
          <span className="text-xs font-bold uppercase tracking-wider text-brand-slate">
            SẢN LƯỢNG TIÊU THỤ &amp; HÀI LÒNG
          </span>
          <p className="text-xl 2xl:text-2xl font-extrabold tabular-nums text-brand-dark mt-2">
            {summary.total_units_sold ?? summary.active_orders}{' '}
            <span className="text-sm font-medium text-brand-slate">sản phẩm</span>
          </p>
          <p className="text-xs text-brand-slate mt-1.5">
            Hoàn tất: {summary.completed_orders}/{summary.total_orders} đơn · Đánh giá:{' '}
            {data.review_summary.total_reviews > 0 ? `${data.review_summary.avg_rating}★` : 'Chưa có'}
          </p>
        </div>
      </div>

      {/* Standalone Order Status Distribution Bar */}
      {by_status.length > 0 && (
        <div className="bg-white border border-brand-slate/15 rounded-2xl p-5 shadow-sm space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-brand-accent" />
              <h3 className="text-base font-bold text-brand-dark">Phân Bổ Trạng Thái Đơn Hàng</h3>
            </div>
            <span className="text-xs font-semibold text-brand-slate">
              Tổng cộng <strong className="text-brand-dark">{summary.total_orders}</strong> đơn hàng trong kỳ
            </span>
          </div>

          <div className="w-full h-3.5 rounded-full overflow-hidden flex bg-gray-100">
            {by_status.map((st) => {
              const pct = (st.count / totalStatusCount) * 100;
              const meta = STATUS_META[st.status] || {
                label: st.status,
                color: 'bg-gray-400',
                pill: 'bg-gray-50 text-gray-700 border-gray-200',
              };
              return (
                <div
                  key={st.status}
                  style={{ width: `${pct}%` }}
                  className={`${meta.color} transition-all duration-300`}
                  title={`${meta.label}: ${st.count} đơn (${Math.round(pct)}%) · ${formatCurrency(st.amount)}`}
                />
              );
            })}
          </div>

          <div className="flex flex-wrap gap-2.5">
            {by_status.map((st) => {
              const pct = Math.round((st.count / totalStatusCount) * 100);
              const meta = STATUS_META[st.status] || {
                label: st.status,
                color: 'bg-gray-400',
                pill: 'bg-gray-50 text-gray-700 border-gray-200',
              };
              return (
                <div
                  key={st.status}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold ${meta.pill}`}
                >
                  <span className={`w-2.5 h-2.5 rounded-full ${meta.color}`} />
                  <span>{meta.label}:</span>
                  <strong>{st.count} đơn</strong>
                  <span className="opacity-75">({pct}%)</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ROW 1: STORE REVENUE BAR CHART + DAILY TREND LINE/AREA CHART */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Chart 1: Revenue by Store */}
        <div className="bg-white border border-brand-slate/15 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
            <div className="flex items-center gap-2.5">
              <StoreIcon className="w-5 h-5 text-brand-accent shrink-0" />
              <div>
                <h3 className="text-base font-bold text-brand-dark">Doanh Thu &amp; Lợi Nhuận Theo Cửa Hàng</h3>
                <p className="text-xs text-brand-slate">Di chuột vào cột để xem chi tiết từng cơ sở</p>
              </div>
            </div>
            <div className="flex items-center gap-3 text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5 text-brand-dark">
                <span className="w-3 h-3 rounded-sm bg-brand-dark" /> Doanh thu
              </span>
              <span className="inline-flex items-center gap-1.5 text-teal-700">
                <span className="w-3 h-3 rounded-sm bg-teal-500" /> Lợi nhuận
              </span>
            </div>
          </div>

          {/* Interactive Hover Callout */}
          <div className="min-h-[38px] flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl bg-brand-light/80 border border-brand-slate/10 text-xs">
            {hoveredStore ? (
              <>
                <span className="font-bold text-brand-dark truncate">
                  {hoveredStore.store_name} ({hoveredStore.store_code})
                </span>
                <span className="shrink-0 text-brand-slate">
                  DT: <strong className="text-brand-dark">{formatCurrency(hoveredStore.revenue)}</strong> · LN:{' '}
                  <strong className="text-teal-700">{formatCurrency(hoveredStore.profit)}</strong> ({hoveredStore.orders} đơn)
                </span>
              </>
            ) : (
              <span className="text-brand-slate">
                Đang hiển thị so sánh <strong className="text-brand-dark">{by_store.length} cửa hàng</strong> · Rê chuột lên cột để xem con số chính xác
              </span>
            )}
          </div>

          {by_store.length === 0 ? (
            <p className="text-sm text-brand-slate py-10 text-center">Chưa có dữ liệu cửa hàng.</p>
          ) : (
            <div className="space-y-4">
              {/* Evenly Spaced Vertical Column SVG Chart with Y-Axis */}
              <div className="w-full overflow-x-auto">
                <svg
                  viewBox={`0 0 ${storeSvgW} 218`}
                  className="w-full h-56"
                  role="img"
                  aria-label="Biểu đồ cột doanh thu theo từng cửa hàng"
                >
                  {[0, 0.25, 0.5, 0.75, 1].map((step) => {
                    const y = chartBottomY - step * chartH;
                    const tickVal = Math.round(maxStoreRev * step);
                    return (
                      <g key={step}>
                        <line
                          x1={yAxisLeft}
                          y1={y}
                          x2={storeSvgW - 12}
                          y2={y}
                          stroke={step === 0 ? '#CBD5E1' : '#E2E8F0'}
                          strokeDasharray={step === 0 ? undefined : '3 3'}
                        />
                        <text x={yAxisLeft - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#64748B">
                          {step === 0 ? '0' : formatCompactVnd(tickVal)}
                        </text>
                      </g>
                    );
                  })}

                  {by_store.map((st, idx) => {
                    const cx = yAxisLeft + idx * storeSlotW + storeSlotW / 2;
                    const revH = Math.max(st.revenue > 0 ? 8 : 2, (st.revenue / maxStoreRev) * chartH);
                    const profH = Math.max(st.profit > 0 ? 5 : 1, (st.profit / maxStoreRev) * chartH);
                    const isHovered = hoveredStoreId === st.store_id;
                    return (
                      <g
                        key={st.store_id}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredStoreId(st.store_id)}
                        onMouseLeave={() => setHoveredStoreId(null)}
                      >
                        <rect
                          x={cx - 42}
                          y={chartTopY - 8}
                          width="84"
                          height={chartH + 44}
                          rx="10"
                          fill={isHovered ? '#F1F5F9' : 'transparent'}
                        />
                        <rect
                          x={cx - 30}
                          y={chartBottomY - revH}
                          width="30"
                          height={revH}
                          rx="6"
                          fill={isHovered ? '#1E293B' : '#0B132B'}
                        />
                        <rect
                          x={cx + 4}
                          y={chartBottomY - profH}
                          width="26"
                          height={profH}
                          rx="6"
                          fill={isHovered ? '#0D9488' : '#14B8A6'}
                        />
                        <text
                          x={cx}
                          y={chartBottomY - revH - 7}
                          textAnchor="middle"
                          fontSize="11"
                          fontWeight="700"
                          fill="#0F172A"
                        >
                          {st.revenue > 0 ? formatCompactVnd(st.revenue) : '0đ'}
                        </text>
                        <text x={cx} y={chartBottomY + 18} textAnchor="middle" fontSize="11" fontWeight="700" fill="#1E293B">
                          {st.store_code}
                        </text>
                        <text x={cx} y={chartBottomY + 34} textAnchor="middle" fontSize="10" fill="#64748B">
                          {st.orders} đơn
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Compact Store Share Table */}
              <div className="divide-y divide-gray-100 border-t border-gray-100 pt-2">
                {by_store.map((st) => {
                  const share =
                    summary.total_revenue > 0
                      ? Math.round((st.revenue / summary.total_revenue) * 1000) / 10
                      : 0;
                  const isHovered = hoveredStoreId === st.store_id;
                  return (
                    <div
                      key={st.store_id}
                      onMouseEnter={() => setHoveredStoreId(st.store_id)}
                      onMouseLeave={() => setHoveredStoreId(null)}
                      className={`py-2.5 px-2 rounded-lg flex items-center justify-between gap-3 text-sm transition ${
                        isHovered ? 'bg-brand-light' : ''
                      }`}
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <span className="font-bold text-brand-dark truncate">{st.store_name}</span>
                        <span className="font-mono text-xs px-2 py-0.5 rounded bg-brand-light text-brand-slate shrink-0">
                          {st.store_code}
                        </span>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-bold text-brand-dark">
                          {formatCurrency(st.revenue)}{' '}
                          <span className="text-xs font-semibold text-teal-700">({share}%)</span>
                        </div>
                        <div className="text-xs text-brand-slate">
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

        {/* Chart 2: Daily Revenue & Profit Trend (Distinct Area + Line + Column Visual) */}
        <div className="bg-white border border-brand-slate/15 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
            <div className="flex items-center gap-2.5">
              <TrendingUp className="w-5 h-5 text-brand-accent shrink-0" />
              <div>
                <h3 className="text-base font-bold text-brand-dark">Xu Hướng Doanh Thu Theo Ngày</h3>
                <p className="text-xs text-brand-slate">Biến động doanh thu &amp; lợi nhuận theo từng ngày có đơn</p>
              </div>
            </div>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-brand-light text-brand-navy">
              {trend.length} ngày có đơn
            </span>
          </div>

          {/* Interactive Hover Callout */}
          <div className="min-h-[38px] flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl bg-brand-light/80 border border-brand-slate/10 text-xs">
            {hoveredDay ? (
              <>
                <span className="font-bold text-brand-dark">
                  Ngày {hoveredDay.date.split('-').reverse().join('/')}
                </span>
                <span className="text-brand-slate">
                  DT: <strong className="text-brand-dark">{formatCurrency(hoveredDay.revenue)}</strong> · LN:{' '}
                  <strong className="text-teal-700">{formatCurrency(hoveredDay.profit)}</strong> ·{' '}
                  <strong>{hoveredDay.orders} đơn</strong>
                </span>
              </>
            ) : (
              <span className="text-brand-slate">
                TB/ngày có đơn: <strong className="text-brand-dark">{formatCurrency(summary.avg_daily_revenue)}</strong> · Rê chuột lên điểm ngày để xem chi tiết
              </span>
            )}
          </div>

          {trend.length === 0 ? (
            <div className="py-14 text-center text-sm text-brand-slate">
              Chưa phát sinh đơn hàng hợp lệ trong khoảng thời gian này.
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${trendSvgW} 218`}
                className="w-full h-56"
                role="img"
                aria-label="Biểu đồ xu hướng doanh thu theo ngày"
              >
                <defs>
                  <linearGradient id="revAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0D9488" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#0D9488" stopOpacity="0.02" />
                  </linearGradient>
                </defs>

                {[0, 0.25, 0.5, 0.75, 1].map((step) => {
                  const y = chartBottomY - step * chartH;
                  const tickVal = Math.round(maxTrendRev * step);
                  return (
                    <g key={step}>
                      <line
                        x1={yAxisLeft}
                        y1={y}
                        x2={trendSvgW - 12}
                        y2={y}
                        stroke={step === 0 ? '#CBD5E1' : '#E2E8F0'}
                        strokeDasharray={step === 0 ? undefined : '3 3'}
                      />
                      <text x={yAxisLeft - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#64748B">
                        {step === 0 ? '0' : formatCompactVnd(tickVal)}
                      </text>
                    </g>
                  );
                })}

                {/* Smooth Area + Line when >= 2 days */}
                {trendPoints.length >= 2 && (
                  <>
                    <path d={revAreaPath} fill="url(#revAreaGrad)" />
                    <polyline
                      points={revPolyline}
                      fill="none"
                      stroke="#0B132B"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <polyline
                      points={profPolyline}
                      fill="none"
                      stroke="#14B8A6"
                      strokeWidth="2"
                      strokeDasharray="4 3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </>
                )}

                {trendPoints.map((pt) => {
                  const isHovered = hoveredDate === pt.date;
                  return (
                    <g
                      key={pt.date}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredDate(pt.date)}
                      onMouseLeave={() => setHoveredDate(null)}
                    >
                      {/* Invisible wide hover target */}
                      <rect
                        x={pt.cx - Math.min(36, trendSlotW / 2)}
                        y={chartTopY - 8}
                        width={Math.min(72, trendSlotW)}
                        height={chartH + 44}
                        rx="8"
                        fill={isHovered ? '#F1F5F9' : 'transparent'}
                      />
                      {/* Vertical guide or bar for single-day clarity */}
                      {trendPoints.length === 1 ? (
                        <>
                          <rect
                            x={pt.cx - 26}
                            y={pt.revY}
                            width="26"
                            height={chartBottomY - pt.revY}
                            rx="6"
                            fill="#0B132B"
                          />
                          <rect
                            x={pt.cx + 4}
                            y={pt.profY}
                            width="22"
                            height={chartBottomY - pt.profY}
                            rx="6"
                            fill="#14B8A6"
                          />
                        </>
                      ) : (
                        <>
                          {isHovered && (
                            <line
                              x1={pt.cx}
                              y1={chartTopY}
                              x2={pt.cx}
                              y2={chartBottomY}
                              stroke="#94A3B8"
                              strokeDasharray="2 2"
                            />
                          )}
                          <circle
                            cx={pt.cx}
                            cy={pt.revY}
                            r={isHovered ? 6 : 4.5}
                            fill="#0B132B"
                            stroke="#FFFFFF"
                            strokeWidth="2"
                          />
                          <circle
                            cx={pt.cx}
                            cy={pt.profY}
                            r={isHovered ? 5 : 3.5}
                            fill="#14B8A6"
                            stroke="#FFFFFF"
                            strokeWidth="1.5"
                          />
                        </>
                      )}
                      <text
                        x={pt.cx}
                        y={Math.max(14, pt.revY - 10)}
                        textAnchor="middle"
                        fontSize="11"
                        fontWeight="700"
                        fill="#0F172A"
                      >
                        {formatCompactVnd(pt.revenue)}
                      </text>
                      <text x={pt.cx} y={chartBottomY + 18} textAnchor="middle" fontSize="11" fontWeight="600" fill="#334155">
                        {pt.shortDate}
                      </text>
                      <text x={pt.cx} y={chartBottomY + 34} textAnchor="middle" fontSize="10" fill="#64748B">
                        {pt.orders} đơn
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}
        </div>
      </div>

      {/* ROW 2: TOP SELLING PRODUCTS + TOP CONSUMING REGIONS */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Chart 3: Best-Selling Products Across All Stores */}
        <div className="bg-white border border-brand-slate/15 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
            <div className="flex items-center gap-2.5">
              <PackageCheck className="w-5 h-5 text-brand-accent shrink-0" />
              <div>
                <h3 className="text-base font-bold text-brand-dark">Sản Phẩm Bán Chạy Nhất Toàn Chuỗi</h3>
                <p className="text-xs text-brand-slate">Tổng hợp lượng tiêu thụ thực tế trên tất cả cửa hàng</p>
              </div>
            </div>
            <div className="inline-flex rounded-xl border border-brand-slate/20 bg-brand-light p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setProductSortMode('units')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                  productSortMode === 'units' ? 'bg-brand-dark text-white' : 'text-brand-slate hover:text-brand-dark'
                }`}
              >
                Theo số lượng
              </button>
              <button
                type="button"
                onClick={() => setProductSortMode('revenue')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                  productSortMode === 'revenue' ? 'bg-brand-dark text-white' : 'text-brand-slate hover:text-brand-dark'
                }`}
              >
                Theo doanh thu
              </button>
            </div>
          </div>

          {topProducts.length === 0 ? (
            <p className="text-sm text-brand-slate py-10 text-center">Chưa có sản phẩm bán ra trong kỳ này.</p>
          ) : (
            <div className="space-y-4">
              {topProducts.map((prod, idx) => {
                const metric = productSortMode === 'units' ? prod.units : prod.revenue;
                const widthPct = Math.max(8, Math.round((metric / maxProdMetric) * 100));
                return (
                  <div key={`${prod.sku}-${idx}`} className="space-y-1.5">
                    <div className="flex items-start justify-between gap-3 text-sm">
                      <div className="min-w-0 flex items-center gap-2.5">
                        <span
                          className={`w-6 h-6 rounded-full text-xs font-extrabold flex items-center justify-center shrink-0 ${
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
                          background: idx === 0 ? 'linear-gradient(90deg, #0B132B, #14B8A6)' : '#1C2541',
                        }}
                      />
                    </div>
                    <div className="flex justify-between text-xs text-brand-slate">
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
            <div className="flex items-center gap-2.5">
              <Globe2 className="w-5 h-5 text-brand-accent shrink-0" />
              <div>
                <h3 className="text-base font-bold text-brand-dark">Vùng Tiêu Thụ Nhiều Nhất</h3>
                <p className="text-xs text-brand-slate">Phân tích sức mua theo 3 miền và từng Tỉnh / Thành phố</p>
              </div>
            </div>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-brand-light text-brand-navy">
              {regions.length} khu vực
            </span>
          </div>

          {regions.length === 0 ? (
            <p className="text-sm text-brand-slate py-10 text-center">Chưa có dữ liệu vùng tiêu thụ.</p>
          ) : (
            <div className="space-y-5">
              {/* 3-Region Donut Chart + Legend */}
              <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-xl bg-brand-light/70 border border-brand-slate/10">
                <svg
                  viewBox="0 0 120 120"
                  className="w-32 h-32 shrink-0"
                  role="img"
                  aria-label="Biểu đồ tròn tỷ trọng 3 miền"
                >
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
                  <text x="60" y="56" textAnchor="middle" fontSize="15" fontWeight="800" fill="#0F172A">
                    {regions.length}
                  </text>
                  <text x="60" y="72" textAnchor="middle" fontSize="10" fill="#64748B">
                    Tỉnh/TP
                  </text>
                </svg>

                <div className="flex-1 w-full space-y-2.5 text-sm">
                  {macroRegions.map((m) => (
                    <div key={m.macro_region} className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 font-semibold text-brand-dark">
                        <span
                          className="w-3.5 h-3.5 rounded-sm shrink-0"
                          style={{ backgroundColor: MACRO_COLORS[m.macro_region] || '#64748B' }}
                        />
                        {m.macro_region}
                      </span>
                      <span className="font-bold text-brand-dark">
                        {m.share_pct}%{' '}
                        <span className="text-xs font-normal text-brand-slate">
                          ({m.orders} đơn · {formatCompactVnd(m.revenue)})
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Province/City Consumption Horizontal Bar Chart */}
              <div className="space-y-3.5">
                {regions.map((reg, idx) => {
                  const pctBar = Math.max(8, Math.round((reg.revenue / maxRegionRev) * 100));
                  return (
                    <div key={reg.region_name} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-bold text-brand-dark truncate">
                            {idx + 1}. {reg.region_name}
                          </span>
                          <span className="text-xs px-2 py-0.5 rounded bg-brand-light text-brand-slate shrink-0">
                            {reg.macro_region}
                          </span>
                        </div>
                        <span className="font-bold text-brand-dark shrink-0">
                          {formatCompactVnd(reg.revenue)}{' '}
                          <span className="text-xs text-teal-700">({reg.share_pct}%)</span>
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
                      <div className="text-xs text-brand-slate">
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
          <div className="flex items-center gap-2.5 border-b border-gray-100 pb-3">
            <BarChart3 className="w-5 h-5 text-brand-accent shrink-0" />
            <div>
              <h3 className="text-base font-bold text-brand-dark">Doanh Thu Theo Nhóm Danh Mục Sản Phẩm</h3>
              <p className="text-xs text-brand-slate">Đóng góp doanh thu và số lượng bán của từng danh mục linh kiện</p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {by_category.map((cat) => (
              <div
                key={cat.category_name}
                className="p-4 rounded-xl bg-brand-light/70 border border-brand-slate/10 hover:border-brand-accent/50 transition space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="font-bold text-brand-dark truncate">{cat.category_name}</span>
                  <span className="text-xs font-extrabold text-teal-700 shrink-0">{cat.share_pct}%</span>
                </div>
                <div className="w-full h-2.5 bg-white rounded-full overflow-hidden">
                  <div
                    className="h-full bg-brand-accent rounded-full"
                    style={{ width: `${Math.max(5, cat.share_pct)}%` }}
                  />
                </div>
                <div className="flex justify-between text-xs text-brand-slate">
                  <span>{cat.units} sản phẩm</span>
                  <strong className="text-brand-dark text-sm">{formatCompactVnd(cat.revenue)}</strong>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
