'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Mail,
  MapPin,
  Package,
  Phone,
  Shield,
  ShoppingBag,
  Trash2,
  Truck,
  User as UserIcon,
  X,
} from 'lucide-react';
import { formatCurrency } from './ProductCard';
import { UserAvatar } from './UserAvatar';
import { API_ORIGIN } from '../services/api';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

export interface AdminUserDetailDTO {
  id: string;
  username?: string | null;
  email: string;
  full_name: string;
  phone?: string | null;
  avatar_url?: string | null;
  role: string;
  store_id?: string | null;
  store_code?: string | null;
  store_name?: string | null;
  store_address?: string | null;
  is_active: boolean;
  is_verified: boolean;
  created_at?: string | null;
  can_delete: boolean;
  delete_block_reason?: string | null;
  customer_stats?: {
    order_count: number;
    delivered_count: number;
    cancelled_count: number;
    total_spent: number;
    preorder_count: number;
    active_preorder_count: number;
    review_count: number;
    qa_count: number;
    wishlist_count: number;
    addresses: Array<{
      id: string;
      recipient_name: string;
      phone: string;
      full_address: string;
      is_default: boolean;
    }>;
    recent_orders: Array<{
      id: string;
      order_code: string;
      order_status: string;
      final_amount: number;
      store_name?: string | null;
      payment_method?: string | null;
      created_at?: string | null;
    }>;
  };
  manager_stats?: {
    store_code?: string | null;
    store_name?: string | null;
    store_address?: string | null;
    store_phone?: string | null;
    branch_product_count: number;
    branch_total_orders: number;
    branch_pending_orders: number;
    branch_revenue: number;
    restock_requests_count: number;
  } | null;
  admin_stats?: {
    inventory_actions_count: number;
    shipper_reviews_count: number;
    review_replies_count: number;
  } | null;
  shipper_info?: {
    application?: {
      id: string;
      cccd_number: string;
      vehicle_plate: string;
      portrait_url?: string | null;
      status: string;
      note?: string | null;
      review_note?: string | null;
      reviewed_by_name?: string | null;
      reviewed_at?: string | null;
    } | null;
    total_assigned: number;
    delivering: number;
    delivered: number;
    returned: number;
    cod_collected: number;
  } | null;
  recent_logs?: Array<{
    id: string;
    action_type: string;
    product_sku?: string | null;
    store_name?: string | null;
    quantity_delta: number;
    note?: string | null;
    created_at?: string | null;
  }>;
}

const ROLE_BADGE: Record<string, { label: string; cls: string }> = {
  SUPERADMIN: { label: 'SUPERADMIN', cls: 'bg-brand-dark text-white border-brand-dark' },
  ADMIN: { label: 'ADMIN (Quản trị chuỗi)', cls: 'bg-brand-accent text-white border-brand-accent' },
  MANAGER: { label: 'MANAGER (Quản lý cơ sở)', cls: 'bg-[#F6EEF3] text-[#6A1E55] border-brand-accent/40' },
  SHIPPER: { label: 'SHIPPER (Giao hàng)', cls: 'bg-sky-50 text-sky-800 border-sky-200' },
  USER: { label: 'USER (Khách hàng)', cls: 'bg-gray-100 text-brand-dark border-gray-200' },
};

const ORDER_STATUS_LABEL: Record<string, string> = {
  PENDING: 'Chờ xác nhận',
  PROCESSING: 'Đang đóng gói',
  SHIPPED: 'Đang giao',
  DELIVERED: 'Đã giao',
  RETURN_REQUESTED: 'Yêu cầu trả',
  RETURNED: 'Đã hoàn trả',
  CANCELLED: 'Đã hủy',
};

interface Props {
  userId: string | null;
  token: string;
  onClose: () => void;
  onRequestDelete: (user: { id: string; full_name: string; email: string; role: string }) => void;
}

export const AdminUserDetailModal: React.FC<Props> = ({
  userId,
  token,
  onClose,
  onRequestDelete,
}) => {
  const [detail, setDetail] = useState<AdminUserDetailDTO | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!userId || !token) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setErrorMsg('');
    fetch(`${API_BASE}/admin/users/${userId}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
      .then((res) => res.json().then((json) => ({ ok: res.ok, json })))
      .then(({ ok, json }) => {
        if (cancelled) return;
        if (!ok || !json?.success) {
          throw new Error(json?.error?.message || 'Không thể tải thông tin tài khoản');
        }
        setDetail(json.data);
      })
      .catch((err: any) => {
        if (!cancelled) setErrorMsg(err.message || 'Lỗi tải thông tin tài khoản');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, token]);

  if (!userId) return null;

  const roleMeta = detail ? ROLE_BADGE[detail.role] || ROLE_BADGE.USER : ROLE_BADGE.USER;
  const resolvePortrait = (url?: string | null) => {
    if (!url) return '';
    return url.startsWith('http') ? url : `${API_ORIGIN}${url}`;
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      onMouseDown={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-brand-slate/20 w-full max-w-3xl max-h-[90vh] overflow-hidden shadow-2xl flex flex-col my-auto"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-brand-dark text-white flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-brand-accent text-white flex items-center justify-center shrink-0">
              <UserIcon className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold truncate">
                {detail ? `Hồ Sơ Tài Khoản: ${detail.full_name}` : 'Thông Tin Chi Tiết Tài Khoản'}
              </h3>
              <p className="text-xs text-brand-light/75 truncate">
                {detail ? `${detail.email} · @${detail.username || '—'}` : 'Đang tải dữ liệu...'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="p-1.5 rounded-lg text-brand-light/80 hover:text-white hover:bg-white/10 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 text-sm flex-1">
          {loading && (
            <div className="py-12 text-center text-brand-slate font-medium">
              Đang tải thông tin chi tiết tài khoản...
            </div>
          )}

          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium">
              {errorMsg}
            </div>
          )}

          {!loading && detail && (
            <>
              {/* Identity Banner */}
              <div className="p-4 rounded-xl bg-brand-light/70 border border-brand-slate/15 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <UserAvatar name={detail.full_name} avatarUrl={detail.avatar_url} size="lg" />
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-base font-extrabold text-brand-dark">{detail.full_name}</span>
                      <span className={`px-2 py-0.5 rounded-md text-xs font-bold border ${roleMeta.cls}`}>
                        {roleMeta.label}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-xs font-bold ${
                          detail.is_active ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}
                      >
                        {detail.is_active ? 'Đang hoạt động' : 'Đã khóa'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-brand-slate">
                      <span className="inline-flex items-center gap-1">
                        <Mail className="w-3.5 h-3.5" /> {detail.email}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5" /> {detail.phone || 'Chưa cập nhật SĐT'}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" /> Tạo lúc: {detail.created_at || '—'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 text-brand-slate">
                        <CheckCircle2 className={`w-3.5 h-3.5 ${detail.is_verified ? 'text-emerald-600' : 'text-amber-500'}`} />
                        {detail.is_verified ? 'Email đã xác thực OTP' : 'Chưa xác thực OTP'}
                      </span>
                      <span className="text-brand-slate/40">•</span>
                      <span className="font-mono text-[11px] text-brand-slate">ID: {detail.id}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* MANAGER SPECIFIC PANEL */}
              {detail.role === 'MANAGER' && detail.manager_stats && (
                <div className="space-y-3">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-brand-slate flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-brand-accent" />
                    Thông Tin Quản Lý Chi Nhánh
                  </h4>
                  <div className="p-4 rounded-xl border border-brand-slate/15 bg-white space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-brand-dark">
                          {detail.manager_stats.store_name
                            ? `${detail.manager_stats.store_name} (${detail.manager_stats.store_code})`
                            : 'Chưa gán chi nhánh phụ trách'}
                        </div>
                        {detail.manager_stats.store_address && (
                          <p className="text-xs text-brand-slate mt-0.5">{detail.manager_stats.store_address}</p>
                        )}
                      </div>
                      {detail.manager_stats.store_phone && (
                        <span className="text-xs font-mono text-brand-slate">Hotline CN: {detail.manager_stats.store_phone}</span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div className="p-2.5 rounded-lg bg-brand-light">
                        <div className="text-[11px] text-brand-slate">Sản phẩm tại kho</div>
                        <div className="text-base font-extrabold text-brand-dark">{detail.manager_stats.branch_product_count}</div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-brand-light">
                        <div className="text-[11px] text-brand-slate">Đơn hàng CN</div>
                        <div className="text-base font-extrabold text-brand-dark">
                          {detail.manager_stats.branch_total_orders}
                          {detail.manager_stats.branch_pending_orders > 0 && (
                            <span className="text-xs text-amber-700 ml-1">({detail.manager_stats.branch_pending_orders} chờ)</span>
                          )}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-brand-light">
                        <div className="text-[11px] text-brand-slate">Doanh thu CN</div>
                        <div className="text-sm font-extrabold text-[#6A1E55]">{formatCurrency(detail.manager_stats.branch_revenue)}</div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-brand-light">
                        <div className="text-[11px] text-brand-slate">Phiếu xin nhập</div>
                        <div className="text-base font-extrabold text-brand-dark">{detail.manager_stats.restock_requests_count}</div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* ADMIN / SUPERADMIN SPECIFIC PANEL */}
              {(detail.role === 'ADMIN' || detail.role === 'SUPERADMIN') && detail.admin_stats && (
                <div className="space-y-3">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-brand-slate flex items-center gap-1.5">
                    <Shield className="w-4 h-4 text-brand-accent" />
                    Hoạt Động Quản Trị Hệ Thống
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-xl border border-brand-slate/15 bg-white">
                      <div className="text-xs text-brand-slate">Thao tác Kho & Điều phối</div>
                      <div className="text-xl font-extrabold text-brand-dark mt-1">{detail.admin_stats.inventory_actions_count}</div>
                    </div>
                    <div className="p-3.5 rounded-xl border border-brand-slate/15 bg-white">
                      <div className="text-xs text-brand-slate">Hồ sơ Shipper đã duyệt</div>
                      <div className="text-xl font-extrabold text-[#6A1E55] mt-1">{detail.admin_stats.shipper_reviews_count}</div>
                    </div>
                    <div className="p-3.5 rounded-xl border border-brand-slate/15 bg-white">
                      <div className="text-xs text-brand-slate">Phản hồi Hỏi đáp / Đánh giá</div>
                      <div className="text-xl font-extrabold text-brand-dark mt-1">{detail.admin_stats.review_replies_count}</div>
                    </div>
                  </div>
                </div>
              )}

              {/* SHIPPER SPECIFIC PANEL */}
              {detail.role === 'SHIPPER' && detail.shipper_info && (
                <div className="space-y-3">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-brand-slate flex items-center gap-1.5">
                    <Truck className="w-4 h-4 text-brand-accent" />
                    Hồ Sơ & Hiệu Suất Giao Hàng (Shipper)
                  </h4>
                  <div className="p-4 rounded-xl border border-brand-slate/15 bg-white space-y-3">
                    <div className="flex flex-wrap items-start gap-4">
                      {detail.shipper_info.application?.portrait_url && (
                        <img
                          src={resolvePortrait(detail.shipper_info.application.portrait_url)}
                          alt={detail.full_name}
                          className="w-20 h-20 rounded-xl object-cover border border-brand-slate/20 shrink-0"
                        />
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs flex-1">
                        <div>
                          <span className="text-brand-slate">Chi nhánh trực thuộc:</span>{' '}
                          <strong className="text-brand-dark">
                            {detail.store_name ? `${detail.store_name} (${detail.store_code})` : 'Toàn chuỗi'}
                          </strong>
                        </div>
                        <div>
                          <span className="text-brand-slate">Số CCCD:</span>{' '}
                          <strong className="font-mono text-brand-dark">
                            {detail.shipper_info.application?.cccd_number || 'Chưa cập nhật'}
                          </strong>
                        </div>
                        <div>
                          <span className="text-brand-slate">Biển số xe:</span>{' '}
                          <strong className="font-mono text-brand-dark">
                            {detail.shipper_info.application?.vehicle_plate || 'Chưa cập nhật'}
                          </strong>
                        </div>
                        <div>
                          <span className="text-brand-slate">Trạng thái hồ sơ:</span>{' '}
                          <strong className="text-brand-dark">
                            {detail.shipper_info.application?.status || 'Tài khoản hệ thống'}
                          </strong>
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div className="p-2.5 rounded-lg bg-brand-light">
                        <div className="text-[11px] text-brand-slate">Tổng đơn gán</div>
                        <div className="text-base font-extrabold text-brand-dark">{detail.shipper_info.total_assigned}</div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-brand-light">
                        <div className="text-[11px] text-brand-slate">Đang giao</div>
                        <div className="text-base font-extrabold text-sky-700">{detail.shipper_info.delivering}</div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-brand-light">
                        <div className="text-[11px] text-brand-slate">Đã giao</div>
                        <div className="text-base font-extrabold text-emerald-700">{detail.shipper_info.delivered}</div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-brand-light">
                        <div className="text-[11px] text-brand-slate">COD đã thu</div>
                        <div className="text-sm font-extrabold text-[#6A1E55]">{formatCurrency(detail.shipper_info.cod_collected)}</div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* CUSTOMER ACTIVITY PANEL (always shown for USER, and for Staff if they have orders/addresses) */}
              {detail.customer_stats &&
                (detail.role === 'USER' ||
                  detail.customer_stats.order_count > 0 ||
                  detail.customer_stats.preorder_count > 0 ||
                  detail.customer_stats.addresses.length > 0) && (
                  <div className="space-y-3">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-brand-slate flex items-center gap-1.5">
                      <ShoppingBag className="w-4 h-4 text-brand-accent" />
                      Hoạt Động Mua Sắm & Tương Tác
                    </h4>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div className="p-3 rounded-xl border border-brand-slate/15 bg-white">
                        <div className="text-[11px] text-brand-slate">Đơn hàng</div>
                        <div className="text-base font-extrabold text-brand-dark">
                          {detail.customer_stats.order_count}
                          <span className="text-xs font-normal text-emerald-700 ml-1">
                            ({detail.customer_stats.delivered_count} đã giao)
                          </span>
                        </div>
                      </div>
                      <div className="p-3 rounded-xl border border-brand-slate/15 bg-white">
                        <div className="text-[11px] text-brand-slate">Tổng chi tiêu</div>
                        <div className="text-sm font-extrabold text-[#6A1E55]">
                          {formatCurrency(detail.customer_stats.total_spent)}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl border border-brand-slate/15 bg-white">
                        <div className="text-[11px] text-brand-slate">Đơn Đặt trước</div>
                        <div className="text-base font-extrabold text-brand-dark">
                          {detail.customer_stats.preorder_count}
                          {detail.customer_stats.active_preorder_count > 0 && (
                            <span className="text-xs text-amber-700 ml-1">
                              ({detail.customer_stats.active_preorder_count} đang xử lý)
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl border border-brand-slate/15 bg-white">
                        <div className="text-[11px] text-brand-slate">Đánh giá · Hỏi đáp · Lưu</div>
                        <div className="text-sm font-extrabold text-brand-dark">
                          {detail.customer_stats.review_count}★ · {detail.customer_stats.qa_count} QA · {detail.customer_stats.wishlist_count}♥
                        </div>
                      </div>
                    </div>

                    {detail.customer_stats.addresses.length > 0 && (
                      <div className="p-3.5 rounded-xl border border-brand-slate/15 bg-white space-y-2">
                        <div className="text-xs font-bold text-brand-dark flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-brand-accent" />
                          Sổ địa chỉ đã lưu ({detail.customer_stats.addresses.length})
                        </div>
                        <div className="space-y-1.5">
                          {detail.customer_stats.addresses.map((addr) => (
                            <div key={addr.id} className="text-xs text-brand-slate flex items-start justify-between gap-2 py-1 border-b border-gray-100 last:border-0">
                              <span>
                                <strong className="text-brand-dark">{addr.recipient_name}</strong> ({addr.phone}) — {addr.full_address}
                              </span>
                              {addr.is_default && (
                                <span className="px-1.5 py-0.5 rounded bg-[#F6EEF3] text-[#6A1E55] text-[10px] font-bold shrink-0">
                                  Mặc định
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {detail.customer_stats.recent_orders.length > 0 && (
                      <div className="p-3.5 rounded-xl border border-brand-slate/15 bg-white space-y-2">
                        <div className="text-xs font-bold text-brand-dark flex items-center gap-1.5">
                          <Package className="w-3.5 h-3.5 text-brand-accent" />
                          Đơn hàng gần nhất
                        </div>
                        <div className="divide-y divide-gray-100">
                          {detail.customer_stats.recent_orders.map((ord) => (
                            <div key={ord.id} className="py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                              <div>
                                <span className="font-mono font-bold text-brand-dark">{ord.order_code}</span>
                                <span className="text-brand-slate ml-2">
                                  {ord.store_name || 'Toàn chuỗi'} · {ord.created_at}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="px-2 py-0.5 rounded bg-brand-light text-brand-dark font-semibold">
                                  {ORDER_STATUS_LABEL[ord.order_status] || ord.order_status}
                                </span>
                                <strong className="text-brand-dark">{formatCurrency(ord.final_amount)}</strong>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

              {/* RECENT STAFF AUDIT LOGS */}
              {detail.recent_logs && detail.recent_logs.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-brand-slate flex items-center gap-1.5">
                    <ClipboardList className="w-4 h-4 text-brand-accent" />
                    Nhật Ký Thao Tác Kho Gần Nhất
                  </h4>
                  <div className="p-3.5 rounded-xl border border-brand-slate/15 bg-white divide-y divide-gray-100">
                    {detail.recent_logs.map((lg) => (
                      <div key={lg.id} className="py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <span className="font-mono font-bold text-[#6A1E55] mr-1.5">{lg.action_type}</span>
                          {lg.product_sku && <span className="font-mono text-brand-dark mr-1.5">[{lg.product_sku}]</span>}
                          <span className="text-brand-slate">{lg.note || '—'}</span>
                        </div>
                        <span className="text-[11px] text-brand-slate shrink-0">{lg.created_at}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* DELETE SAFETY NOTICE */}
              {!detail.can_delete && detail.delete_block_reason && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                  <span>{detail.delete_block_reason}</span>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-brand-light/70 border-t border-brand-slate/15 flex items-center justify-between gap-3 shrink-0">
          <div>
            {detail && detail.can_delete && (
              <button
                type="button"
                onClick={() =>
                  onRequestDelete({
                    id: detail.id,
                    full_name: detail.full_name,
                    email: detail.email,
                    role: detail.role,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition shadow-sm"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Xóa Tài Khoản Này
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-brand-slate/25 bg-white hover:bg-brand-light text-brand-dark text-xs font-bold transition"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
