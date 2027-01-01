'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  ClipboardList,
  RefreshCw,
  Search,
} from 'lucide-react';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

interface BranchLogRow {
  id: string;
  action_type: string;
  actor_name: string | null;
  actor_email: string | null;
  product_id: string | null;
  product_sku: string | null;
  product_title: string | null;
  store_code: string | null;
  store_name: string | null;
  quantity_delta: number;
  note: string | null;
  created_at: string | null;
}

interface BranchLogSummary {
  total: number;
  received_count: number;
  request_count: number;
  other_count: number;
}

interface BranchInventoryLogsPanelProps {
  token: string;
  storeId?: string;
  refreshKey?: number;
  onTotalChange?: (total: number) => void;
}

const BRANCH_ACTION_META: Record<
  string,
  { label: string; badgeClass: string; kind: 'in' | 'out' | 'req' | 'neutral' }
> = {
  RESTOCK_REQUEST: {
    label: 'Gửi yêu cầu nhập',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    kind: 'req',
  },
  RESTOCK_ETA: {
    label: 'Duyệt ETA nhập kho',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    kind: 'req',
  },
  RESTOCK_APPROVE: {
    label: 'Nhận hàng nhập kho',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    kind: 'in',
  },
  PREORDER_REQUEST: {
    label: 'Chuyển đặt trước',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    kind: 'req',
  },
  PREORDER_ETA: {
    label: 'Duyệt ETA đặt trước',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    kind: 'req',
  },
  PREORDER_ARRIVED: {
    label: 'Nhận hàng đặt trước',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    kind: 'in',
  },
  RESTOCK_REJECT: {
    label: 'Bị từ chối phiếu',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    kind: 'neutral',
  },
  STORE_ALLOCATE: {
    label: 'Admin cấp hàng',
    badgeClass: 'bg-teal-50 text-teal-700 border-teal-200',
    kind: 'in',
  },
  STORE_UNASSIGN: {
    label: 'Thu hồi về Kho Tổng',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
    kind: 'out',
  },
  BRANCH_STATUS_CHANGE: {
    label: 'Đổi trạng thái KD',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    kind: 'neutral',
  },
  STOCK_ADJUST: {
    label: 'Chỉnh tồn cơ sở',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    kind: 'neutral',
  },
};

const FILTER_OPTIONS = [
  { id: 'ALL', label: 'Tất cả' },
  { id: 'RESTOCK_REQUEST', label: 'Gửi yêu cầu nhập' },
  { id: 'RESTOCK_ETA', label: 'Duyệt ETA nhập' },
  { id: 'RESTOCK_APPROVE', label: 'Nhận hàng nhập' },
  { id: 'PREORDER_REQUEST', label: 'Chuyển đặt trước' },
  { id: 'PREORDER_ETA', label: 'Duyệt ETA đặt trước' },
  { id: 'PREORDER_ARRIVED', label: 'Nhận hàng đặt trước' },
  { id: 'RESTOCK_REJECT', label: 'Từ chối phiếu' },
  { id: 'STORE_ALLOCATE', label: 'Admin cấp hàng' },
  { id: 'STORE_UNASSIGN', label: 'Thu hồi về Kho Tổng' },
  { id: 'BRANCH_STATUS_CHANGE', label: 'Đổi trạng thái KD' },
];

export function BranchInventoryLogsPanel({
  token,
  storeId,
  refreshKey = 0,
  onTotalChange,
}: BranchInventoryLogsPanelProps) {
  const [logs, setLogs] = useState<BranchLogRow[]>([]);
  const [summary, setSummary] = useState<BranchLogSummary>({
    total: 0,
    received_count: 0,
    request_count: 0,
    other_count: 0,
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
      if (storeId) qs.set('store_id', storeId);
      if (actionFilter && actionFilter !== 'ALL') qs.set('action_type', actionFilter);
      if (searchTerm.trim()) qs.set('search', searchTerm.trim());
      qs.set('page', String(page));
      qs.set('page_size', String(PAGE_SIZE));

      const res = await fetch(`${API_BASE}/manager/inventory-logs?${qs.toString()}`, {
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
      // ignore transient network error
    } finally {
      setLoading(false);
    }
  }, [token, storeId, actionFilter, searchTerm, page, onTotalChange]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs, refreshKey]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-4">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-brand-slate/15 border-t-2 border-t-brand-accent rounded-xl p-4 shadow-sm">
          <span className="text-[10px] font-bold text-brand-slate uppercase tracking-wider">
            Tổng Ghi Nhận Log
          </span>
          <p className="text-2xl font-extrabold text-brand-dark mt-1.5">
            {summary.total.toLocaleString('vi-VN')}
          </p>
          <p className="text-[11px] text-brand-slate mt-0.5">Toàn bộ lịch sử kho của chi nhánh</p>
        </div>

        <div className="bg-white border border-brand-slate/15 border-t-2 border-t-emerald-500 rounded-xl p-4 shadow-sm">
          <span className="text-[10px] font-bold text-brand-slate uppercase tracking-wider">
            Đã Nhận Hàng Về Cơ Sở
          </span>
          <p className="text-2xl font-extrabold text-emerald-700 mt-1.5">
            {summary.received_count.toLocaleString('vi-VN')}
          </p>
          <p className="text-[11px] text-brand-slate mt-0.5">Admin duyệt nhập &amp; phân bổ cơ sở</p>
        </div>

        <div className="bg-white border border-brand-slate/15 border-t-2 border-t-sky-500 rounded-xl p-4 shadow-sm">
          <span className="text-[10px] font-bold text-brand-slate uppercase tracking-wider">
            Phiếu Yêu Cầu Đã Gửi
          </span>
          <p className="text-2xl font-extrabold text-sky-700 mt-1.5">
            {summary.request_count.toLocaleString('vi-VN')}
          </p>
          <p className="text-[11px] text-brand-slate mt-0.5">Lượt Manager gửi yêu cầu bổ sung</p>
        </div>

        <div className="bg-white border border-brand-slate/15 border-t-2 border-t-amber-500 rounded-xl p-4 shadow-sm">
          <span className="text-[10px] font-bold text-brand-slate uppercase tracking-wider">
            Điều Chỉnh / Khác
          </span>
          <p className="text-2xl font-extrabold text-amber-700 mt-1.5">
            {summary.other_count.toLocaleString('vi-VN')}
          </p>
          <p className="text-[11px] text-brand-slate mt-0.5">Đổi trạng thái KD, thu hồi, từ chối</p>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white border border-brand-slate/15 rounded-xl p-4 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              setSearchTerm(searchInput);
            }}
            className="flex flex-1 min-w-[240px] gap-2"
          >
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-brand-slate absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Tìm theo SKU, tên sản phẩm, người thực hiện, ghi chú..."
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

          <button
            type="button"
            onClick={fetchLogs}
            disabled={loading}
            className="px-3 py-2 rounded-lg border border-brand-slate/25 text-xs font-semibold text-brand-dark hover:bg-brand-light inline-flex items-center gap-1.5 disabled:opacity-50 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Làm mới log</span>
          </button>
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

      {/* Log Table */}
      <div className="bg-white border border-brand-slate/15 rounded-xl overflow-hidden shadow-sm">
        <div className="p-4 border-b border-brand-slate/15 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-brand-dark">
              Nhật Ký Nhập Hàng &amp; Biến Động Kho Cơ Sở
            </h3>
            <p className="text-xs text-brand-slate mt-0.5">
              Tự động ghi lại mọi lượt gửi yêu cầu nhập hàng, duyệt nhập từ Admin, phân bổ/thu hồi và thay đổi trạng thái tại chi nhánh.
            </p>
          </div>
          <span className="text-xs font-semibold text-brand-slate">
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
                <th className="py-3 px-4 text-center whitespace-nowrap">Số Lượng</th>
                <th className="py-3 px-4 min-w-[240px]">Chi Tiết / Ghi Chú</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-slate/10">
              {loading && logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 px-4 text-center text-brand-slate">
                    Đang tải nhật ký nhập hàng chi nhánh...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 px-4 text-center text-brand-slate">
                    Chưa có bản ghi log nào cho chi nhánh này. Khi bạn gửi yêu cầu nhập hàng, đổi trạng thái hoặc nhận hàng từ Admin, nhật ký sẽ tự động hiển thị tại đây.
                  </td>
                </tr>
              ) : (
                logs.map((row) => {
                  const meta = BRANCH_ACTION_META[row.action_type] || {
                    label: row.action_type,
                    badgeClass: 'bg-gray-100 text-gray-700 border-gray-200',
                    kind: 'neutral' as const,
                  };
                  const rawDelta = Number(row.quantity_delta || 0);
                  // From branch perspective: RESTOCK_APPROVE adds to branch (stored as negative central delta),
                  // STORE_ALLOCATE adds to branch, STORE_UNASSIGN removes from branch.
                  const branchDelta =
                    row.action_type === 'RESTOCK_APPROVE'
                      ? Math.abs(rawDelta)
                      : row.action_type === 'STORE_ALLOCATE'
                      ? Math.abs(rawDelta)
                      : row.action_type === 'STORE_UNASSIGN'
                      ? -Math.abs(rawDelta)
                      : rawDelta;

                  return (
                    <tr key={row.id} className="hover:bg-brand-light/40 align-top">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono text-[11px] font-semibold text-brand-dark">
                          {row.created_at || '—'}
                        </div>
                        <div className="text-[11px] text-brand-slate mt-0.5">
                          {row.actor_name || 'Hệ thống'}
                        </div>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold ${meta.badgeClass}`}
                        >
                          {meta.kind === 'in' && <ArrowDownCircle className="w-3 h-3" />}
                          {meta.kind === 'out' && <ArrowUpCircle className="w-3 h-3" />}
                          {meta.kind === 'req' && <ClipboardList className="w-3 h-3" />}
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
                          <span className="text-brand-slate italic">Thao tác nhiều sản phẩm</span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        {branchDelta !== 0 ? (
                          <span
                            className={`inline-block px-2 py-0.5 rounded font-mono font-bold text-[11px] ${
                              row.action_type === 'RESTOCK_REQUEST'
                                ? 'bg-sky-50 text-sky-700 border border-sky-200'
                                : branchDelta > 0
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                            }`}
                          >
                            {row.action_type === 'RESTOCK_REQUEST'
                              ? `YC +${Math.abs(branchDelta)}`
                              : branchDelta > 0
                              ? `+${branchDelta}`
                              : branchDelta}
                          </span>
                        ) : (
                          <span className="text-brand-slate">—</span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-brand-slate leading-relaxed">
                        {row.note || '—'}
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
  );
}
