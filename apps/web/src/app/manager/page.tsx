'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { formatCurrency } from '../../components/ProductCard';
import { ForgotPasswordModal } from '../../components/ForgotPasswordModal';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

interface ManagerInventoryItem {
  product_id: string;
  sku: string;
  title: string;
  stock: number;
  business_status: 'ACTIVE' | 'PAUSED' | 'DISCONTINUED';
  price: number;
}

interface RestockRequestRow {
  id: string;
  product_id: string;
  product_sku?: string | null;
  product_title?: string | null;
  requested_qty: number;
  status: string;
  note: string | null;
  created_at: string;
}

interface ManagerCustomer {
  user_id: string | null;
  full_name: string;
  email: string;
  phone: string | null;
  order_count: number;
  total_spent: number;
  last_order_code: string | null;
  last_order_at: string | null;
  order_status: string | null;
  is_verified?: boolean;
}

export default function ManagerPage() {
  const [token, setToken] = useState<string>('');
  const [authUser, setAuthUser] = useState<any>(null);
  const [forbiddenRole, setForbiddenRole] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'inventory' | 'restocks' | 'customers'>('inventory');
  const [rows, setRows] = useState<ManagerInventoryItem[]>([]);
  const [invPage, setInvPage] = useState<number>(1);
  const [invTotal, setInvTotal] = useState<number>(0);
  const [storeMeta, setStoreMeta] = useState<{ code?: string | null; name?: string | null }>({});
  const [requests, setRequests] = useState<RestockRequestRow[]>([]);
  const [customers, setCustomers] = useState<ManagerCustomer[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [appliedSearch, setAppliedSearch] = useState<string>('');
  const [message, setMessage] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);

  // Restock modal state
  const [restockTarget, setRestockTarget] = useState<ManagerInventoryItem | null>(null);
  const [restockQty, setRestockQty] = useState<number>(10);
  const [restockNote, setRestockNote] = useState<string>('');

  // Inline Manager login if not signed in
  const [loginEmail, setLoginEmail] = useState<string>('manager.q1@utetechstore.com');
  const [loginPassword, setLoginPassword] = useState<string>('');
  const [showForgotModal, setShowForgotModal] = useState<boolean>(false);

  const notify = (msg: string, isErr = false) => {
    if (isErr) {
      setErrorMsg(msg);
      setTimeout(() => setErrorMsg(''), 3500);
    } else {
      setMessage(msg);
      setTimeout(() => setMessage(''), 3000);
    }
  };

  useEffect(() => {
    localStorage.removeItem('utetech_admin_token');
    try {
      const saved = JSON.parse(localStorage.getItem('utetech_auth') || '{}');
      if (saved?.access_token) {
        if (saved?.role === 'MANAGER' || saved?.role === 'ADMIN' || saved?.role === 'SUPERADMIN') {
          setToken(saved.access_token);
          setAuthUser(saved);
          setForbiddenRole('');
        } else {
          setForbiddenRole(saved.role || 'USER');
        }
      }
    } catch {
      localStorage.removeItem('utetech_auth');
    }
  }, []);

  const INV_PAGE_SIZE = 50;

  const loadData = async (authToken: string, filterStatus = statusFilter, page = invPage, query = appliedSearch) => {
    setLoading(true);
    try {
      const invUrl = new URL(`${API_BASE_URL}/manager/inventory`);
      if (filterStatus !== 'ALL') invUrl.searchParams.set('status', filterStatus);
      if (query.trim()) invUrl.searchParams.set('query', query.trim());
      invUrl.searchParams.set('page', String(page));
      invUrl.searchParams.set('page_size', String(INV_PAGE_SIZE));

      const [invRes, reqRes, customerRes] = await Promise.all([
        fetch(invUrl.toString(), { headers: { Authorization: `Bearer ${authToken}` }, cache: 'no-store' }),
        fetch(`${API_BASE_URL}/manager/restock-requests`, { headers: { Authorization: `Bearer ${authToken}` }, cache: 'no-store' }),
        fetch(`${API_BASE_URL}/manager/customers`, { headers: { Authorization: `Bearer ${authToken}` }, cache: 'no-store' }),
      ]);
      const invJson = await invRes.json();
      const reqJson = await reqRes.json();
      const customerJson = await customerRes.json();
      if (!invRes.ok) throw new Error(invJson?.error?.message || 'Không thể tải kho cơ sở');
      setRows(invJson.data || []);
      setInvTotal(invJson.meta?.total ?? (invJson.data || []).length);
      if (invJson.meta?.store_name || invJson.meta?.store_code) {
        setStoreMeta({ code: invJson.meta.store_code, name: invJson.meta.store_name });
      }
      setRequests(reqJson.data || []);
      setCustomers(customerJson.data || []);
    } catch (err: any) {
      notify(err.message || 'Lỗi tải dữ liệu Manager', true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) loadData(token, statusFilter, invPage, appliedSearch);
  }, [token, statusFilter, invPage, appliedSearch]);

  const handleManagerLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch(`${API_BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Đăng nhập thất bại');
      if (json.data.role !== 'MANAGER' && json.data.role !== 'ADMIN' && json.data.role !== 'SUPERADMIN') {
        throw new Error('Tài khoản này không có quyền Manager');
      }
      localStorage.removeItem('utetech_admin_token');
      localStorage.setItem('utetech_auth', JSON.stringify(json.data));
      setToken(json.data.access_token);
      setAuthUser(json.data);
      setForbiddenRole('');
    } catch (err: any) {
      notify(err.message, true);
    }
  };

  const handleSaveRow = async (row: ManagerInventoryItem) => {
    try {
      const res = await fetch(`${API_BASE_URL}/manager/inventory/${row.product_id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ stock: Number(row.stock), business_status: row.business_status }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Lỗi cập nhật');
      notify(`Đã cập nhật ${row.sku}: tồn ${row.stock} · ${row.business_status}`);
      loadData(token, statusFilter);
    } catch (err: any) {
      notify(err.message, true);
    }
  };

  const handleSubmitRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockTarget) return;
    try {
      const res = await fetch(`${API_BASE_URL}/manager/restock-requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          product_id: restockTarget.product_id,
          requested_qty: Number(restockQty),
          note: restockNote,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không gửi được yêu cầu');
      setRestockTarget(null);
      setRestockQty(10);
      setRestockNote('');
      notify(`Đã gửi phiếu yêu cầu nhập ${restockQty} sản phẩm lên Admin!`);
      loadData(token, statusFilter);
    } catch (err: any) {
      notify(err.message, true);
    }
  };

  const productTitleMap = useMemo(() => {
    const m: Record<string, string> = {};
    rows.forEach((r) => {
      m[r.product_id] = `${r.sku} — ${r.title}`;
    });
    return m;
  }, [rows]);

  const pendingRestockCount = useMemo(
    () => requests.filter((r) => r.status === 'PENDING').length,
    [requests]
  );

  if (forbiddenRole && !token) {
    return (
      <main className="min-h-screen bg-brand-light flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-red-200 rounded-2xl p-8 shadow-sm space-y-4 text-center">
          <span className="inline-block text-[10px] font-bold tracking-widest uppercase px-2.5 py-1 bg-red-50 text-red-700 rounded">
            403 · KHÔNG CÓ QUYỀN TRUY CẬP
          </span>
          <h1 className="text-xl font-extrabold text-brand-dark">Khu vực dành riêng cho Manager</h1>
          <p className="text-xs text-brand-slate leading-relaxed">
            Bạn đang đăng nhập bằng tài khoản có quyền <strong className="text-brand-dark">{forbiddenRole}</strong>, không được phép truy cập Cổng Quản Lý Cơ Sở.
          </p>
          <div className="flex flex-col sm:flex-row gap-2 pt-2">
            <a
              href="/"
              className="flex-1 py-2.5 bg-brand-accent hover:bg-brand-accentHover text-brand-dark text-xs font-bold rounded-lg"
            >
              Về Trang Cửa Hàng
            </a>
            <button
              onClick={() => {
                localStorage.removeItem('utetech_auth');
                localStorage.removeItem('utetech_admin_token');
                setForbiddenRole('');
              }}
              className="flex-1 py-2.5 border border-brand-slate/30 text-brand-dark text-xs font-semibold rounded-lg hover:bg-brand-light"
            >
              Đăng xuất &amp; đổi tài khoản
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (!token) {
    return (
      <main className="min-h-screen bg-brand-light flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-brand-slate/20 rounded-2xl overflow-hidden shadow-md">
          <div className="bg-brand-dark text-white p-6">
            <div className="flex justify-between items-center mb-2">
              <span className="text-[10px] font-bold tracking-widest uppercase px-2 py-0.5 bg-brand-navy text-brand-accent rounded">
                MANAGER PORTAL
              </span>
              <a href="/" className="text-xs text-brand-light/80 hover:text-brand-accent underline">
                Về cửa hàng
              </a>
            </div>
            <h1 className="text-2xl font-extrabold text-white">Quản Lý Kho Cơ Sở</h1>
            <p className="text-xs text-brand-light/75 mt-1">
              Đăng nhập tài khoản Manager chi nhánh để theo dõi tồn kho, trạng thái kinh doanh và gửi yêu cầu nhập hàng.
            </p>
          </div>

          <div className="p-6 space-y-4">
            {errorMsg && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {errorMsg}
              </div>
            )}
            {message && (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                {message}
              </div>
            )}
            <form onSubmit={handleManagerLogin} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-brand-slate mb-1">Email Manager</label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-brand-light border border-brand-slate/25 rounded-lg text-brand-dark focus:bg-white focus:outline-none focus:border-brand-accent"
                />
              </div>
              <div>
                <label className="block font-semibold text-brand-slate mb-1">Mật khẩu</label>
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Nhập mật khẩu"
                  className="w-full px-3.5 py-2.5 bg-brand-light border border-brand-slate/25 rounded-lg text-brand-dark focus:bg-white focus:outline-none focus:border-brand-accent"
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
              <button
                type="submit"
                className="w-full py-2.5 bg-brand-accent hover:bg-brand-accentHover text-brand-dark font-bold rounded-lg transition"
              >
                Đăng Nhập Manager
              </button>
            </form>

            <ForgotPasswordModal
              isOpen={showForgotModal}
              initialIdentifier={loginEmail}
              onClose={() => setShowForgotModal(false)}
              onResetSuccess={(resetEmail) => {
                setLoginEmail(resetEmail);
                setLoginPassword('');
                notify('Đặt lại mật khẩu thành công! Vui lòng đăng nhập bằng mật khẩu mới.');
              }}
            />

            <div className="pt-3 border-t border-brand-slate/10 text-[11px] text-brand-slate">
              Mẫu: <code className="text-brand-dark font-semibold">manager.q1@utetechstore.com</code> / <code className="text-brand-dark font-semibold">123456</code> hoặc{' '}
              <code className="text-brand-dark font-semibold">manager.td@utetechstore.com</code> / <code className="text-brand-dark font-semibold">123456</code>
            </div>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-brand-light text-brand-dark">
      {/* Sticky Header */}
      <header className="bg-brand-dark text-white border-b border-brand-navy sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <a
              href="/"
              className="w-8 h-8 rounded-lg bg-brand-accent text-brand-dark font-black text-xs flex items-center justify-center"
            >
              UTE
            </a>
            <div>
              <h1 className="text-sm font-bold text-white">Cổng Quản Lý Cơ Sở (Manager)</h1>
              <p className="text-[11px] text-brand-light/75">
                {authUser?.full_name} · Chi nhánh phụ trách:{' '}
                <strong className="text-brand-accent">
                  {storeMeta.name ? `${storeMeta.name} (${storeMeta.code})` : authUser?.store_id || 'Chưa gán chi nhánh'}
                </strong>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/"
              className="px-3 py-1.5 text-xs font-medium border border-brand-slate/50 text-brand-light rounded-lg hover:bg-brand-navy"
            >
              Xem Cửa Hàng
            </a>
            <button
              onClick={() => {
                localStorage.removeItem('utetech_auth');
                localStorage.removeItem('utetech_admin_token');
                setToken('');
                setAuthUser(null);
              }}
              className="px-3 py-1.5 text-xs font-semibold bg-brand-navy hover:bg-brand-slate text-white rounded-lg"
            >
              Đăng Xuất
            </button>
          </div>
        </div>

        {/* Workspace Navigation Tabs */}
        <div className="bg-white text-brand-dark border-t border-brand-slate/15">
          <div className="max-w-7xl mx-auto px-4 flex gap-6 text-xs font-semibold overflow-x-auto no-scrollbar">
            {[
              { id: 'inventory', label: `01. Kho Hàng Cơ Sở (${invTotal.toLocaleString('vi-VN')})` },
              { id: 'restocks', label: `02. Phiếu Yêu Cầu Nhập Hàng (${requests.length})` },
              { id: 'customers', label: `03. Khách Hàng Chi Nhánh (${customers.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                className={`py-3 border-b-2 transition whitespace-nowrap ${
                  activeTab === tab.id
                    ? 'border-brand-accent text-brand-dark font-bold'
                    : 'border-transparent text-brand-slate hover:text-brand-dark'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
        {message && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium">
            {message}
          </div>
        )}
        {errorMsg && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
            {errorMsg}
          </div>
        )}

        {/* Branch KPI Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-brand-slate/15 border-t-2 border-t-brand-accent rounded-xl p-4 shadow-sm">
            <span className="text-[10px] font-bold text-brand-slate uppercase tracking-wider">MÃ SP TRONG DANH SÁCH</span>
            <p className="text-2xl font-extrabold text-brand-dark mt-1">{invTotal.toLocaleString('vi-VN')}</p>
            <p className="text-[11px] text-brand-slate mt-0.5">Theo bộ lọc hiện tại</p>
          </div>
          <div className="bg-white border border-brand-slate/15 border-t-2 border-t-brand-accent rounded-xl p-4 shadow-sm">
            <span className="text-[10px] font-bold text-brand-slate uppercase tracking-wider">SẮP HẾT TRÊN TRANG NÀY</span>
            <p className="text-2xl font-extrabold text-amber-700 mt-1">
              {rows.filter((r) => r.stock <= 5).length}
            </p>
            <p className="text-[11px] text-brand-slate mt-0.5">Tồn cơ sở ≤ 5 sản phẩm</p>
          </div>
          <div className="bg-white border border-brand-slate/15 border-t-2 border-t-brand-accent rounded-xl p-4 shadow-sm">
            <span className="text-[10px] font-bold text-brand-slate uppercase tracking-wider">PHIẾU CHỜ ADMIN DUYỆT</span>
            <p className="text-2xl font-extrabold text-brand-dark mt-1">{pendingRestockCount}</p>
            <p className="text-[11px] text-brand-slate mt-0.5">Tổng đã gửi: {requests.length} phiếu</p>
          </div>
          <div className="bg-white border border-brand-slate/15 border-t-2 border-t-brand-accent rounded-xl p-4 shadow-sm">
            <span className="text-[10px] font-bold text-brand-slate uppercase tracking-wider">KHÁCH HÀNG CHI NHÁNH</span>
            <p className="text-2xl font-extrabold text-brand-dark mt-1">{customers.length}</p>
            <p className="text-[11px] text-brand-slate mt-0.5">Đã đăng ký hoặc đặt đơn</p>
          </div>
        </div>

        {/* TAB 1: INVENTORY */}
        {activeTab === 'inventory' && (
          <div className="space-y-4">
            {/* Filter & Search Bar */}
            <div className="bg-white border border-brand-slate/15 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-sm">
              <div className="flex flex-wrap gap-2 text-xs">
                {[
                  { id: 'ALL', label: 'Tất cả trạng thái' },
                  { id: 'ACTIVE', label: 'Đang bán (ACTIVE)' },
                  { id: 'PAUSED', label: 'Tạm ngưng (PAUSED)' },
                  { id: 'DISCONTINUED', label: 'Ngừng KD (DISCONTINUED)' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setStatusFilter(f.id);
                      setInvPage(1);
                    }}
                    className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                      statusFilter === f.id
                        ? 'bg-brand-dark text-brand-accent'
                        : 'bg-brand-light text-brand-slate hover:text-brand-dark hover:bg-brand-slate/15'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setInvPage(1);
                  setAppliedSearch(searchQuery);
                }}
                className="flex gap-2 w-full lg:w-auto"
              >
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm theo SKU hoặc tên sản phẩm..."
                  className="flex-1 lg:w-64 px-3.5 py-2 bg-brand-light border border-brand-slate/25 rounded-lg text-xs text-brand-dark focus:bg-white focus:outline-none focus:border-brand-accent"
                />
                <button
                  type="submit"
                  className="px-4 py-2 bg-brand-accent hover:bg-brand-accentHover text-brand-dark text-xs font-bold rounded-lg transition"
                >
                  Tìm
                </button>
                {appliedSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setAppliedSearch('');
                      setInvPage(1);
                    }}
                    className="px-3 py-2 border border-brand-slate/25 text-xs rounded-lg hover:bg-brand-light"
                  >
                    Xóa
                  </button>
                )}
              </form>
            </div>

            {/* Inventory Table */}
            <div className="bg-white border border-brand-slate/15 rounded-xl overflow-hidden shadow-sm">
              <div className="p-4 border-b border-brand-slate/15 flex flex-wrap justify-between items-center gap-2">
                <h2 className="text-sm font-bold text-brand-dark">
                  Bảng Tồn Kho Cơ Sở ({invTotal.toLocaleString('vi-VN')} sản phẩm)
                </h2>
                {loading && <span className="text-xs text-brand-slate animate-pulse">Đang tải dữ liệu...</span>}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-brand-light border-b border-brand-slate/15 text-brand-slate uppercase text-[10px]">
                    <tr>
                      <th className="px-4 py-3 whitespace-nowrap">SKU</th>
                      <th className="px-4 py-3 min-w-[220px]">Sản phẩm</th>
                      <th className="px-4 py-3 text-right whitespace-nowrap">Giá bán</th>
                      <th className="px-4 py-3 whitespace-nowrap">Tồn cơ sở</th>
                      <th className="px-4 py-3 whitespace-nowrap">Trạng thái kinh doanh</th>
                      <th className="px-4 py-3 text-right whitespace-nowrap">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-slate/10">
                    {rows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-brand-slate">
                          Không tìm thấy sản phẩm khớp bộ lọc hiện tại tại chi nhánh.
                        </td>
                      </tr>
                    ) : (
                      rows.map((r) => (
                        <tr key={r.product_id} className="hover:bg-brand-light/50">
                          <td className="px-4 py-3 font-mono font-semibold text-brand-slate whitespace-nowrap">
                            {r.sku}
                          </td>
                          <td className="px-4 py-3 font-medium text-brand-dark max-w-sm">
                            <div className="line-clamp-2">{r.title}</div>
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-brand-dark whitespace-nowrap">
                            {formatCurrency(r.price)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                min={0}
                                value={r.stock}
                                onChange={(e) =>
                                  setRows((prev) =>
                                    prev.map((x) =>
                                      x.product_id === r.product_id ? { ...x, stock: Number(e.target.value) } : x
                                    )
                                  )
                                }
                                className="w-20 px-2 py-1 bg-brand-light border border-brand-slate/25 rounded text-center font-bold text-brand-dark focus:bg-white focus:border-brand-accent focus:outline-none"
                              />
                              {r.stock === 0 ? (
                                <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold">
                                  Hết
                                </span>
                              ) : r.stock <= 5 ? (
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                                  Thấp
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <select
                              value={r.business_status}
                              onChange={(e) =>
                                setRows((prev) =>
                                  prev.map((x) =>
                                    x.product_id === r.product_id
                                      ? { ...x, business_status: e.target.value as ManagerInventoryItem['business_status'] }
                                      : x
                                  )
                                )
                              }
                              className={`px-2.5 py-1 border rounded-lg font-semibold ${
                                r.business_status === 'DISCONTINUED'
                                  ? 'border-red-300 bg-red-50 text-red-800'
                                  : r.business_status === 'PAUSED'
                                  ? 'border-amber-300 bg-amber-50 text-amber-800'
                                  : 'border-brand-slate/25 bg-white text-brand-dark'
                              }`}
                            >
                              <option value="ACTIVE">ACTIVE (Đang bán)</option>
                              <option value="PAUSED">PAUSED (Tạm ngưng)</option>
                              <option value="DISCONTINUED">DISCONTINUED (Ngừng KD)</option>
                            </select>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                            <button
                              type="button"
                              onClick={() => handleSaveRow(r)}
                              className="px-3 py-1.5 bg-brand-dark text-white rounded-lg text-[11px] font-semibold hover:bg-brand-navy transition"
                            >
                              Lưu
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRestockTarget(r);
                                setRestockQty(15);
                                setRestockNote('');
                              }}
                              className="px-3 py-1.5 bg-brand-accent hover:bg-brand-accentHover text-brand-dark rounded-lg text-[11px] font-bold transition"
                            >
                              + Yêu cầu nhập
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {invTotal > INV_PAGE_SIZE && (
                <div className="p-4 border-t border-brand-slate/15 bg-brand-light flex flex-wrap items-center justify-between gap-3 text-xs text-brand-slate">
                  <span>
                    Hiển thị {(invPage - 1) * INV_PAGE_SIZE + 1} – {Math.min(invPage * INV_PAGE_SIZE, invTotal)} trên tổng{' '}
                    <strong className="text-brand-dark">{invTotal.toLocaleString('vi-VN')}</strong> sản phẩm
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={invPage <= 1 || loading}
                      onClick={() => setInvPage((p) => Math.max(1, p - 1))}
                      className="px-3 py-1.5 border border-brand-slate/25 bg-white text-brand-dark rounded-lg font-semibold hover:border-brand-accent disabled:opacity-40"
                    >
                      ← Trang trước
                    </button>
                    <span className="font-mono font-bold text-brand-dark">
                      Trang {invPage} / {Math.ceil(invTotal / INV_PAGE_SIZE)}
                    </span>
                    <button
                      type="button"
                      disabled={invPage * INV_PAGE_SIZE >= invTotal || loading}
                      onClick={() => setInvPage((p) => p + 1)}
                      className="px-3 py-1.5 border border-brand-slate/25 bg-white text-brand-dark rounded-lg font-semibold hover:border-brand-accent disabled:opacity-40"
                    >
                      Trang sau →
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: RESTOCK REQUESTS SENT HISTORY */}
        {activeTab === 'restocks' && (
          <div className="bg-white border border-brand-slate/15 rounded-xl overflow-hidden shadow-sm">
            <div className="p-4 border-b border-brand-slate/15 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-brand-dark">
                  Phiếu Yêu Cầu Nhập Hàng Đã Gửi ({requests.length})
                </h2>
                <p className="text-xs text-brand-slate mt-0.5">
                  Theo dõi trạng thái phê duyệt từ Quản trị viên chuỗi (PENDING / APPROVED / REJECTED).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('inventory')}
                className="px-3 py-1.5 bg-brand-accent hover:bg-brand-accentHover text-brand-dark text-xs font-bold rounded-lg"
              >
                Chọn sản phẩm để xin nhập
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-brand-light border-b border-brand-slate/15 text-brand-slate uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3 min-w-[220px]">Sản phẩm</th>
                    <th className="px-4 py-3 text-center whitespace-nowrap">Số lượng xin nhập</th>
                    <th className="px-4 py-3">Ghi chú</th>
                    <th className="px-4 py-3 whitespace-nowrap">Trạng thái duyệt</th>
                    <th className="px-4 py-3 whitespace-nowrap">Ngày tạo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-slate/10">
                  {requests.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-brand-slate">
                        Chưa có phiếu yêu cầu nhập hàng nào được gửi từ chi nhánh này.
                      </td>
                    </tr>
                  ) : (
                    requests.map((req) => (
                      <tr key={req.id} className="hover:bg-brand-light/50">
                        <td className="px-4 py-3 font-medium text-brand-dark">
                          {req.product_sku && req.product_title
                            ? `${req.product_sku} — ${req.product_title}`
                            : productTitleMap[req.product_id] || req.product_id}
                        </td>
                        <td className="px-4 py-3 text-center font-bold text-brand-dark whitespace-nowrap">
                          {req.requested_qty}
                        </td>
                        <td className="px-4 py-3 text-brand-slate">{req.note || '—'}</td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              req.status === 'APPROVED'
                                ? 'bg-emerald-100 text-emerald-800'
                                : req.status === 'REJECTED'
                                ? 'bg-red-100 text-red-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {req.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-brand-slate whitespace-nowrap">
                          {req.created_at.slice(0, 16).replace('T', ' ')}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: BRANCH CUSTOMERS */}
        {activeTab === 'customers' && (
          <div className="bg-white border border-brand-slate/15 rounded-xl overflow-hidden shadow-sm">
            <div className="p-4 border-b border-brand-slate/15">
              <h2 className="text-sm font-bold text-brand-dark">
                Danh Sách Khách Hàng Chi Nhánh ({customers.length})
              </h2>
              <p className="mt-1 text-xs text-brand-slate">
                Khách hàng đã đăng ký hoặc phát sinh đơn hàng tại cơ sở đang quản lý.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-brand-light border-b border-brand-slate/15 text-brand-slate uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3 whitespace-nowrap">Khách hàng</th>
                    <th className="px-4 py-3 whitespace-nowrap">Liên hệ</th>
                    <th className="px-4 py-3 text-center whitespace-nowrap">Số đơn</th>
                    <th className="px-4 py-3 text-right whitespace-nowrap">Tổng chi tiêu</th>
                    <th className="px-4 py-3 whitespace-nowrap">Đơn gần nhất</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-slate/10">
                  {customers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-brand-slate">
                        Chưa có thông tin khách hàng phát sinh tại chi nhánh này.
                      </td>
                    </tr>
                  ) : (
                    customers.map((customer) => (
                      <tr key={customer.user_id || customer.email} className="hover:bg-brand-light/50">
                        <td className="px-4 py-3 font-semibold text-brand-dark whitespace-nowrap">
                          {customer.full_name}
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-brand-dark">{customer.email}</div>
                          <div className="text-brand-slate">{customer.phone || 'Chưa cập nhật SĐT'}</div>
                        </td>
                        <td className="px-4 py-3 text-center font-bold text-brand-dark">{customer.order_count}</td>
                        <td className="px-4 py-3 text-right font-bold text-brand-dark whitespace-nowrap">
                          {formatCurrency(customer.total_spent)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-mono font-semibold text-brand-dark">
                            {customer.last_order_code || 'Chưa có đơn'}
                          </div>
                          <div className="text-brand-slate">
                            {customer.order_status || (customer.is_verified ? 'Đã xác thực OTP' : 'Chờ xác thực')}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Restock Modal */}
      {restockTarget && (
        <div
          className="fixed inset-0 z-50 bg-brand-dark/60 backdrop-blur-sm flex items-center justify-center p-4"
          onMouseDown={() => setRestockTarget(null)}
        >
          <div
            className="bg-white rounded-2xl border border-brand-slate/20 w-full max-w-md overflow-hidden shadow-2xl"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-brand-dark text-white">
              <h3 className="text-sm font-bold">Gửi Yêu Cầu Nhập Hàng Lên Admin</h3>
            </div>
            <div className="p-6 space-y-4">
              <div className="p-3 rounded-lg bg-brand-light border border-brand-slate/15 text-xs text-brand-slate">
                Sản phẩm: <strong className="text-brand-dark">{restockTarget.title}</strong>
                <div className="mt-1">
                  Mã SKU: <code className="font-mono font-semibold text-brand-dark">{restockTarget.sku}</code> · Tồn hiện tại:{' '}
                  <strong className="text-brand-dark">{restockTarget.stock}</strong>
                </div>
              </div>
              <form onSubmit={handleSubmitRestock} className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-brand-slate mb-1">Số lượng cần xin nhập *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={restockQty}
                    onChange={(e) => setRestockQty(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-brand-light border border-brand-slate/25 rounded-lg text-brand-dark font-bold focus:bg-white focus:border-brand-accent focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-brand-slate mb-1">Lý do / Ghi chú gửi Admin</label>
                  <textarea
                    rows={3}
                    value={restockNote}
                    onChange={(e) => setRestockNote(e.target.value)}
                    placeholder="VD: Cơ sở sắp hết hàng, cần bổ sung gấp cho cuối tuần..."
                    className="w-full px-3 py-2 bg-brand-light border border-brand-slate/25 rounded-lg text-brand-dark focus:bg-white focus:border-brand-accent focus:outline-none"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setRestockTarget(null)}
                    className="px-4 py-2 border border-brand-slate/30 rounded-lg hover:bg-brand-light"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-brand-accent hover:bg-brand-accentHover text-brand-dark font-bold rounded-lg transition"
                  >
                    Gửi Phiếu Yêu Cầu
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
