'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  TrendingUp,
  DollarSign,
  Percent,
  ShoppingBag,
  RefreshCw,
  ArrowLeft,
  BarChart3,
  PieChart,
  Building2,
  ShieldAlert,
} from 'lucide-react';
import { AuthUser, verifyStoredAuth } from '../../services/api';
import { usePortalUrls } from '../../services/portalUrls';
import { formatCurrency } from '../../components/ProductCard';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

interface TrendPoint {
  date: string;
  revenue: number;
  profit: number;
  orders: number;
}

interface StoreMetric {
  store_id: string;
  store_code: string;
  store_name: string;
  revenue: number;
  profit: number;
  margin_pct: number;
  orders: number;
}

interface CategoryMetric {
  category_name: string;
  revenue: number;
  profit: number;
  units: number;
  share_pct: number;
}

interface ProductMetric {
  sku: string;
  title: string;
  units: number;
  revenue: number;
  profit: number;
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
  };
  trend: TrendPoint[];
  by_store: StoreMetric[];
  by_category: CategoryMetric[];
  top_products: ProductMetric[];
  by_status: Array<{ status: string; count: number; amount: number }>;
  review_summary?: {
    total_reviews: number;
    avg_rating: number;
    satisfaction_pct: number;
    distribution: Record<string, number>;
  };
  top_rated_products?: Array<{
    product_id: string;
    sku: string;
    title: string;
    rating: number;
    review_count: number;
  }>;
  stores: Array<{ id: string; code: string; name: string }>;
}

const DONUT_COLORS = ['#0B132B', '#5BC0BE', '#3A506B', '#F59E0B', '#10B981', '#94A3B8'];

function formatShortVnd(value: number): string {
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)} tỷ`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)} tr`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}k`;
  return String(value);
}

export default function RevenueProfitAnalyticsPage() {
  const portalUrls = usePortalUrls();
  const [auth, setAuth] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [days, setDays] = useState<number>(30);
  const [selectedStoreId, setSelectedStoreId] = useState<string>('');
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hoverCatIdx, setHoverCatIdx] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    verifyStoredAuth().then((verified) => {
      if (!active) return;
      setAuth(verified);
      setAuthChecked(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const isAuthorized = Boolean(
    auth && (auth.role === 'ADMIN' || auth.role === 'SUPERADMIN' || auth.role === 'MANAGER')
  );
  const isAdmin = Boolean(auth && (auth.role === 'ADMIN' || auth.role === 'SUPERADMIN'));

  const loadAnalytics = useCallback(async () => {
    if (!auth || !isAuthorized) return;
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ days: String(days) });
      if (isAdmin && selectedStoreId) qs.set('store_id', selectedStoreId);
      const res = await fetch(`${API_BASE}/analytics/revenue-profit?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${auth.access_token}` },
      });
      const json = await res.json();
      if (!res.ok || json.success === false) {
        throw new Error(json?.error?.message || 'Không thể tải dữ liệu biểu đồ');
      }
      setData(json.data);
    } catch (err: any) {
      setError(err?.message || 'Lỗi kết nối máy chủ phân tích');
    } finally {
      setLoading(false);
    }
  }, [auth, isAuthorized, isAdmin, days, selectedStoreId]);

  useEffect(() => {
    if (isAuthorized) {
      loadAnalytics();
    }
  }, [isAuthorized, loadAnalytics]);

  // Build SVG geometry for Dual-Series Area/Line Trend Chart + Reference Line
  const chartGeom = useMemo(() => {
    const pts = data?.trend || [];
    const W = 760;
    const H = 260;
    const padL = 62;
    const padR = 24;
    const padT = 22;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const maxVal = Math.max(
      1,
      ...pts.map((p) => Math.max(p.revenue, p.profit)),
      data?.summary.avg_daily_revenue || 0
    );
    const niceMax = maxVal * 1.15;

    const coords = pts.map((p, i) => {
      const x = pts.length === 1 ? padL + plotW / 2 : padL + (i / (pts.length - 1)) * plotW;
      const yRev = padT + plotH - (p.revenue / niceMax) * plotH;
      const yProf = padT + plotH - (p.profit / niceMax) * plotH;
      return { ...p, x, yRev, yProf };
    });

    const revLine = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.yRev.toFixed(1)}`).join(' ');
    const profLine = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.yProf.toFixed(1)}`).join(' ');
    const revArea =
      coords.length > 0
        ? `${revLine} L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
        : '';
    const avgY =
      data && data.summary.avg_daily_revenue > 0
        ? padT + plotH - (data.summary.avg_daily_revenue / niceMax) * plotH
        : null;
    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => ({
      val: Math.round(niceMax * t),
      y: padT + plotH - t * plotH,
    }));

    return { W, H, padL, padR, padT, padB, plotW, plotH, coords, revLine, profLine, revArea, avgY, yTicks };
  }, [data]);

  // Donut Chart segments
  const donutSegments = useMemo(() => {
    const cats = data?.by_category || [];
    const total = cats.reduce((acc, c) => acc + c.revenue, 0) || 1;
    const radius = 64;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;
    return cats.map((c, i) => {
      const frac = c.revenue / total;
      const dash = frac * circumference;
      const seg = {
        ...c,
        color: DONUT_COLORS[i % DONUT_COLORS.length],
        dashArray: `${dash.toFixed(2)} ${(circumference - dash).toFixed(2)}`,
        dashOffset: (-offset).toFixed(2),
      };
      offset += dash;
      return seg;
    });
  }, [data]);

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-brand-light flex items-center justify-center text-sm text-brand-slate">
        Đang xác thực quyền truy cập...
      </div>
    );
  }

  if (!auth) {
    return (
      <div className="min-h-screen bg-brand-light flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-brand-slate/20 rounded-2xl p-8 text-center space-y-4 shadow-sm">
          <BarChart3 className="w-10 h-10 text-brand-accent mx-auto" />
          <h1 className="text-lg font-bold text-brand-dark">Yêu Cầu Đăng Nhập Quản Trị</h1>
          <p className="text-xs text-brand-slate leading-relaxed">
            Trang biểu đồ Doanh thu &amp; Lợi nhuận chỉ dành cho tài khoản <strong>Admin</strong> hoặc <strong>Manager</strong>.
          </p>
          <div className="flex justify-center gap-3 pt-2">
            <a href={portalUrls.admin} className="px-4 py-2 bg-brand-dark text-white text-xs font-semibold rounded-lg hover:bg-brand-navy">
              Đăng nhập Admin
            </a>
            <a href={portalUrls.manager} className="px-4 py-2 bg-brand-accent text-white text-xs font-bold rounded-lg hover:bg-brand-accentHover">
              Đăng nhập Manager
            </a>
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="min-h-screen bg-brand-light flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-rose-200 rounded-2xl p-8 text-center space-y-4 shadow-sm">
          <ShieldAlert className="w-10 h-10 text-rose-600 mx-auto" />
          <span className="inline-block px-2.5 py-0.5 bg-rose-50 text-rose-700 text-[11px] font-bold rounded uppercase">
            403 · Không có quyền truy cập
          </span>
          <h1 className="text-lg font-bold text-brand-dark">Khu Vực Phân Tích Nội Bộ</h1>
          <p className="text-xs text-brand-slate">
            Tài khoản hiện tại ({auth.role}) không có quyền xem báo cáo Doanh thu &amp; Lợi nhuận.
          </p>
          <a href={portalUrls.shop} className="inline-block px-4 py-2 bg-brand-dark text-white text-xs font-semibold rounded-lg">
            Quay về Cửa hàng
          </a>
        </div>
      </div>
    );
  }

  const backHref = isAdmin ? portalUrls.admin : portalUrls.manager;
  const backLabel = isAdmin ? 'Quay lại Cổng Admin' : 'Quay lại Cổng Manager';
  const maxStoreRev = Math.max(1, ...(data?.by_store || []).map((s) => s.revenue));
  const maxProdRev = Math.max(1, ...(data?.top_products || []).map((p) => p.revenue));

  return (
    <div className="min-h-screen bg-brand-light text-brand-dark pb-14">
      {/* Top Header */}
      <header className="bg-brand-dark text-white border-b border-brand-navy sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <a
              href={backHref}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-navy hover:bg-brand-slate text-xs font-semibold text-brand-light transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{backLabel}</span>
            </a>
            <div>
              <h1 className="text-sm sm:text-base font-bold tracking-tight flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-brand-accent" />
                <span>Biểu Đồ Doanh Thu &amp; Lợi Nhuận</span>
              </h1>
              <p className="text-[11px] text-brand-light/70">
                Phạm vi: <strong className="text-brand-accent">{data?.scope.store_name || '...'}</strong> · Vai trò: {auth.role}
              </p>
            </div>
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && data?.stores && data.stores.length > 0 && (
              <select
                value={selectedStoreId}
                onChange={(e) => setSelectedStoreId(e.target.value)}
                className="px-3 py-1.5 rounded-lg bg-brand-navy border border-brand-slate/40 text-xs text-white focus:border-brand-accent focus:outline-none"
                aria-label="Lọc theo chi nhánh"
              >
                <option value="">Toàn hệ thống ({data.stores.length} chi nhánh)</option>
                {data.stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            )}

            <div className="inline-flex rounded-lg bg-brand-navy p-0.5 border border-brand-slate/40 text-[11px] font-semibold">
              {[
                { val: 7, label: '7 ngày' },
                { val: 30, label: '30 ngày' },
                { val: 90, label: '90 ngày' },
                { val: 0, label: 'Tất cả' },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => setDays(opt.val)}
                  className={`px-2.5 py-1 rounded-md transition ${
                    days === opt.val
                      ? 'bg-brand-accent text-brand-dark font-bold'
                      : 'text-brand-light/80 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={loadAnalytics}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-accent hover:bg-brand-accentHover text-brand-dark text-xs font-bold transition disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Làm mới</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 pt-6 space-y-6">
        {error && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
            {error}
          </div>
        )}

        {/* Row 1: 4 KPI Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-brand-slate/15 border-t-2 border-t-brand-dark rounded-xl p-5 shadow-sm">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase text-brand-slate">
              <span>Doanh Thu Thuần</span>
              <DollarSign className="w-4 h-4 text-brand-dark" />
            </div>
            <p className="text-xl sm:text-2xl font-extrabold text-brand-dark mt-2">
              {formatCurrency(data?.summary.total_revenue || 0)}
            </p>
            <p className="text-[11px] text-brand-slate mt-1">
              TB/ngày có đơn: <strong className="text-brand-dark">{formatShortVnd(data?.summary.avg_daily_revenue || 0)}</strong>
            </p>
          </div>

          <div className="bg-white border border-brand-slate/15 border-t-2 border-t-brand-accent rounded-xl p-5 shadow-sm">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase text-brand-slate">
              <span>Lợi Nhuận Gộp Ước Tính</span>
              <TrendingUp className="w-4 h-4 text-brand-accent" />
            </div>
            <p className="text-xl sm:text-2xl font-extrabold text-emerald-700 mt-2">
              {formatCurrency(data?.summary.total_profit || 0)}
            </p>
            <p className="text-[11px] text-brand-slate mt-1">
              Giá vốn ước tính: <strong>{formatShortVnd(data?.summary.total_cost || 0)}</strong> (~78%)
            </p>
          </div>

          <div className="bg-white border border-brand-slate/15 border-t-2 border-t-brand-slate rounded-xl p-5 shadow-sm">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase text-brand-slate">
              <span>Biên Lợi Nhuận (Margin)</span>
              <Percent className="w-4 h-4 text-brand-slate" />
            </div>
            <p className="text-xl sm:text-2xl font-extrabold text-brand-dark mt-2">
              {(data?.summary.profit_margin_pct || 0).toFixed(1)}%
            </p>
            <p className="text-[11px] text-brand-slate mt-1">
              AOV (TB/đơn): <strong className="text-brand-dark">{formatShortVnd(data?.summary.avg_order_value || 0)}</strong>
            </p>
          </div>

          <div className="bg-white border border-brand-slate/15 border-t-2 border-t-amber-500 rounded-xl p-5 shadow-sm">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase text-brand-slate">
              <span>Đơn Hàng Hiệu Lực</span>
              <ShoppingBag className="w-4 h-4 text-amber-600" />
            </div>
            <p className="text-xl sm:text-2xl font-extrabold text-brand-dark mt-2">
              {data?.summary.active_orders || 0}{' '}
              <span className="text-xs font-normal text-brand-slate">/ {data?.summary.total_orders || 0} đơn</span>
            </p>
            <p className="text-[11px] text-brand-slate mt-1">
              Hoàn tất: <strong className="text-emerald-700">{data?.summary.completed_orders || 0}</strong> · Đã hủy:{' '}
              <strong className="text-rose-600">{data?.summary.cancelled_orders || 0}</strong>
            </p>
          </div>
        </section>

        {/* Row 2: Line/Area Trend Chart (2/3) + Donut Category Share (1/3) */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Trend Chart */}
          <div className="lg:col-span-2 bg-white border border-brand-slate/15 rounded-2xl p-5 shadow-sm flex flex-col justify-between">
            <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
              <div>
                <h2 className="text-sm font-bold text-brand-dark">
                  Xu Hướng Doanh Thu &amp; Lợi Nhuận Theo Thời Gian
                </h2>
                <p className="text-[11px] text-brand-slate">
                  Area/Line Chart kèm đường tham chiếu (Reference Line) mức doanh thu trung bình ngày
                </p>
              </div>
              <div className="flex items-center gap-4 text-[11px] font-semibold">
                <span className="inline-flex items-center gap-1.5 text-brand-dark">
                  <span className="w-3 h-1.5 rounded-full bg-brand-dark inline-block" /> Doanh thu
                </span>
                <span className="inline-flex items-center gap-1.5 text-brand-navy">
                  <span className="w-3 h-1.5 rounded-full bg-brand-accent inline-block" /> Lợi nhuận
                </span>
                <span className="inline-flex items-center gap-1.5 text-amber-700">
                  <span className="w-3 border-t-2 border-dashed border-amber-500 inline-block" /> TB ngày
                </span>
              </div>
            </div>

            {chartGeom.coords.length === 0 ? (
              <div className="h-64 flex items-center justify-center text-xs text-brand-slate bg-brand-light/50 rounded-xl">
                Chưa có đơn hàng hiệu lực trong khoảng thời gian đã chọn.
              </div>
            ) : (
              <div className="relative w-full overflow-x-auto">
                <svg viewBox={`0 0 ${chartGeom.W} ${chartGeom.H}`} className="w-full h-auto min-w-[520px]">
                  <defs>
                    <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#0B132B" stopOpacity="0.18" />
                      <stop offset="100%" stopColor="#0B132B" stopOpacity="0.01" />
                    </linearGradient>
                  </defs>

                  {/* Y gridlines */}
                  {chartGeom.yTicks.map((t, i) => (
                    <g key={i}>
                      <line
                        x1={chartGeom.padL}
                        y1={t.y}
                        x2={chartGeom.W - chartGeom.padR}
                        y2={t.y}
                        stroke="#E2E8F0"
                        strokeDasharray={i === 0 ? undefined : '3 3'}
                      />
                      <text x={chartGeom.padL - 8} y={t.y + 4} textAnchor="end" fontSize="10" fill="#64748B">
                        {formatShortVnd(t.val)}
                      </text>
                    </g>
                  ))}

                  {/* Reference Line (Average Daily Revenue) */}
                  {chartGeom.avgY !== null && (
                    <g>
                      <line
                        x1={chartGeom.padL}
                        y1={chartGeom.avgY}
                        x2={chartGeom.W - chartGeom.padR}
                        y2={chartGeom.avgY}
                        stroke="#F59E0B"
                        strokeWidth="1.5"
                        strokeDasharray="5 4"
                      />
                      <text
                        x={chartGeom.W - chartGeom.padR}
                        y={chartGeom.avgY - 5}
                        textAnchor="end"
                        fontSize="10"
                        fontWeight="bold"
                        fill="#B45309"
                      >
                        TB: {formatShortVnd(data?.summary.avg_daily_revenue || 0)}
                      </text>
                    </g>
                  )}

                  {/* Area + Lines */}
                  {chartGeom.coords.length > 1 && (
                    <>
                      <path d={chartGeom.revArea} fill="url(#revGrad)" />
                      <path d={chartGeom.revLine} fill="none" stroke="#0B132B" strokeWidth="2.5" strokeLinejoin="round" />
                      <path d={chartGeom.profLine} fill="none" stroke="#5BC0BE" strokeWidth="2.5" strokeLinejoin="round" />
                    </>
                  )}

                  {/* Data points + hover targets (smart X-axis tick thinning to avoid overlap) */}
                  {(() => {
                    const totalPts = chartGeom.coords.length;
                    const xStep = Math.max(1, Math.ceil(totalPts / 7));
                    const hitW = totalPts > 1 ? Math.max(10, chartGeom.plotW / totalPts) : 40;
                    return chartGeom.coords.map((c, idx) => {
                      const isFirst = idx === 0;
                      const isLast = idx === totalPts - 1;
                      const showTick =
                        isFirst ||
                        isLast ||
                        (idx % xStep === 0 && totalPts - 1 - idx >= Math.ceil(xStep * 0.6));
                      return (
                        <g
                          key={c.date}
                          onMouseEnter={() => setHoverIdx(idx)}
                          onMouseLeave={() => setHoverIdx(null)}
                          className="cursor-pointer"
                        >
                          <rect
                            x={c.x - hitW / 2}
                            y={chartGeom.padT}
                            width={hitW}
                            height={chartGeom.plotH + 24}
                            fill="transparent"
                          />
                          {hoverIdx === idx && (
                            <line
                              x1={c.x}
                              y1={chartGeom.padT}
                              x2={c.x}
                              y2={chartGeom.padT + chartGeom.plotH}
                              stroke="#94A3B8"
                              strokeDasharray="2 2"
                            />
                          )}
                          <circle
                            cx={c.x}
                            cy={c.yRev}
                            r={hoverIdx === idx ? 5.5 : totalPts > 20 ? 3 : 4}
                            fill="#0B132B"
                            stroke="#fff"
                            strokeWidth="1.5"
                          />
                          <circle
                            cx={c.x}
                            cy={c.yProf}
                            r={hoverIdx === idx ? 5.5 : totalPts > 20 ? 3 : 4}
                            fill="#5BC0BE"
                            stroke="#fff"
                            strokeWidth="1.5"
                          />
                          {(showTick || hoverIdx === idx) && (
                            <text
                              x={c.x}
                              y={chartGeom.H - 10}
                              textAnchor={isFirst ? 'start' : isLast ? 'end' : 'middle'}
                              fontSize="10"
                              fontWeight={hoverIdx === idx ? 'bold' : 'normal'}
                              fill={hoverIdx === idx ? '#0B132B' : '#475569'}
                            >
                              {c.date.slice(5)}
                            </text>
                          )}
                        </g>
                      );
                    });
                  })()}
                </svg>

                {/* Unified Hover Info Bar */}
                <div className="mt-2 px-3 py-2 rounded-lg bg-brand-light border border-brand-slate/15 text-xs flex flex-wrap items-center justify-between gap-2">
                  {hoverIdx !== null && chartGeom.coords[hoverIdx] ? (
                    <>
                      <span className="font-bold text-brand-dark">
                        Ngày {chartGeom.coords[hoverIdx].date} ({chartGeom.coords[hoverIdx].orders} đơn)
                      </span>
                      <div className="flex flex-wrap gap-4">
                        <span>
                          Doanh thu: <strong className="text-brand-dark">{formatCurrency(chartGeom.coords[hoverIdx].revenue)}</strong>
                        </span>
                        <span>
                          Lợi nhuận: <strong className="text-emerald-700">{formatCurrency(chartGeom.coords[hoverIdx].profit)}</strong>
                        </span>
                      </div>
                    </>
                  ) : (
                    <span className="text-[11px] text-brand-slate">
                      Di chuột vào từng điểm trên biểu đồ để xem chi tiết Doanh thu &amp; Lợi nhuận theo ngày.
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Donut Chart: Category Share */}
          <div className="bg-white border border-brand-slate/15 rounded-2xl p-5 shadow-sm flex flex-col justify-between">
            <div>
              <h2 className="text-sm font-bold text-brand-dark flex items-center gap-1.5">
                <PieChart className="w-4 h-4 text-brand-accent" />
                <span>Cơ Cấu Doanh Thu Theo Danh Mục</span>
              </h2>
              <p className="text-[11px] text-brand-slate mt-0.5">Donut Chart (≤ 6 nhóm chính, tổng = 100%)</p>
            </div>

            {donutSegments.length === 0 ? (
              <div className="h-52 flex items-center justify-center text-xs text-brand-slate">
                Chưa có dữ liệu danh mục.
              </div>
            ) : (
              <div className="my-4 flex flex-col items-center gap-4">
                <svg viewBox="0 0 180 180" className="w-44 h-44">
                  <g transform="rotate(-90 90 90)">
                    {donutSegments.map((seg, i) => (
                      <circle
                        key={seg.category_name}
                        cx="90"
                        cy="90"
                        r="64"
                        fill="transparent"
                        stroke={seg.color}
                        strokeWidth={hoverCatIdx === i ? 24 : 20}
                        strokeDasharray={seg.dashArray}
                        strokeDashoffset={seg.dashOffset}
                        className="transition-all duration-150 cursor-pointer"
                        onMouseEnter={() => setHoverCatIdx(i)}
                        onMouseLeave={() => setHoverCatIdx(null)}
                      />
                    ))}
                  </g>
                  <text x="90" y="86" textAnchor="middle" fontSize="11" fill="#64748B" fontWeight="600">
                    {hoverCatIdx !== null && donutSegments[hoverCatIdx]
                      ? `${donutSegments[hoverCatIdx].share_pct}%`
                      : 'Tổng DT'}
                  </text>
                  <text x="90" y="104" textAnchor="middle" fontSize="13" fill="#0B132B" fontWeight="800">
                    {hoverCatIdx !== null && donutSegments[hoverCatIdx]
                      ? formatShortVnd(donutSegments[hoverCatIdx].revenue)
                      : formatShortVnd(data?.summary.total_revenue || 0)}
                  </text>
                </svg>

                <div className="w-full space-y-2 text-xs">
                  {donutSegments.map((seg, i) => (
                    <div
                      key={seg.category_name}
                      onMouseEnter={() => setHoverCatIdx(i)}
                      onMouseLeave={() => setHoverCatIdx(null)}
                      className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                        hoverCatIdx === i ? 'bg-brand-light' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: seg.color }} />
                        <span className="truncate font-medium text-brand-dark">{seg.category_name}</span>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-bold text-brand-dark">{seg.share_pct}%</span>
                        <span className="text-[10px] text-brand-slate ml-1.5">({formatShortVnd(seg.revenue)})</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Row 3: Branch Comparison + Top Products (Horizontal Bar Charts with Storytelling Highlight) */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Store Comparison */}
          <div className="bg-white border border-brand-slate/15 rounded-2xl p-5 shadow-sm space-y-4">
            <div>
              <h2 className="text-sm font-bold text-brand-dark flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-brand-accent" />
                <span>So Sánh Doanh Thu &amp; Lợi Nhuận Theo Chi Nhánh</span>
              </h2>
              <p className="text-[11px] text-brand-slate mt-0.5">
                Nổi bật chi nhánh dẫn đầu bằng màu thương hiệu, các chi nhánh khác dùng màu nền ngữ cảnh
              </p>
            </div>

            <div className="space-y-3.5">
              {(data?.by_store || []).map((st, idx) => {
                const revPct = Math.max(4, Math.round((st.revenue / maxStoreRev) * 100));
                const profPct = Math.max(2, Math.round((st.profit / maxStoreRev) * 100));
                const isLeader = idx === 0 && st.revenue > 0;
                return (
                  <div key={st.store_id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-brand-light border border-brand-slate/20 text-brand-navy font-bold">
                          {st.store_code}
                        </span>
                        <span className="font-bold text-brand-dark truncate">{st.store_name}</span>
                        {isLeader && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-brand-accent/20 text-brand-dark font-bold shrink-0">
                            Dẫn đầu
                          </span>
                        )}
                      </div>
                      <div className="text-right whitespace-nowrap">
                        <strong className="text-brand-dark">{formatCurrency(st.revenue)}</strong>
                        <span className="text-[11px] text-emerald-700 font-semibold ml-2">
                          LN: {formatShortVnd(st.profit)} ({st.margin_pct}%)
                        </span>
                      </div>
                    </div>
                    <div className="w-full h-3 bg-brand-light rounded-full overflow-hidden relative">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isLeader ? 'bg-brand-dark' : 'bg-slate-300'
                        }`}
                        style={{ width: `${st.revenue > 0 ? revPct : 0}%` }}
                      />
                      {st.profit > 0 && (
                        <div
                          className="h-1.5 bg-brand-accent rounded-full absolute bottom-0 left-0"
                          style={{ width: `${profPct}%` }}
                        />
                      )}
                    </div>
                    <div className="text-[10px] text-brand-slate">
                      {st.orders} đơn hiệu lực
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Top Products Horizontal Bar Chart */}
          <div className="bg-white border border-brand-slate/15 rounded-2xl p-5 shadow-sm space-y-4">
            <div>
              <h2 className="text-sm font-bold text-brand-dark">
                Top Sản Phẩm Đóng Góp Doanh Thu &amp; Lợi Nhuận Cao Nhất
              </h2>
              <p className="text-[11px] text-brand-slate mt-0.5">
                Horizontal Bar Chart (ưu tiên cột ngang khi tên sản phẩm dài)
              </p>
            </div>

            {(data?.top_products || []).length === 0 ? (
              <div className="h-44 flex items-center justify-center text-xs text-brand-slate">
                Chưa có sản phẩm nào phát sinh doanh thu trong kỳ này.
              </div>
            ) : (
              <div className="space-y-3.5">
                {(data?.top_products || []).map((p, idx) => {
                  const pct = Math.max(6, Math.round((p.revenue / maxProdRev) * 100));
                  const isTop = idx === 0;
                  return (
                    <div key={p.sku + idx} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-brand-dark truncate" title={p.title}>
                          {idx + 1}. {p.title}
                        </span>
                        <span className="whitespace-nowrap font-bold text-brand-dark">
                          {formatShortVnd(p.revenue)}
                          <span className="text-[10px] text-emerald-700 font-semibold ml-1.5">
                            (+{formatShortVnd(p.profit)})
                          </span>
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-brand-light rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${isTop ? 'bg-brand-accent' : 'bg-slate-300'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="text-[10px] text-brand-slate">
                        SKU: <span className="font-mono">{p.sku}</span> · Đã bán: <strong>{p.units}</strong> sản phẩm
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Row 4: Top Rated Products & Customer Satisfaction Charts */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-brand-slate/15 rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-brand-dark">
                  Biểu Đồ Đánh Giá Top Sản Phẩm Được Yêu Thích Nhất
                </h2>
                <p className="text-[11px] text-brand-slate mt-0.5">
                  Xếp hạng theo số lượt đánh giá &amp; điểm trung bình (1–5 sao) từ khách hàng đã mua
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
                ★ {(data?.review_summary?.avg_rating || 0).toFixed(1)}/5 ({data?.review_summary?.total_reviews || 0} lượt)
              </span>
            </div>

            {!data?.top_rated_products || data.top_rated_products.length === 0 ? (
              <div className="h-44 flex items-center justify-center text-xs text-brand-slate bg-brand-light/50 rounded-xl">
                Chưa có đánh giá sản phẩm nào. Khách hàng có thể gửi đánh giá tại trang Hồ sơ (/profile).
              </div>
            ) : (
              <div className="space-y-3.5">
                {data.top_rated_products.map((rp, idx) => {
                  const pct = Math.max(10, Math.round((rp.rating / 5) * 100));
                  const isTop = idx === 0;
                  return (
                    <div key={rp.product_id} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-brand-dark truncate" title={rp.title}>
                          {idx + 1}. {rp.title}
                        </span>
                        <span className="whitespace-nowrap font-bold text-amber-600">
                          ★ {rp.rating.toFixed(1)}/5
                          <span className="text-[10px] text-brand-slate font-medium ml-1.5">
                            ({rp.review_count} đánh giá)
                          </span>
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-brand-light rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${isTop ? 'bg-amber-400' : 'bg-brand-accent'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-white border border-brand-slate/15 rounded-2xl p-5 shadow-sm space-y-4">
            <div>
              <h2 className="text-sm font-bold text-brand-dark">Phân Bố Mức Độ Hài Lòng</h2>
              <p className="text-[11px] text-brand-slate mt-0.5">
                Tỷ lệ hài lòng (4★–5★):{' '}
                <strong className="text-emerald-700">{(data?.review_summary?.satisfaction_pct || 0).toFixed(1)}%</strong>
              </p>
            </div>
            <div className="space-y-2.5 text-xs">
              {['5', '4', '3', '2', '1'].map((star) => {
                const cnt = data?.review_summary?.distribution?.[star] || 0;
                const total = data?.review_summary?.total_reviews || 1;
                const pct = data?.review_summary?.total_reviews ? Math.round((cnt / total) * 100) : 0;
                return (
                  <div key={star} className="flex items-center gap-2.5">
                    <span className="w-8 font-bold text-amber-600 shrink-0">{star} ★</span>
                    <div className="flex-1 h-2.5 bg-brand-light rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${Number(star) >= 4 ? 'bg-brand-accent' : Number(star) === 3 ? 'bg-amber-400' : 'bg-rose-400'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="w-14 text-right text-[11px] text-brand-slate shrink-0">
                      {cnt} ({pct}%)
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Footer methodology note */}
        <p className="text-[11px] text-brand-slate text-center pt-2">
          Ghi chú tính toán: Doanh thu thuần tính theo tổng giá trị đơn sau chiết khấu (không tính đơn <strong>CANCELLED</strong>). Lợi nhuận gộp ước tính theo biên giá vốn ngành bán lẻ công nghệ (~78% giá niêm yết trước ưu đãi).
        </p>
      </main>
    </div>
  );
}
