'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  History,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { formatCurrency } from './ProductCard';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

interface InventoryLogRow {
  id: string;
  action_type: string;
  actor_name: string | null;
  actor_email: string | null;
  product_id: string | null;
  product_sku: string | null;
  product_title: string | null;
  store_id: string | null;
  store_code: string | null;
  store_name: string | null;
  quantity_delta: number;
  prev_central_stock: number | null;
  new_central_stock: number | null;
  prev_price: number | null;
  new_price: number | null;
  note: string | null;
  created_at: string | null;
}

interface InventoryLogSummary {
  total: number;
  stock_in_count: number;
  restock_approve_count: number;
  allocate_count: number;
}

interface InventoryLogsPanelProps {
  token: string;
  refreshKey?: number;
  imports: any[];
  selectedBatchId: string;
  importItems: any[];
  onSelectBatch: (batchId: string) => void;
  onTriggerAutoImport: () => void;
  onTotalChange?: (total: number) => void;
}

const ACTION_META: Record<
  string,
  { label: string; badgeClass: string; kind: 'in' | 'out' | 'neutral' }
> = {
  CREATE_PRODUCT: {
    label: 'Nhập SP mới',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    kind: 'in',
  },
  STOCK_IN: {
    label: 'Nhập thêm tồn',
    badgeClass: 'bg-teal-50 text-teal-700 border-teal-200',
    kind: 'in',
  },
  STOCK_ADJUST: {
    label: 'Chỉnh tồn / giá',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    kind: 'neutral',
  },
  RESTOCK_APPROVE: {
    label: 'Duyệt xuất CN',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    kind: 'out',
  },
  RESTOCK_REJECT: {
    label: 'Từ chối phiếu',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    kind: 'neutral',
  },
  STORE_ALLOCATE: {
    label: 'Phân bổ cơ sở',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    kind: 'out',
  },
  STORE_UNASSIGN: {
    label: 'Thu hồi / Bỏ gán',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
    kind: 'in',
  },
  DELETE_PRODUCT: {
    label: 'Xóa sản phẩm',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
    kind: 'out',
  },
  AUTO_IMPORT: {
    label: 'Import tự động',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    kind: 'in',
  },
  RESTOCK_REQUEST: {
    label: 'CN yêu cầu nhập',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    kind: 'neutral',
  },
  RESTOCK_ETA: {
    label: 'Duyệt ETA nhập CN',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    kind: 'neutral',
  },
  PREORDER_REQUEST: {
    label: 'CN chuyển đặt trước',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    kind: 'neutral',
  },
  PREORDER_ETA: {
    label: 'Duyệt ETA đặt trước',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    kind: 'neutral',
  },
  PREORDER_ARRIVED: {
    label: 'Giao hàng đặt trước CN',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    kind: 'out',
  },
  BRANCH_STATUS_CHANGE: {
    label: 'CN đổi trạng thái',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    kind: 'neutral',
  },
};

const FILTER_OPTIONS = [
  { id: 'ALL', label: 'Tất cả' },
  { id: 'CREATE_PRODUCT', label: 'Nhập SP mới' },
  { id: 'STOCK_IN', label: 'Nhập thêm tồn' },
  { id: 'STOCK_ADJUST', label: 'Chỉnh tồn/giá' },
  { id: 'RESTOCK_REQUEST', label: 'CN yêu cầu nhập' },
  { id: 'RESTOCK_ETA', label: 'Duyệt ETA nhập' },
  { id: 'RESTOCK_APPROVE', label: 'Duyệt xuất CN' },
  { id: 'PREORDER_REQUEST', label: 'CN chuyển đặt trước' },
  { id: 'PREORDER_ETA', label: 'Duyệt ETA đặt trước' },
  { id: 'PREORDER_ARRIVED', label: 'Giao đặt trước CN' },
  { id: 'RESTOCK_REJECT', label: 'Từ chối phiếu' },
  { id: 'STORE_ALLOCATE', label: 'Phân bổ cơ sở' },
  { id: 'STORE_UNASSIGN', label: 'Thu hồi / Bỏ gán' },
  { id: 'DELETE_PRODUCT', label: 'Xóa SP' },
  { id: 'AUTO_IMPORT', label: 'Import tự động' },
];

export function InventoryLogsPanel({
  token,
  refreshKey = 0,
  imports,
  selectedBatchId,
  importItems,
  onSelectBatch,
  onTriggerAutoImport,
  onTotalChange,
}: InventoryLogsPanelProps) {
  const [section, setSection] = useState<'live' | 'batches'>('live');
  const [logs, setLogs] = useState<InventoryLogRow[]>([]);
  const [summary, setSummary] = useState<InventoryLogSummary>({
    total: 0,
    stock_in_count: 0,
    restock_approve_count: 0,
    allocate_count: 0,
  });
  const [actionFilter, setActionFilter] = useState<string>('ALL');
  const [searchInput, setSearchInput] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [total, setTotal] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);
  const PAGE_SIZE = 25;

  const fetchLogs = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (actionFilter && actionFilter !== 'ALL') qs.set('action_type', actionFilter);
      if (searchTerm.trim()) qs.set('search', searchTerm.trim());
      qs.set('page', String(page));
      qs.set('page_size', String(PAGE_SIZE));

      const res = await fetch(`${API_BASE}/admin/inventory-logs?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (!res.ok) return;
      const json = await res.json();
      const rows = Array.isArray(json?.data) ? json.data : [];
      const meta = json?.meta || {};
      setLogs(rows);
      setTotal(Number(meta.total || 0));
      if (meta.summary) {
        setSummary(meta.summary);
        onTotalChange?.(Number(meta.summary.total || 0));
      }
    } catch {
      // ignore transient network errors
    } finally {
      setLoading(false);
    }
  }, [token, actionFilter, searchTerm, page, onTotalChange]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs, refreshKey]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setSearchTerm(searchInput);
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-5">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-brand-slate/15 border-t-2 border-t-brand-accent rounded-xl p-4 shadow-sm">
          <span className="text-[10px] font-bold text-brand-slate uppercase tracking-wider">
            Tổng Ghi Nhận Log
          </span>
          <p className="text-2xl font-extrabold text-brand-dark mt-1.5">
            {summary.total.toLocaleString('vi-VN')}
          </p>
          <p className="text-[11px] text-brand-slate mt-0.5">Toàn bộ biến động kho tổng &amp; cơ sở</p>
        </div>

        <div className="bg-white border border-brand-slate/15 border-t-2 border-t-emerald-500 rounded-xl p-4 shadow-sm">
          <span className="text-[10px] font-bold text-brand-slate uppercase tracking-wider">
            Nhập Kho / Tạo Mới
          </span>
          <p className="text-2xl font-extrabold text-emerald-700 mt-1.5">
            {summary.stock_in_count.toLocaleString('vi-VN')}
          </p>
          <p className="text-[11px] text-brand-slate mt-0.5">Nhập SP mới, tăng tồn, auto-import</p>
        </div>

        <div className="bg-white border border-brand-slate/15 border-t-2 border-t-indigo-500 rounded-xl p-4 shadow-sm">
          <span className="text-[10px] font-bold text-brand-slate uppercase tracking-wider">
            Duyệt Xuất Chi Nhánh
          </span>
          <p className="text-2xl font-extrabold text-indigo-700 mt-1.5">
            {summary.restock_approve_count.toLocaleString('vi-VN')}
          </p>
          <p className="text-[11px] text-brand-slate mt-0.5">Phiếu yêu cầu bổ sung đã duyệt</p>
        </div>

        <div className="bg-white border border-brand-slate/15 border-t-2 border-t-amber-500 rounded-xl p-4 shadow-sm">
          <span className="text-[10px] font-bold text-brand-slate uppercase tracking-wider">
            Phân Bổ / Thu Hồi
          </span>
          <p className="text-2xl font-extrabold text-amber-700 mt-1.5">
            {summary.allocate_count.toLocaleString('vi-VN')}
          </p>
          <p className="text-[11px] text-brand-slate mt-0.5">Điều phối &amp; bỏ gán giữa các cơ sở</p>
        </div>
      </div>

      {/* Section Switcher: Live Operation Log vs Auto-Import Batches */}
      <div className="bg-white border border-brand-slate/15 rounded-xl p-2 flex flex-wrap items-center justify-between gap-2 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSection('live')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-2 transition ${
              section === 'live'
                ? 'bg-brand-dark text-white shadow-sm'
                : 'text-brand-slate hover:text-brand-dark hover:bg-brand-light'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Nhật Ký Nhập / Xuất Kho</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                section === 'live'
                  ? 'bg-brand-accent/20 text-brand-accent'
                  : 'bg-brand-light text-brand-slate'
              }`}
            >
              {summary.total}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSection('batches')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-2 transition ${
              section === 'batches'
                ? 'bg-brand-dark text-white shadow-sm'
                : 'text-brand-slate hover:text-brand-dark hover:bg-brand-light'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Lịch Sử Lô Nhập Tự Động &amp; Giá Vốn</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                section === 'batches'
                  ? 'bg-brand-accent/20 text-brand-accent'
                  : 'bg-brand-light text-brand-slate'
              }`}
            >
              {imports.length}
            </span>
          </button>
        </div>

        <button
          type="button"
          onClick={fetchLogs}
          disabled={loading}
          className="px-3 py-1.5 rounded-lg border border-brand-slate/25 text-xs font-semibold text-brand-dark hover:bg-brand-light inline-flex items-center gap-1.5 disabled:opacity-50 transition"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Làm mới log</span>
        </button>
      </div>

      {/* SECTION 1: LIVE AUDIT LOG */}
      {section === 'live' && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="bg-white border border-brand-slate/15 rounded-xl p-4 space-y-3 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <form onSubmit={handleSearchSubmit} className="flex flex-1 min-w-[260px] gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-brand-slate absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Tìm theo mã SKU, tên sản phẩm, chi nhánh, người thao tác, ghi chú..."
                    className="w-full pl-8 pr-3 py-2 border border-brand-slate/25 rounded-lg text-xs focus:outline-none focus:border-brand-accent"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 bg-brand-dark hover:bg-brand-navy text-white text-xs font-semibold rounded-lg transition"
                >
                  Tìm Log
                </button>
                {(searchTerm || actionFilter !== 'ALL') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setSearchTerm('');
                      setActionFilter('ALL');
                      setPage(1);
                    }}
                    className="px-3 py-2 border border-brand-slate/25 text-brand-slate hover:text-brand-dark text-xs font-semibold rounded-lg transition"
                  >
                    Đặt lại
                  </button>
                )}
              </form>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setActionFilter(opt.id);
                    setPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                    actionFilter === opt.id
                      ? 'bg-brand-dark text-brand-accent shadow-sm'
                      : 'bg-brand-light text-brand-slate hover:text-brand-dark'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Live Log Table */}
          <div className="bg-white border border-brand-slate/15 rounded-xl overflow-hidden shadow-sm">
            <div className="p-4 border-b border-brand-slate/15 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-brand-dark">
                  Nhật Ký Hoạt Động Nhập / Xuất &amp; Điều Phối Kho
                </h3>
                <p className="text-xs text-brand-slate mt-0.5">
                  Tự động ghi nhận mọi thao tác tạo SP, nhập tồn, chỉnh giá, duyệt phiếu chi nhánh, phân bổ &amp; thu hồi kho.
                </p>
              </div>
              <span className="text-[11px] font-semibold text-brand-slate">
                Hiển thị {logs.length} / {total.toLocaleString('vi-VN')} dòng log
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-brand-light text-brand-slate font-semibold border-b border-brand-slate/15 uppercase text-[10px]">
                  <tr>
                    <th className="py-3 px-4 whitespace-nowrap">Thời Gian &amp; Người Thực Hiện</th>
                    <th className="py-3 px-4 whitespace-nowrap">Loại Thao Tác</th>
                    <th className="py-3 px-4 min-w-[200px]">Sản Phẩm</th>
                    <th className="py-3 px-4 whitespace-nowrap">Chi Nhánh / Kho</th>
                    <th className="py-3 px-4 text-center whitespace-nowrap">Biến Động Tồn</th>
                    <th className="py-3 px-4 min-w-[240px]">Chi Tiết / Ghi Chú</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-slate/10">
                  {loading && logs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 px-4 text-center text-brand-slate">
                        Đang tải nhật ký nhập / xuất kho...
                      </td>
                    </tr>
                  ) : logs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 px-4 text-center text-brand-slate">
                        Chưa có bản ghi log nào khớp bộ lọc. Mọi thao tác nhập/xuất/điều phối kho từ bây giờ sẽ được tự động ghi lại tại đây.
                      </td>
                    </tr>
                  ) : (
                    logs.map((row) => {
                      const meta = ACTION_META[row.action_type] || {
                        label: row.action_type,
                        badgeClass: 'bg-gray-100 text-gray-700 border-gray-200',
                        kind: 'neutral' as const,
                      };
                      const delta = Number(row.quantity_delta || 0);
                      const hasCentralDiff =
                        row.prev_central_stock !== null &&
                        row.new_central_stock !== null &&
                        row.prev_central_stock !== row.new_central_stock;
                      const hasPriceDiff =
                        row.prev_price !== null &&
                        row.new_price !== null &&
                        row.prev_price !== row.new_price;

                      return (
                        <tr key={row.id} className="hover:bg-brand-light/40 align-top">
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-mono text-[11px] font-semibold text-brand-dark">
                              {row.created_at || '—'}
                            </div>
                            <div className="text-[11px] text-brand-slate mt-0.5">
                              {row.actor_name || 'Hệ thống'}
                              {row.actor_email ? ` (${row.actor_email})` : ''}
                            </div>
                          </td>

                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold ${meta.badgeClass}`}
                            >
                              {meta.kind === 'in' && <ArrowDownCircle className="w-3 h-3" />}
                              {meta.kind === 'out' && <ArrowUpCircle className="w-3 h-3" />}
                              {meta.label}
                            </span>
                          </td>

                          <td className="py-3 px-4">
                            {row.product_sku || row.product_title ? (
                              <>
                                <div className="font-medium text-brand-dark max-w-xs line-clamp-2">
                                  {row.product_title || '—'}
                                </div>
                                {row.product_sku && (
                                  <div className="font-mono text-[10px] text-brand-slate mt-0.5">
                                    {row.product_sku}
                                  </div>
                                )}
                              </>
                            ) : (
                              <span className="text-brand-slate italic">Thao tác lô / nhiều SP</span>
                            )}
                          </td>

                          <td className="py-3 px-4 whitespace-nowrap">
                            {row.store_name ? (
                              <div>
                                <div className="font-semibold text-brand-dark">{row.store_name}</div>
                                {row.store_code && (
                                  <div className="font-mono text-[10px] text-brand-slate">{row.store_code}</div>
                                )}
                              </div>
                            ) : (
                              <span className="inline-block px-2 py-0.5 rounded bg-brand-light text-brand-slate font-semibold text-[10px]">
                                Kho Tổng
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-4 text-center whitespace-nowrap">
                            {delta !== 0 ? (
                              <span
                                className={`inline-block px-2 py-0.5 rounded font-mono font-bold text-[11px] ${
                                  delta > 0
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-amber-50 text-amber-800 border border-amber-200'
                                }`}
                              >
                                {delta > 0 ? `+${delta}` : delta}
                              </span>
                            ) : (
                              <span className="text-brand-slate">—</span>
                            )}
                            {hasCentralDiff && (
                              <div className="text-[10px] text-brand-slate font-mono mt-1">
                                Tổng: {row.prev_central_stock} →{' '}
                                <strong className="text-brand-dark">{row.new_central_stock}</strong>
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-4 text-brand-slate leading-relaxed">
                            <div>{row.note || '—'}</div>
                            {hasPriceDiff && (
                              <div className="text-[10px] text-sky-700 font-semibold mt-1">
                                Giá bán: {formatCurrency(row.prev_price || 0)} →{' '}
                                {formatCurrency(row.new_price || 0)}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {total > PAGE_SIZE && (
              <div className="p-3.5 border-t border-brand-slate/15 bg-brand-light/40 flex items-center justify-between text-xs text-brand-slate">
                <span>
                  Trang <strong className="text-brand-dark">{page}</strong> / {totalPages} · Tổng{' '}
                  <strong className="text-brand-dark">{total.toLocaleString('vi-VN')}</strong> bản ghi
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1 || loading}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 bg-white border border-brand-slate/25 rounded-lg font-semibold text-brand-dark hover:bg-brand-light disabled:opacity-40"
                  >
                    ← Trang trước
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages || loading}
                    onClick={() => setPage((p) => p + 1)}
                    className="px-3 py-1.5 bg-white border border-brand-slate/25 rounded-lg font-semibold text-brand-dark hover:bg-brand-light disabled:opacity-40"
                  >
                    Trang sau →
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 2: AUTO-IMPORT BATCHES & PRICE DIFF */}
      {section === 'batches' && (
        <div className="space-y-5">
          <div className="bg-white border border-brand-slate/15 rounded-xl p-5 flex flex-wrap items-center justify-between gap-3 shadow-sm">
            <div>
              <h3 className="text-sm font-bold text-brand-dark">
                Lịch Sử Đợt Nhập Sản Phẩm Tự Động (Auto-Sync Dataset)
              </h3>
              <p className="text-xs text-brand-slate mt-0.5">
                Theo dõi từng lô đồng bộ nguồn dữ liệu sản phẩm và cảnh báo biến động giá vốn vượt quá 10%.
              </p>
            </div>
            <button
              type="button"
              onClick={onTriggerAutoImport}
              className="px-4 py-2 bg-brand-accent hover:bg-brand-accentHover text-brand-dark text-xs font-bold rounded-lg transition"
            >
              Nhập Hàng Tự Động Ngay
            </button>
          </div>

          <div className="bg-white border border-brand-slate/15 rounded-xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-brand-light text-brand-slate font-semibold border-b border-brand-slate/15 uppercase text-[10px]">
                  <tr>
                    <th className="py-3 px-4 whitespace-nowrap">Mã Lô Nhập</th>
                    <th className="py-3 px-4 whitespace-nowrap">Nguồn Dữ Liệu</th>
                    <th className="py-3 px-4 whitespace-nowrap">Số Lượng SP</th>
                    <th className="py-3 px-4 whitespace-nowrap">Cảnh Báo Giá (&gt;10%)</th>
                    <th className="py-3 px-4 whitespace-nowrap">Trạng Thái</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Chi Tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-slate/10">
                  {imports.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 px-4 text-center text-brand-slate">
                        Chưa có lô nhập kho nào. Nhấn &quot;Nhập Hàng Tự Động Ngay&quot; để đồng bộ từ dataset.
                      </td>
                    </tr>
                  ) : (
                    imports.map((b) => (
                      <tr key={b.id} className="hover:bg-brand-light/50">
                        <td className="py-3 px-4 font-mono font-semibold text-brand-dark whitespace-nowrap">
                          {b.batch_code}
                        </td>
                        <td className="py-3 px-4 text-brand-slate whitespace-nowrap">{b.source_name}</td>
                        <td className="py-3 px-4 font-semibold text-brand-dark whitespace-nowrap">
                          {b.total_items}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded font-semibold ${
                              (b.alerts || 0) > 0
                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            }`}
                          >
                            {b.alerts || 0} biến động &gt; 10%
                          </span>
                        </td>
                        <td className="py-3 px-4 font-semibold text-brand-dark whitespace-nowrap">
                          {b.status}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onSelectBatch(b.id)}
                            className={`px-3 py-1.5 border rounded-lg font-semibold transition ${
                              selectedBatchId === b.id
                                ? 'bg-brand-dark text-brand-accent border-brand-dark'
                                : 'border-brand-slate/30 text-brand-dark hover:border-brand-accent hover:bg-brand-light'
                            }`}
                          >
                            Xem So Sánh Giá
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {selectedBatchId && (
            <div className="bg-white border border-brand-slate/15 rounded-xl p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className="text-sm font-bold text-brand-dark">
                  Chi Tiết So Sánh Giá Cũ / Mới ({importItems.length} sản phẩm)
                </h3>
                <span className="text-[11px] text-brand-slate">
                  Cảnh báo tự động khi biên độ tăng/giảm giá vượt quá <strong>10%</strong>
                </span>
              </div>
              <div className="overflow-x-auto max-h-96 border border-brand-slate/15 rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-brand-light text-brand-slate font-semibold border-b border-brand-slate/15 sticky top-0 uppercase text-[10px]">
                    <tr>
                      <th className="py-2.5 px-3 whitespace-nowrap">SKU</th>
                      <th className="py-2.5 px-3 min-w-[220px]">Sản Phẩm</th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">Giá Trước</th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">Giá Mới</th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">Chênh Lệch</th>
                      <th className="py-2.5 px-3 text-center whitespace-nowrap">Cảnh Báo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-slate/10">
                    {importItems.map((it, idx) => {
                      const hasPrev = it.previous_price !== null && it.previous_price !== undefined;
                      const diffVal = Number(it.price_diff || 0);
                      const pctVal =
                        it.price_diff_percent !== null && it.price_diff_percent !== undefined
                          ? Number(it.price_diff_percent)
                          : null;
                      const isHighDiff = Boolean(it.alert) || (pctVal !== null && Math.abs(pctVal) > 10);
                      return (
                        <tr
                          key={idx}
                          className={
                            isHighDiff ? 'bg-rose-50/40 hover:bg-rose-50/70' : 'hover:bg-brand-light/50'
                          }
                        >
                          <td className="py-2.5 px-3 font-mono font-semibold text-brand-slate whitespace-nowrap">
                            {it.sku}
                          </td>
                          <td
                            className="py-2.5 px-3 max-w-xs truncate font-medium text-brand-dark"
                            title={it.product_title}
                          >
                            {it.product_title}
                          </td>
                          <td className="py-2.5 px-3 text-right text-brand-slate whitespace-nowrap">
                            {hasPrev ? formatCurrency(it.previous_price) : 'Mới nhập'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold text-brand-dark whitespace-nowrap">
                            {formatCurrency(it.new_price)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-semibold whitespace-nowrap ${
                              !hasPrev
                                ? 'text-brand-slate'
                                : diffVal > 0
                                ? 'text-rose-600'
                                : diffVal < 0
                                ? 'text-emerald-700'
                                : 'text-brand-slate'
                            }`}
                          >
                            {!hasPrev
                              ? '—'
                              : `${diffVal > 0 ? '+' : ''}${formatCurrency(diffVal)} (${
                                  pctVal !== null
                                    ? `${diffVal > 0 ? '+' : ''}${pctVal.toFixed(1)}%`
                                    : '0.0%'
                                })`}
                          </td>
                          <td className="py-2.5 px-3 text-center whitespace-nowrap">
                            {isHighDiff ? (
                              <span className="inline-block px-2 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-200 font-bold text-[10px]">
                                Biến động &gt; 10%
                              </span>
                            ) : (
                              <span className="text-brand-slate text-[11px]">Ổn định</span>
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
        </div>
      )}
    </div>
  );
}
