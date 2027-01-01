'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Bike,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Eye,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  ShieldCheck,
  Store as StoreIcon,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import { API_ORIGIN } from '../services/api';
import { usePortalUrls } from '../services/portalUrls';
import { UserAvatar } from './UserAvatar';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

export interface ShipperApplicationDTO {
  id: string;
  user_id: string;
  store_id: string | null;
  store_code: string | null;
  store_name: string | null;
  store_address: string | null;
  full_name: string;
  email: string;
  phone: string;
  date_of_birth: string | null;
  permanent_address: string;
  national_id: string;
  vehicle_type: 'MOTORBIKE' | 'TRUCK' | string;
  vehicle_plate: string;
  work_shift: 'FULL_TIME' | 'PART_TIME' | string;
  experience_note: string | null;
  portrait_url: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | string;
  review_note: string | null;
  reviewed_by_name: string | null;
  reviewed_by_role: string | null;
  reviewed_at: string | null;
  user_is_active: boolean;
  created_at: string | null;
}

interface ShipperApplicationsPanelProps {
  token: string;
  mode: 'admin' | 'manager';
  storeId?: string;
  storeLabel?: string;
  stores?: Array<{ id: string; code: string; name: string }>;
  onNotify: (msg: string, isErr?: boolean) => void;
  onDecisionDone?: () => void;
  onCountsChange?: (counts: { total: number; pending: number }) => void;
}

export const ShipperApplicationsPanel: React.FC<ShipperApplicationsPanelProps> = ({
  token,
  mode,
  storeId,
  storeLabel,
  stores = [],
  onNotify,
  onDecisionDone,
  onCountsChange,
}) => {
  const portalUrls = usePortalUrls();
  const [items, setItems] = useState<ShipperApplicationDTO[]>([]);
  const [summary, setSummary] = useState({ total: 0, pending: 0, approved: 0, rejected: 0 });
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('ALL');
  const [storeFilter, setStoreFilter] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [busyId, setBusyId] = useState<string>('');
  const [selectedApp, setSelectedApp] = useState<ShipperApplicationDTO | null>(null);
  const [rejectTarget, setRejectTarget] = useState<ShipperApplicationDTO | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('');

  const onNotifyRef = React.useRef(onNotify);
  const onCountsChangeRef = React.useRef(onCountsChange);
  useEffect(() => {
    onNotifyRef.current = onNotify;
    onCountsChangeRef.current = onCountsChange;
  }, [onNotify, onCountsChange]);

  const loadApplications = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const url = new URL(`${API_BASE}/shipper/applications`);
      if (statusFilter !== 'ALL') url.searchParams.set('status', statusFilter);
      if (mode === 'manager' && storeId) {
        url.searchParams.set('store_id', storeId);
      } else if (mode === 'admin' && storeFilter) {
        url.searchParams.set('store_id', storeFilter);
      }
      const res = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || 'Không thể tải danh sách hồ sơ Shipper');
      }
      setItems(json.data?.items || []);
      const sum = json.data?.summary || { total: 0, pending: 0, approved: 0, rejected: 0 };
      setSummary(sum);
      if (onCountsChangeRef.current) {
        onCountsChangeRef.current({ total: sum.total, pending: sum.pending });
      }
    } catch (err: any) {
      onNotifyRef.current(err.message || 'Lỗi tải hồ sơ Shipper', true);
    } finally {
      setLoading(false);
    }
  }, [token, statusFilter, storeFilter, mode, storeId]);

  useEffect(() => {
    loadApplications();
  }, [loadApplications]);

  const handleReview = async (app: ShipperApplicationDTO, decision: 'APPROVED' | 'REJECTED', note?: string) => {
    setBusyId(app.id);
    try {
      const res = await fetch(`${API_BASE}/shipper/applications/${app.id}/review`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          decision,
          review_note: note?.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || 'Không thể xử lý hồ sơ Shipper');
      }
      onNotify(json.data?.message || (decision === 'APPROVED' ? 'Đã duyệt hồ sơ Shipper!' : 'Đã từ chối hồ sơ Shipper.'));
      setRejectTarget(null);
      setRejectReason('');
      if (json.data?.application && selectedApp?.id === app.id) {
        setSelectedApp(json.data.application);
      }
      await loadApplications();
      if (onDecisionDone) onDecisionDone();
    } catch (err: any) {
      onNotify(err.message || 'Lỗi duyệt hồ sơ Shipper', true);
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="space-y-5">
      {/* Scope Info Header */}
      <div className="bg-white border border-brand-slate/15 rounded-2xl p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-brand-dark text-white">
              TUYỂN DỤNG SHIPPER
            </span>
            {mode === 'manager' && storeLabel && (
              <span className="text-xs font-semibold text-[#6A1E55] bg-[#F6EEF3] border border-brand-accent/40 px-2 py-0.5 rounded">
                Phạm vi: {storeLabel}
              </span>
            )}
          </div>
          <h2 className="text-lg font-extrabold text-brand-dark mt-1">
            Duyệt Hồ Sơ Ứng Tuyển Shipper {mode === 'admin' ? '(Toàn Chuỗi)' : '(Chi Nhánh Phụ Trách)'}
          </h2>
          <p className="text-sm text-brand-slate mt-0.5">
            {mode === 'admin'
              ? 'Admin có quyền duyệt/từ chối hồ sơ toàn chuỗi và điều chuyển chi nhánh gán cho Shipper tại mục Quản Lý Tài Khoản.'
              : 'Manager có quyền duyệt/từ chối ứng viên đăng ký vào chi nhánh mình phụ trách. Việc đổi kho/chi nhánh cho Shipper chỉ do Admin thực hiện.'}
          </p>
        </div>
        <button
          type="button"
          onClick={loadApplications}
          className="px-3.5 py-2 border border-brand-slate/25 bg-white hover:bg-brand-light rounded-lg text-sm font-semibold text-brand-dark inline-flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Làm mới
        </button>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-brand-slate/15 rounded-xl p-4 shadow-sm">
          <span className="text-xs font-bold uppercase text-brand-slate">Tổng hồ sơ</span>
          <p className="text-2xl font-extrabold text-brand-dark mt-1">{summary.total}</p>
        </div>
        <div className={`border rounded-xl p-4 shadow-sm ${summary.pending > 0 ? 'bg-amber-50 border-amber-200' : 'bg-white border-brand-slate/15'}`}>
          <span className="text-xs font-bold uppercase text-amber-800">Chờ xét duyệt</span>
          <p className="text-2xl font-extrabold text-amber-700 mt-1">{summary.pending}</p>
        </div>
        <div className="bg-white border border-brand-slate/15 rounded-xl p-4 shadow-sm">
          <span className="text-xs font-bold uppercase text-emerald-700">Đã duyệt (Hoạt động)</span>
          <p className="text-2xl font-extrabold text-emerald-700 mt-1">{summary.approved}</p>
        </div>
        <div className="bg-white border border-brand-slate/15 rounded-xl p-4 shadow-sm">
          <span className="text-xs font-bold uppercase text-rose-700">Đã từ chối</span>
          <p className="text-2xl font-extrabold text-rose-700 mt-1">{summary.rejected}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-brand-slate/15 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'ALL' as const, label: `Tất cả (${summary.total})` },
            { id: 'PENDING' as const, label: `Chờ duyệt (${summary.pending})` },
            { id: 'APPROVED' as const, label: `Đã duyệt (${summary.approved})` },
            { id: 'REJECTED' as const, label: `Từ chối (${summary.rejected})` },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                statusFilter === f.id
                  ? 'bg-brand-dark text-white'
                  : 'bg-brand-light text-brand-slate hover:text-brand-dark'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {mode === 'admin' && stores.length > 0 && (
          <select
            value={storeFilter}
            onChange={(e) => setStoreFilter(e.target.value)}
            className="px-3 py-1.5 border border-brand-slate/25 rounded-lg bg-white text-sm font-semibold text-brand-dark"
          >
            <option value="">Tất cả chi nhánh</option>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.code})
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Applications List */}
      {items.length === 0 ? (
        <div className="bg-white border border-brand-slate/15 rounded-2xl p-10 text-center space-y-2 shadow-sm">
          <p className="text-base font-bold text-brand-dark">Chưa có hồ sơ ứng tuyển Shipper nào</p>
          <p className="text-sm text-brand-slate">
            Khi ứng viên đăng ký tại cổng <code>{portalUrls.shipper.replace(/^https?:\/\//, '')}</code>, hồ sơ sẽ xuất hiện tại đây để bạn xét duyệt.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((app) => {
            const portraitFull = app.portrait_url
              ? app.portrait_url.startsWith('http')
                ? app.portrait_url
                : `${API_ORIGIN}${app.portrait_url}`
              : null;
            return (
              <div
                key={app.id}
                onClick={() => setSelectedApp(app)}
                className="bg-white border border-brand-slate/15 hover:border-brand-accent/70 hover:shadow-md rounded-2xl p-5 shadow-sm space-y-4 text-sm cursor-pointer transition"
                title="Bấm để xem hồ sơ chi tiết ứng viên"
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="flex items-start gap-4 min-w-0">
                    {portraitFull ? (
                      <img
                        src={portraitFull}
                        alt={app.full_name}
                        className="w-16 h-16 rounded-xl object-cover border-2 border-brand-accent/40 shadow-sm shrink-0"
                      />
                    ) : (
                      <UserAvatar name={app.full_name} size="lg" />
                    )}
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-extrabold text-brand-dark">{app.full_name}</h3>
                        {app.status === 'PENDING' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200 text-xs font-bold">
                            <Clock className="w-3 h-3" /> CHỜ DUYỆT
                          </span>
                        )}
                        {app.status === 'APPROVED' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold">
                            <CheckCircle2 className="w-3 h-3" /> ĐÃ DUYỆT
                          </span>
                        )}
                        {app.status === 'REJECTED' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-200 text-xs font-bold">
                            <XCircle className="w-3 h-3" /> TỪ CHỐI
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded bg-brand-light border border-brand-slate/15 text-xs font-semibold text-brand-navy">
                          {app.work_shift === 'PART_TIME' ? 'Bán thời gian' : 'Toàn thời gian'}
                        </span>
                      </div>
                      <p className="text-brand-slate">
                        Email: <strong className="text-brand-dark">{app.email}</strong> · SĐT:{' '}
                        <strong className="font-mono text-brand-dark">{app.phone}</strong>
                        {app.date_of_birth ? ` · Ngày sinh: ${app.date_of_birth}` : ''}
                      </p>
                      <p className="text-brand-slate inline-flex items-center gap-1">
                        <StoreIcon className="w-3.5 h-3.5 text-brand-accent shrink-0" />
                        <span>
                          Chi nhánh đăng ký:{' '}
                          <strong className="text-brand-dark">
                            {app.store_name ? `${app.store_name} (${app.store_code})` : 'Chưa xác định'}
                          </strong>
                        </span>
                      </p>
                    </div>
                  </div>

                  <div
                    className="flex flex-wrap items-center gap-2 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedApp(app)}
                      className="px-3.5 py-2 rounded-lg border border-brand-slate/25 bg-white hover:bg-brand-light text-brand-dark font-bold text-sm transition inline-flex items-center gap-1.5"
                    >
                      <Eye className="w-3.5 h-3.5 text-brand-accent" />
                      Xem hồ sơ
                    </button>
                    {app.status === 'PENDING' ? (
                      <>
                        <button
                          type="button"
                          disabled={busyId === app.id}
                          onClick={() => handleReview(app, 'APPROVED')}
                          className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm transition disabled:opacity-50 inline-flex items-center gap-1.5"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {busyId === app.id ? 'Đang duyệt...' : 'Duyệt & Kích Hoạt'}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === app.id}
                          onClick={() => {
                            setRejectTarget(app);
                            setRejectReason('');
                          }}
                          className="px-3.5 py-2 rounded-lg border border-rose-300 text-rose-700 hover:bg-rose-50 font-bold text-sm transition disabled:opacity-50"
                        >
                          Từ chối
                        </button>
                      </>
                    ) : (
                      <div className="text-right text-xs text-brand-slate pl-1">
                        <div className="inline-flex items-center gap-1 font-semibold text-brand-dark">
                          <ShieldCheck className="w-3.5 h-3.5 text-[#6A1E55]" />
                          {app.reviewed_by_role === 'ADMIN' ? 'Admin' : 'Manager'}: {app.reviewed_by_name || '—'}
                        </div>
                        {app.reviewed_at && <div>Lúc: {app.reviewed_at}</div>}
                      </div>
                    )}
                  </div>
                </div>

                {/* Details Grid: CCCD + Vehicle + Address */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-brand-light/70 border border-brand-slate/10">
                  <div className="space-y-0.5">
                    <span className="text-xs font-bold uppercase text-brand-slate inline-flex items-center gap-1">
                      <CreditCard className="w-3 h-3" /> Số CCCD (12 số)
                    </span>
                    <p className="font-mono font-bold text-brand-dark">{app.national_id}</p>
                  </div>
                  <div className="space-y-0.5">
                    <span className="text-xs font-bold uppercase text-brand-slate inline-flex items-center gap-1">
                      {app.vehicle_type === 'TRUCK' ? <Truck className="w-3 h-3" /> : <Bike className="w-3 h-3" />}
                      Phương tiện &amp; Biển số
                    </span>
                    <p className="font-bold text-brand-dark">
                      {app.vehicle_type === 'TRUCK' ? 'Xe tải nhỏ / Bán tải' : 'Xe máy'} ·{' '}
                      <span className="font-mono text-[#6A1E55]">{app.vehicle_plate}</span>
                    </p>
                  </div>
                  <div className="space-y-0.5">
                    <span className="text-xs font-bold uppercase text-brand-slate inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3" /> Địa chỉ thường trú
                    </span>
                    <p className="text-brand-dark">{app.permanent_address}</p>
                  </div>
                </div>

                {app.experience_note && (
                  <p className="text-brand-slate bg-white border border-brand-slate/10 rounded-lg px-3 py-2">
                    <strong className="text-brand-dark">Kinh nghiệm / Giới thiệu:</strong> {app.experience_note}
                  </p>
                )}

                {app.review_note && (
                  <p className="text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                    <strong>Ghi chú xét duyệt:</strong> {app.review_note}
                  </p>
                )}

                <div className="text-xs text-brand-slate flex justify-between items-center pt-1 border-t border-brand-slate/10">
                  <span>Nộp hồ sơ lúc: {app.created_at || '—'}</span>
                  {mode === 'admin' && app.status === 'APPROVED' && (
                    <span className="text-[#6A1E55] font-medium">
                      Muốn đổi chi nhánh trực thuộc? Chỉnh trực tiếp tại bảng Quản Lý Tài Khoản.
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Full Applicant Profile Detail Modal */}
      {selectedApp && (() => {
        const modalPortrait = selectedApp.portrait_url
          ? selectedApp.portrait_url.startsWith('http')
            ? selectedApp.portrait_url
            : `${API_ORIGIN}${selectedApp.portrait_url}`
          : null;
        return (
          <div
            className="fixed inset-0 z-50 bg-brand-dark/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
            onMouseDown={() => setSelectedApp(null)}
          >
            <div
              className="bg-white rounded-2xl border border-brand-slate/20 w-full max-w-2xl overflow-hidden shadow-2xl my-auto"
              onMouseDown={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="px-6 py-4 bg-brand-dark text-white flex items-center justify-between gap-4">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-brand-accent">
                    HỒ SƠ ỨNG TUYỂN SHIPPER CHI TIẾT
                  </span>
                  <h3 className="text-lg font-extrabold mt-0.5">{selectedApp.full_name}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedApp(null)}
                  className="p-1.5 rounded-lg hover:bg-brand-navy text-brand-light hover:text-white transition"
                  aria-label="Đóng hồ sơ"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-6 space-y-5 max-h-[78vh] overflow-y-auto text-sm">
                {/* Portrait + Core Status */}
                <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5 p-4 rounded-2xl bg-brand-light/70 border border-brand-slate/15">
                  <div className="shrink-0 text-center space-y-1.5">
                    {modalPortrait ? (
                      <a
                        href={modalPortrait}
                        target="_blank"
                        rel="noreferrer"
                        className="block group"
                        title="Bấm để mở ảnh chân dung kích thước gốc"
                      >
                        <img
                          src={modalPortrait}
                          alt={`Ảnh chân dung ${selectedApp.full_name}`}
                          className="w-28 h-28 rounded-2xl object-cover border-2 border-brand-accent shadow-md group-hover:opacity-90 transition"
                        />
                        <span className="inline-block mt-1 text-xs font-semibold text-[#6A1E55] group-hover:underline">
                          Mở ảnh gốc ↗
                        </span>
                      </a>
                    ) : (
                      <UserAvatar name={selectedApp.full_name} size="lg" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0 space-y-2.5 text-center sm:text-left">
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                      {selectedApp.status === 'PENDING' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold">
                          <Clock className="w-3.5 h-3.5" /> CHỜ XÉT DUYỆT
                        </span>
                      )}
                      {selectedApp.status === 'APPROVED' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5" /> ĐÃ PHÊ DUYỆT
                        </span>
                      )}
                      {selectedApp.status === 'REJECTED' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-100 text-rose-800 border border-rose-300 text-xs font-bold">
                          <XCircle className="w-3.5 h-3.5" /> ĐÃ TỪ CHỐI
                        </span>
                      )}
                      <span className="px-2.5 py-1 rounded-md bg-white border border-brand-slate/20 text-xs font-semibold text-brand-navy">
                        {selectedApp.work_shift === 'PART_TIME' ? 'Bán thời gian (Part-time)' : 'Toàn thời gian (Full-time)'}
                      </span>
                    </div>

                    <div className="space-y-1 text-brand-slate">
                      <div className="inline-flex items-center gap-1.5 mr-4">
                        <Mail className="w-3.5 h-3.5 text-brand-accent" />
                        <strong className="text-brand-dark">{selectedApp.email}</strong>
                      </div>
                      <div className="inline-flex items-center gap-1.5 mr-4">
                        <Phone className="w-3.5 h-3.5 text-brand-accent" />
                        <strong className="font-mono text-brand-dark">{selectedApp.phone}</strong>
                      </div>
                      {selectedApp.date_of_birth && (
                        <div className="inline-flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-brand-accent" />
                          <span>Ngày sinh: <strong className="text-brand-dark">{selectedApp.date_of_birth}</strong></span>
                        </div>
                      )}
                    </div>

                    <div className="p-3 rounded-xl bg-white border border-brand-accent/40 space-y-0.5">
                      <div className="text-xs font-bold uppercase text-[#6A1E55] inline-flex items-center gap-1">
                        <StoreIcon className="w-3.5 h-3.5" /> Chi nhánh đăng ký làm việc
                      </div>
                      <div className="text-base font-extrabold text-brand-dark">
                        {selectedApp.store_name ? `${selectedApp.store_name} (${selectedApp.store_code})` : 'Chưa xác định'}
                      </div>
                      {selectedApp.store_address && (
                        <div className="text-xs text-brand-slate">{selectedApp.store_address}</div>
                      )}
                    </div>
                  </div>
                </div>

                {/* CCCD & Vehicle Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="p-4 rounded-xl bg-white border border-brand-slate/15 space-y-1">
                    <span className="text-xs font-bold uppercase text-brand-slate inline-flex items-center gap-1">
                      <CreditCard className="w-3.5 h-3.5 text-brand-accent" /> Số CCCD (12 chữ số)
                    </span>
                    <p className="text-lg font-mono font-extrabold text-brand-dark tracking-wide">
                      {selectedApp.national_id}
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-white border border-brand-slate/15 space-y-1">
                    <span className="text-xs font-bold uppercase text-brand-slate inline-flex items-center gap-1">
                      {selectedApp.vehicle_type === 'TRUCK' ? (
                        <Truck className="w-3.5 h-3.5 text-brand-accent" />
                      ) : (
                        <Bike className="w-3.5 h-3.5 text-brand-accent" />
                      )}
                      Phương tiện &amp; Biển số xe
                    </span>
                    <p className="text-lg font-extrabold text-brand-dark">
                      {selectedApp.vehicle_type === 'TRUCK' ? 'Xe bán tải / Tải nhỏ' : 'Xe máy'} ·{' '}
                      <span className="font-mono text-[#6A1E55]">{selectedApp.vehicle_plate}</span>
                    </p>
                  </div>
                </div>

                {/* Permanent Address */}
                <div className="p-4 rounded-xl bg-white border border-brand-slate/15 space-y-1">
                  <span className="text-xs font-bold uppercase text-brand-slate inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-brand-accent" /> Địa chỉ thường trú
                  </span>
                  <p className="text-base font-semibold text-brand-dark">{selectedApp.permanent_address}</p>
                </div>

                {/* Experience & Notes */}
                <div className="p-4 rounded-xl bg-white border border-brand-slate/15 space-y-1">
                  <span className="text-xs font-bold uppercase text-brand-slate">Kinh nghiệm giao hàng &amp; Giới thiệu</span>
                  <p className="text-brand-dark leading-relaxed whitespace-pre-line">
                    {selectedApp.experience_note || 'Ứng viên không ghi chú thêm.'}
                  </p>
                </div>

                {/* Audit / Review Trail */}
                <div className="p-3.5 rounded-xl bg-brand-light/70 border border-brand-slate/10 flex flex-wrap items-center justify-between gap-2 text-xs text-brand-slate">
                  <span>Thời gian nộp hồ sơ: <strong className="text-brand-dark">{selectedApp.created_at || '—'}</strong></span>
                  {selectedApp.reviewed_by_name && (
                    <span>
                      Xét duyệt bởi:{' '}
                      <strong className="text-brand-dark">
                        {selectedApp.reviewed_by_name} ({selectedApp.reviewed_by_role === 'ADMIN' ? 'Admin' : 'Manager'})
                      </strong>
                      {selectedApp.reviewed_at ? ` · ${selectedApp.reviewed_at}` : ''}
                    </span>
                  )}
                </div>

                {selectedApp.review_note && (
                  <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900">
                    <strong>Lý do / Ghi chú xét duyệt:</strong> {selectedApp.review_note}
                  </div>
                )}
              </div>

              {/* Modal Footer Actions */}
              <div className="px-6 py-4 bg-brand-light border-t border-brand-slate/15 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-brand-slate">
                  {mode === 'manager'
                    ? 'Chỉ Admin mới có quyền điều chuyển kho cho Shipper sau khi duyệt.'
                    : 'Admin có thể đổi chi nhánh cho Shipper tại mục 05. Quản Lý User & Manager.'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedApp(null)}
                    className="px-4 py-2 rounded-lg border border-brand-slate/25 bg-white hover:bg-gray-50 text-sm font-semibold text-brand-dark"
                  >
                    Đóng
                  </button>
                  {selectedApp.status === 'PENDING' && (
                    <>
                      <button
                        type="button"
                        disabled={busyId === selectedApp.id}
                        onClick={() => {
                          setRejectTarget(selectedApp);
                          setRejectReason('');
                        }}
                        className="px-4 py-2 rounded-lg border border-rose-300 bg-white text-rose-700 hover:bg-rose-50 text-sm font-bold disabled:opacity-50"
                      >
                        Từ chối
                      </button>
                      <button
                        type="button"
                        disabled={busyId === selectedApp.id}
                        onClick={() => handleReview(selectedApp, 'APPROVED')}
                        className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold disabled:opacity-50 inline-flex items-center gap-1.5"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {busyId === selectedApp.id ? 'Đang duyệt...' : 'Duyệt & Kích Hoạt'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Reject Modal */}
      {rejectTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onMouseDown={() => setRejectTarget(null)}
        >
          <div
            className="bg-white rounded-2xl border border-brand-slate/20 w-full max-w-md p-6 space-y-4 shadow-2xl"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-brand-dark">Từ Chối Hồ Sơ Shipper</h3>
            <p className="text-sm text-brand-slate">
              Ứng viên: <strong className="text-brand-dark">{rejectTarget.full_name}</strong> ({rejectTarget.email})
            </p>
            <div className="space-y-1 text-sm">
              <label className="block font-semibold text-brand-navy">Lý do từ chối (gửi email thông báo cho ứng viên)</label>
              <textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="VD: Ảnh chân dung chưa rõ nét / Chi nhánh đã đủ nhân sự giao hàng..."
                className="w-full px-3 py-2 border border-brand-slate/25 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="px-4 py-2 border border-brand-slate/25 rounded-lg text-sm font-semibold"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={busyId === rejectTarget.id}
                onClick={() => handleReview(rejectTarget, 'REJECTED', rejectReason)}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-sm font-bold disabled:opacity-50"
              >
                {busyId === rejectTarget.id ? 'Đang xử lý...' : 'Xác Nhận Từ Chối'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
