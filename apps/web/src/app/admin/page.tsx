'use client';

import React, { useState, useEffect } from 'react';
import {
  fetchAdminDashboard,
  fetchAdminWarehouse,
  createAdminProduct,
  updateAdminProductStock,
  deleteAdminProduct,
  fetchAdminOrders,
  updateAdminOrderStatus,
  fetchAdminCrawlStatus,
} from '../../services/api';
import { formatCurrency } from '../../components/ProductCard';
import { ForgotPasswordModal } from '../../components/ForgotPasswordModal';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

interface LowStockItem {
  id: string;
  sku: string;
  title: string;
  stock: number;
  price: number;
  category_name: string;
  status_label: string;
}

interface WarehouseItem {
  id: string;
  sku: string;
  title: string;
  brand_name: string | null;
  category_name: string | null;
  price: number;
  original_price: number;
  stock: number;
  inventory_value: number;
  thumbnail: string;
  badge: string | null;
}

interface AdminOrderItem {
  product_title: string;
  product_sku: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
}

interface AdminOrder {
  id: string;
  order_code: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  shipping_address: string;
  payment_method: string;
  order_status: string;
  total_amount: number;
  discount_amount: number;
  final_amount: number;
  voucher_code: string | null;
  created_at: string;
  items: AdminOrderItem[];
}

export default function AdminWarehousePage() {
  const [token, setToken] = useState<string>('');
  const [forbiddenRole, setForbiddenRole] = useState<string>('');
  const [username, setUsername] = useState<string>('admin@utetechstore.com');
  const [password, setPassword] = useState<string>('');
  const [loginError, setLoginError] = useState<string>('');
  const [loginSuccess, setLoginSuccess] = useState<string>('');
  const [showForgotModal, setShowForgotModal] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<
    'overview' | 'warehouse' | 'orders' | 'crawler' | 'stores' | 'imports' | 'restocks'
  >('overview');
  const [crawlStatus, setCrawlStatus] = useState<any>(null);
  const [stores, setStores] = useState<any[]>([]);
  const [newStore, setNewStore] = useState({ code: '', name: '', address: '', phone: '', is_active: true });
  const [imports, setImports] = useState<any[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<string>('');
  const [importItems, setImportItems] = useState<any[]>([]);
  const [restocks, setRestocks] = useState<any[]>([]);

  // Data states
  const [dashboard, setDashboard] = useState<any>(null);
  const [warehouse, setWarehouse] = useState<WarehouseItem[]>([]);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<string>('price_desc');
  const [loading, setLoading] = useState<boolean>(false);
  const [toast, setToast] = useState<string>('');

  // Inline edit buffer: { [productId]: { stock, price } }
  const [editMap, setEditMap] = useState<Record<string, { stock: number; price: number }>>({});

  // Add Product Modal
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [newProd, setNewProd] = useState({
    title: '',
    sku: '',
    brand_slug: 'apple',
    category_slug: 'laptops',
    price: 25000000,
    original_price: 27990000,
    stock: 10,
    thumbnail: 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=800&auto=format&fit=crop&q=80',
    brief_desc: '',
    badge: 'MỚI VỀ',
  });

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  useEffect(() => {
    localStorage.removeItem('utetech_admin_token');
    const unified = localStorage.getItem('utetech_auth');
    if (unified) {
      try {
        const parsed = JSON.parse(unified);
        if (parsed?.access_token) {
          if (parsed.role === 'ADMIN' || parsed.role === 'SUPERADMIN') {
            setToken(parsed.access_token);
            setForbiddenRole('');
          } else {
            setForbiddenRole(parsed.role || 'USER');
          }
        }
      } catch {
        localStorage.removeItem('utetech_auth');
      }
    }
  }, []);

  const loadAll = async (authToken: string, q = searchQuery, s = sortBy) => {
    setLoading(true);
    try {
      const headers = { Authorization: `Bearer ${authToken}` };
      const [dashData, whData, ordData, storeData, importData, restockData] = await Promise.all([
        fetchAdminDashboard(authToken),
        fetchAdminWarehouse(authToken, q, s),
        fetchAdminOrders(authToken),
        fetch(`${API_BASE}/admin/stores`, { headers }).then((r) => (r.ok ? r.json() : null)).then((j) => j?.data ?? j ?? []).catch(() => []),
        fetch(`${API_BASE}/admin/imports`, { headers }).then((r) => (r.ok ? r.json() : null)).then((j) => j?.data ?? j ?? []).catch(() => []),
        fetch(`${API_BASE}/admin/restock-requests`, { headers }).then((r) => (r.ok ? r.json() : null)).then((j) => j?.data ?? j ?? []).catch(() => []),
      ]);
      setDashboard(dashData);
      setWarehouse(whData);
      setOrders(ordData);
      setStores(Array.isArray(storeData) ? storeData : []);
      setImports(Array.isArray(importData) ? importData : []);
      setRestocks(Array.isArray(restockData) ? restockData : []);

      const initialEdits: Record<string, { stock: number; price: number }> = {};
      whData.forEach((item: WarehouseItem) => {
        initialEdits[item.id] = { stock: item.stock, price: item.price };
      });
      setEditMap(initialEdits);
    } catch (err: any) {
      if (String(err.message).includes('hết hạn') || String(err.message).includes('Quyền') || String(err.message).includes('đăng nhập') || String(err.message).includes('Chỉ Admin')) {
        localStorage.removeItem('utetech_auth');
        localStorage.removeItem('utetech_admin_token');
        setToken('');
      }
      notify(err.message || 'Không thể tải dữ liệu');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) loadAll(token, searchQuery, sortBy);
  }, [token, sortBy]);

  useEffect(() => {
    if (!token || activeTab !== 'crawler') return;
    const poll = () => {
      fetchAdminCrawlStatus(token).then(setCrawlStatus).catch(() => {});
    };
    poll();
    const id = setInterval(poll, 2000);
    return () => clearInterval(id);
  }, [token, activeTab]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    try {
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: username.trim(), password }),
      });
      const raw = await res.json();
      const data = raw?.data ?? raw;
      if (!res.ok || raw?.success === false) {
        throw new Error(raw?.error?.message || raw?.detail || 'Sai thông tin đăng nhập');
      }
      if (data.role !== 'ADMIN' && data.role !== 'SUPERADMIN') throw new Error('Tài khoản này không có quyền Admin');
      localStorage.removeItem('utetech_admin_token');
      localStorage.setItem('utetech_auth', JSON.stringify(data));
      setToken(data.access_token);
      setForbiddenRole('');
    } catch (err: any) {
      setLoginError(err.message || 'Sai thông tin đăng nhập');
    }
  };

  const handleCreateStore = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch(`${API_BASE}/admin/stores`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(newStore),
      });
      const raw = await res.json();
      if (!res.ok || raw?.success === false) {
        throw new Error(raw?.error?.message || raw?.detail || 'Không thể tạo chi nhánh');
      }
      setNewStore({ code: '', name: '', address: '', phone: '', is_active: true });
      notify('Đã thêm chi nhánh mới vào chuỗi');
      loadAll(token);
    } catch (err: any) {
      notify(err.message);
    }
  };

  const handleTriggerAutoImport = async () => {
    try {
      const res = await fetch(`${API_BASE}/admin/imports/auto`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const raw = await res.json();
      const data = raw?.data ?? raw;
      if (!res.ok || raw?.success === false) {
        throw new Error(raw?.error?.message || raw?.detail || 'Không thể kích hoạt nhập kho tự động');
      }
      notify(data?.message || 'Đã kích hoạt nhập kho tự động');
      loadAll(token);
    } catch (err: any) {
      notify(err.message);
    }
  };

  const handleSelectBatch = async (batchId: string) => {
    setSelectedBatchId(batchId);
    try {
      const res = await fetch(`${API_BASE}/admin/imports/${batchId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const raw = await res.json();
      const items = raw?.data?.items ?? raw?.data ?? raw;
      setImportItems(Array.isArray(items) ? items : []);
    } catch {
      setImportItems([]);
    }
  };

  const handleReviewRestock = async (reqId: string, status: 'APPROVED' | 'REJECTED') => {
    try {
      const res = await fetch(`${API_BASE}/admin/restock-requests/${reqId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status }),
      });
      const raw = await res.json();
      if (!res.ok || raw?.success === false) {
        throw new Error(raw?.error?.message || raw?.detail || 'Lỗi duyệt yêu cầu');
      }
      notify(`Đã cập nhật yêu cầu thành ${status}`);
      loadAll(token);
    } catch (err: any) {
      notify(err.message);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('utetech_auth');
    localStorage.removeItem('utetech_admin_token');
    setToken('');
    setForbiddenRole('');
  };

  const handleSearchWarehouse = (e: React.FormEvent) => {
    e.preventDefault();
    if (token) loadAll(token, searchQuery, sortBy);
  };

  const handleSaveStockPrice = async (item: WarehouseItem) => {
    const edited = editMap[item.id];
    if (!edited) return;
    try {
      await updateAdminProductStock(token, item.id, {
        stock: Number(edited.stock),
        price: Number(edited.price),
      });
      notify(`Đã cập nhật tồn kho & giá cho SKU ${item.sku}`);
      loadAll(token, searchQuery, sortBy);
    } catch (err: any) {
      notify(err.message);
    }
  };

  const handleDeleteProduct = async (item: WarehouseItem) => {
    if (!confirm(`Xóa sản phẩm "${item.title}" (${item.sku}) khỏi kho?`)) return;
    try {
      await deleteAdminProduct(token, item.id);
      notify(`Đã xóa sản phẩm ${item.sku}`);
      loadAll(token, searchQuery, sortBy);
    } catch (err: any) {
      notify(err.message);
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createAdminProduct(token, newProd);
      setShowAddModal(false);
      setNewProd({ ...newProd, title: '', sku: '', brief_desc: '' });
      notify('Đã nhập sản phẩm mới vào kho!');
      loadAll(token, searchQuery, sortBy);
    } catch (err: any) {
      notify(err.message);
    }
  };

  const handleOrderStatusChange = async (orderId: string, newStatus: string) => {
    try {
      await updateAdminOrderStatus(token, orderId, newStatus);
      notify(`Đã cập nhật trạng thái đơn hàng sang ${newStatus}`);
      loadAll(token, searchQuery, sortBy);
    } catch (err: any) {
      notify(err.message);
    }
  };

  if (forbiddenRole && !token) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-red-200 rounded-2xl p-8 shadow-sm space-y-4 text-center">
          <span className="inline-block text-[10px] font-bold tracking-widest uppercase px-2.5 py-1 bg-red-50 text-red-700 rounded">
            403 · KHÔNG CÓ QUYỀN TRUY CẬP
          </span>
          <h1 className="text-xl font-extrabold text-gray-950">Khu vực dành riêng cho Quản trị viên</h1>
          <p className="text-xs text-gray-600 leading-relaxed">
            Bạn đang đăng nhập bằng tài khoản có quyền <strong>{forbiddenRole}</strong>, không được phép truy cập Trang Quản Trị Hệ Thống.
          </p>
          <div className="flex flex-col sm:flex-row gap-2 pt-2">
            <a
              href={forbiddenRole === 'MANAGER' ? '/manager' : '/'}
              className="flex-1 py-2.5 bg-gray-950 text-white text-xs font-semibold rounded-lg hover:bg-black"
            >
              {forbiddenRole === 'MANAGER' ? 'Về Cổng Manager' : 'Về Trang Cửa Hàng'}
            </a>
            <button
              onClick={handleLogout}
              className="flex-1 py-2.5 border border-gray-300 text-gray-800 text-xs font-semibold rounded-lg hover:bg-gray-50"
            >
              Đăng xuất &amp; đổi tài khoản
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!token) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-gray-200 rounded-2xl p-8 shadow-sm">
          <div className="mb-6">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-bold tracking-widest uppercase px-2 py-0.5 bg-gray-100 text-gray-700 rounded">
                UTETECHSTORE PORTAL
              </span>
              <a href="/" className="text-xs text-gray-500 hover:text-black underline">
                Về cửa hàng
              </a>
            </div>
            <h1 className="text-2xl font-extrabold text-gray-950 tracking-tight">
              Quản Lý Kho &amp; Bán Hàng
            </h1>
            <p className="text-xs text-gray-500 mt-1">
              Đăng nhập quyền chủ cửa hàng để kiểm tra tồn kho, nhập hàng và xử lý đơn.
            </p>
          </div>

          {loginSuccess && (
            <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
              {loginSuccess}
            </div>
          )}

          {loginError && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {loginError}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Email Quản Trị</label>
              <input
                type="email"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:border-gray-950"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Mật khẩu</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                placeholder="Nhập mật khẩu quản trị"
                className="w-full px-3.5 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:border-gray-950"
              />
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
            <button
              type="submit"
              className="w-full py-2.5 bg-gray-950 hover:bg-black text-white text-xs font-semibold rounded-lg transition"
            >
              Đăng Nhập Hệ Thống
            </button>
          </form>

          <ForgotPasswordModal
            isOpen={showForgotModal}
            initialIdentifier={username}
            onClose={() => setShowForgotModal(false)}
            onResetSuccess={(resetEmail) => {
              setUsername(resetEmail);
              setPassword('');
              setLoginError('');
              setLoginSuccess('Đặt lại mật khẩu thành công! Vui lòng đăng nhập bằng mật khẩu mới.');
            }}
          />

          <div className="mt-5 pt-4 border-t border-gray-100 text-[11px] text-gray-500">
            Mặc định: <code className="text-gray-900 font-semibold">admin@utetechstore.com</code> / mật khẩu{' '}
            <code className="text-gray-900 font-semibold">utetech2026</code>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-gray-950">
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 bg-gray-950 text-white px-4 py-3 rounded-lg shadow-xl text-xs font-medium">
          {toast}
        </div>
      )}

      {/* Top Bar */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <a href="/" className="w-8 h-8 rounded bg-gray-950 text-white font-black text-xs flex items-center justify-center">
              UTE
            </a>
            <div>
              <h1 className="text-sm font-bold text-gray-950 tracking-tight">
                UteTechStore — Trung Tâm Vận Hành &amp; Kho Hàng
              </h1>
              <p className="text-[11px] text-gray-500">
                Thuật toán kho: Tra cứu trực tiếp trong cơ sở dữ liệu
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href="/"
              className="px-3 py-1.5 text-xs font-medium border border-gray-300 rounded-lg hover:bg-gray-50 transition"
            >
              Xem Cửa Hàng
            </a>
            <button
              onClick={handleLogout}
              className="px-3 py-1.5 text-xs font-medium bg-gray-100 hover:bg-gray-200 text-gray-800 rounded-lg transition"
            >
              Đăng Xuất
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-7xl mx-auto px-4 flex gap-6 border-t border-gray-100 text-xs font-semibold overflow-x-auto">
          {[
            { id: 'overview', label: '01. Tổng Quan & Cảnh Báo Kho' },
            { id: 'warehouse', label: `02. Kho Hàng & Nguồn Hàng (${warehouse.length})` },
            { id: 'orders', label: `03. Đơn Hàng Khách Đặt (${orders.length})` },
            { id: 'crawler', label: '04. Tiến Độ Cào Dữ Liệu (Live)' },
            { id: 'stores', label: `05. Chuỗi Cửa Hàng (${stores.length})` },
            { id: 'imports', label: `06. Lịch Sử Nhập Kho (${imports.length})` },
            { id: 'restocks', label: `07. Duyệt Nhập Hàng (${restocks.filter((r) => r.status === 'PENDING').length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`py-3 border-b-2 transition ${
                activeTab === tab.id
                  ? 'border-gray-950 text-gray-950'
                  : 'border-transparent text-gray-500 hover:text-gray-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-8">
        {loading && !dashboard ? (
          <div className="text-center py-12 text-xs text-gray-500">Đang tải dữ liệu kho hàng...</div>
        ) : null}

        {/* TAB 1: OVERVIEW */}
        {activeTab === 'overview' && dashboard && (
          <div className="space-y-8">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-gray-200 rounded-xl p-5">
                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">01. TỔNG DOANH THU</span>
                <p className="text-2xl font-extrabold text-gray-950 mt-2">{formatCurrency(dashboard.total_revenue)}</p>
                <p className="text-[11px] text-gray-500 mt-1">Từ {dashboard.total_orders} đơn hàng hợp lệ</p>
              </div>
              <div className="bg-white border border-gray-200 rounded-xl p-5">
                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">02. ĐƠN CHỜ XỬ LÝ</span>
                <p className="text-2xl font-extrabold text-gray-950 mt-2">{dashboard.pending_orders}</p>
                <p className="text-[11px] text-gray-500 mt-1">Cần xác nhận &amp; đóng gói giao hàng</p>
              </div>
              <div className="bg-white border border-gray-200 rounded-xl p-5">
                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">03. TỒN KHO HIỆN CÓ</span>
                <p className="text-2xl font-extrabold text-gray-950 mt-2">
                  {dashboard.total_stock_units} <span className="text-sm font-normal text-gray-500">máy</span>
                </p>
                <p className="text-[11px] text-gray-500 mt-1">Trên {dashboard.total_products} mã sản phẩm</p>
              </div>
              <div className="bg-white border border-gray-200 rounded-xl p-5">
                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">04. TỔNG GIÁ TRỊ KHO</span>
                <p className="text-2xl font-extrabold text-gray-950 mt-2">{formatCurrency(dashboard.total_inventory_value)}</p>
                <p className="text-[11px] text-gray-500 mt-1">Định giá theo giá bán niêm yết</p>
              </div>
            </div>

            {/* Low stock alerts */}
            <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
              <div className="p-5 border-b border-gray-200 flex flex-wrap justify-between items-center gap-2">
                <div>
                  <h2 className="text-sm font-bold text-gray-950">
                    Cảnh Báo Nguồn Hàng Sắp Hết
                  </h2>
                  <p className="text-xs text-gray-500">
                    Các sản phẩm có tồn kho từ 12 trở xuống được xếp thứ tự ưu tiên nhập hàng từ thấp đến cao.
                  </p>
                </div>
                <button
                  onClick={() => setActiveTab('warehouse')}
                  className="px-3.5 py-2 bg-gray-950 text-white text-xs font-semibold rounded-lg"
                >
                  Nhập Kho Ngay
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase text-[10px]">
                    <tr>
                      <th className="px-4 py-3">SKU</th>
                      <th className="px-4 py-3">Sản phẩm</th>
                      <th className="px-4 py-3">Danh mục</th>
                      <th className="px-4 py-3 text-right">Giá bán</th>
                      <th className="px-4 py-3 text-center">Tồn kho</th>
                      <th className="px-4 py-3 text-center">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {dashboard.low_stock_alerts.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-gray-500">
                          Kho hàng đang dồi dào, không có mã nào dưới ngưỡng cảnh báo.
                        </td>
                      </tr>
                    ) : (
                      dashboard.low_stock_alerts.map((item: LowStockItem) => (
                        <tr key={item.id} className="hover:bg-gray-50">
                          <td className="px-4 py-3 font-mono font-semibold text-gray-700">{item.sku}</td>
                          <td className="px-4 py-3 font-medium text-gray-950">{item.title}</td>
                          <td className="px-4 py-3 text-gray-500">{item.category_name}</td>
                          <td className="px-4 py-3 text-right font-semibold">{formatCurrency(item.price)}</td>
                          <td className="px-4 py-3 text-center font-bold">{item.stock}</td>
                          <td className="px-4 py-3 text-center">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                item.stock === 0
                                  ? 'bg-red-100 text-red-800'
                                  : item.stock <= 5
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-gray-100 text-gray-700'
                              }`}
                            >
                              {item.status_label}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: WAREHOUSE */}
        {activeTab === 'warehouse' && (
          <div className="space-y-4">
            <div className="bg-white border border-gray-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <form onSubmit={handleSearchWarehouse} className="flex flex-1 min-w-[260px] gap-2">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm nhanh theo mã SKU hoặc tên sản phẩm..."
                  className="flex-1 px-3.5 py-2 border border-gray-300 rounded-lg text-xs focus:outline-none focus:border-gray-950"
                />
                <button type="submit" className="px-4 py-2 bg-gray-950 text-white text-xs font-semibold rounded-lg">
                  Tìm Kiếm
                </button>
              </form>

              <div className="flex items-center gap-2">
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="px-3 py-2 border border-gray-300 rounded-lg text-xs bg-white"
                >
                  <option value="stock_asc">Tồn kho ít nhất</option>
                  <option value="stock_desc">Tồn kho nhiều nhất</option>
                  <option value="value_desc">Giá trị kho cao nhất</option>
                  <option value="sku_asc">Mã SKU (A-Z)</option>
                  <option value="price_desc">Giá bán giảm dần</option>
                </select>
                <button
                  onClick={() => setShowAddModal(true)}
                  className="px-4 py-2 bg-gray-950 hover:bg-black text-white text-xs font-semibold rounded-lg"
                >
                  + Nhập Sản Phẩm Mới
                </button>
              </div>
            </div>

            <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase text-[10px]">
                    <tr>
                      <th className="px-4 py-3">SKU</th>
                      <th className="px-4 py-3">Sản phẩm</th>
                      <th className="px-4 py-3">Hãng / Danh mục</th>
                      <th className="px-4 py-3">Giá bán (VNĐ)</th>
                      <th className="px-4 py-3">Tồn kho</th>
                      <th className="px-4 py-3 text-right">Giá trị kho</th>
                      <th className="px-4 py-3 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {warehouse.map((item) => {
                      const edit = editMap[item.id] || { stock: item.stock, price: item.price };
                      return (
                        <tr key={item.id} className="hover:bg-gray-50">
                          <td className="px-4 py-3 font-mono font-semibold text-gray-700">{item.sku}</td>
                          <td className="px-4 py-3 font-medium text-gray-950 max-w-xs">{item.title}</td>
                          <td className="px-4 py-3 text-gray-500">
                            <div>{item.brand_name}</div>
                            <div className="text-[10px] text-gray-400">{item.category_name}</div>
                          </td>
                          <td className="px-4 py-3">
                            <input
                              type="number"
                              value={edit.price}
                              onChange={(e) =>
                                setEditMap((prev) => ({
                                  ...prev,
                                  [item.id]: { ...edit, price: Number(e.target.value) },
                                }))
                              }
                              className="w-28 px-2 py-1 border border-gray-300 rounded text-xs"
                            />
                          </td>
                          <td className="px-4 py-3">
                            <input
                              type="number"
                              min={0}
                              value={edit.stock}
                              onChange={(e) =>
                                setEditMap((prev) => ({
                                  ...prev,
                                  [item.id]: { ...edit, stock: Number(e.target.value) },
                                }))
                              }
                              className="w-20 px-2 py-1 border border-gray-300 rounded text-xs text-center font-bold"
                            />
                          </td>
                          <td className="px-4 py-3 text-right font-semibold">
                            {formatCurrency(item.inventory_value)}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                            <button
                              onClick={() => handleSaveStockPrice(item)}
                              className="px-2.5 py-1 bg-gray-950 text-white rounded text-[11px] font-semibold hover:bg-black"
                            >
                              Lưu
                            </button>
                            <button
                              onClick={() => handleDeleteProduct(item)}
                              className="px-2.5 py-1 border border-red-200 text-red-600 rounded text-[11px] hover:bg-red-50"
                            >
                              Xóa
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: ORDERS */}
        {activeTab === 'orders' && (
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-gray-200">
              <h2 className="text-sm font-bold text-gray-950">Danh Sách Đơn Hàng Thực Tế</h2>
              <p className="text-xs text-gray-500">Theo dõi thông tin khách hàng, sản phẩm đã đặt và cập nhật trạng thái giao vận.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3">Mã đơn</th>
                    <th className="px-4 py-3">Khách hàng</th>
                    <th className="px-4 py-3">Sản phẩm đặt</th>
                    <th className="px-4 py-3">Thanh toán</th>
                    <th className="px-4 py-3 text-right">Tổng thu</th>
                    <th className="px-4 py-3">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {orders.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-gray-500">
                        Chưa có đơn hàng nào được tạo.
                      </td>
                    </tr>
                  ) : (
                    orders.map((ord) => (
                      <tr key={ord.id} className="hover:bg-gray-50 align-top">
                        <td className="px-4 py-3 font-mono font-bold text-gray-900">
                          <div>{ord.order_code}</div>
                          <div className="text-[10px] font-normal text-gray-400">{ord.created_at}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-gray-900">{ord.customer_name}</div>
                          <div className="text-gray-500">{ord.customer_phone}</div>
                          <div className="text-[11px] text-gray-400 max-w-xs">{ord.shipping_address}</div>
                        </td>
                        <td className="px-4 py-3">
                          {ord.items.map((it, idx) => (
                            <div key={idx} className="mb-1">
                              <span className="font-medium">{it.product_title}</span> × {it.quantity}
                            </div>
                          ))}
                        </td>
                        <td className="px-4 py-3 font-medium">{ord.payment_method}</td>
                        <td className="px-4 py-3 text-right font-bold text-gray-950">
                          {formatCurrency(ord.final_amount)}
                        </td>
                        <td className="px-4 py-3">
                          <select
                            value={ord.order_status}
                            onChange={(e) => handleOrderStatusChange(ord.id, e.target.value)}
                            className="px-2.5 py-1 border border-gray-300 rounded text-xs bg-white font-semibold"
                          >
                            <option value="PENDING">PENDING (Chờ xác nhận)</option>
                            <option value="PROCESSING">PROCESSING (Đang đóng gói)</option>
                            <option value="SHIPPED">SHIPPED (Đang giao)</option>
                            <option value="DELIVERED">DELIVERED (Đã giao)</option>
                            <option value="CANCELLED">CANCELLED (Đã hủy)</option>
                          </select>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {/* TAB 4: LIVE CRAWL PROGRESS */}
        {activeTab === 'crawler' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white border border-gray-200 rounded-xl p-5">
                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">TRẠNG THÁI TIẾN TRÌNH</span>
                <p className="text-xl font-extrabold text-gray-950 mt-2">
                  {crawlStatus?.status || 'IDLE'}
                </p>
                <p className="text-[11px] text-gray-500 mt-1">
                  Đang quét: {crawlStatus?.current_site || 'Chờ lệnh crawl_once.bat'}
                </p>
                {crawlStatus?.session_id && (
                  <p className="mt-2 break-all text-[10px] font-mono text-gray-400">
                    {crawlStatus.session_id}
                  </p>
                )}
              </div>
              <div className="bg-white border border-gray-200 rounded-xl p-5">
                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">ĐÃ CÀO TRONG PHIÊN</span>
                <p className="text-2xl font-extrabold text-gray-950 mt-2">
                  {crawlStatus?.total_crawled_session ?? 0} <span className="text-xs font-normal text-gray-500">sản phẩm</span>
                </p>
                <p className="text-[11px] text-gray-500 mt-1">Tự động làm mới mỗi 2 giây</p>
              </div>
              <div className="bg-white border border-gray-200 rounded-xl p-5">
                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">TỔNG DATA TRONG DATASET</span>
                <p className="text-2xl font-extrabold text-gray-950 mt-2">
                  {crawlStatus?.total_in_dataset ?? 0} <span className="text-xs font-normal text-gray-500">bản ghi</span>
                </p>
                <p className="text-[11px] text-gray-500 mt-1">Lưu tại data/products_dataset.json</p>
              </div>
            </div>

            {crawlStatus?.last_error && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
                <p className="font-bold">Lỗi gần nhất của crawler</p>
                <p className="mt-1 break-words">{crawlStatus.last_error}</p>
                <p className="mt-2 text-[11px] text-red-600">Chi tiết kỹ thuật được lưu tại data/crawl_full.log</p>
              </div>
            )}

            <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
              <div className="p-5 border-b border-gray-200">
                <h2 className="text-sm font-bold text-gray-950">Tiến Độ Theo Từng Trang Web</h2>
                <p className="text-xs text-gray-500">Theo dõi số lượng link tìm thấy, số sản phẩm đã cào và tiến độ % trực quan.</p>
              </div>
              <div className="p-5 space-y-4">
                {crawlStatus?.sites && Object.keys(crawlStatus.sites).length > 0 ? (
                  Object.entries(crawlStatus.sites).map(([siteName, info]: [string, any]) => {
                    const pct = info.found_urls > 0 ? Math.min(100, Math.round((info.crawled / info.found_urls) * 100)) : 0;
                    return (
                      <div key={siteName} className="space-y-1.5">
                        <div className="flex justify-between items-center text-xs">
                          <span className="font-bold text-gray-900">{siteName}</span>
                          <span className="text-gray-600">
                            <strong>{info.crawled}</strong> / {info.found_urls} sản phẩm ({pct}%) •{' '}
                            <span className="font-semibold">{info.status}</span>
                          </span>
                        </div>
                        <div className="w-full h-2.5 bg-gray-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-gray-950 transition-all duration-300"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <p className="text-xs text-gray-500 text-center py-6">
                    Chưa có dữ liệu tiến trình. Hãy chạy crawl_once.bat hoặc crawl_24h.bat để xem tiến độ trực tiếp!
                  </p>
                )}
              </div>
            </div>

            {crawlStatus?.recent_items && crawlStatus.recent_items.length > 0 && (
              <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
                <div className="p-4 border-b border-gray-200 text-xs font-bold text-gray-950">
                  Sản Phẩm Vừa Cào Mới Nhất
                </div>
                <div className="divide-y divide-gray-100 text-xs">
                  {crawlStatus.recent_items.map((it: any, idx: number) => (
                    <div key={idx} className="px-4 py-2.5 flex justify-between items-center gap-4">
                      <div>
                        <span className="font-mono text-[10px] px-1.5 py-0.5 bg-gray-100 rounded mr-2">{it.site}</span>
                        <span className="font-medium text-gray-900">{it.title}</span>
                      </div>
                      <div className="whitespace-nowrap font-bold text-gray-950">
                        {formatCurrency(it.price)} <span className="text-[10px] font-normal text-gray-400 ml-1">{it.time}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 5: STORES CHAIN */}
        {activeTab === 'stores' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {stores.map((st) => (
                <div key={st.id} className="bg-white border border-gray-200 rounded-xl p-5">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-mono px-2 py-0.5 bg-gray-100 rounded text-gray-700">
                      {st.code}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                        st.is_active ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'
                      }`}
                    >
                      {st.is_active ? 'HOẠT ĐỘNG' : 'TẠM ĐÓNG'}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-gray-950">{st.name}</h3>
                  <p className="text-xs text-gray-500 mt-1">{st.address}</p>
                  <p className="text-xs text-gray-500">{st.phone}</p>
                  <div className="mt-4 pt-3 border-t border-gray-100 flex justify-between text-xs">
                    <div>
                      <span className="text-gray-500 block">Tổng đơn hàng</span>
                      <span className="font-bold text-gray-950">{st.total_orders} đơn</span>
                    </div>
                    <div className="text-right">
                      <span className="text-gray-500 block">Doanh thu</span>
                      <span className="font-bold text-gray-950">{formatCurrency(st.total_revenue)}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-white border border-gray-200 rounded-xl p-5">
              <h3 className="text-sm font-bold text-gray-950 mb-4">Thêm Chi Nhánh Mới</h3>
              <form onSubmit={handleCreateStore} className="grid grid-cols-1 md:grid-cols-5 gap-3 text-xs">
                <input
                  type="text"
                  required
                  placeholder="Mã (VD: CN-DN)"
                  value={newStore.code}
                  onChange={(e) => setNewStore({ ...newStore, code: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg"
                />
                <input
                  type="text"
                  required
                  placeholder="Tên chi nhánh"
                  value={newStore.name}
                  onChange={(e) => setNewStore({ ...newStore, name: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg"
                />
                <input
                  type="text"
                  placeholder="Địa chỉ"
                  value={newStore.address}
                  onChange={(e) => setNewStore({ ...newStore, address: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg"
                />
                <input
                  type="text"
                  placeholder="Số điện thoại"
                  value={newStore.phone}
                  onChange={(e) => setNewStore({ ...newStore, phone: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg"
                />
                <button type="submit" className="px-4 py-2 bg-gray-950 text-white font-semibold rounded-lg">
                  + Thêm Chi Nhánh
                </button>
              </form>
            </div>
          </div>
        )}

        {/* TAB 6: IMPORT HISTORY & PRICE DIFF */}
        {activeTab === 'imports' && (
          <div className="space-y-6">
            <div className="bg-white border border-gray-200 rounded-xl p-5 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-gray-950">Lịch Sử Nhập Sản Phẩm Về Kho (Auto-Sync Dataset)</h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Theo dõi số lượng nhập, nhóm danh mục và chênh lệch giá giữa lần nhập trước và lần nhập sau.
                </p>
              </div>
              <button
                onClick={handleTriggerAutoImport}
                className="px-4 py-2 bg-gray-950 text-white text-xs font-semibold rounded-lg hover:bg-gray-800"
              >
                Nhập Hàng Tự Động Ngay
              </button>
            </div>

            <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 text-gray-600 font-semibold border-b border-gray-200">
                  <tr>
                    <th className="py-3 px-4">Mã Lô Nhập</th>
                    <th className="py-3 px-4">Nguồn Dữ Liệu</th>
                    <th className="py-3 px-4">Số Lượng SP</th>
                    <th className="py-3 px-4">Cảnh Báo Giá</th>
                    <th className="py-3 px-4">Trạng Thái</th>
                    <th className="py-3 px-4 text-right">Chi Tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {imports.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-gray-500">
                        Chưa có lô nhập kho nào. Nhấn &quot;Nhập Hàng Tự Động Ngay&quot; để đồng bộ từ dataset.
                      </td>
                    </tr>
                  ) : (
                    imports.map((b) => (
                      <tr key={b.id} className="hover:bg-gray-50">
                        <td className="py-3 px-4 font-mono font-semibold">{b.batch_code}</td>
                        <td className="py-3 px-4">{b.source_name}</td>
                        <td className="py-3 px-4 font-semibold">{b.total_items}</td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 font-semibold">
                            {b.alerts || 0} biến động giá
                          </span>
                        </td>
                        <td className="py-3 px-4">{b.status}</td>
                        <td className="py-3 px-4 text-right">
                          <button
                            onClick={() => handleSelectBatch(b.id)}
                            className="px-3 py-1.5 border border-gray-300 rounded-md hover:bg-gray-100 font-semibold"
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

            {selectedBatchId && (
              <div className="bg-white border border-gray-200 rounded-xl p-5">
                <h3 className="text-sm font-bold text-gray-950 mb-3">
                  Chi Tiết Biến Động Giá Lô Nhập ({importItems.length} sản phẩm)
                </h3>
                <div className="overflow-x-auto max-h-96">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-gray-50 text-gray-600 font-semibold border-b border-gray-200">
                      <tr>
                        <th className="py-2 px-3">SKU</th>
                        <th className="py-2 px-3">Sản Phẩm</th>
                        <th className="py-2 px-3">Giá Nhập Trước</th>
                        <th className="py-2 px-3">Giá Nhập Sau</th>
                        <th className="py-2 px-3">Chênh Lệch</th>
                        <th className="py-2 px-3">Cảnh Báo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {importItems.map((it, idx) => (
                        <tr key={idx}>
                          <td className="py-2 px-3 font-mono">{it.sku}</td>
                          <td className="py-2 px-3 max-w-xs truncate">{it.product_title}</td>
                          <td className="py-2 px-3">{formatCurrency(it.previous_price)}</td>
                          <td className="py-2 px-3 font-semibold">{formatCurrency(it.new_price)}</td>
                          <td
                            className={`py-2 px-3 font-semibold ${
                              it.price_diff > 0 ? 'text-red-600' : it.price_diff < 0 ? 'text-green-600' : 'text-gray-500'
                            }`}
                          >
                            {it.price_diff > 0 ? '+' : ''}
                            {formatCurrency(it.price_diff)} ({it.price_diff_percent}%)
                          </td>
                          <td className="py-2 px-3">{it.alert || 'Ổn định'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 7: RESTOCK REQUESTS */}
        {activeTab === 'restocks' && (
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-gray-200">
              <h2 className="text-sm font-bold text-gray-950">Yêu Cầu Nhập Hàng Từ Quản Lý Chi Nhánh</h2>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 text-gray-600 font-semibold border-b border-gray-200">
                <tr>
                  <th className="py-3 px-4">Chi Nhánh (Store ID)</th>
                  <th className="py-3 px-4">Sản Phẩm (Product ID)</th>
                  <th className="py-3 px-4">Số Lượng Yêu Cầu</th>
                  <th className="py-3 px-4">Ghi Chú</th>
                  <th className="py-3 px-4">Trạng Thái</th>
                  <th className="py-3 px-4 text-right">Thao Tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {restocks.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-gray-500">
                      Chưa có yêu cầu nhập hàng nào từ quản lý cơ sở.
                    </td>
                  </tr>
                ) : (
                  restocks.map((rq) => (
                    <tr key={rq.id} className="hover:bg-gray-50">
                      <td className="py-3 px-4 font-mono">{rq.store_id}</td>
                      <td className="py-3 px-4 font-mono">{rq.product_id}</td>
                      <td className="py-3 px-4 font-bold">{rq.requested_qty}</td>
                      <td className="py-3 px-4 text-gray-600">{rq.note || '—'}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded font-semibold ${
                            rq.status === 'APPROVED'
                              ? 'bg-green-50 text-green-700'
                              : rq.status === 'REJECTED'
                              ? 'bg-red-50 text-red-700'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {rq.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right space-x-2">
                        {rq.status === 'PENDING' && (
                          <>
                            <button
                              onClick={() => handleReviewRestock(rq.id, 'APPROVED')}
                              className="px-3 py-1 bg-gray-950 text-white rounded hover:bg-gray-800 font-semibold"
                            >
                              Duyệt Nhập
                            </button>
                            <button
                              onClick={() => handleReviewRestock(rq.id, 'REJECTED')}
                              className="px-3 py-1 border border-gray-300 rounded hover:bg-gray-100 font-semibold"
                            >
                              Từ Chối
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </main>

      {/* ADD PRODUCT MODAL */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-gray-200 w-full max-w-lg p-6 space-y-4">
            <div className="flex justify-between items-center border-b border-gray-100 pb-3">
              <h3 className="text-sm font-bold text-gray-950">Nhập Sản Phẩm Mới Vào Kho</h3>
              <button onClick={() => setShowAddModal(false)} className="text-xs text-gray-500 hover:text-black">
                Đóng
              </button>
            </div>
            <form onSubmit={handleCreateProduct} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Tên sản phẩm</label>
                <input
                  type="text"
                  required
                  value={newProd.title}
                  onChange={(e) => setNewProd({ ...newProd, title: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Mã SKU</label>
                  <input
                    type="text"
                    required
                    value={newProd.sku}
                    onChange={(e) => setNewProd({ ...newProd, sku: e.target.value })}
                    placeholder="VD: APL-MBP14-M4"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Số lượng nhập kho</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={newProd.stock}
                    onChange={(e) => setNewProd({ ...newProd, stock: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Giá bán (VNĐ)</label>
                  <input
                    type="number"
                    min={1000}
                    required
                    value={newProd.price}
                    onChange={(e) => setNewProd({ ...newProd, price: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Danh mục</label>
                  <select
                    value={newProd.category_slug}
                    onChange={(e) => setNewProd({ ...newProd, category_slug: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white"
                  >
                    <option value="laptops">Laptops &amp; MacBooks</option>
                    <option value="smartphones">Điện Thoại Flagship</option>
                    <option value="tablets">Máy Tính Bảng</option>
                    <option value="audio">Âm Thanh Hi-Fi</option>
                    <option value="monitors">Màn Hình Đồ Họa</option>
                    <option value="pc-components">Linh Kiện &amp; GPU</option>
                    <option value="accessories">Phụ Kiện Cao Cấp</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Mô tả ngắn (1 câu)</label>
                <input
                  type="text"
                  value={newProd.brief_desc}
                  onChange={(e) => setNewProd({ ...newProd, brief_desc: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 border border-gray-300 rounded-lg"
                >
                  Hủy
                </button>
                <button type="submit" className="px-4 py-2 bg-gray-950 text-white font-semibold rounded-lg">
                  Thêm Vào Kho
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
