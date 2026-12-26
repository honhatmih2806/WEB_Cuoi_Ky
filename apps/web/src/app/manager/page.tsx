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
      if (json.data.role !== 'MANAGER' && json.data.role !== 'ADMIN') {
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
      notify(`Đã gửi phiếu yêu cầu nhập ${restockQty} máy cho Admin!`);
      loadData(token, statusFilter);
    } catch (err: any) {
      notify(err.message, true);
    }
  };

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => r.title.toLowerCase().includes(q) || r.sku.toLowerCase().includes(q));
  }, [rows, searchQuery]);

  const productTitleMap = useMemo(() => {
    const m: Record<string, string> = {};
    rows.forEach((r) => { m[r.product_id] = `${r.sku} — ${r.title}`; });
    return m;
  }, [rows]);

  if (forbiddenRole && !token) {
    return (
      <main className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-red-200 rounded-2xl p-8 shadow-sm space-y-4 text-center">
          <span className="inline-block text-[10px] font-bold tracking-widest uppercase px-2.5 py-1 bg-red-50 text-red-700 rounded">
            403 · KHÔNG CÓ QUYỀN TRUY CẬP
          </span>
          <h1 className="text-xl font-extrabold text-gray-950">Khu vực dành riêng cho Manager</h1>
          <p className="text-xs text-gray-600 leading-relaxed">
            Bạn đang đăng nhập bằng tài khoản có quyền <strong>{forbiddenRole}</strong>, không được phép truy cập Cổng Quản Lý Cơ Sở.
          </p>
          <div className="flex flex-col sm:flex-row gap-2 pt-2">
            <a href="/" className="flex-1 py-2.5 bg-gray-950 text-white text-xs font-semibold rounded-lg hover:bg-black">
              Về Trang Cửa Hàng
            </a>
            <button
              onClick={() => {
                localStorage.removeItem('utetech_auth');
                localStorage.removeItem('utetech_admin_token');
                setForbiddenRole('');
              }}
              className="flex-1 py-2.5 border border-gray-300 text-gray-800 text-xs font-semibold rounded-lg hover:bg-gray-50"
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
      <main className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-gray-200 rounded-2xl p-8 shadow-sm space-y-5">
          <div>
            <div className="flex justify-between items-center mb-2">
              <span className="text-[10px] font-bold tracking-widest uppercase px-2 py-0.5 bg-gray-100 text-gray-700 rounded">
                MANAGER PORTAL
              </span>
              <a href="/" className="text-xs text-gray-500 hover:text-black underline">Về cửa hàng</a>
            </div>
            <h1 className="text-2xl font-extrabold text-gray-950">Quản Lý Kho Cơ Sở</h1>
            <p className="text-xs text-gray-500 mt-1">Đăng nhập tài khoản Manager chi nhánh để quản lý tồn kho, trạng thái ngừng bán và gửi yêu cầu nhập hàng.</p>
          </div>
          {errorMsg && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{errorMsg}</div>}
          <form onSubmit={handleManagerLogin} className="space-y-4 text-xs">
            <div>
              <label className="block font-semibold mb-1">Email Manager</label>
              <input type="email" required value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} className="w-full px-3.5 py-2.5 border border-gray-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Mật khẩu</label>
              <input type="password" required value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)} placeholder="Nhập mật khẩu" className="w-full px-3.5 py-2.5 border border-gray-300 rounded-lg" />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowForgotModal(true)}
                className="text-xs font-medium text-gray-600 hover:text-gray-950 underline underline-offset-2"
              >
                Quên mật khẩu?
              </button>
            </div>
            <button type="submit" className="w-full py-2.5 bg-gray-950 text-white font-semibold rounded-lg">Đăng Nhập Manager</button>
          </form>
          {message && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">{message}</div>}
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
          <div className="pt-3 border-t border-gray-100 text-[11px] text-gray-500">
            Mẫu: <code>manager.q1@utetechstore.com</code> / <code>123456</code> hoặc <code>manager.td@utetechstore.com</code> / <code>123456</code>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#F8F9FA] text-gray-950">
      <header className="bg-white border-b border-gray-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <a href="/" className="w-8 h-8 rounded bg-gray-950 text-white font-black text-xs flex items-center justify-center">UTE</a>
            <div>
              <h1 className="text-sm font-bold text-gray-950">Cổng Quản Lý Cơ Sở (Manager)</h1>
              <p className="text-[11px] text-gray-500">
                {authUser?.full_name} · Chi nhánh đang quản lý:{' '}
                <strong>
                  {storeMeta.name ? `${storeMeta.name} (${storeMeta.code})` : authUser?.store_id || 'Chưa gán chi nhánh'}
                </strong>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a href="/" className="px-3 py-1.5 text-xs font-medium border border-gray-300 rounded-lg hover:bg-gray-50">Xem Cửa Hàng</a>
            <button
              onClick={() => {
                localStorage.removeItem('utetech_auth');
                localStorage.removeItem('utetech_admin_token');
                setToken('');
                setAuthUser(null);
              }}
              className="px-3 py-1.5 text-xs font-medium bg-gray-100 hover:bg-gray-200 rounded-lg"
            >
              Đăng Xuất
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
        {message && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium">{message}</div>}
        {errorMsg && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">{errorMsg}</div>}

        {/* Filter & Search Bar */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2 text-xs">
            {[
              { id: 'ALL', label: 'Tất cả sản phẩm' },
              { id: 'ACTIVE', label: 'Đang bán (ACTIVE)' },
              { id: 'PAUSED', label: 'Tạm ngưng (PAUSED)' },
              { id: 'DISCONTINUED', label: 'Dừng bán / Ngừng KD (DISCONTINUED)' },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => {
                  setStatusFilter(f.id);
                  setInvPage(1);
                }}
                className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                  statusFilter === f.id ? 'bg-gray-950 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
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
            className="flex gap-2 w-full sm:w-auto"
          >
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm theo SKU hoặc tên sản phẩm..."
              className="flex-1 sm:w-64 px-3.5 py-2 border border-gray-300 rounded-lg text-xs"
            />
            <button
              type="submit"
              className="px-3.5 py-2 bg-gray-950 text-white text-xs font-semibold rounded-lg hover:bg-black"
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
                className="px-2.5 py-2 border border-gray-300 text-xs rounded-lg hover:bg-gray-50"
              >
                Xóa
              </button>
            )}
          </form>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-gray-200">
            <h2 className="text-sm font-bold text-gray-950">Thông Tin Khách Hàng Tạm Lưu ({customers.length})</h2>
            <p className="mt-1 text-xs text-gray-500">Khách đã đăng ký hoặc phát sinh đơn tại chi nhánh này.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase text-[10px]"><tr><th className="px-4 py-3">Khách hàng</th><th className="px-4 py-3">Liên hệ</th><th className="px-4 py-3 text-center">Đơn hàng</th><th className="px-4 py-3 text-right">Đã chi</th><th className="px-4 py-3">Đơn gần nhất</th></tr></thead>
              <tbody className="divide-y divide-gray-100">
                {customers.length === 0 ? <tr><td colSpan={5} className="px-4 py-8 text-center text-gray-500">Chưa có thông tin khách hàng tại chi nhánh.</td></tr> : customers.map((customer) => <tr key={customer.user_id || customer.email}><td className="px-4 py-3 font-semibold">{customer.full_name}</td><td className="px-4 py-3"><div>{customer.email}</div><div className="text-gray-500">{customer.phone || 'Chưa có số điện thoại'}</div></td><td className="px-4 py-3 text-center font-semibold">{customer.order_count}</td><td className="px-4 py-3 text-right font-semibold">{formatCurrency(customer.total_spent)}</td><td className="px-4 py-3"><div>{customer.last_order_code || 'Chưa có đơn'}</div><div className="text-gray-500">{customer.order_status || (customer.is_verified ? 'Đã xác thực' : 'Chờ xác thực')}</div></td></tr>)}
              </tbody>
            </table>
          </div>
        </div>

        {/* Inventory Table */}
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-gray-200 flex justify-between items-center">
            <h2 className="text-sm font-bold text-gray-950">Kho Hàng Cơ Sở ({invTotal.toLocaleString('vi-VN')} sản phẩm)</h2>
            {loading && <span className="text-xs text-gray-400">Đang tải...</span>}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3">SKU</th>
                  <th className="px-4 py-3">Sản phẩm</th>
                  <th className="px-4 py-3 text-right">Giá bán</th>
                  <th className="px-4 py-3">Tồn cơ sở</th>
                  <th className="px-4 py-3">Trạng thái kinh doanh</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.map((r) => (
                  <tr key={r.product_id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-mono font-semibold text-gray-700">{r.sku}</td>
                    <td className="px-4 py-3 font-medium text-gray-950 max-w-xs">{r.title}</td>
                    <td className="px-4 py-3 text-right font-semibold">{formatCurrency(r.price)}</td>
                    <td className="px-4 py-3">
                      <input
                        type="number"
                        min={0}
                        value={r.stock}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((x) => (x.product_id === r.product_id ? { ...x, stock: Number(e.target.value) } : x))
                          )
                        }
                        className="w-20 px-2 py-1 border border-gray-300 rounded text-center font-bold"
                      />
                    </td>
                    <td className="px-4 py-3">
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
                        className={`px-2 py-1 border rounded font-semibold ${
                          r.business_status === 'DISCONTINUED'
                            ? 'border-red-300 bg-red-50 text-red-800'
                            : r.business_status === 'PAUSED'
                            ? 'border-amber-300 bg-amber-50 text-amber-800'
                            : 'border-gray-300 bg-white text-gray-900'
                        }`}
                      >
                        <option value="ACTIVE">ACTIVE (Đang bán)</option>
                        <option value="PAUSED">PAUSED (Tạm ngưng)</option>
                        <option value="DISCONTINUED">DISCONTINUED (Dừng bán)</option>
                      </select>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                      <button
                        onClick={() => handleSaveRow(r)}
                        className="px-2.5 py-1 bg-gray-950 text-white rounded text-[11px] font-semibold hover:bg-black"
                      >
                        Lưu
                      </button>
                      <button
                        onClick={() => {
                          setRestockTarget(r);
                          setRestockQty(15);
                          setRestockNote('');
                        }}
                        className="px-2.5 py-1 border border-gray-300 text-gray-800 rounded text-[11px] font-semibold hover:bg-gray-100"
                      >
                        Yêu cầu nhập
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {invTotal > INV_PAGE_SIZE && (
            <div className="p-4 border-t border-gray-200 bg-gray-50 flex flex-wrap items-center justify-between gap-3 text-xs text-gray-600">
              <span>
                Hiển thị {(invPage - 1) * INV_PAGE_SIZE + 1} – {Math.min(invPage * INV_PAGE_SIZE, invTotal)} trên tổng{' '}
                <strong>{invTotal.toLocaleString('vi-VN')}</strong> sản phẩm
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={invPage <= 1 || loading}
                  onClick={() => setInvPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 border border-gray-300 bg-white rounded-lg font-semibold hover:bg-gray-100 disabled:opacity-40"
                >
                  ← Trang trước
                </button>
                <span className="font-mono font-bold text-gray-900">
                  Trang {invPage} / {Math.ceil(invTotal / INV_PAGE_SIZE)}
                </span>
                <button
                  type="button"
                  disabled={invPage * INV_PAGE_SIZE >= invTotal || loading}
                  onClick={() => setInvPage((p) => p + 1)}
                  className="px-3 py-1.5 border border-gray-300 bg-white rounded-lg font-semibold hover:bg-gray-100 disabled:opacity-40"
                >
                  Trang sau →
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Restock Requests Sent History */}
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-gray-200">
            <h2 className="text-sm font-bold text-gray-950">Phiếu Yêu Cầu Nhập Hàng Đã Gửi ({requests.length})</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3">Sản phẩm</th>
                  <th className="px-4 py-3 text-center">Số lượng xin nhập</th>
                  <th className="px-4 py-3">Ghi chú</th>
                  <th className="px-4 py-3">Trạng thái duyệt</th>
                  <th className="px-4 py-3">Ngày tạo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {requests.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-gray-500">Chưa có phiếu yêu cầu nhập hàng nào.</td>
                  </tr>
                ) : (
                  requests.map((req) => (
                    <tr key={req.id}>
                      <td className="px-4 py-3 font-medium text-gray-950">
                        {req.product_sku && req.product_title
                          ? `${req.product_sku} — ${req.product_title}`
                          : productTitleMap[req.product_id] || req.product_id}
                      </td>
                      <td className="px-4 py-3 text-center font-bold">{req.requested_qty}</td>
                      <td className="px-4 py-3 text-gray-600">{req.note || '—'}</td>
                      <td className="px-4 py-3">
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
                      <td className="px-4 py-3 text-gray-500">{req.created_at.slice(0, 16).replace('T', ' ')}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Restock Modal */}
      {restockTarget && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-gray-200 w-full max-w-md p-6 space-y-4">
            <h3 className="text-sm font-bold text-gray-950">Gửi Yêu Cầu Nhập Hàng Lên Admin</h3>
            <p className="text-xs text-gray-600">
              Sản phẩm: <strong>{restockTarget.title}</strong> ({restockTarget.sku})
            </p>
            <form onSubmit={handleSubmitRestock} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Số lượng cần nhập</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={restockQty}
                  onChange={(e) => setRestockQty(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Lý do / Ghi chú</label>
                <textarea
                  rows={3}
                  value={restockNote}
                  onChange={(e) => setRestockNote(e.target.value)}
                  placeholder="VD: Cơ sở sắp hết hàng, cần bổ sung gấp cho cuối tuần..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setRestockTarget(null)} className="px-4 py-2 border border-gray-300 rounded-lg">
                  Hủy
                </button>
                <button type="submit" className="px-4 py-2 bg-gray-950 text-white font-semibold rounded-lg">
                  Gửi Phiếu Yêu Cầu
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
