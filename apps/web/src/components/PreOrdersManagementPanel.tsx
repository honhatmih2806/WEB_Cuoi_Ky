'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Link2,
  PackageCheck,
  RefreshCw,
  Send,
  Truck,
  XCircle,
} from 'lucide-react';
import { formatCurrency } from './ProductCard';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

export interface PreOrderRow {
  id: string;
  preorder_code: string;
  store_id: string;
  store_code: string | null;
  store_name: string | null;
  product_id: string;
  product_sku: string | null;
  product_title: string | null;
  product_price: number;
  quantity: number;
  customer_name: string;
  customer_email: string;
  customer_phone: string | null;
  note: string | null;
  status: string;
  estimated_days: number | null;
  expected_arrival_at: string | null;
  arrived_at: string | null;
  payment_link_sent_at?: string | null;
  payment_deadline_at?: string | null;
  is_payment_overdue?: boolean;
  days_remaining?: number;
  can_manager_cancel_overdue?: boolean;
  payment_link: string | null;
  converted_order_code: string | null;
  manager_note: string | null;
  admin_note: string | null;
  reject_reason: string | null;
  created_at: string | null;
  warehouse_stock?: number;
  suggested_eta_days?: number;
}

const PREORDER_STATUS_META: Record<string, { label: string; cls: string }> = {
  PENDING_MANAGER: {
    label: 'Chờ Manager duyệt',
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  FORWARDED_TO_ADMIN: {
    label: 'Đã chuyển Admin duyệt',
    cls: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  ADMIN_APPROVED_ETA: {
    label: 'Admin đã báo ngày · Chờ báo Khách',
    cls: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  CUSTOMER_NOTIFIED_ETA: {
    label: 'Đã báo Khách · Đang chờ hàng về',
    cls: 'bg-teal-50 text-teal-800 border-teal-200',
  },
  ARRIVED_AT_BRANCH: {
    label: 'Hàng đã về kho · Chờ gửi Link TT',
    cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  READY_TO_PAY: {
    label: 'Đã gửi Link Thanh Toán cho Khách',
    cls: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
  COMPLETED: {
    label: 'Khách đã thanh toán xong',
    cls: 'bg-brand-dark text-brand-accent border-brand-dark',
  },
  REJECTED: {
    label: 'Đã từ chối',
    cls: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  CANCELLED: {
    label: 'Khách đã hủy',
    cls: 'bg-gray-100 text-gray-600 border-gray-200',
  },
};

interface PreOrdersManagementPanelProps {
  token: string;
  mode: 'manager' | 'admin';
  storeId?: string;
  focusId?: string | null;
  refreshKey?: number;
  onNotify: (msg: string, isErr?: boolean) => void;
  onCountsChange?: (counts: { total: number; action_needed: number }) => void;
  onInventoryUpdated?: () => void;
}

export function PreOrdersManagementPanel({
  token,
  mode,
  storeId,
  focusId,
  refreshKey = 0,
  onNotify,
  onCountsChange,
  onInventoryUpdated,
}: PreOrdersManagementPanelProps) {
  const [rows, setRows] = useState<PreOrderRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [highlightedId, setHighlightedId] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [busyId, setBusyId] = useState<string>('');
  const [etaDraft, setEtaDraft] = useState<Record<string, number>>({});
  const [noteDraft, setNoteDraft] = useState<Record<string, string>>({});

  const onNotifyRef = useRef(onNotify);
  const onCountsChangeRef = useRef(onCountsChange);
  useEffect(() => {
    onNotifyRef.current = onNotify;
    onCountsChangeRef.current = onCountsChange;
  }, [onNotify, onCountsChange]);

  const loadData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const url = new URL(`${API_BASE}/preorders/${mode}`);
      if (statusFilter !== 'ALL') url.searchParams.set('status', statusFilter);
      if (mode === 'manager' && storeId) url.searchParams.set('store_id', storeId);
      const res = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || 'Không thể tải danh sách đặt trước');
      }
      const list: PreOrderRow[] = Array.isArray(json.data) ? json.data : [];
      setRows(list);
      const meta = json.meta || {};
      setCounts(meta);
      onCountsChangeRef.current?.({
        total: Number(meta.total || list.length),
        action_needed: Number(meta.action_needed || 0),
      });
      if (mode === 'admin') {
        const nextEta: Record<string, number> = {};
        list.forEach((r) => {
          nextEta[r.id] = r.estimated_days || r.suggested_eta_days || 3;
        });
        setEtaDraft((prev) => ({ ...nextEta, ...prev }));
      }
    } catch (err: any) {
      onNotifyRef.current(err.message || 'Lỗi tải danh sách đặt trước', true);
    } finally {
      setLoading(false);
    }
  }, [token, mode, storeId, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshKey]);

  useEffect(() => {
    if (!focusId) return;
    setStatusFilter('ALL');
    setHighlightedId(focusId);
    const scrollTimer = setTimeout(() => {
      const el = document.getElementById(`preorder-${focusId}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 250);
    const clearTimer = setTimeout(() => {
      setHighlightedId((curr) => (curr === focusId ? '' : curr));
    }, 4000);
    return () => {
      clearTimeout(scrollTimer);
      clearTimeout(clearTimer);
    };
  }, [focusId, rows.length]);

  const callAction = async (
    id: string,
    path: string,
    body: Record<string, any> | undefined,
    successMsg: string,
    triggersInvRefresh = false
  ) => {
    setBusyId(id);
    try {
      const url = new URL(`${API_BASE}/preorders/${mode}/${id}/${path}`);
      if (mode === 'manager' && storeId) url.searchParams.set('store_id', storeId);
      const res = await fetch(url.toString(), {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: body ? JSON.stringify(body) : JSON.stringify({}),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || 'Thao tác thất bại');
      }
      onNotify(successMsg);
      onInventoryUpdated?.();
      loadData();
    } catch (err: any) {
      onNotify(err.message || 'Không thể xử lý yêu cầu', true);
    } finally {
      setBusyId('');
    }
  };

  const handleReject = (row: PreOrderRow) => {
    const reason = window.prompt(`Nhập lý do từ chối đơn đặt trước ${row.preorder_code}:`, '');
    if (reason === null) return;
    callAction(
      row.id,
      'reject',
      { reason: reason.trim() || 'Sản phẩm hiện chưa thể nhập bổ sung' },
      `Đã từ chối đặt trước ${row.preorder_code} và thông báo tới khách hàng.`
    );
  };

  const filterPills =
    mode === 'manager'
      ? [
          { id: 'ALL', label: `Tất cả (${counts.total || 0})` },
          { id: 'PENDING_MANAGER', label: `Chờ Manager duyệt (${counts.pending_manager || 0})` },
          { id: 'ADMIN_APPROVED_ETA', label: `Chờ báo ngày dự kiến (${counts.need_notify_eta || 0})` },
          { id: 'ARRIVED_AT_BRANCH', label: `Hàng đã về · Gửi Link TT (${counts.need_send_paylink || 0})` },
          { id: 'READY_TO_PAY', label: 'Đang chờ khách TT' },
          { id: 'COMPLETED', label: 'Đã hoàn tất' },
        ]
      : [
          { id: 'ALL', label: `Tất cả (${counts.total || 0})` },
          { id: 'FORWARDED_TO_ADMIN', label: `Chờ Admin duyệt & báo ngày (${counts.pending_admin || 0})` },
          { id: 'CUSTOMER_NOTIFIED_ETA', label: `Chờ xác nhận hàng về (${counts.waiting_arrival || 0})` },
          { id: 'ARRIVED_AT_BRANCH', label: 'Đã về chi nhánh' },
          { id: 'READY_TO_PAY', label: 'Đã gửi Link TT' },
          { id: 'COMPLETED', label: 'Hoàn tất' },
        ];

  return (
    <div className="space-y-4">
      {/* Header & Filter Bar */}
      <div className="bg-white border border-brand-slate/15 rounded-2xl p-4 sm:p-5 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CalendarClock className="w-5 h-5 text-brand-accent" />
            <div>
              <h2 className="text-base font-extrabold text-brand-dark">
                {mode === 'manager'
                  ? 'Quản Lý Đơn Đặt Trước (Pre-Order) Tại Chi Nhánh'
                  : 'Duyệt Đặt Trước (Pre-Order) Từ Các Chi Nhánh'}
              </h2>
              <p className="text-xs text-brand-slate">
                {mode === 'manager'
                  ? 'Tiếp nhận đặt trước khi hết hàng → Chuyển Admin duyệt ngày dự kiến → Báo khách & Gửi Link Thanh Toán khi hàng về kho.'
                  : 'Còn Kho Tổng: gợi ý 3 ngày vận chuyển nội bộ · Hết Kho Tổng: gợi ý 10 ngày nhập từ nhà cung cấp. Bấm xác nhận khi hàng về chi nhánh.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="px-3 py-1.5 rounded-lg border border-brand-slate/25 text-xs font-semibold text-brand-dark hover:bg-brand-light inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Làm mới
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {filterPills.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setStatusFilter(p.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                statusFilter === p.id
                  ? 'bg-brand-dark text-brand-accent shadow-sm'
                  : 'bg-brand-light text-brand-slate hover:text-brand-dark'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Pre-Order Cards */}
      {loading && rows.length === 0 ? (
        <div className="bg-white border border-brand-slate/15 rounded-2xl p-10 text-center text-xs text-brand-slate">
          Đang tải danh sách đặt trước...
        </div>
      ) : rows.length === 0 ? (
        <div className="bg-white border border-brand-slate/15 rounded-2xl p-10 text-center text-xs text-brand-slate">
          Chưa có yêu cầu đặt trước nào khớp bộ lọc hiện tại.
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map((r) => {
            const meta = PREORDER_STATUS_META[r.status] || {
              label: r.status,
              cls: 'bg-gray-100 text-gray-700 border-gray-200',
            };
            const cStock = r.warehouse_stock ?? 0;
            const hasCentralStock = cStock >= r.quantity;
            const currentEta = etaDraft[r.id] ?? r.suggested_eta_days ?? (hasCentralStock ? 3 : 10);

            return (
              <div
                key={r.id}
                id={`preorder-${r.id}`}
                className={`rounded-2xl p-4 sm:p-5 shadow-sm space-y-3.5 transition-all duration-300 border ${
                  highlightedId === r.id
                    ? 'bg-teal-50/60 border-brand-accent ring-2 ring-brand-accent'
                    : 'bg-white border-brand-slate/15'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 pb-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-extrabold text-brand-dark px-2 py-0.5 rounded bg-brand-light border border-brand-slate/20">
                        {r.preorder_code}
                      </span>
                      <span className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${meta.cls}`}>
                        {meta.label}
                      </span>
                      {r.store_name && (
                        <span className="text-xs font-semibold text-brand-slate">
                          Chi nhánh: <strong className="text-brand-dark">{r.store_name} ({r.store_code})</strong>
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-extrabold text-brand-dark">
                      {r.product_title}{' '}
                      <span className="text-teal-700 font-bold">× {r.quantity}</span>
                    </h3>
                    <div className="text-xs text-brand-slate flex flex-wrap gap-x-4 gap-y-1">
                      <span>SKU: <code className="font-mono text-brand-dark">{r.product_sku}</code></span>
                      <span>Đơn giá: <strong className="text-brand-dark">{formatCurrency(r.product_price)}</strong></span>
                      <span>
                        Khách: <strong className="text-brand-dark">{r.customer_name}</strong> ({r.customer_email}
                        {r.customer_phone ? ` · ${r.customer_phone}` : ''})
                      </span>
                      <span>Tạo lúc: {r.created_at}</span>
                    </div>
                  </div>

                  {mode === 'admin' && (
                    <div
                      className={`px-3 py-2 rounded-xl border text-xs text-right shrink-0 ${
                        hasCentralStock
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-rose-50 border-rose-200 text-rose-800'
                      }`}
                    >
                      <div className="font-bold">
                        Kho Tổng còn: <strong>{cStock}</strong> máy
                      </div>
                      <div className="text-[11px]">
                        {hasCentralStock
                          ? 'Đủ hàng xuất ngay · Gợi ý 3 ngày'
                          : 'Hết/Thiếu Kho Tổng · Gợi ý 10 ngày nhập hãng'}
                      </div>
                    </div>
                  )}
                </div>

                {/* Notes & ETA info */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
                  {r.note && (
                    <div className="p-2.5 rounded-lg bg-brand-light/70 text-brand-slate">
                      <strong className="text-brand-dark">Ghi chú khách:</strong> {r.note}
                    </div>
                  )}
                  {r.estimated_days && (
                    <div className="p-2.5 rounded-lg bg-sky-50 border border-sky-200/70 text-sky-900">
                      <strong>Dự kiến hàng về:</strong> {r.estimated_days} ngày ({r.expected_arrival_at})
                      {r.admin_note && <div className="text-[11px] opacity-80 mt-0.5">{r.admin_note}</div>}
                    </div>
                  )}
                  {r.arrived_at && (
                    <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900">
                      <strong>Đã về kho chi nhánh:</strong> {r.arrived_at}
                    </div>
                  )}
                  {r.converted_order_code && (
                    <div className="p-2.5 rounded-lg bg-brand-dark text-brand-accent font-semibold">
                      Đã thanh toán thành đơn: <span className="font-mono">{r.converted_order_code}</span>
                    </div>
                  )}
                  {r.reject_reason && (
                    <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800">
                      <strong>Lý do từ chối:</strong> {r.reject_reason}
                    </div>
                  )}
                </div>

                {/* ACTION CONTROLS BY ROLE & STEP */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  {/* MANAGER ACTIONS */}
                  {mode === 'manager' && (
                    <div className="flex flex-wrap items-center gap-2 w-full justify-between">
                      {r.status === 'PENDING_MANAGER' && (
                        <>
                          <input
                            type="text"
                            placeholder="Ghi chú gửi Admin (tùy chọn)..."
                            value={noteDraft[r.id] || ''}
                            onChange={(e) => setNoteDraft((p) => ({ ...p, [r.id]: e.target.value }))}
                            className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-brand-slate/25 text-xs"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busyId === r.id}
                              onClick={() =>
                                callAction(
                                  r.id,
                                  'forward',
                                  { note: noteDraft[r.id] || '' },
                                  `Đã duyệt & chuyển yêu cầu đặt trước ${r.preorder_code} lên Admin!`
                                )
                              }
                              className="px-3.5 py-2 rounded-lg bg-brand-dark hover:bg-brand-navy text-brand-accent text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                            >
                              <Send className="w-3.5 h-3.5" />
                              Duyệt &amp; Chuyển lên Admin
                            </button>
                            <button
                              type="button"
                              disabled={busyId === r.id}
                              onClick={() => handleReject(r)}
                              className="px-3 py-2 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Từ chối
                            </button>
                          </div>
                        </>
                      )}

                      {r.status === 'ADMIN_APPROVED_ETA' && (
                        <>
                          <span className="text-xs text-sky-800 font-semibold">
                            Admin đã duyệt dự kiến <strong>{r.estimated_days} ngày</strong> ({r.expected_arrival_at}). Bấm để gửi thông báo &amp; Email cho khách:
                          </span>
                          <button
                            type="button"
                            disabled={busyId === r.id}
                            onClick={() =>
                              callAction(
                                r.id,
                                'notify-eta',
                                {},
                                `Đã gửi thông báo & Email báo ngày dự kiến (${r.estimated_days} ngày) cho khách ${r.customer_name}!`
                              )
                            }
                            className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <Send className="w-3.5 h-3.5" />
                            Gửi Thông Báo Ngày Dự Kiến Cho Khách
                          </button>
                        </>
                      )}

                      {r.status === 'ARRIVED_AT_BRANCH' && (
                        <>
                          <span className="text-xs text-emerald-800 font-semibold">
                            Admin xác nhận đã nhập +{r.quantity} máy vào kho chi nhánh. Bấm gửi Link Thanh Toán cho khách ngay:
                          </span>
                          <button
                            type="button"
                            disabled={busyId === r.id}
                            onClick={() =>
                              callAction(
                                r.id,
                                'send-payment-link',
                                {},
                                `Đã gửi thông báo hàng về + Link Thanh Toán qua Web & Email cho khách ${r.customer_name}!`
                              )
                            }
                            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            Gửi Thông Báo + Link Thanh Toán Cho Khách
                          </button>
                        </>
                      )}

                      {r.status === 'READY_TO_PAY' && (
                        <div className="flex flex-wrap items-center justify-between gap-2.5 w-full">
                          <div className="space-y-1 text-xs">
                            {r.payment_link && (
                              <div className="flex flex-wrap items-center gap-1.5 text-emerald-800">
                                <CheckCircle2 className="w-4 h-4 shrink-0" />
                                <span>Đã gửi Link Thanh Toán cho khách:</span>
                                <code className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 font-mono text-[11px]">
                                  {r.payment_link}
                                </code>
                              </div>
                            )}
                            {r.payment_deadline_at && (
                              <div
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                                  r.is_payment_overdue
                                    ? 'bg-rose-50 border-rose-300 text-rose-700'
                                    : 'bg-amber-50 border-amber-200 text-amber-900'
                                }`}
                              >
                                <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                                {r.is_payment_overdue
                                  ? `ĐÃ QUÁ HẠN 7 NGÀY (${r.payment_deadline_at}) — Manager đã có quyền hủy suất`
                                  : `Hạn thanh toán 7 ngày: ${r.payment_deadline_at} (còn ${r.days_remaining ?? 0} ngày)`}
                              </div>
                            )}
                          </div>

                          {r.can_manager_cancel_overdue ? (
                            <button
                              type="button"
                              disabled={busyId === r.id}
                              onClick={() => {
                                if (
                                  !window.confirm(
                                    `Xác nhận hủy đơn đặt trước ${r.preorder_code} do khách quá hạn thanh toán 7 ngày?\nSuất hàng (+${r.quantity} máy) sẽ mở bán tự do trở lại và gửi thông báo tới khách hàng.`
                                  )
                                ) {
                                  return;
                                }
                                callAction(
                                  r.id,
                                  'cancel-overdue',
                                  {},
                                  `Đã hủy đơn đặt trước quá hạn 7 ngày ${r.preorder_code}, mở bán lại +${r.quantity} máy và thông báo tới khách hàng!`
                                );
                              }}
                              className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm transition disabled:opacity-50"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Hủy Đơn Quá Hạn 7 Ngày &amp; Mở Bán Lại
                            </button>
                          ) : (
                            <span
                              title="Theo quy định, Manager chỉ được hủy đơn đặt trước sau khi khách không thanh toán quá 7 ngày"
                              className="px-3 py-1.5 rounded-lg bg-brand-light border border-brand-slate/20 text-[11px] font-semibold text-brand-slate cursor-not-allowed"
                            >
                              🔒 Chờ khách thanh toán (chỉ được hủy sau 7 ngày)
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* ADMIN ACTIONS */}
                  {mode === 'admin' && (
                    <div className="flex flex-wrap items-center gap-2 w-full justify-between">
                      {(r.status === 'FORWARDED_TO_ADMIN' || r.status === 'PENDING_MANAGER') && (
                        <>
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="text-xs font-bold text-brand-dark">Số ngày dự kiến về:</label>
                            <input
                              type="number"
                              min={1}
                              max={90}
                              value={currentEta}
                              onChange={(e) =>
                                setEtaDraft((p) => ({ ...p, [r.id]: Math.max(1, Number(e.target.value) || 1) }))
                              }
                              className="w-16 px-2 py-1.5 rounded-lg border border-brand-slate/30 text-center font-bold text-xs text-brand-dark"
                            />
                            <span className="text-xs text-brand-slate">ngày</span>
                            <input
                              type="text"
                              placeholder="Ghi chú cho Manager (tùy chọn)..."
                              value={noteDraft[r.id] || ''}
                              onChange={(e) => setNoteDraft((p) => ({ ...p, [r.id]: e.target.value }))}
                              className="w-56 px-3 py-1.5 rounded-lg border border-brand-slate/25 text-xs"
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busyId === r.id}
                              onClick={() =>
                                callAction(
                                  r.id,
                                  'approve-eta',
                                  { estimated_days: currentEta, admin_note: noteDraft[r.id] || '' },
                                  `Đã duyệt đặt trước ${r.preorder_code} (dự kiến ${currentEta} ngày) & báo về Manager ${r.store_code}!`
                                )
                              }
                              className="px-4 py-2 rounded-lg bg-brand-accent hover:bg-brand-accentHover text-brand-dark text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-50"
                            >
                              <Truck className="w-3.5 h-3.5" />
                              Duyệt &amp; Báo Dự Kiến ({currentEta} ngày)
                            </button>
                            <button
                              type="button"
                              disabled={busyId === r.id}
                              onClick={() => handleReject(r)}
                              className="px-3 py-2 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Từ chối
                            </button>
                          </div>
                        </>
                      )}

                      {(r.status === 'ADMIN_APPROVED_ETA' || r.status === 'CUSTOMER_NOTIFIED_ETA') && (
                        <>
                          <span className="text-xs text-teal-800 font-semibold">
                            Hàng đang chuẩn bị / vận chuyển về chi nhánh (dự kiến {r.estimated_days} ngày). Khi hàng đã về kho cơ sở, bấm xác nhận:
                          </span>
                          <button
                            type="button"
                            disabled={busyId === r.id}
                            onClick={() =>
                              callAction(
                                r.id,
                                'mark-arrived',
                                {},
                                `Đã xác nhận +${r.quantity} máy cho ${r.preorder_code} về kho ${r.store_name} & gửi thông báo cho Manager!`,
                                true
                              )
                            }
                            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <PackageCheck className="w-3.5 h-3.5" />
                            Xác Nhận Hàng Đã Về Chi Nhánh (+{r.quantity})
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
