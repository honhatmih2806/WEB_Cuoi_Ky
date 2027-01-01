'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Award,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Filter,
  Globe2,
  Lightbulb,
  PackageCheck,
  RefreshCw,
  Sparkles,
  Star,
  Store as StoreIcon,
  TrendingUp,
  X,
} from 'lucide-react';
import { formatCurrency } from './ProductCard';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

interface InsightItem {
  id: string;
  severity: 'danger' | 'warning' | 'positive' | 'info';
  chapter: string;
  title: string;
  detail: string;
  metric_badge?: string | null;
  action_label?: string | null;
  action_tab?: string | null;
}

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
  deltas?: {
    comparison_label: string;
    revenue_pct: number | null;
    profit_pct: number | null;
    orders_pct: number | null;
    aov_pct: number | null;
  };
  operations?: {
    health_score: number;
    health_level: 'GOOD' | 'WATCH' | 'ALERT';
    pending_orders: number;
    processing_orders: number;
    shipped_orders: number;
    completed_orders: number;
    cancelled_orders: number;
    returned_orders: number;
    cancel_rate_pct: number;
    completion_rate_pct: number;
    out_of_stock_count: number;
    low_stock_count: number;
    pending_restock_count: number;
    unreplied_qa_count: number;
    top3_product_share_pct: number;
    top_store_share_pct: number;
    peak_day: { date: string; revenue: number; profit: number; orders: number } | null;
  };
  insights?: InsightItem[];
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
  top_rated_products?: {
    product_id: string;
    sku: string;
    title: string;
    rating: number;
    review_count: number;
  }[];
  stores: { id: string; code: string; name: string }[];
}

type StoryChapter = 'all' | 'overview' | 'growth' | 'market' | 'action';

function formatCompactVnd(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)} tỷ`;
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1)} tr`;
  if (abs >= 1_000) return `${Math.round(value / 1_000)}k`;
  return `${value}đ`;
}

function formatDateVi(isoDate: string): string {
  if (!isoDate) return '—';
  const parts = isoDate.split('-');
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : isoDate;
}

const MACRO_COLORS: Record<string, string> = {
  'Miền Nam': '#0D9488',
  'Miền Bắc': '#0F172A',
  'Miền Trung': '#F59E0B',
  Khác: '#94A3B8',
};

const STATUS_META: Record<string, { label: string; color: string; pill: string }> = {
  PENDING: {
    label: 'Chờ xác nhận',
    color: 'bg-amber-500',
    pill: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  PROCESSING: {
    label: 'Đang đóng gói',
    color: 'bg-sky-600',
    pill: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  SHIPPED: {
    label: 'Đang giao hàng',
    color: 'bg-indigo-600',
    pill: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  DELIVERED: {
    label: 'Hoàn tất',
    color: 'bg-emerald-600',
    pill: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  RETURN_REQUESTED: {
    label: 'Yêu cầu trả hàng',
    color: 'bg-orange-500',
    pill: 'bg-orange-50 text-orange-800 border-orange-200',
  },
  RETURNED: {
    label: 'Đã hoàn trả',
    color: 'bg-purple-500',
    pill: 'bg-purple-50 text-purple-800 border-purple-200',
  },
  CANCELLED: {
    label: 'Đã hủy',
    color: 'bg-rose-500',
    pill: 'bg-rose-50 text-rose-800 border-rose-200',
  },
};

function DeltaBadge({
  value,
  dark = false,
  inverse = false,
}: {
  value: number | null | undefined;
  dark?: boolean;
  inverse?: boolean;
}) {
  if (value === null || value === undefined) {
    return (
      <span
        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${
          dark ? 'bg-white/10 text-brand-light/75' : 'bg-brand-light text-brand-slate'
        }`}
      >
        Kỳ nền
      </span>
    );
  }
  const isUp = value > 0;
  const isFlat = value === 0;
  const isGood = inverse ? !isUp : isUp;

  const cls = isFlat
    ? dark
      ? 'bg-white/10 text-brand-light'
      : 'bg-gray-100 text-gray-600'
    : isGood
    ? dark
      ? 'bg-emerald-400/20 text-emerald-300 border border-emerald-400/30'
      : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
    : dark
    ? 'bg-rose-400/20 text-rose-200 border border-rose-400/30'
    : 'bg-rose-50 text-rose-700 border border-rose-200';

  return (
    <span className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-bold ${cls}`}>
      {!isFlat && (isUp ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />)}
      {isUp ? `+${value}%` : `${value}%`}
    </span>
  );
}

function MiniSparkline({ values, color }: { values: number[]; color: string }) {
  if (!values || values.length < 2) return null;
  const w = 96;
  const h = 28;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = Math.max(1, max - min);
  const pts = values
    .map((v, idx) => {
      const x = (idx / (values.length - 1)) * (w - 6) + 3;
      const y = h - 4 - ((v - min) / span) * (h - 8);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-24 h-7 shrink-0" aria-hidden="true">
      <polyline
        points={pts}
        fill="none"
        stroke={color}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export const AdminRevenueDashboard: React.FC<{
  token: string;
  lockedStoreId?: string;
  mode?: 'admin' | 'manager';
  onNavigateTab?: (tabId: string) => void;
}> = ({ token, lockedStoreId, mode = 'admin', onNavigateTab }) => {
  const isManagerMode = mode === 'manager';
  const [days, setDays] = useState<number>(0);
  const [selectedStoreId, setSelectedStoreId] = useState<string>(lockedStoreId || '');
  const [activeChapter, setActiveChapter] = useState<StoryChapter>('all');
  const [trendMetric, setTrendMetric] = useState<'revenue' | 'orders'>('revenue');
  const [productSortMode, setProductSortMode] = useState<'units' | 'revenue' | 'profit'>('revenue');
  const [selectedMacroRegion, setSelectedMacroRegion] = useState<string>('');
  const [hoveredStoreId, setHoveredStoreId] = useState<string | null>(null);
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);
  const [pinnedDate, setPinnedDate] = useState<string | null>(null);
  const [hoveredProdSku, setHoveredProdSku] = useState<string | null>(null);
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');

  const effectiveStoreFilter = isManagerMode ? lockedStoreId || '' : selectedStoreId;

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
      setPinnedDate(null);
      setSelectedMacroRegion('');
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

  const sortedProducts = useMemo(() => {
    if (!data) return [];
    if (productSortMode === 'units') {
      return [...(data.top_products_by_units || data.top_products)].sort((a, b) => b.units - a.units || b.revenue - a.revenue);
    }
    if (productSortMode === 'profit') {
      return [...data.top_products].sort((a, b) => b.profit - a.profit);
    }
    return [...data.top_products].sort((a, b) => b.revenue - a.revenue);
  }, [data, productSortMode]);

  if (loading && !data) {
    return (
      <div className="bg-white border border-brand-slate/15 rounded-2xl p-12 text-center text-sm text-brand-slate">
        Đang xây dựng câu chuyện dữ liệu kinh doanh, tồn kho và hành vi khách hàng...
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 text-sm text-rose-800 flex items-center justify-between gap-4">
        <span>{error}</span>
        <button
          type="button"
          onClick={() => loadAnalytics(days, effectiveStoreFilter)}
          className="px-4 py-2 bg-rose-700 text-white font-semibold rounded-lg"
        >
          Thử lại
        </button>
      </div>
    );
  }

  if (!data) return null;

  const { summary, by_store, trend, by_category, by_status, deltas, operations, insights = [] } = data;
  const regions = data.by_region || [];
  const macroRegions = data.by_macro_region || [];
  const filteredRegions = selectedMacroRegion
    ? regions.filter((r) => r.macro_region === selectedMacroRegion)
    : regions;

  const maxStoreRev = Math.max(1, ...by_store.map((s) => s.revenue));
  const maxTrendVal =
    trendMetric === 'revenue'
      ? Math.max(1, ...trend.map((t) => t.revenue))
      : Math.max(1, ...trend.map((t) => t.orders));
  const avgDailyOrders =
    trend.length > 0 ? Math.round((trend.reduce((s, t) => s + t.orders, 0) / trend.length) * 10) / 10 : 0;
  const benchmarkVal = trendMetric === 'revenue' ? summary.avg_daily_revenue : avgDailyOrders;

  const maxProdMetric = Math.max(
    1,
    ...sortedProducts.map((p) =>
      productSortMode === 'units' ? p.units : productSortMode === 'profit' ? p.profit : p.revenue
    )
  );
  const maxRegionRev = Math.max(1, ...filteredRegions.map((r) => r.revenue));
  const totalStatusCount = Math.max(1, by_status.reduce((s, x) => s + x.count, 0));

  // Health Gauge SVG
  const healthScore = operations?.health_score ?? 85;
  const healthLevel = operations?.health_level ?? 'GOOD';
  const healthMeta =
    healthLevel === 'GOOD'
      ? {
          label: 'Vận hành TỐT',
          stroke: '#10B981',
          badge: 'bg-emerald-400/20 text-emerald-300 border-emerald-400/30',
        }
      : healthLevel === 'WATCH'
      ? {
          label: 'Cần theo dõi',
          stroke: '#F59E0B',
          badge: 'bg-amber-400/20 text-amber-200 border-amber-400/30',
        }
      : {
          label: 'Cảnh báo rủi ro',
          stroke: '#F43F5E',
          badge: 'bg-rose-400/20 text-rose-200 border-rose-400/30',
        };
  const gaugeR = 34;
  const gaugeC = 2 * Math.PI * gaugeR;
  const gaugeDash = `${(healthScore / 100) * gaugeC} ${gaugeC}`;

  // Donut segments for Macro Regions
  const donutRadius = 46;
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

  // Chart geometry
  const yAxisLeft = 58;
  const chartTopY = 26;
  const chartBottomY = 176;
  const chartH = chartBottomY - chartTopY;

  const storeSlotW = 104;
  const storeSvgW = Math.max(440, yAxisLeft + by_store.length * storeSlotW + 24);

  const trendSlotW = trend.length <= 4 ? 120 : trend.length <= 8 ? 82 : 56;
  const trendSvgW = Math.max(440, yAxisLeft + Math.max(1, trend.length) * trendSlotW + 24);
  const trendPoints = trend.map((pt, idx) => {
    const cx = yAxisLeft + idx * trendSlotW + trendSlotW / 2;
    const val = trendMetric === 'revenue' ? pt.revenue : pt.orders;
    const mainY = chartBottomY - Math.max(val > 0 ? 6 : 0, (val / maxTrendVal) * chartH);
    const profY =
      chartBottomY - Math.max(pt.profit > 0 ? 4 : 0, (pt.profit / maxTrendVal) * chartH);
    return { ...pt, cx, mainY, profY };
  });
  const mainPolyline = trendPoints.map((p) => `${p.cx},${p.mainY}`).join(' ');
  const profPolyline = trendPoints.map((p) => `${p.cx},${p.profY}`).join(' ');
  const mainAreaPath =
    trendPoints.length >= 2
      ? `M ${trendPoints[0].cx},${chartBottomY} ` +
        trendPoints.map((p) => `L ${p.cx},${p.mainY}`).join(' ') +
        ` L ${trendPoints[trendPoints.length - 1].cx},${chartBottomY} Z`
      : '';
  const benchmarkY =
    benchmarkVal > 0 ? chartBottomY - Math.min(chartH, (benchmarkVal / maxTrendVal) * chartH) : null;

  const activeDayDate = pinnedDate || hoveredDate;
  const inspectedDay = activeDayDate ? trend.find((t) => t.date === activeDayDate) || null : null;
  const hoveredStore = hoveredStoreId ? by_store.find((s) => s.store_id === hoveredStoreId) || null : null;
  const hoveredProd = hoveredProdSku ? sortedProducts.find((p) => p.sku === hoveredProdSku) || null : null;

  // Dynamic Narrative Headlines (Storytelling with Data rule: titles state the takeaway!)
  const topStore = by_store[0];
  const peakDay = operations?.peak_day;
  const topRegion = regions[0];
  const topCat = by_category[0];

  const storeHeadline = !topStore
    ? 'Chưa có dữ liệu doanh thu theo cửa hàng'
    : isManagerMode || effectiveStoreFilter
    ? `${topStore.store_name} đạt ${formatCompactVnd(topStore.revenue)} với biên lợi nhuận ${topStore.margin_pct}%`
    : `${topStore.store_name} dẫn đầu chuỗi với ${formatCompactVnd(topStore.revenue)} (${operations?.top_store_share_pct ?? 0}% thị phần)`;

  const trendHeadline = peakDay
    ? `Đỉnh điểm ngày ${formatDateVi(peakDay.date)} đạt ${formatCompactVnd(peakDay.revenue)} (${peakDay.orders} đơn) — TB ngày: ${formatCompactVnd(summary.avg_daily_revenue)}`
    : 'Chưa phát sinh chuỗi đơn hàng theo ngày trong kỳ chọn';

  const productHeadline =
    sortedProducts.length > 0
      ? `Top 3 sản phẩm chủ lực tạo ra ${operations?.top3_product_share_pct ?? 0}% tổng doanh thu${
          topCat ? ` · Dẫn dắt bởi nhóm ${topCat.category_name}` : ''
        }`
      : 'Chưa có sản phẩm phát sinh doanh số trong kỳ';

  const regionHeadline = topRegion
    ? `${topRegion.region_name} dẫn đầu sức mua (${topRegion.share_pct}% doanh thu · ${topRegion.orders} đơn)`
    : 'Chưa có dữ liệu phân bổ địa lý';

  // Fulfillment Funnel stages (Chapter 4)
  const totalOrdersPlaced = Math.max(0, summary.total_orders);
  const confirmedPlus =
    (operations?.processing_orders ?? 0) +
    (operations?.shipped_orders ?? 0) +
    (operations?.completed_orders ?? 0);
  const shippedPlus = (operations?.shipped_orders ?? 0) + (operations?.completed_orders ?? 0);
  const deliveredCount = operations?.completed_orders ?? summary.completed_orders;
  const funnelStages = [
    {
      step: '01',
      label: 'Tổng đơn khách đặt',
      count: totalOrdersPlaced,
      pct: totalOrdersPlaced > 0 ? 100 : 0,
      color: 'bg-brand-dark',
      note: `${operations?.pending_orders ?? 0} đơn mới chờ xác nhận`,
    },
    {
      step: '02',
      label: 'Đã xác nhận & Đóng gói',
      count: confirmedPlus,
      pct: totalOrdersPlaced > 0 ? Math.round((confirmedPlus / totalOrdersPlaced) * 100) : 0,
      color: 'bg-sky-600',
      note: `${operations?.processing_orders ?? 0} đơn đang đóng gói`,
    },
    {
      step: '03',
      label: 'Đã bàn giao Shipper',
      count: shippedPlus,
      pct: totalOrdersPlaced > 0 ? Math.round((shippedPlus / totalOrdersPlaced) * 100) : 0,
      color: 'bg-indigo-600',
      note: `${operations?.shipped_orders ?? 0} đơn đang trên đường giao`,
    },
    {
      step: '04',
      label: 'Giao thành công (Hoàn tất)',
      count: deliveredCount,
      pct: totalOrdersPlaced > 0 ? Math.round((deliveredCount / totalOrdersPlaced) * 100) : 0,
      color: 'bg-emerald-600',
      note: `Tỷ lệ hoàn tất thực tế: ${operations?.completion_rate_pct ?? 0}%`,
    },
  ];

  const showChapter = (ch: Exclude<StoryChapter, 'all'>) =>
    activeChapter === 'all' || activeChapter === ch;

  const CHAPTERS: { id: StoryChapter; index: string; label: string; sub: string }[] = [
    { id: 'all', index: '★', label: 'Toàn Cảnh', sub: 'Xem đủ 4 phần' },
    { id: 'overview', index: '01', label: 'KPI', sub: 'Chỉ số cốt lõi' },
    { id: 'growth', index: '02', label: 'Động Lực Tăng Trưởng', sub: 'Chi nhánh & Xu hướng' },
    { id: 'market', index: '03', label: 'Sản Phẩm & Thị Trường', sub: 'Pareto 80/20 & Vùng miền' },
    { id: 'action', index: '04', label: 'Phễu Đơn & Hành Động', sub: 'Rủi ro & Việc cần làm' },
  ];

  return (
    <div className="space-y-6">
      {/* TOP BAR: CONTROLS & SCOPE */}
      <div className="bg-white border border-brand-slate/15 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-teal-700">
            <BookOpen className="w-3.5 h-3.5 text-brand-accent" />
            {isManagerMode ? 'PHÂN TÍCH KINH DOANH CHI NHÁNH' : 'PHÂN TÍCH KINH DOANH TOÀN CHUỖI'}
          </span>
          <h2 className="text-lg sm:text-xl font-extrabold text-brand-dark mt-0.5">
            Thống Kê Kinh Doanh &amp; Hiệu Quả Vận Hành
          </h2>
          <p className="text-sm text-brand-slate mt-0.5">
            Phạm vi phân tích: <strong className="text-brand-dark">{data.scope.store_name}</strong>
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
                className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition ${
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
              className="px-3.5 py-2 border border-brand-slate/25 rounded-xl bg-white text-xs sm:text-sm font-semibold text-brand-dark focus:outline-none focus:border-brand-accent"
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
            className="px-3.5 py-2 border border-brand-slate/25 bg-white hover:bg-brand-light rounded-xl text-xs sm:text-sm font-semibold text-brand-dark inline-flex items-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Làm mới
          </button>
        </div>
      </div>

      {/* ACTIVE CROSS-FILTER INDICATOR BAR */}
      {((!isManagerMode && selectedStoreId) || selectedMacroRegion || pinnedDate) && (
        <div className="bg-teal-50 border border-teal-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-teal-900">
            <Filter className="w-3.5 h-3.5 text-teal-700" />
            <span className="font-bold">Đang lọc tương tác (Cross-Filter):</span>
            {!isManagerMode && selectedStoreId && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white border border-teal-300 font-semibold text-teal-900">
                Chi nhánh: {data.scope.store_name}
                <button
                  type="button"
                  onClick={() => setSelectedStoreId('')}
                  className="hover:text-rose-600"
                  aria-label="Bỏ lọc chi nhánh"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {selectedMacroRegion && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white border border-teal-300 font-semibold text-teal-900">
                Khu vực: {selectedMacroRegion}
                <button
                  type="button"
                  onClick={() => setSelectedMacroRegion('')}
                  className="hover:text-rose-600"
                  aria-label="Bỏ lọc khu vực"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {pinnedDate && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white border border-teal-300 font-semibold text-teal-900">
                Ghim ngày: {formatDateVi(pinnedDate)}
                <button
                  type="button"
                  onClick={() => setPinnedDate(null)}
                  className="hover:text-rose-600"
                  aria-label="Bỏ ghim ngày"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              if (!isManagerMode) setSelectedStoreId('');
              setSelectedMacroRegion('');
              setPinnedDate(null);
            }}
            className="text-xs font-bold text-teal-800 hover:underline"
          >
            Đặt lại tất cả bộ lọc
          </button>
        </div>
      )}

      {/* EXECUTIVE STORYTELLING BRIEFING HERO (INVERTED PYRAMID HEADLINE) */}
      <div className="bg-brand-dark text-white rounded-2xl p-5 sm:p-6 border border-brand-navy shadow-md space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          {/* Operational Health Score Ring */}
          <div className="flex items-center gap-4 shrink-0">
            <div className="relative w-20 h-20 flex items-center justify-center shrink-0">
              <svg viewBox="0 0 84 84" className="w-20 h-20 -rotate-90">
                <circle cx="42" cy="42" r={gaugeR} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="7" />
                <circle
                  cx="42"
                  cy="42"
                  r={gaugeR}
                  fill="none"
                  stroke={healthMeta.stroke}
                  strokeWidth="7"
                  strokeDasharray={gaugeDash}
                  strokeLinecap="round"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xl font-black tabular-nums leading-none">{healthScore}</span>
                <span className="text-[9px] uppercase tracking-wider text-brand-light/70 mt-0.5">/100</span>
              </div>
            </div>
            <div>
              <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${healthMeta.badge}`}>
                <Sparkles className="w-3 h-3" />
                {healthMeta.label}
              </span>
              <h3 className="text-base font-extrabold text-white mt-1.5">
                Thống Kê Kinh Doanh
              </h3>
            </div>
          </div>

          {/* 3-Point Executive Narrative */}
          <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="bg-white/5 border border-white/10 rounded-xl p-3.5 space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-brand-accent">
                1. Thực trạng kỳ này
              </span>
              <p className="text-brand-light/90 leading-relaxed">
                Đạt <strong className="text-white">{formatCompactVnd(summary.total_revenue)}</strong> doanh thu và{' '}
                <strong className="text-emerald-300">{formatCompactVnd(summary.total_profit)}</strong> lợi nhuận gộp (
                <strong>{summary.profit_margin_pct}%</strong>) từ <strong>{summary.active_orders}</strong> đơn hợp lệ.
              </p>
            </div>
            <div className="bg-white/5 border border-white/10 rounded-xl p-3.5 space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
                2. Động lực tăng trưởng
              </span>
              <p className="text-brand-light/90 leading-relaxed">
                {topStore && !isManagerMode && !effectiveStoreFilter ? (
                  <>
                    <strong className="text-white">{topStore.store_name}</strong> đóng góp{' '}
                    <strong>{operations?.top_store_share_pct ?? 0}%</strong> doanh thu;{' '}
                  </>
                ) : null}
                Top 3 sản phẩm chiếm <strong className="text-white">{operations?.top3_product_share_pct ?? 0}%</strong>{' '}
                doanh số{topRegion ? `, mạnh nhất tại ${topRegion.region_name}` : ''}.
              </p>
            </div>
            <div className="bg-white/5 border border-white/10 rounded-xl p-3.5 space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                3. Điểm cần ưu tiên ngay
              </span>
              <p className="text-brand-light/90 leading-relaxed">
                {(operations?.out_of_stock_count ?? 0) > 0 || (operations?.pending_orders ?? 0) > 0 ? (
                  <>
                    Có <strong className="text-rose-300">{operations?.out_of_stock_count ?? 0} mã hết kho</strong>,{' '}
                    <strong className="text-amber-300">{operations?.pending_orders ?? 0} đơn chờ duyệt</strong> và{' '}
                    <strong className="text-white">{operations?.unreplied_qa_count ?? 0} hỏi đáp</strong> chưa trả lời.
                  </>
                ) : (
                  <>
                    Tồn kho và tiến độ duyệt đơn đang ổn định. Tiếp tục giữ tồn nhóm sản phẩm chủ lực và theo dõi biên lợi nhuận.
                  </>
                )}
              </p>
            </div>
          </div>
        </div>

        {/* Interactive Section Stepper */}
        <div className="pt-4 border-t border-white/10 flex flex-wrap items-center gap-2">
          {CHAPTERS.map((ch) => {
            const active = activeChapter === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => setActiveChapter(ch.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition inline-flex items-center gap-1.5 ${
                  active
                    ? 'bg-brand-accent text-brand-dark shadow-sm'
                    : 'bg-white/10 text-brand-light/90 hover:bg-white/20'
                }`}
              >
                <span className={`font-mono text-[10px] ${active ? 'text-brand-dark/80' : 'text-brand-accent'}`}>
                  {ch.index}
                </span>
                <span>{ch.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ================================================================= */}
      {/* CHAPTER 1: NORTH-STAR KPI CARDS WITH DELTAS & MICRO-SPARKLINES    */}
      {/* ================================================================= */}
      {showChapter('overview') && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-md bg-brand-dark text-brand-accent font-mono text-[11px] font-bold">
                01
              </span>
              <h3 className="text-sm sm:text-base font-extrabold text-brand-dark">
                KPI Kinh Doanh Cốt Lõi (So Sánh Với Kỳ Trước)
              </h3>
            </div>
            <span className="text-xs text-brand-slate">
              Mốc so sánh: <strong className="text-brand-dark">{deltas?.comparison_label || 'Toàn kỳ'}</strong>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {/* KPI 1: Revenue */}
            <div className="bg-brand-dark text-white rounded-2xl p-5 border border-brand-navy shadow-sm min-w-0 flex flex-col justify-between gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-brand-accent">
                  DOANH THU THỰC TẾ
                </span>
                <DeltaBadge value={deltas?.revenue_pct} dark />
              </div>
              <p
                className="text-lg sm:text-xl font-extrabold tabular-nums tracking-tight whitespace-nowrap"
                title={formatCurrency(summary.total_revenue)}
              >
                {formatCurrency(summary.total_revenue)}
              </p>
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
                <p className="text-xs text-brand-light/75 truncate">
                  {summary.active_orders} đơn hợp lệ · {summary.cancelled_orders} hủy
                </p>
                <MiniSparkline values={trend.map((t) => t.revenue)} color="#2DD4BF" />
              </div>
            </div>

            {/* KPI 2: Gross Profit */}
            <div className="bg-white rounded-2xl p-5 border border-brand-slate/15 shadow-sm min-w-0 flex flex-col justify-between gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-brand-slate">
                  LỢI NHUẬN GỘP ƯỚC TÍNH
                </span>
                <DeltaBadge value={deltas?.profit_pct} />
              </div>
              <p
                className="text-lg sm:text-xl font-extrabold tabular-nums tracking-tight text-teal-700 whitespace-nowrap"
                title={formatCurrency(summary.total_profit)}
              >
                {formatCurrency(summary.total_profit)}
              </p>
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-gray-100">
                <p className="text-xs text-teal-700 font-semibold truncate">
                  Biên LN: {summary.profit_margin_pct}%
                </p>
                <MiniSparkline values={trend.map((t) => t.profit)} color="#0D9488" />
              </div>
            </div>

            {/* KPI 3: AOV */}
            <div className="bg-white rounded-2xl p-5 border border-brand-slate/15 shadow-sm min-w-0 flex flex-col justify-between gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-brand-slate">
                  GIÁ TRỊ ĐƠN TB (AOV)
                </span>
                <DeltaBadge value={deltas?.aov_pct} />
              </div>
              <p
                className="text-lg sm:text-xl font-extrabold tabular-nums tracking-tight text-brand-dark whitespace-nowrap"
                title={formatCurrency(summary.avg_order_value)}
              >
                {formatCurrency(summary.avg_order_value)}
              </p>
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-gray-100">
                <p className="text-xs text-brand-slate truncate">
                  TB/ngày: <strong className="text-brand-dark">{formatCompactVnd(summary.avg_daily_revenue)}</strong>
                </p>
                <MiniSparkline
                  values={trend.map((t) => (t.orders > 0 ? Math.round(t.revenue / t.orders) : 0))}
                  color="#0F172A"
                />
              </div>
            </div>

            {/* KPI 4: Volume & Fulfillment */}
            <div className="bg-white rounded-2xl p-5 border border-brand-slate/15 shadow-sm min-w-0 flex flex-col justify-between gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-brand-slate">
                  SẢN LƯỢNG &amp; HOÀN TẤT
                </span>
                <DeltaBadge value={deltas?.orders_pct} />
              </div>
              <p className="text-lg sm:text-xl font-extrabold tabular-nums text-brand-dark">
                {summary.total_units_sold ?? summary.active_orders}{' '}
                <span className="text-sm font-medium text-brand-slate">sản phẩm</span>
              </p>
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-gray-100">
                <p className="text-xs text-brand-slate truncate">
                  Xong: <strong className="text-emerald-700">{summary.completed_orders}/{summary.total_orders}</strong> ·{' '}
                  <strong className="text-amber-600">{data.review_summary.total_reviews > 0 ? `${data.review_summary.avg_rating}★` : '—'}</strong>
                </p>
                <MiniSparkline values={trend.map((t) => t.orders)} color="#6366F1" />
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ================================================================= */}
      {/* CHAPTER 2: GROWTH DRIVERS (STORE COMPARISON + DAILY BENCHMARK)    */}
      {/* ================================================================= */}
      {showChapter('growth') && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-md bg-brand-dark text-brand-accent font-mono text-[11px] font-bold">
                02
              </span>
              <h3 className="text-sm sm:text-base font-extrabold text-brand-dark">
                Động Lực Tăng Trưởng: Chi Nhánh Nào &amp; Thời Điểm Nào Đang Dẫn Dắt?
              </h3>
            </div>
            {!isManagerMode && (
              <span className="text-xs text-brand-slate">
                Mẹo tương tác: <strong className="text-brand-dark">Bấm vào cột cửa hàng</strong> để lọc sâu toàn dashboard
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {/* Chart 2A: Store Revenue & Profit */}
            <div className="bg-white border border-brand-slate/15 rounded-2xl p-5 shadow-sm space-y-4">
              <div className="space-y-2 border-b border-gray-100 pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <StoreIcon className="w-4 h-4 text-brand-accent shrink-0" />
                    <span className="text-xs font-bold uppercase tracking-wider text-brand-slate">
                      Hiệu suất theo chi nhánh
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-xs font-semibold">
                    <span className="inline-flex items-center gap-1.5 text-brand-dark">
                      <span className="w-2.5 h-2.5 rounded-sm bg-brand-dark" /> Doanh thu
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-teal-700">
                      <span className="w-2.5 h-2.5 rounded-sm bg-teal-500" /> Lợi nhuận
                    </span>
                  </div>
                </div>
                <h4 className="text-sm font-extrabold text-brand-dark leading-snug">{storeHeadline}</h4>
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
                    {!isManagerMode
                      ? 'Rê chuột xem số liệu chi tiết · Bấm trực tiếp vào 1 chi nhánh để lọc sâu toàn trang'
                      : 'Rê chuột lên cột để xem đối chiếu Doanh thu & Lợi nhuận của chi nhánh'}
                  </span>
                )}
              </div>

              {by_store.length === 0 ? (
                <p className="text-sm text-brand-slate py-10 text-center">Chưa có dữ liệu cửa hàng.</p>
              ) : (
                <div className="space-y-4">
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
                        const isSelected = !isManagerMode && selectedStoreId === st.store_id;
                        const isLeader = idx === 0 && by_store.length > 1 && st.revenue > 0;
                        return (
                          <g
                            key={st.store_id}
                            className={!isManagerMode && st.store_id !== 'UNASSIGNED' ? 'cursor-pointer' : ''}
                            onMouseEnter={() => setHoveredStoreId(st.store_id)}
                            onMouseLeave={() => setHoveredStoreId(null)}
                            onClick={() => {
                              if (!isManagerMode && st.store_id !== 'UNASSIGNED') {
                                setSelectedStoreId((prev) => (prev === st.store_id ? '' : st.store_id));
                              }
                            }}
                          >
                            <rect
                              x={cx - 42}
                              y={chartTopY - 8}
                              width="84"
                              height={chartH + 44}
                              rx="10"
                              fill={isSelected ? '#CCFBF1' : isHovered ? '#F1F5F9' : 'transparent'}
                            />
                            <rect
                              x={cx - 30}
                              y={chartBottomY - revH}
                              width="30"
                              height={revH}
                              rx="6"
                              fill={isLeader || isSelected ? '#0B132B' : isHovered ? '#334155' : '#64748B'}
                            />
                            <rect
                              x={cx + 4}
                              y={chartBottomY - profH}
                              width="26"
                              height={profH}
                              rx="6"
                              fill={isLeader || isSelected ? '#0D9488' : isHovered ? '#14B8A6' : '#5EEAD4'}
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
                            <text
                              x={cx}
                              y={chartBottomY + 18}
                              textAnchor="middle"
                              fontSize="11"
                              fontWeight="700"
                              fill="#1E293B"
                            >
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

                  <div className="divide-y divide-gray-100 border-t border-gray-100 pt-2">
                    {by_store.map((st, idx) => {
                      const share =
                        summary.total_revenue > 0
                          ? Math.round((st.revenue / summary.total_revenue) * 1000) / 10
                          : 0;
                      const isHovered = hoveredStoreId === st.store_id;
                      const isSelected = !isManagerMode && selectedStoreId === st.store_id;
                      return (
                        <button
                          key={st.store_id}
                          type="button"
                          onMouseEnter={() => setHoveredStoreId(st.store_id)}
                          onMouseLeave={() => setHoveredStoreId(null)}
                          onClick={() => {
                            if (!isManagerMode && st.store_id !== 'UNASSIGNED') {
                              setSelectedStoreId((prev) => (prev === st.store_id ? '' : st.store_id));
                            }
                          }}
                          className={`w-full text-left py-2.5 px-2.5 rounded-lg flex items-center justify-between gap-3 text-sm transition ${
                            isSelected
                              ? 'bg-teal-50 ring-1 ring-teal-300'
                              : isHovered
                              ? 'bg-brand-light'
                              : ''
                          }`}
                        >
                          <div className="min-w-0 flex items-center gap-2">
                            {idx === 0 && st.revenue > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-brand-dark text-brand-accent text-[10px] font-bold shrink-0">
                                TOP 1
                              </span>
                            )}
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
                              Biên LN {st.margin_pct}% · {st.orders} đơn
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Chart 2B: Daily Trend with Benchmark Average Line & Metric Switcher */}
            <div className="bg-white border border-brand-slate/15 rounded-2xl p-5 shadow-sm space-y-4">
              <div className="space-y-2 border-b border-gray-100 pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-brand-accent shrink-0" />
                    <span className="text-xs font-bold uppercase tracking-wider text-brand-slate">
                      Nhịp tăng trưởng theo ngày &amp; Đường chuẩn TB
                    </span>
                  </div>
                  <div className="inline-flex rounded-lg border border-brand-slate/20 bg-brand-light p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setTrendMetric('revenue')}
                      className={`px-2.5 py-1 rounded-md font-semibold transition ${
                        trendMetric === 'revenue' ? 'bg-brand-dark text-white' : 'text-brand-slate hover:text-brand-dark'
                      }`}
                    >
                      Doanh thu
                    </button>
                    <button
                      type="button"
                      onClick={() => setTrendMetric('orders')}
                      className={`px-2.5 py-1 rounded-md font-semibold transition ${
                        trendMetric === 'orders' ? 'bg-brand-dark text-white' : 'text-brand-slate hover:text-brand-dark'
                      }`}
                    >
                      Số đơn
                    </button>
                  </div>
                </div>
                <h4 className="text-sm font-extrabold text-brand-dark leading-snug">{trendHeadline}</h4>
              </div>

              {/* Interactive Hover / Pinned Day Callout */}
              <div className="min-h-[38px] flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl bg-brand-light/80 border border-brand-slate/10 text-xs">
                {inspectedDay ? (
                  <>
                    <span className="font-bold text-brand-dark">
                      Ngày {formatDateVi(inspectedDay.date)} {pinnedDate === inspectedDay.date ? '📌' : ''}
                    </span>
                    <span className="text-brand-slate">
                      DT: <strong className="text-brand-dark">{formatCurrency(inspectedDay.revenue)}</strong> · LN:{' '}
                      <strong className="text-teal-700">{formatCurrency(inspectedDay.profit)}</strong> ·{' '}
                      <strong>{inspectedDay.orders} đơn</strong>
                    </span>
                  </>
                ) : (
                  <span className="text-brand-slate">
                    Đường nét đứt màu cam là <strong className="text-amber-700">mức trung bình ngày</strong> · Bấm vào 1 ngày để ghim xem chi tiết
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
                      <linearGradient id="storyAreaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#0D9488" stopOpacity="0.24" />
                        <stop offset="100%" stopColor="#0D9488" stopOpacity="0.02" />
                      </linearGradient>
                    </defs>

                    {[0, 0.25, 0.5, 0.75, 1].map((step) => {
                      const y = chartBottomY - step * chartH;
                      const tickVal = Math.round(maxTrendVal * step);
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
                            {step === 0 ? '0' : trendMetric === 'revenue' ? formatCompactVnd(tickVal) : `${tickVal}đ`}
                          </text>
                        </g>
                      );
                    })}

                    {/* Benchmark Average Reference Line */}
                    {benchmarkY !== null && trend.length >= 2 && (
                      <g>
                        <line
                          x1={yAxisLeft}
                          y1={benchmarkY}
                          x2={trendSvgW - 12}
                          y2={benchmarkY}
                          stroke="#F59E0B"
                          strokeWidth="1.5"
                          strokeDasharray="5 4"
                        />
                        <text
                          x={trendSvgW - 14}
                          y={benchmarkY - 5}
                          textAnchor="end"
                          fontSize="9.5"
                          fontWeight="700"
                          fill="#B45309"
                        >
                          TB: {trendMetric === 'revenue' ? formatCompactVnd(benchmarkVal) : `${benchmarkVal} đơn`}
                        </text>
                      </g>
                    )}

                    {trendPoints.length >= 2 && (
                      <>
                        <path d={mainAreaPath} fill="url(#storyAreaGrad)" />
                        <polyline
                          points={mainPolyline}
                          fill="none"
                          stroke="#0B132B"
                          strokeWidth="2.6"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        {trendMetric === 'revenue' && (
                          <polyline
                            points={profPolyline}
                            fill="none"
                            stroke="#14B8A6"
                            strokeWidth="2"
                            strokeDasharray="4 3"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        )}
                      </>
                    )}

                    {trendPoints.map((pt) => {
                      const isHovered = hoveredDate === pt.date || pinnedDate === pt.date;
                      const isPeak = peakDay && peakDay.date === pt.date && trend.length >= 2;
                      return (
                        <g
                          key={pt.date}
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredDate(pt.date)}
                          onMouseLeave={() => setHoveredDate(null)}
                          onClick={() => setPinnedDate((prev) => (prev === pt.date ? null : pt.date))}
                        >
                          <rect
                            x={pt.cx - Math.min(36, trendSlotW / 2)}
                            y={chartTopY - 8}
                            width={Math.min(72, trendSlotW)}
                            height={chartH + 44}
                            rx="8"
                            fill={pinnedDate === pt.date ? '#CCFBF1' : isHovered ? '#F1F5F9' : 'transparent'}
                          />
                          {trendPoints.length === 1 ? (
                            <>
                              <rect
                                x={pt.cx - 24}
                                y={pt.mainY}
                                width="24"
                                height={chartBottomY - pt.mainY}
                                rx="6"
                                fill="#0B132B"
                              />
                              {trendMetric === 'revenue' && (
                                <rect
                                  x={pt.cx + 4}
                                  y={pt.profY}
                                  width="20"
                                  height={chartBottomY - pt.profY}
                                  rx="6"
                                  fill="#14B8A6"
                                />
                              )}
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
                              {isPeak && (
                                <circle
                                  cx={pt.cx}
                                  cy={pt.mainY}
                                  r="9"
                                  fill="#14B8A6"
                                  fillOpacity="0.22"
                                />
                              )}
                              <circle
                                cx={pt.cx}
                                cy={pt.mainY}
                                r={isHovered || isPeak ? 6 : 4.5}
                                fill={isPeak ? '#0D9488' : '#0B132B'}
                                stroke="#FFFFFF"
                                strokeWidth="2"
                              />
                              {trendMetric === 'revenue' && (
                                <circle
                                  cx={pt.cx}
                                  cy={pt.profY}
                                  r={isHovered ? 4.5 : 3.5}
                                  fill="#14B8A6"
                                  stroke="#FFFFFF"
                                  strokeWidth="1.5"
                                />
                              )}
                            </>
                          )}
                          <text
                            x={pt.cx}
                            y={pt.mainY - 10}
                            textAnchor="middle"
                            fontSize="10.5"
                            fontWeight="700"
                            fill={isPeak ? '#0F766E' : '#0F172A'}
                          >
                            {trendMetric === 'revenue' ? formatCompactVnd(pt.revenue) : `${pt.orders} đơn`}
                          </text>
                          <text
                            x={pt.cx}
                            y={chartBottomY + 18}
                            textAnchor="middle"
                            fontSize="10.5"
                            fontWeight="700"
                            fill="#1E293B"
                          >
                            {pt.date.slice(8, 10)}/{pt.date.slice(5, 7)}
                          </text>
                          <text x={pt.cx} y={chartBottomY + 34} textAnchor="middle" fontSize="9.5" fill="#64748B">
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
        </section>
      )}

      {/* ================================================================= */}
      {/* CHAPTER 3: PRODUCT PARETO 80/20 + REGIONAL DEMAND + CATEGORIES    */}
      {/* ================================================================= */}
      {showChapter('market') && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-md bg-brand-dark text-brand-accent font-mono text-[11px] font-bold">
                03
              </span>
              <h3 className="text-sm sm:text-base font-extrabold text-brand-dark">
                Khách Hàng Đang Mua Gì &amp; Ở Đâu? (Cơ Cấu Sản Phẩm &amp; Địa Lý)
              </h3>
            </div>
            <span className="text-xs text-brand-slate">
              Bấm vào từng <strong className="text-brand-dark">Vùng miền</strong> để lọc tỉnh/thành tương ứng
            </span>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {/* Chart 3A: Top Products Pareto */}
            <div className="bg-white border border-brand-slate/15 rounded-2xl p-5 shadow-sm space-y-4">
              <div className="space-y-2 border-b border-gray-100 pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <PackageCheck className="w-4 h-4 text-brand-accent shrink-0" />
                    <span className="text-xs font-bold uppercase tracking-wider text-brand-slate">
                      Sản phẩm chủ lực (Quy luật Pareto)
                    </span>
                  </div>
                  <div className="inline-flex rounded-lg border border-brand-slate/20 bg-brand-light p-0.5 text-xs">
                    {[
                      { id: 'revenue' as const, label: 'Doanh thu' },
                      { id: 'units' as const, label: 'Số lượng' },
                      { id: 'profit' as const, label: 'Lợi nhuận' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setProductSortMode(m.id)}
                        className={`px-2.5 py-1 rounded-md font-semibold transition ${
                          productSortMode === m.id
                            ? 'bg-brand-dark text-white'
                            : 'text-brand-slate hover:text-brand-dark'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
                <h4 className="text-sm font-extrabold text-brand-dark leading-snug">{productHeadline}</h4>
              </div>

              <div className="min-h-[36px] flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl bg-brand-light/80 border border-brand-slate/10 text-xs">
                {hoveredProd ? (
                  <>
                    <span className="font-bold text-brand-dark truncate">{hoveredProd.title}</span>
                    <span className="shrink-0 text-brand-slate">
                      DT: <strong className="text-brand-dark">{formatCompactVnd(hoveredProd.revenue)}</strong> · LN:{' '}
                      <strong className="text-teal-700">{formatCompactVnd(hoveredProd.profit)}</strong> ·{' '}
                      <strong>{hoveredProd.units} SP</strong>
                    </span>
                  </>
                ) : (
                  <span className="text-brand-slate">
                    Rê chuột vào từng sản phẩm để xem chi tiết doanh thu, lợi nhuận gộp và số lượng bán
                  </span>
                )}
              </div>

              {sortedProducts.length === 0 ? (
                <p className="text-sm text-brand-slate py-10 text-center">Chưa có sản phẩm phát sinh đơn hàng.</p>
              ) : (
                <div className="space-y-3">
                  {sortedProducts.slice(0, 6).map((p, idx) => {
                    const metric =
                      productSortMode === 'units'
                        ? p.units
                        : productSortMode === 'profit'
                        ? p.profit
                        : p.revenue;
                    const barPct = Math.max(8, Math.round((metric / maxProdMetric) * 100));
                    const sharePct =
                      summary.total_revenue > 0
                        ? Math.round((p.revenue / summary.total_revenue) * 1000) / 10
                        : 0;
                    return (
                      <div
                        key={p.sku}
                        onMouseEnter={() => setHoveredProdSku(p.sku)}
                        onMouseLeave={() => setHoveredProdSku(null)}
                        className={`p-2 rounded-xl transition space-y-1.5 ${
                          hoveredProdSku === p.sku ? 'bg-brand-light' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-black shrink-0 ${
                                idx < 3
                                  ? 'bg-brand-dark text-brand-accent'
                                  : 'bg-brand-light text-brand-slate'
                              }`}
                            >
                              {idx + 1}
                            </span>
                            <span className="font-bold text-brand-dark truncate" title={p.title}>
                              {p.title}
                            </span>
                          </div>
                          <span className="font-extrabold text-brand-dark whitespace-nowrap shrink-0">
                            {productSortMode === 'units'
                              ? `${p.units} SP`
                              : productSortMode === 'profit'
                              ? formatCompactVnd(p.profit)
                              : `${formatCompactVnd(p.revenue)} (${sharePct}%)`}
                          </span>
                        </div>
                        <div className="w-full h-2.5 bg-gray-100 rounded-full overflow-hidden">
                          <div
                            style={{ width: `${barPct}%` }}
                            className={`h-full rounded-full transition-all duration-300 ${
                              idx === 0
                                ? 'bg-brand-dark'
                                : idx < 3
                                ? 'bg-teal-600'
                                : 'bg-slate-400'
                            }`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Chart 3B: Interactive Geo Consumption (Donut -> Filter Provinces) */}
            <div className="bg-white border border-brand-slate/15 rounded-2xl p-5 shadow-sm space-y-4">
              <div className="space-y-2 border-b border-gray-100 pb-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Globe2 className="w-4 h-4 text-brand-accent shrink-0" />
                    <span className="text-xs font-bold uppercase tracking-wider text-brand-slate">
                      Bản đồ sức mua theo vùng miền &amp; tỉnh thành
                    </span>
                  </div>
                  {selectedMacroRegion && (
                    <button
                      type="button"
                      onClick={() => setSelectedMacroRegion('')}
                      className="text-xs font-semibold text-teal-700 hover:underline"
                    >
                      Xem cả 3 miền
                    </button>
                  )}
                </div>
                <h4 className="text-sm font-extrabold text-brand-dark leading-snug">{regionHeadline}</h4>
              </div>

              {regions.length === 0 ? (
                <p className="text-sm text-brand-slate py-10 text-center">Chưa có dữ liệu địa lý đơn hàng.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
                  {/* Interactive Macro-Region Donut */}
                  <div className="sm:col-span-5 flex flex-col items-center gap-3">
                    <div className="relative w-32 h-32 flex items-center justify-center">
                      <svg viewBox="0 0 120 120" className="w-32 h-32 -rotate-90">
                        <circle cx="60" cy="60" r={donutRadius} fill="none" stroke="#E2E8F0" strokeWidth="14" />
                        {donutSegments.map((seg) => {
                          const isSelected = selectedMacroRegion === seg.macro_region;
                          return (
                            <circle
                              key={seg.macro_region}
                              cx="60"
                              cy="60"
                              r={donutRadius}
                              fill="none"
                              stroke={seg.color}
                              strokeWidth={isSelected ? '17' : '14'}
                              strokeDasharray={seg.dashArray}
                              strokeDashoffset={seg.dashOffset}
                              className="cursor-pointer transition-all"
                              onClick={() =>
                                setSelectedMacroRegion((prev) =>
                                  prev === seg.macro_region ? '' : seg.macro_region
                                )
                              }
                            />
                          );
                        })}
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
                        <span className="text-[10px] font-bold uppercase text-brand-slate">
                          {selectedMacroRegion || '3 Miền'}
                        </span>
                        <span className="text-sm font-black text-brand-dark">
                          {filteredRegions.length} tỉnh
                        </span>
                      </div>
                    </div>

                    <div className="w-full space-y-1.5">
                      {macroRegions.map((m) => {
                        const active = selectedMacroRegion === m.macro_region;
                        return (
                          <button
                            key={m.macro_region}
                            type="button"
                            onClick={() =>
                              setSelectedMacroRegion((prev) =>
                                prev === m.macro_region ? '' : m.macro_region
                              )
                            }
                            className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between text-xs transition ${
                              active
                                ? 'bg-brand-dark text-white font-bold'
                                : 'bg-brand-light/70 text-brand-dark hover:bg-brand-light'
                            }`}
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: MACRO_COLORS[m.macro_region] || '#64748B' }}
                              />
                              {m.macro_region}
                            </span>
                            <span className="font-bold">{m.share_pct}%</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Province / City Ranked Bars */}
                  <div className="sm:col-span-7 space-y-3">
                    {filteredRegions.slice(0, 6).map((r, idx) => {
                      const pct = Math.max(8, Math.round((r.revenue / maxRegionRev) * 100));
                      return (
                        <div key={r.region_name} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-brand-dark truncate">
                              {idx + 1}. {r.region_name}
                            </span>
                            <span className="text-brand-slate whitespace-nowrap">
                              <strong className="text-brand-dark">{formatCompactVnd(r.revenue)}</strong> ({r.share_pct}% · {r.orders} đơn)
                            </span>
                          </div>
                          <div className="w-full h-2.5 bg-gray-100 rounded-full overflow-hidden">
                            <div
                              style={{
                                width: `${pct}%`,
                                backgroundColor: MACRO_COLORS[r.macro_region] || '#0D9488',
                              }}
                              className="h-full rounded-full transition-all duration-300"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Chart 3C: Category Mix & Profitability */}
          {by_category.length > 0 && (
            <div className="bg-white border border-brand-slate/15 rounded-2xl p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-brand-accent" />
                  <h4 className="text-sm font-extrabold text-brand-dark">
                    Đóng Góp Doanh Thu &amp; Biên Lợi Nhuận Theo Nhóm Danh Mục
                  </h4>
                </div>
                <span className="text-xs text-brand-slate">
                  Top {by_category.length} danh mục phát sinh doanh số
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {by_category.map((cat, idx) => {
                  const catMargin =
                    cat.revenue > 0 ? Math.round((cat.profit / cat.revenue) * 1000) / 10 : 0;
                  return (
                    <div
                      key={cat.category_name}
                      className="p-3.5 rounded-xl bg-brand-light/60 border border-brand-slate/10 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-brand-dark truncate">
                          {idx + 1}. {cat.category_name}
                        </span>
                        <span className="text-xs font-extrabold text-teal-700 shrink-0">
                          {cat.share_pct}%
                        </span>
                      </div>
                      <div className="w-full h-2 bg-white rounded-full overflow-hidden border border-brand-slate/10">
                        <div
                          style={{ width: `${Math.max(6, cat.share_pct)}%` }}
                          className={`h-full rounded-full ${idx === 0 ? 'bg-brand-dark' : 'bg-teal-500'}`}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-brand-slate">
                        <span>DT: <strong className="text-brand-dark">{formatCompactVnd(cat.revenue)}</strong></span>
                        <span>LN: <strong className="text-teal-700">{catMargin}%</strong> · {cat.units} SP</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* ================================================================= */}
      {/* CHAPTER 4: ORDER FUNNEL, SATISFACTION & ACTIONABLE INSIGHTS       */}
      {/* ================================================================= */}
      {showChapter('action') && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-md bg-brand-dark text-brand-accent font-mono text-[11px] font-bold">
                04
              </span>
              <h3 className="text-sm sm:text-base font-extrabold text-brand-dark">
                Điểm Nghẽn Vận Hành, Hài Lòng Khách Hàng &amp; Hành Động Ưu Tiên Ngay
              </h3>
            </div>
            <span className="text-xs text-brand-slate">
              Bấm nút hành động trên từng thẻ khuyến nghị để xử lý trực tiếp
            </span>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            {/* Order Fulfillment Funnel (7 cols) */}
            <div className="xl:col-span-7 bg-white border border-brand-slate/15 rounded-2xl p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-brand-accent" />
                  <div>
                    <h4 className="text-sm font-extrabold text-brand-dark">
                      Phễu Hoàn Tất Đơn Hàng &amp; Tỷ Lệ Thất Thoát
                    </h4>
                    <p className="text-xs text-brand-slate">
                      Theo dõi dòng chảy đơn hàng từ lúc đặt đến khi giao thành công
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-bold">
                    Hủy: {operations?.cancel_rate_pct ?? 0}%
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-orange-50 text-orange-800 border border-orange-200 font-bold">
                    Trả hàng: {operations?.returned_orders ?? 0} đơn
                  </span>
                </div>
              </div>

              <div className="space-y-3">
                {funnelStages.map((st) => (
                  <div key={st.step} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-brand-dark">
                        <span className="font-mono text-brand-slate mr-1.5">{st.step}.</span>
                        {st.label}
                      </span>
                      <span className="text-brand-slate">
                        <strong className="text-brand-dark">{st.count} đơn</strong> ({st.pct}%)
                      </span>
                    </div>
                    <div className="w-full h-3 bg-gray-100 rounded-full overflow-hidden">
                      <div
                        style={{ width: `${Math.max(st.count > 0 ? 6 : 0, st.pct)}%` }}
                        className={`h-full rounded-full transition-all duration-300 ${st.color}`}
                      />
                    </div>
                    <p className="text-[11px] text-brand-slate">{st.note}</p>
                  </div>
                ))}
              </div>

              {/* Status Pills Summary */}
              {by_status.length > 0 && (
                <div className="pt-3 border-t border-gray-100 flex flex-wrap gap-2">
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
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${meta.pill}`}
                      >
                        <span className={`w-2 h-2 rounded-full ${meta.color}`} />
                        <span>{meta.label}:</span>
                        <strong>{st.count}</strong>
                        <span className="opacity-75">({pct}%)</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Customer Satisfaction & Star Rating Pulse (5 cols) */}
            <div className="xl:col-span-5 bg-white border border-brand-slate/15 rounded-2xl p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-gray-100 pb-3">
                <div className="flex items-center gap-2">
                  <Award className="w-4 h-4 text-amber-500" />
                  <h4 className="text-sm font-extrabold text-brand-dark">
                    Trải Nghiệm &amp; Hài Lòng Khách Hàng
                  </h4>
                </div>
                <span className="text-xs font-bold text-teal-700">
                  {data.review_summary.satisfaction_pct}% hài lòng
                </span>
              </div>

              <div className="flex items-center gap-4 p-3.5 rounded-xl bg-amber-50/70 border border-amber-200/70">
                <div className="text-center pr-4 border-r border-amber-200">
                  <div className="text-2xl font-black text-brand-dark inline-flex items-center gap-1">
                    {data.review_summary.total_reviews > 0 ? data.review_summary.avg_rating : '—'}
                    <Star className="w-5 h-5 fill-amber-400 text-amber-400" />
                  </div>
                  <div className="text-[11px] text-brand-slate mt-0.5">
                    {data.review_summary.total_reviews} đánh giá xác thực
                  </div>
                </div>
                <div className="flex-1 space-y-1">
                  {['5', '4', '3', '2', '1'].map((star) => {
                    const cnt = data.review_summary.distribution?.[star] || 0;
                    const pct =
                      data.review_summary.total_reviews > 0
                        ? Math.round((cnt / data.review_summary.total_reviews) * 100)
                        : 0;
                    return (
                      <div key={star} className="flex items-center gap-2 text-[11px]">
                        <span className="w-7 font-bold text-brand-dark">{star}★</span>
                        <div className="flex-1 h-2 bg-white rounded-full overflow-hidden">
                          <div style={{ width: `${pct}%` }} className="h-full bg-amber-400 rounded-full" />
                        </div>
                        <span className="w-6 text-right text-brand-slate font-mono">{cnt}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {data.top_rated_products && data.top_rated_products.length > 0 && (
                <div className="space-y-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-brand-slate">
                    Sản phẩm được đánh giá nổi bật
                  </span>
                  {data.top_rated_products.slice(0, 3).map((rp) => (
                    <div
                      key={rp.product_id}
                      className="flex items-center justify-between gap-2 text-xs p-2 rounded-lg bg-brand-light/70"
                    >
                      <span className="font-medium text-brand-dark truncate">{rp.title}</span>
                      <span className="shrink-0 font-bold text-amber-700 whitespace-nowrap">
                        {rp.rating}★ ({rp.review_count})
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Prioritized Actionable Recommendations Deck */}
          <div className="bg-white border border-brand-slate/15 rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <Lightbulb className="w-4 h-4 text-brand-accent" />
                <div>
                  <h4 className="text-sm font-extrabold text-brand-dark">
                    Khuyến Nghị Hành Động Từ Dữ Liệu Thực Tế ({insights.length} điểm nổi bật)
                  </h4>
                  <p className="text-xs text-brand-slate">
                    Hệ thống tự động phát hiện bất thường tồn kho, điểm nghẽn đơn hàng và cơ hội tăng trưởng
                  </p>
                </div>
              </div>
            </div>

            {insights.length === 0 ? (
              <div className="p-6 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Hệ thống đang vận hành ổn định, chưa phát hiện điểm nghẽn nghiêm trọng nào.</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {insights.map((ins) => {
                  const style =
                    ins.severity === 'danger'
                      ? {
                          wrap: 'bg-rose-50/70 border-rose-200',
                          badge: 'bg-rose-600 text-white',
                          icon: AlertTriangle,
                          iconColor: 'text-rose-600',
                          btn: 'bg-rose-600 hover:bg-rose-700 text-white',
                        }
                      : ins.severity === 'warning'
                      ? {
                          wrap: 'bg-amber-50/70 border-amber-200',
                          badge: 'bg-amber-600 text-white',
                          icon: AlertTriangle,
                          iconColor: 'text-amber-600',
                          btn: 'bg-amber-600 hover:bg-amber-700 text-white',
                        }
                      : ins.severity === 'positive'
                      ? {
                          wrap: 'bg-emerald-50/70 border-emerald-200',
                          badge: 'bg-emerald-600 text-white',
                          icon: CheckCircle2,
                          iconColor: 'text-emerald-600',
                          btn: 'bg-emerald-600 hover:bg-emerald-700 text-white',
                        }
                      : {
                          wrap: 'bg-indigo-50/60 border-indigo-200',
                          badge: 'bg-indigo-600 text-white',
                          icon: Lightbulb,
                          iconColor: 'text-indigo-600',
                          btn: 'bg-brand-dark hover:bg-brand-navy text-white',
                        };
                  const SevIcon = style.icon;
                  return (
                    <div
                      key={ins.id}
                      className={`p-4 rounded-xl border flex flex-col justify-between gap-3 ${style.wrap}`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2 min-w-0">
                            <SevIcon className={`w-4 h-4 mt-0.5 shrink-0 ${style.iconColor}`} />
                            <h5 className="text-xs sm:text-sm font-extrabold text-brand-dark leading-snug">
                              {ins.title}
                            </h5>
                          </div>
                          {ins.metric_badge && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap shrink-0 ${style.badge}`}
                            >
                              {ins.metric_badge}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-brand-slate leading-relaxed pl-6">{ins.detail}</p>
                      </div>

                      {ins.action_label && ins.action_tab && onNavigateTab && (
                        <div className="pl-6">
                          <button
                            type="button"
                            onClick={() => onNavigateTab(ins.action_tab!)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${style.btn}`}
                          >
                            <span>{ins.action_label}</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
