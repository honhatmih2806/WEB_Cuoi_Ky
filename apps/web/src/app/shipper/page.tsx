'use client';

import React, { useEffect, useState } from 'react';
import { Camera } from 'lucide-react';
import { Order } from '../../types';
import {
  clearStoredAuth,
  fetchShipperOrders,
  fetchShipperStats,
  getStoredAuth,
  updateShipperOrderStatus,
  verifyStoredAuth,
} from '../../services/api';
import { formatCurrency } from '../../components/ProductCard';
import { getOrderStatusMeta, OrderStatusProgress } from '../../components/OrderStatusProgress';
import { ForgotPasswordModal } from '../../components/ForgotPasswordModal';
import { AvatarUploadModal, UserAvatar } from '../../components/UserAvatar';
import { usePortalUrls } from '../../services/portalUrls';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

export default function ShipperPortalPage() {
  const portalUrls = usePortalUrls();
  const [token, setToken] = useState('');
  const [authUser, setAuthUser] = useState<any>(null);
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [forbiddenRole, setForbiddenRole] = useState('');
  const [loginEmail, setLoginEmail] = useState('shipper@utetechstore.com');
  const [loginPassword, setLoginPassword] = useState('');
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [toast, setToast] = useState('');

  const notify = (msg: string, isErr = false) => {
    if (isErr) {
      setErrorMsg(msg);
      setTimeout(() => setErrorMsg(''), 4000);
    } else {
      setToast(msg);
      setTimeout(() => setToast(''), 3500);
    }
  };

  const loadData = async (tok: string, stFilter = statusFilter) => {
    setLoading(true);
    try {
      const [ords, st] = await Promise.all([
        fetchShipperOrders(tok, stFilter || undefined),
        fetchShipperStats(tok),
      ]);
      setOrders(ords);
      setStats(st);
    } catch (err: any) {
      notify(err.message || 'Không thể tải dữ liệu giao hàng', true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const auth = getStoredAuth();
    if (!auth) {
      setLoading(false);
      return;
    }
    verifyStoredAuth().then((v) => {
      if (!v) {
        setLoading(false);
        return;
      }
      if (!['SHIPPER', 'MANAGER', 'ADMIN', 'SUPERADMIN'].includes(v.role)) {
        setForbiddenRole(v.role || 'USER');
        setLoading(false);
        return;
      }
      setToken(v.access_token);
      setAuthUser(v);
      setForbiddenRole('');
      loadData(v.access_token, '');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleShipperLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail.trim(), password: loginPassword }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || 'Sai thông tin đăng nhập');
      }
      if (!['SHIPPER', 'MANAGER', 'ADMIN', 'SUPERADMIN'].includes(json.data.role)) {
        throw new Error('Tài khoản này không có quyền truy cập Cổng Giao Hàng (Shipper)');
      }
      localStorage.setItem('utetech_auth', JSON.stringify(json.data));
      setToken(json.data.access_token);
      setAuthUser(json.data);
      setForbiddenRole('');
      loadData(json.data.access_token, '');
    } catch (err: any) {
      notify(err.message || 'Đăng nhập thất bại', true);
    }
  };

  const handleUpdateStatus = async (orderId: string, nextStatus: string) => {
    try {
      await updateShipperOrderStatus(token, orderId, nextStatus);
      notify(`Đã cập nhật trạng thái đơn sang ${getOrderStatusMeta(nextStatus).label}`);
      loadData(token, statusFilter);
    } catch (err: any) {
      notify(err.message || 'Không thể cập nhật trạng thái', true);
    }
  };

  if (!loading && forbiddenRole && !token) {
    return (
      <main className="min-h-screen bg-brand-light flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-rose-200 rounded-2xl p-8 text-center space-y-4 shadow-sm">
          <span className="inline-block px-2.5 py-1 rounded bg-rose-50 text-rose-700 text-[10px] font-bold uppercase">
            403 · KHÔNG CÓ QUYỀN TRUY CẬP
          </span>
          <h1 className="text-lg font-extrabold text-brand-dark">Khu vực dành riêng cho Shipper</h1>
          <p className="text-xs text-brand-slate">
            Bạn đang đăng nhập với quyền <strong>{forbiddenRole}</strong>, không được phép truy cập Cổng Giao Hàng.
          </p>
          <div className="flex gap-2 pt-2">
            <a href={portalUrls.shop} className="flex-1 py-2.5 rounded-lg bg-brand-dark text-white text-xs font-bold">
              Về Cửa Hàng
            </a>
            <button
              type="button"
              onClick={() => {
                clearStoredAuth();
                setForbiddenRole('');
              }}
              className="flex-1 py-2.5 rounded-lg border border-brand-slate/25 text-xs font-semibold hover:bg-brand-light"
            >
              Đăng xuất &amp; đổi tài khoản
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (!loading && !token) {
    return (
      <main className="min-h-screen bg-brand-light flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-brand-slate/15 rounded-2xl p-8 shadow-sm space-y-5">
          <div>
            <div className="flex justify-between items-center mb-2">
              <span className="inline-block px-2.5 py-1 rounded bg-brand-dark text-brand-accent text-[10px] font-bold uppercase">
                SHIPPER PORTAL
              </span>
              <a href={portalUrls.shop} className="text-xs text-brand-slate hover:text-brand-dark underline">
                Về cửa hàng
              </a>
            </div>
            <h1 className="text-2xl font-extrabold text-brand-dark">Cổng Giao Hàng (Shipper)</h1>
            <p className="text-xs text-brand-slate mt-1">
              Đăng nhập tài khoản Shipper để nhận đơn phân công, cập nhật trạng thái lấy hàng và xác nhận giao thành công.
            </p>
          </div>
          {errorMsg && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">{errorMsg}</div>}
          {toast && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">{toast}</div>}
          <form onSubmit={handleShipperLogin} className="space-y-4 text-xs">
            <div>
              <label className="block font-semibold mb-1">Email Shipper</label>
              <input
                type="email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-brand-slate/25 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Mật khẩu</label>
              <input
                type="password"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Nhập mật khẩu"
                className="w-full px-3.5 py-2.5 border border-brand-slate/25 rounded-lg"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowForgotModal(true)}
                className="text-xs font-medium text-brand-slate hover:text-brand-dark underline underline-offset-2"
              >
                Quên mật khẩu?
              </button>
            </div>
            <button type="submit" className="w-full py-2.5 rounded-lg bg-brand-dark hover:bg-brand-navy text-white font-bold">
              Đăng Nhập Shipper
            </button>
          </form>
          <ForgotPasswordModal
            isOpen={showForgotModal}
            initialIdentifier={loginEmail}
            onClose={() => setShowForgotModal(false)}
            onResetSuccess={(resetEmail) => {
              setLoginEmail(resetEmail);
              setLoginPassword('');
              notify('Đặt lại mật khẩu thành công! Vui lòng đăng nhập lại.');
            }}
          />
          <div className="pt-3 border-t border-gray-100 text-[11px] text-brand-slate">
            Mẫu: <code>shipper@utetechstore.com</code> / <code>Shipper@123</code>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-brand-light text-brand-dark">
      <header className="bg-brand-dark text-white border-b border-brand-navy sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <a
              href={portalUrls.shop}
              target="_blank"
              rel="noopener noreferrer"
              className="w-8 h-8 rounded-lg bg-brand-accent text-brand-dark font-black text-xs flex items-center justify-center"
            >
              UTE
            </a>
            <button
              type="button"
              onClick={() => setShowAvatarModal(true)}
              className="relative group rounded-full focus:outline-none"
              title="Bấm để thêm / đổi ảnh đại diện"
            >
              <UserAvatar name={authUser?.full_name} avatarUrl={authUser?.avatar_url} size="md" />
              <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-brand-accent text-brand-dark flex items-center justify-center shadow">
                <Camera className="w-2.5 h-2.5" />
              </span>
            </button>
            <div>
              <h1 className="text-sm font-bold">Cổng Giao Hàng (Shipper Portal)</h1>
              <p className="text-[11px] text-brand-light/75">
                {authUser ? `${authUser.full_name} (${authUser.role})` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={portalUrls.shop}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 text-xs border border-brand-slate/50 rounded-lg hover:bg-brand-navy"
            >
              Về Cửa Hàng
            </a>
            <button
              onClick={() => {
                clearStoredAuth();
                setToken('');
                setAuthUser(null);
              }}
              className="px-3 py-1.5 text-xs font-semibold bg-brand-navy hover:bg-brand-slate rounded-lg"
            >
              Đăng Xuất
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {toast && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold">{toast}</div>}
        {errorMsg && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold">{errorMsg}</div>}

        {/* KPI Stats */}
        {stats && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="bg-white border border-brand-slate/15 rounded-xl p-4">
              <div className="text-[10px] font-bold uppercase text-brand-slate">Tổng đơn phân công</div>
              <div className="text-2xl font-extrabold text-brand-dark mt-1">{stats.total_assigned}</div>
            </div>
            <div className="bg-white border border-brand-slate/15 rounded-xl p-4">
              <div className="text-[10px] font-bold uppercase text-brand-slate">Chờ lấy hàng</div>
              <div className="text-2xl font-extrabold text-amber-600 mt-1">{stats.waiting_pickup}</div>
            </div>
            <div className="bg-white border border-brand-slate/15 rounded-xl p-4">
              <div className="text-[10px] font-bold uppercase text-brand-slate">Đang giao</div>
              <div className="text-2xl font-extrabold text-indigo-600 mt-1">{stats.delivering}</div>
            </div>
            <div className="bg-white border border-brand-slate/15 rounded-xl p-4">
              <div className="text-[10px] font-bold uppercase text-brand-slate">Giao thành công</div>
              <div className="text-2xl font-extrabold text-emerald-600 mt-1">
                {stats.delivered} <span className="text-xs font-semibold">({stats.success_rate}%)</span>
              </div>
            </div>
            <div className="bg-white border border-brand-slate/15 rounded-xl p-4">
              <div className="text-[10px] font-bold uppercase text-brand-slate">COD đã thu</div>
              <div className="text-lg font-extrabold text-teal-700 mt-1">{formatCurrency(stats.cod_collected)}</div>
            </div>
          </div>
        )}

        {/* Filter Bar */}
        <div className="flex flex-wrap gap-2 bg-white p-3 rounded-xl border border-brand-slate/15 text-xs">
          {[
            { id: '', label: 'Tất cả đơn phân công' },
            { id: 'PROCESSING', label: 'Chờ lấy hàng' },
            { id: 'SHIPPED', label: 'Đang giao' },
            { id: 'DELIVERED', label: 'Đã giao thành công' },
            { id: 'RETURNED', label: 'Hoàn trả' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setStatusFilter(f.id);
                loadData(token, f.id);
              }}
              className={`px-3 py-1.5 rounded-lg font-semibold ${
                statusFilter === f.id ? 'bg-brand-dark text-brand-accent' : 'bg-brand-light text-brand-slate'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Orders List */}
        {loading ? (
          <p className="text-xs text-brand-slate">Đang tải danh sách đơn giao...</p>
        ) : orders.length === 0 ? (
          <div className="bg-white border border-brand-slate/15 rounded-2xl p-10 text-center text-xs text-brand-slate">
            Chưa có đơn hàng nào được phân công cho bạn ở trạng thái này.
          </div>
        ) : (
          <div className="space-y-4">
            {orders.map((ord) => {
              const meta = getOrderStatusMeta(ord.order_status);
              return (
                <div key={ord.id} className="bg-white border border-brand-slate/15 rounded-2xl p-5 space-y-3 shadow-sm">
                  <div className="flex flex-wrap justify-between items-start gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-extrabold text-sm text-brand-dark">{ord.order_code}</span>
                        <span className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${meta.badgeClass}`}>
                          {meta.label}
                        </span>
                        {ord.carrier_name && (
                          <span className="px-2 py-0.5 rounded bg-brand-light border text-[10px] font-semibold text-brand-slate">
                            {ord.carrier_name}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-brand-slate mt-1">
                        Khách: <strong className="text-brand-dark">{ord.customer_name}</strong> · SĐT: {ord.customer_phone}
                      </p>
                      <p className="text-xs text-brand-slate">Địa chỉ: {ord.shipping_address}</p>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] text-brand-slate">Thanh toán: {ord.payment_method}</div>
                      <div className="text-base font-extrabold text-brand-dark">{formatCurrency(ord.final_amount)}</div>
                    </div>
                  </div>

                  <OrderStatusProgress status={ord.order_status} cancelReason={ord.return_reason || ord.cancel_reason} />

                  <div className="flex flex-wrap justify-end gap-2 pt-1">
                    {(ord.order_status === 'PENDING' || ord.order_status === 'PROCESSING') && (
                      <button
                        type="button"
                        onClick={() => handleUpdateStatus(ord.id, 'SHIPPED')}
                        className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                      >
                        Đã Lấy Hàng → Bắt Đầu Giao
                      </button>
                    )}
                    {ord.order_status === 'SHIPPED' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleUpdateStatus(ord.id, 'DELIVERED')}
                          className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                        >
                          ✓ Xác Nhận Giao Thành Công
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateStatus(ord.id, 'RETURNED')}
                          className="px-4 py-2 rounded-lg border border-orange-300 text-orange-700 hover:bg-orange-50 text-xs font-bold"
                        >
                          Báo Hoàn Trả Hàng
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <AvatarUploadModal
        isOpen={showAvatarModal}
        onClose={() => setShowAvatarModal(false)}
        currentAvatarUrl={authUser?.avatar_url}
        fullName={authUser?.full_name}
        role={authUser?.role}
        token={token}
        onUpdated={(nextUrl) => {
          setAuthUser((prev: any) => (prev ? { ...prev, avatar_url: nextUrl } : prev));
          notify(nextUrl ? 'Đã cập nhật ảnh đại diện thành công!' : 'Đã gỡ ảnh đại diện.');
        }}
      />
    </main>
  );
}
