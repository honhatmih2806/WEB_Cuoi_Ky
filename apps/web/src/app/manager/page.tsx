'use client';

import React, { useEffect, useState, useMemo } from 'react';
import {
  BarChart3,
  CalendarClock,
  Camera,
  ClipboardCheck,
  EyeOff,
  History,
  Menu,
  MessageSquare,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  ShoppingBag,
  Sliders,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { AdminRevenueDashboard } from '../../components/AdminRevenueDashboard';
import { BranchInventoryLogsPanel } from '../../components/BranchInventoryLogsPanel';
import { NotificationBell } from '../../components/NotificationBell';
import { PreOrdersManagementPanel } from '../../components/PreOrdersManagementPanel';
import { OpsManagementPanel } from '../../components/OpsManagementPanel';
import { opsAssignShipper, opsFetchShippers } from '../../services/api';
import { formatCurrency } from '../../components/ProductCard';
import { ForgotPasswordModal } from '../../components/ForgotPasswordModal';
import { getOrderStatusMeta, OrderStatusProgress } from '../../components/OrderStatusProgress';
import { ReviewManagementPanel } from '../../components/ReviewManagementPanel';
import { ShipperApplicationsPanel } from '../../components/ShipperApplicationsPanel';
import { AvatarUploadModal, UserAvatar } from '../../components/UserAvatar';
import { clearStoredAuth, getStoredAuth, verifyStoredAuth } from '../../services/api';
import { usePortalUrls } from '../../services/portalUrls';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

interface ManagerOrderItem {
  id: string;
  product_id: string | null;
  product_title: string;
  product_sku: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
}

interface ManagerOrder {
  id: string;
  order_code: string;
  store_id: string | null;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  shipping_address: string;
  payment_method: string;
  order_status: string;
  shipping_priority: string;
  total_amount: number;
  discount_amount: number;
  final_amount: number;
  voucher_code: string | null;
  notes: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  created_at: string;
  items: ManagerOrderItem[];
}

interface ManagerOrderStats {
  all_orders_count: number;
  pending_count: number;
  express_pending_count: number;
  processing_count: number;
  shipped_count: number;
  delivered_count: number;
  cancelled_count: number;
  branch_revenue: number;
}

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
  estimated_days?: number | null;
  expected_arrival_at?: string | null;
  arrived_at?: string | null;
  admin_note?: string | null;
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
  const portalUrls = usePortalUrls();
  const [token, setToken] = useState<string>('');
  const [authUser, setAuthUser] = useState<any>(null);
  const [showAvatarModal, setShowAvatarModal] = useState<boolean>(false);
  const [forbiddenRole, setForbiddenRole] = useState<string>('');
  const [managedStoreId, setManagedStoreId] = useState<string>('');
  const [adminStores, setAdminStores] = useState<{ id: string; code: string; name: string; address: string; manager_name?: string | null }[]>([]);
  const [sidebarMode, setSidebarMode] = useState<'expanded' | 'collapsed' | 'hidden'>('expanded');
  const [activeTab, setActiveTab] = useState<'revenue' | 'orders' | 'inventory' | 'restocks' | 'preorders' | 'customers' | 'reviews' | 'ops' | 'shipper_apps'>('revenue');
  const [preorderCounts, setPreorderCounts] = useState<{ total: number; action_needed: number }>({ total: 0, action_needed: 0 });
  const [focusItemId, setFocusItemId] = useState<string>('');
  const [preorderRefreshKey, setPreorderRefreshKey] = useState<number>(0);
  const [inventorySubTab, setInventorySubTab] = useState<'stock' | 'logs'>('stock');
  const [branchLogCount, setBranchLogCount] = useState<number>(0);
  const [branchLogRefreshKey, setBranchLogRefreshKey] = useState<number>(0);
  const [reviewCounts, setReviewCounts] = useState<{ total: number; unreplied: number }>({ total: 0, unreplied: 0 });
  const [shipperAppCounts, setShipperAppCounts] = useState<{ total: number; pending: number }>({ total: 0, pending: 0 });
  const [shippers, setShippers] = useState<{ id: string; full_name: string; email: string; store_id?: string | null; store_code?: string | null; store_name?: string | null }[]>([]);
  const [rows, setRows] = useState<ManagerInventoryItem[]>([]);
  const [invPage, setInvPage] = useState<number>(1);
  const [invTotal, setInvTotal] = useState<number>(0);
  const [outOfStockCount, setOutOfStockCount] = useState<number>(0);
  const [dismissedOosBanner, setDismissedOosBanner] = useState<boolean>(false);
  const [storeMeta, setStoreMeta] = useState<{ code?: string | null; name?: string | null }>({});
  const [requests, setRequests] = useState<RestockRequestRow[]>([]);
  const [customers, setCustomers] = useState<ManagerCustomer[]>([]);
  const [orders, setOrders] = useState<ManagerOrder[]>([]);
  const [orderStats, setOrderStats] = useState<ManagerOrderStats>({
    all_orders_count: 0,
    pending_count: 0,
    express_pending_count: 0,
    processing_count: 0,
    shipped_count: 0,
    delivered_count: 0,
    cancelled_count: 0,
    branch_revenue: 0,
  });
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('ALL');
  const [orderPriorityFilter, setOrderPriorityFilter] = useState<string>('ALL');
  const [orderSearch, setOrderSearch] = useState<string>('');
  const [appliedOrderSearch, setAppliedOrderSearch] = useState<string>('');
  const [updatingOrderId, setUpdatingOrderId] = useState<string>('');
  const [cancelOrderTarget, setCancelOrderTarget] = useState<ManagerOrder | null>(null);
  const [cancelOrderReason, setCancelOrderReason] = useState<string>('');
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

  const updateSidebarMode = (nextMode: 'expanded' | 'collapsed' | 'hidden') => {
    setSidebarMode(nextMode);
    try {
      window.localStorage.setItem('utetech_manager_sidebar_mode', nextMode);
    } catch {}
  };

  useEffect(() => {
    try {
      const savedMode = window.localStorage.getItem('utetech_manager_sidebar_mode');
      if (savedMode === 'expanded' || savedMode === 'collapsed' || savedMode === 'hidden') {
        setSidebarMode(savedMode);
      }
    } catch {}
  }, []);

  const isAdminMode = authUser?.role === 'ADMIN' || authUser?.role === 'SUPERADMIN';
  const effectiveStoreId = isAdminMode ? managedStoreId : (authUser?.store_id || '');

  useEffect(() => {
    let active = true;
    const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const urlStoreId = params?.get('store_id') || '';
    const urlTab = params?.get('tab') || '';
    const urlFocus = params?.get('focus') || '';
    if (urlStoreId) setManagedStoreId(urlStoreId);
    if (urlFocus) setFocusItemId(urlFocus);
    if (
      urlTab === 'revenue' ||
      urlTab === 'orders' ||
      urlTab === 'inventory' ||
      urlTab === 'restocks' ||
      urlTab === 'preorders' ||
      urlTab === 'customers' ||
      urlTab === 'reviews' ||
      urlTab === 'ops' ||
      urlTab === 'shipper_apps'
    ) {
      setActiveTab(urlTab);
    }

    const stored = getStoredAuth();
    if (!stored) return;
    verifyStoredAuth().then((verified) => {
      if (!active || !verified) return;
      if (verified.role === 'MANAGER' || verified.role === 'ADMIN' || verified.role === 'SUPERADMIN') {
        setToken(verified.access_token);
        setAuthUser(verified);
        setForbiddenRole('');
      } else {
        setForbiddenRole(verified.role || 'USER');
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // When Admin visits /manager, load all branches so Admin can inspect & manage any store (defaulting to ?store_id=... or first branch)
  useEffect(() => {
    if (!token || !isAdminMode) return;
    let active = true;
    fetch(`${API_BASE_URL}/admin/stores`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!active) return;
        const list = Array.isArray(json?.data) ? json.data : [];
        setAdminStores(list);
        if (list.length > 0) {
          setManagedStoreId((prev) => {
            if (prev && list.some((s: any) => s.id === prev)) return prev;
            return list[0].id;
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [token, isAdminMode]);

  const handleAdminSwitchStore = (nextStoreId: string) => {
    setManagedStoreId(nextStoreId);
    setInvPage(1);
    setStatusFilter('ALL');
    setOrderStatusFilter('ALL');
    setOrderPriorityFilter('ALL');
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('store_id', nextStoreId);
      window.history.replaceState({}, '', url.toString());
    }
  };

  const appendStoreParam = (url: URL) => {
    if (isAdminMode && managedStoreId) {
      url.searchParams.set('store_id', managedStoreId);
    }
    return url.toString();
  };

  const INV_PAGE_SIZE = 50;

  const loadOrders = async (
    authToken: string,
    ordStatus = orderStatusFilter,
    ordPriority = orderPriorityFilter,
    ordQuery = appliedOrderSearch
  ) => {
    if (isAdminMode && !managedStoreId) return;
    try {
      const ordUrl = new URL(`${API_BASE_URL}/manager/orders`);
      if (ordStatus !== 'ALL') ordUrl.searchParams.set('status', ordStatus);
      if (ordPriority !== 'ALL') ordUrl.searchParams.set('priority', ordPriority);
      if (ordQuery.trim()) ordUrl.searchParams.set('query', ordQuery.trim());
      const res = await fetch(appendStoreParam(ordUrl), {
        headers: { Authorization: `Bearer ${authToken}` },
        cache: 'no-store',
      });
      const json = await res.json();
      if (res.status === 401 || (res.status === 403 && String(json?.error?.message || '').toLowerCase().includes('không còn hoạt động'))) {
        clearStoredAuth();
        setToken('');
        setAuthUser(null);
        throw new Error(json?.error?.message || 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
      }
      if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể tải đơn hàng chi nhánh');
      setOrders(json.data || []);
      if (json.meta) {
        setOrderStats({
          all_orders_count: json.meta.all_orders_count ?? (json.data || []).length,
          pending_count: json.meta.pending_count ?? 0,
          express_pending_count: json.meta.express_pending_count ?? 0,
          processing_count: json.meta.processing_count ?? 0,
          shipped_count: json.meta.shipped_count ?? 0,
          delivered_count: json.meta.delivered_count ?? 0,
          cancelled_count: json.meta.cancelled_count ?? 0,
          branch_revenue: json.meta.branch_revenue ?? 0,
        });
      }
    } catch (err: any) {
      notify(err.message || 'Lỗi tải đơn hàng chi nhánh', true);
    }
  };

  const loadData = async (authToken: string, filterStatus = statusFilter, page = invPage, query = appliedSearch) => {
    if (isAdminMode && !managedStoreId) return;
    setLoading(true);
    try {
      const invUrl = new URL(`${API_BASE_URL}/manager/inventory`);
      if (filterStatus !== 'ALL') invUrl.searchParams.set('status', filterStatus);
      if (query.trim()) invUrl.searchParams.set('query', query.trim());
      invUrl.searchParams.set('page', String(page));
      invUrl.searchParams.set('page_size', String(INV_PAGE_SIZE));

      const reqUrl = new URL(`${API_BASE_URL}/manager/restock-requests`);
      const custUrl = new URL(`${API_BASE_URL}/manager/customers`);
      const preUrl = new URL(`${API_BASE_URL}/preorders/manager`);

      const [invRes, reqRes, customerRes, preRes] = await Promise.all([
        fetch(appendStoreParam(invUrl), { headers: { Authorization: `Bearer ${authToken}` }, cache: 'no-store' }),
        fetch(appendStoreParam(reqUrl), { headers: { Authorization: `Bearer ${authToken}` }, cache: 'no-store' }),
        fetch(appendStoreParam(custUrl), { headers: { Authorization: `Bearer ${authToken}` }, cache: 'no-store' }),
        fetch(appendStoreParam(preUrl), { headers: { Authorization: `Bearer ${authToken}` }, cache: 'no-store' }).catch(() => null),
      ]);
      const invJson = await invRes.json();
      const reqJson = await reqRes.json();
      const customerJson = await customerRes.json();
      const preJson = preRes && preRes.ok ? await preRes.json().catch(() => null) : null;
      if (invRes.status === 401 || (invRes.status === 403 && String(invJson?.error?.message || '').toLowerCase().includes('không còn hoạt động'))) {
        clearStoredAuth();
        setToken('');
        setAuthUser(null);
        throw new Error(invJson?.error?.message || 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
      }
      if (!invRes.ok) throw new Error(invJson?.error?.message || 'Không thể tải kho cơ sở');
      setRows(invJson.data || []);
      setInvTotal(invJson.meta?.total ?? (invJson.data || []).length);
      setOutOfStockCount(invJson.meta?.out_of_stock_count ?? 0);
      if (invJson.meta?.store_name || invJson.meta?.store_code) {
        setStoreMeta({ code: invJson.meta.store_code, name: invJson.meta.store_name });
      }
      setRequests(reqJson.data || []);
      setCustomers(customerJson.data || []);
      if (preJson?.meta) {
        const m = preJson.meta;
        setPreorderCounts({
          total: Number(m.total || 0),
          action_needed: Number(
            m.action_needed ??
              (Number(m.pending_manager || 0) +
                Number(m.need_notify_eta || 0) +
                Number(m.need_send_paylink || 0) +
                Number(m.overdue_unpaid || 0))
          ),
        });
      }
    } catch (err: any) {
      notify(err.message || 'Lỗi tải dữ liệu Manager', true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token && (!isAdminMode || managedStoreId)) {
      loadData(token, statusFilter, invPage, appliedSearch);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, statusFilter, invPage, appliedSearch, isAdminMode, managedStoreId]);

  useEffect(() => {
    if (token && (!isAdminMode || managedStoreId)) {
      loadOrders(token, orderStatusFilter, orderPriorityFilter, appliedOrderSearch);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, orderStatusFilter, orderPriorityFilter, appliedOrderSearch, isAdminMode, managedStoreId]);

  useEffect(() => {
    if (!token || (isAdminMode && !managedStoreId)) return;
    const revUrl = new URL(`${API_BASE_URL}/reviews/manage`);
    revUrl.searchParams.set('page_size', '1');
    fetch(appendStoreParam(revUrl), { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' })
      .then((r) => r.json())
      .then((json) => {
        if (json?.success && json.data?.summary) {
          setReviewCounts({
            total: json.data.summary.total || 0,
            unreplied: json.data.summary.unreplied_count || 0,
          });
        }
      })
      .catch(() => {});

    const logUrl = new URL(`${API_BASE_URL}/manager/inventory-logs`);
    logUrl.searchParams.set('page_size', '1');
    fetch(appendStoreParam(logUrl), { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' })
      .then((r) => r.json())
      .then((json) => {
        if (json?.success && json.meta?.summary) {
          setBranchLogCount(Number(json.meta.summary.total || 0));
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, isAdminMode, managedStoreId, branchLogRefreshKey]);

  useEffect(() => {
    if (!token || (isAdminMode && !managedStoreId)) return;
    opsFetchShippers(token, isAdminMode ? managedStoreId : undefined).then((list) => setShippers(list)).catch(() => {});
    const appUrl = new URL(`${API_BASE_URL}/shipper/applications`);
    fetch(appendStoreParam(appUrl), { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' })
      .then((r) => r.json())
      .then((json) => {
        if (json?.success && json.data?.summary) {
          setShipperAppCounts({
            total: json.data.summary.total || 0,
            pending: json.data.summary.pending || 0,
          });
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, isAdminMode, managedStoreId]);

  const handleUpdateOrderStatus = async (order: ManagerOrder, nextStatus: string, reason?: string) => {
    setUpdatingOrderId(order.id);
    try {
      const patchUrl = new URL(`${API_BASE_URL}/manager/orders/${order.id}/status`);
      const res = await fetch(appendStoreParam(patchUrl), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ order_status: nextStatus, cancel_reason: reason || undefined }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Không thể cập nhật đơn hàng');
      const statusLabelMap: Record<string, string> = {
        PROCESSING: 'Đã duyệt đơn & chuyển sang Đóng gói',
        SHIPPED: 'Đã bàn giao vận chuyển',
        DELIVERED: 'Đã xác nhận giao thành công',
        CANCELLED: 'Đã hủy đơn & hoàn lại tồn kho chi nhánh',
      };
      notify(`${order.order_code}: ${statusLabelMap[nextStatus] || nextStatus}`);
      setCancelOrderTarget(null);
      setCancelOrderReason('');
      await Promise.all([
        loadOrders(token, orderStatusFilter, orderPriorityFilter, appliedOrderSearch),
        loadData(token, statusFilter, invPage, appliedSearch),
      ]);
    } catch (err: any) {
      notify(err.message || 'Lỗi cập nhật trạng thái đơn', true);
    } finally {
      setUpdatingOrderId('');
    }
  };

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
      const saveUrl = new URL(`${API_BASE_URL}/manager/inventory/${row.product_id}`);
      const payload = isAdminMode
        ? { stock: Number(row.stock), business_status: row.business_status }
        : { business_status: row.business_status };
      const res = await fetch(appendStoreParam(saveUrl), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || 'Lỗi cập nhật');
      notify(
        isAdminMode
          ? `Đã cập nhật ${row.sku}: tồn ${row.stock} · ${row.business_status}`
          : `Đã cập nhật trạng thái chi nhánh cho ${row.sku}: ${row.business_status}`
      );
      setBranchLogRefreshKey((k) => k + 1);
      loadData(token, statusFilter, invPage, appliedSearch);
    } catch (err: any) {
      notify(err.message, true);
    }
  };

  const handleSubmitRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockTarget) return;
    try {
      const restockUrl = new URL(`${API_BASE_URL}/manager/restock-requests`);
      const res = await fetch(appendStoreParam(restockUrl), {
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
      setBranchLogRefreshKey((k) => k + 1);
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
      <main className="min-h-screen flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-red-200 rounded-2xl p-8 shadow-sm space-y-4 text-center">
          <span className="inline-block text-xs font-bold tracking-widest uppercase px-2.5 py-1 bg-red-50 text-red-700 rounded">
            403 · KHÔNG CÓ QUYỀN TRUY CẬP
          </span>
          <h1 className="text-xl font-extrabold text-brand-dark">Khu vực dành riêng cho Manager</h1>
          <p className="text-sm text-brand-slate leading-relaxed">
            Bạn đang đăng nhập bằng tài khoản có quyền <strong>{forbiddenRole}</strong>, không được phép truy cập Cổng Quản Lý Cơ Sở.
          </p>
          <div className="flex flex-col sm:flex-row gap-2 pt-2">
            <a href={portalUrls.shop} className="flex-1 py-2.5 bg-brand-dark text-white text-sm font-semibold rounded-lg hover:bg-brand-navy">
              Về Trang Cửa Hàng
            </a>
            <button
              onClick={() => {
                localStorage.removeItem('utetech_auth');
                localStorage.removeItem('utetech_admin_token');
                setForbiddenRole('');
              }}
              className="flex-1 py-2.5 border border-brand-slate/25 text-gray-800 text-sm font-semibold rounded-lg hover:bg-brand-light"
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
      <main className="min-h-screen flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-brand-slate/15 rounded-2xl p-8 shadow-sm space-y-5">
          <div>
            <div className="flex justify-between items-center mb-2">
              <span className="text-xs font-bold tracking-widest uppercase px-2 py-0.5 bg-gray-100 text-brand-navy rounded">
                MANAGER PORTAL
              </span>
              <a href={portalUrls.shop} className="text-sm text-brand-slate hover:text-black underline">Về cửa hàng</a>
            </div>
            <h1 className="text-2xl font-extrabold text-brand-dark">Quản Lý Kho Cơ Sở</h1>
            <p className="text-sm text-brand-slate mt-1">Đăng nhập tài khoản Manager chi nhánh để quản lý tồn kho, trạng thái ngừng bán và gửi yêu cầu nhập hàng.</p>
          </div>
          {errorMsg && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">{errorMsg}</div>}
          <form onSubmit={handleManagerLogin} className="space-y-4 text-sm">
            <div>
              <label className="block font-semibold mb-1">Email Manager</label>
              <input type="email" required value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} className="w-full px-3.5 py-2.5 border border-brand-slate/25 rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Mật khẩu</label>
              <input type="password" required value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)} placeholder="Nhập mật khẩu" className="w-full px-3.5 py-2.5 border border-brand-slate/25 rounded-lg" />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowForgotModal(true)}
                className="text-sm font-medium text-brand-slate hover:text-brand-dark underline underline-offset-2"
              >
                Quên mật khẩu?
              </button>
            </div>
            <button type="submit" className="w-full py-2.5 bg-brand-dark text-white font-semibold rounded-lg">Đăng Nhập Manager</button>
          </form>
          {message && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">{message}</div>}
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
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen text-brand-dark">
      <header className="bg-white border-b border-brand-slate/15 sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-4 lg:px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() =>
                updateSidebarMode(
                  sidebarMode === 'hidden'
                    ? 'expanded'
                    : sidebarMode === 'expanded'
                    ? 'collapsed'
                    : 'hidden'
                )
              }
              className="p-2 rounded-lg border border-brand-slate/25 bg-brand-light hover:bg-white hover:border-brand-accent text-brand-dark transition"
              title={
                sidebarMode === 'expanded'
                  ? 'Thu gọn thanh danh mục'
                  : sidebarMode === 'collapsed'
                  ? 'Ẩn hoàn toàn thanh danh mục'
                  : 'Hiện thanh danh mục Manager'
              }
              aria-label="Đổi chế độ thanh danh mục"
            >
              {sidebarMode === 'hidden' ? (
                <Menu className="w-4 h-4 text-brand-dark" />
              ) : sidebarMode === 'collapsed' ? (
                <PanelLeftOpen className="w-4 h-4 text-brand-dark" />
              ) : (
                <PanelLeftClose className="w-4 h-4 text-brand-slate" />
              )}
            </button>
            <a
              href={portalUrls.shop}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center hover:scale-105 transition-transform shrink-0"
              title="Mở Cửa Hàng ProtechStore ở tab mới"
            >
              <img
                src="/images/logo-p.jpg"
                alt="ProtechStore Logo"
                className="w-9 h-9 rounded-lg object-cover border border-brand-accent/40 shadow-sm"
              />
            </a>
            <button
              type="button"
              onClick={() => setShowAvatarModal(true)}
              className="relative group rounded-full focus:outline-none"
              title="Bấm để thêm / đổi ảnh đại diện"
            >
              <UserAvatar name={authUser?.full_name} avatarUrl={authUser?.avatar_url} size="md" />
              <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-brand-accent text-white flex items-center justify-center shadow">
                <Camera className="w-2.5 h-2.5" />
              </span>
            </button>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base font-bold text-brand-dark">Cổng Quản Lý Cơ Sở (Manager)</h1>
                {isAdminMode && (
                  <span className="text-xs font-bold uppercase px-2 py-0.5 rounded bg-[#F6EEF3] border border-brand-accent/40 text-[#6A1E55]">
                    Chế độ Admin điều hành cơ sở
                  </span>
                )}
              </div>
              <p className="text-xs text-brand-slate">
                {authUser?.full_name} · Chi nhánh đang quản lý:{' '}
                <strong>
                  {storeMeta.name ? `${storeMeta.name} (${storeMeta.code})` : effectiveStoreId || 'Chưa gán chi nhánh'}
                </strong>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isAdminMode && adminStores.length > 0 && (
              <select
                aria-label="Chọn cửa hàng đang quản lý"
                value={managedStoreId}
                onChange={(e) => handleAdminSwitchStore(e.target.value)}
                className="px-3 py-1.5 text-sm font-semibold border border-brand-accent/40 bg-brand-light text-brand-dark rounded-lg focus:outline-none focus:border-brand-accent"
              >
                {adminStores.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name} ({st.code}){st.manager_name ? ` · ${st.manager_name}` : ''}
                  </option>
                ))}
              </select>
            )}
            {isAdminMode && (
              <a
                href="/admin"
                className="px-3 py-1.5 text-sm font-semibold bg-brand-dark hover:bg-brand-navy text-white rounded-lg transition"
              >
                ← Về Quản Trị Chuỗi
              </a>
            )}
            {sidebarMode === 'hidden' && (
              <button
                type="button"
                onClick={() => updateSidebarMode('expanded')}
                className="px-3 py-1.5 text-sm font-bold bg-brand-accent text-white rounded-lg hover:bg-brand-accentHover transition inline-flex items-center gap-1.5"
              >
                <Menu className="w-4 h-4" />
                Hiện Menu
              </button>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium border border-brand-slate/25 rounded-lg hover:bg-brand-light text-brand-dark transition"
              title="Tải lại trang"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Tải lại</span>
            </button>
            <NotificationBell
              token={token}
              variant="light"
              onActionClick={(notif) => {
                const t = (notif.notif_type || '').toUpperCase();
                const url = (notif.action_url || '').trim();
                // Allow cross-portal notifications (e.g. Admin viewing /manager clicking an /admin notification, or personal checkout link) to navigate cleanly
                if (
                  url.startsWith('/admin') ||
                  url.startsWith('/profile') ||
                  url.startsWith('/shipper') ||
                  url.startsWith('/?') ||
                  t === 'PREORDER_PAY_LINK'
                ) {
                  return false;
                }
                if (url.includes('tab=preorders') || t.startsWith('PREORDER_')) {
                  setActiveTab('preorders');
                  setPreorderRefreshKey((k) => k + 1);
                  if (notif.related_id) setFocusItemId(notif.related_id);
                  return true;
                }
                if (url.includes('tab=restocks') || t.startsWith('RESTOCK_')) {
                  setActiveTab('restocks');
                  if (notif.related_id) {
                    setFocusItemId(notif.related_id);
                    setTimeout(() => {
                      document.getElementById(`manager-restock-${notif.related_id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }, 250);
                    setTimeout(() => setFocusItemId(''), 4000);
                  }
                  loadData(token, statusFilter, invPage, appliedSearch);
                  return true;
                }
                if (url.includes('tab=orders') || t.startsWith('ORDER_')) {
                  setActiveTab('orders');
                  loadOrders(token, orderStatusFilter, orderPriorityFilter, appliedOrderSearch);
                  return true;
                }
                if (url.includes('tab=reviews') || t.startsWith('REVIEW_') || t.startsWith('QA_')) {
                  setActiveTab('reviews');
                  return true;
                }
                if (url.includes('tab=shipper_apps') || t.startsWith('SHIPPER_')) {
                  setActiveTab('shipper_apps');
                  return true;
                }
                if (url.includes('tab=inventory')) {
                  setActiveTab('inventory');
                  return true;
                }
                return false;
              }}
            />
            <a
              href={portalUrls.shop}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 text-sm font-medium border border-brand-slate/25 rounded-lg hover:bg-brand-light"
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
              className="px-3 py-1.5 text-sm font-medium bg-gray-100 hover:bg-gray-200 rounded-lg"
            >
              Đăng Xuất
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-[1440px] mx-auto px-4 lg:px-6 py-6 flex flex-col lg:flex-row gap-6 items-start">
        {/* Left Vertical Collapsible Sidebar Navigation (Expanded / Collapsed Icon Rail / Hidden) */}
        {sidebarMode !== 'hidden' && (
          <aside
            className={`shrink-0 bg-white border border-brand-slate/15 rounded-2xl shadow-sm lg:sticky lg:top-20 transition-all duration-200 ${
              sidebarMode === 'collapsed'
                ? 'w-full lg:w-[76px] p-2'
                : 'w-full lg:w-64 xl:w-72 p-3'
            }`}
          >
            <div
              className={`pb-2.5 mb-2 border-b border-brand-slate/10 flex items-center ${
                sidebarMode === 'collapsed' ? 'justify-center gap-1 pt-1' : 'justify-between px-2 pt-1'
              }`}
            >
              {sidebarMode === 'expanded' && (
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-brand-slate truncate">
                    Danh Mục Cơ Sở
                  </span>
                  <span className="text-[10px] font-semibold text-teal-700 bg-teal-50 border border-teal-200/70 px-1.5 py-0.5 rounded shrink-0">
                    9 mục
                  </span>
                </div>
              )}
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => updateSidebarMode(sidebarMode === 'expanded' ? 'collapsed' : 'expanded')}
                  className="p-1.5 rounded-lg text-brand-slate hover:text-brand-dark hover:bg-brand-light transition"
                  title={sidebarMode === 'expanded' ? 'Thu gọn chỉ hiện icon' : 'Mở rộng thanh danh mục'}
                  aria-label={sidebarMode === 'expanded' ? 'Thu gọn menu' : 'Mở rộng menu'}
                >
                  {sidebarMode === 'expanded' ? (
                    <PanelLeftClose className="w-3.5 h-3.5" />
                  ) : (
                    <PanelLeftOpen className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => updateSidebarMode('hidden')}
                  className="p-1.5 rounded-lg text-brand-slate hover:text-rose-700 hover:bg-rose-50 transition"
                  title="Ẩn hoàn toàn thanh danh mục"
                  aria-label="Ẩn thanh danh mục"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <nav
              className={
                sidebarMode === 'collapsed'
                  ? 'flex flex-row lg:flex-col gap-1 overflow-x-auto lg:overflow-visible no-scrollbar justify-start lg:items-center'
                  : 'flex flex-col gap-1'
              }
              aria-label="Điều hướng quản lý cơ sở"
            >
              {[
                {
                  id: 'revenue' as const,
                  index: '01',
                  label: 'Biểu Đồ Doanh Thu',
                  subtitle: 'Doanh thu · Bán chạy · Vùng tiêu thụ',
                  icon: BarChart3,
                  badge: 'Live',
                  badgeType: 'accent' as const,
                },
                {
                  id: 'orders' as const,
                  index: '02',
                  label: 'Duyệt Đơn Hàng',
                  subtitle: 'Xác nhận, đóng gói & giao Shipper',
                  icon: ShoppingBag,
                  badge:
                    orderStats.pending_count > 0
                      ? `${orderStats.pending_count} chờ duyệt`
                      : String(orderStats.all_orders_count),
                  badgeType: orderStats.pending_count > 0 ? ('warn' as const) : ('neutral' as const),
                },
                {
                  id: 'inventory' as const,
                  index: '03',
                  label: 'Kho Hàng Cơ Sở',
                  subtitle: 'Tồn kho chi nhánh & hàng hết hàng',
                  icon: Package,
                  badge:
                    outOfStockCount > 0
                      ? `${outOfStockCount} hết hàng`
                      : invTotal.toLocaleString('vi-VN'),
                  badgeType: outOfStockCount > 0 ? ('warn' as const) : ('neutral' as const),
                },
                {
                  id: 'restocks' as const,
                  index: '04',
                  label: 'Phiếu Nhập Hàng',
                  subtitle: 'Yêu cầu bổ sung từ Kho Tổng',
                  icon: ClipboardCheck,
                  badge:
                    requests.filter((r) => r.status === 'IN_TRANSIT').length > 0
                      ? `${requests.filter((r) => r.status === 'IN_TRANSIT').length} đang về`
                      : String(requests.length),
                  badgeType:
                    requests.filter((r) => r.status === 'IN_TRANSIT').length > 0
                      ? ('accent' as const)
                      : ('neutral' as const),
                },
                {
                  id: 'preorders' as const,
                  index: '05',
                  label: 'Đặt Trước (Pre-Order)',
                  subtitle: 'Duyệt đơn đặt trước & gửi Link TT',
                  icon: CalendarClock,
                  badge:
                    preorderCounts.action_needed > 0
                      ? `${preorderCounts.action_needed} cần xử lý`
                      : String(preorderCounts.total),
                  badgeType: preorderCounts.action_needed > 0 ? ('warn' as const) : ('neutral' as const),
                },
                {
                  id: 'customers' as const,
                  index: '06',
                  label: 'Khách Hàng Chi Nhánh',
                  subtitle: 'Lịch sử mua sắm tại cửa hàng',
                  icon: Users,
                  badge: String(customers.length),
                  badgeType: 'neutral' as const,
                },
                {
                  id: 'reviews' as const,
                  index: '07',
                  label: 'Đánh Giá & Hỏi Đáp',
                  subtitle: 'Sao vàng & bình luận tại chi nhánh',
                  icon: MessageSquare,
                  badge:
                    reviewCounts.unreplied > 0
                      ? `${reviewCounts.unreplied} chờ trả lời`
                      : String(reviewCounts.total),
                  badgeType: reviewCounts.unreplied > 0 ? ('warn' as const) : ('neutral' as const),
                },
                {
                  id: 'ops' as const,
                  index: '08',
                  label: 'Danh Mục, KM & Vận Chuyển',
                  subtitle: 'CRUD danh mục, mã giảm & đối tác',
                  icon: Sliders,
                  badge: 'CRUD',
                  badgeType: 'neutral' as const,
                },
                {
                  id: 'shipper_apps' as const,
                  index: '09',
                  label: 'Duyệt Shipper Chi Nhánh',
                  subtitle: 'Xét duyệt hồ sơ tài xế đăng ký',
                  icon: Truck,
                  badge:
                    shipperAppCounts.pending > 0
                      ? `${shipperAppCounts.pending} chờ duyệt`
                      : String(shipperAppCounts.total),
                  badgeType: shipperAppCounts.pending > 0 ? ('warn' as const) : ('neutral' as const),
                },
              ].map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                const hasAlertDot = item.badgeType === 'warn' && item.badge && item.badge !== '0';

                if (sidebarMode === 'collapsed') {
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      title={`${item.index}. ${item.label}${item.badge ? ` (${item.badge})` : ''}`}
                      aria-label={`${item.index}. ${item.label}`}
                      className={`relative w-11 h-11 rounded-xl transition flex items-center justify-center shrink-0 ${
                        isActive
                          ? 'bg-brand-dark text-brand-accent shadow-sm'
                          : 'text-brand-slate hover:bg-brand-light hover:text-brand-dark'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      {hasAlertDot && (
                        <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-500 ring-2 ring-white" />
                      )}
                    </button>
                  );
                }

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`w-full text-left px-3 py-2.5 rounded-xl transition flex items-center gap-3 group ${
                      isActive
                        ? 'bg-brand-dark text-white shadow-sm'
                        : 'text-brand-dark hover:bg-brand-light'
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition ${
                        isActive
                          ? 'bg-brand-accent text-brand-dark'
                          : 'bg-brand-light text-brand-slate group-hover:bg-white group-hover:text-brand-dark'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className={`text-xs font-bold truncate ${isActive ? 'text-white' : 'text-brand-dark'}`}>
                          {item.index}. {item.label}
                        </span>
                        {item.badge !== undefined && (
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${
                              isActive
                                ? 'bg-brand-accent/20 text-brand-accent'
                                : item.badgeType === 'accent'
                                ? 'bg-teal-50 text-teal-700 border border-teal-200/70'
                                : item.badgeType === 'warn'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-gray-100 text-brand-slate'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </div>
                      <p className={`text-[10px] truncate mt-0.5 ${isActive ? 'text-brand-light/75' : 'text-brand-slate'}`}>
                        {item.subtitle}
                      </p>
                    </div>
                  </button>
                );
              })}
            </nav>
          </aside>
        )}

        {/* Main Content */}
        <div className="flex-1 min-w-0 w-full space-y-6">
        {message && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 font-medium flex items-center justify-between gap-3">
            <span>{message}</span>
            <button
              type="button"
              onClick={() => setMessage('')}
              aria-label="Đóng thông báo"
              className="p-1 rounded hover:bg-emerald-200/60 text-emerald-800 shrink-0 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {errorMsg && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700 font-medium flex items-center justify-between gap-3">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg('')}
              aria-label="Đóng cảnh báo"
              className="p-1 rounded hover:bg-red-200/60 text-red-700 shrink-0 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* TAB 01: BRANCH REVENUE & ANALYTICS CHARTS */}
        {activeTab === 'revenue' && (
          <AdminRevenueDashboard
            token={token}
            mode="manager"
            lockedStoreId={effectiveStoreId || undefined}
            onNavigateTab={(tabId) => {
              if (tabId === 'inventory' || tabId === 'inventory_oos' || tabId === 'warehouse_hub') {
                setInventorySubTab('stock');
                setStatusFilter('OUT_OF_STOCK');
                setInvPage(1);
                setActiveTab('inventory');
              } else if (tabId === 'restocks') {
                setActiveTab('restocks');
              } else if (
                tabId === 'revenue' ||
                tabId === 'orders' ||
                tabId === 'preorders' ||
                tabId === 'customers' ||
                tabId === 'reviews' ||
                tabId === 'ops' ||
                tabId === 'shipper_apps'
              ) {
                setActiveTab(tabId);
              }
            }}
          />
        )}

        {/* TAB 01: DUYỆT ĐƠN HÀNG CHI NHÁNH */}
        {activeTab === 'orders' && (
          <div className="space-y-6">
            {/* Summary KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className={`p-4 rounded-xl border ${orderStats.pending_count > 0 ? 'bg-amber-50 border-amber-200' : 'bg-white border-brand-slate/15'}`}>
                <span className="text-xs font-semibold text-brand-slate uppercase">Chờ Duyệt (PENDING)</span>
                <div className="text-2xl font-extrabold text-brand-dark mt-1">{orderStats.pending_count}</div>
                <span className="text-xs text-amber-800 font-medium">
                  {orderStats.express_pending_count > 0
                    ? `Trong đó ${orderStats.express_pending_count} đơn Hỏa Tốc ⚡`
                    : 'Không có đơn hỏa tốc tồn đọng'}
                </span>
              </div>
              <div className="p-4 rounded-xl bg-white border border-brand-slate/15">
                <span className="text-xs font-semibold text-brand-slate uppercase">Đang Đóng Gói / Giao</span>
                <div className="text-2xl font-extrabold text-brand-dark mt-1">
                  {orderStats.processing_count + orderStats.shipped_count}
                </div>
                <span className="text-xs text-brand-slate">
                  {orderStats.processing_count} đóng gói · {orderStats.shipped_count} đang giao
                </span>
              </div>
              <div className="p-4 rounded-xl bg-white border border-brand-slate/15">
                <span className="text-xs font-semibold text-brand-slate uppercase">Hoàn Tất / Đã Hủy</span>
                <div className="text-2xl font-extrabold text-emerald-700 mt-1">{orderStats.delivered_count}</div>
                <span className="text-xs text-brand-slate">{orderStats.cancelled_count} đơn đã hủy</span>
              </div>
              <div className="p-4 rounded-xl bg-white border border-brand-slate/15">
                <span className="text-xs font-semibold text-brand-slate uppercase">Doanh Thu Chi Nhánh</span>
                <div className="text-xl font-extrabold text-brand-dark mt-1 truncate">
                  {formatCurrency(orderStats.branch_revenue)}
                </div>
                <span className="text-xs text-brand-slate">Không tính đơn đã hủy</span>
              </div>
            </div>

            {/* Order Filter & Search Bar */}
            <div className="bg-white border border-brand-slate/15 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2 text-sm">
                  {[
                    { id: 'ALL', label: `Tất cả (${orderStats.all_orders_count})` },
                    { id: 'PENDING', label: `Chờ duyệt (${orderStats.pending_count})` },
                    { id: 'PROCESSING', label: `Đang đóng gói (${orderStats.processing_count})` },
                    { id: 'SHIPPED', label: `Đang giao (${orderStats.shipped_count})` },
                    { id: 'DELIVERED', label: `Hoàn tất (${orderStats.delivered_count})` },
                    { id: 'CANCELLED', label: `Đã hủy (${orderStats.cancelled_count})` },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setOrderStatusFilter(f.id)}
                      className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                        orderStatusFilter === f.id
                          ? 'bg-brand-dark text-white'
                          : 'bg-gray-100 text-brand-navy hover:bg-gray-200'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 text-sm">
                  <button
                    type="button"
                    onClick={() => setOrderPriorityFilter((p) => (p === 'EXPRESS' ? 'ALL' : 'EXPRESS'))}
                    className={`px-3 py-1.5 rounded-lg font-semibold border transition ${
                      orderPriorityFilter === 'EXPRESS'
                        ? 'bg-amber-100 border-amber-400 text-amber-950'
                        : 'bg-white border-brand-slate/25 text-brand-navy hover:bg-brand-light'
                    }`}
                  >
                    ⚡ Chỉ Đơn Hỏa Tốc
                  </button>
                  <button
                    type="button"
                    onClick={() => loadOrders(token, orderStatusFilter, orderPriorityFilter, appliedOrderSearch)}
                    className="px-3 py-1.5 rounded-lg font-semibold border border-brand-slate/25 bg-white hover:bg-brand-light text-gray-800"
                  >
                    ↻ Làm mới
                  </button>
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setAppliedOrderSearch(orderSearch);
                }}
                className="flex flex-wrap gap-2"
              >
                <input
                  type="text"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Tìm theo mã đơn (ORD-...), tên khách, SĐT hoặc email..."
                  className="flex-1 min-w-[220px] px-3.5 py-2 border border-brand-slate/25 rounded-lg text-sm"
                />
                <button
                  type="submit"
                  className="px-4 py-2 bg-brand-dark text-white text-sm font-semibold rounded-lg hover:bg-brand-navy"
                >
                  Tìm đơn
                </button>
                {appliedOrderSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setOrderSearch('');
                      setAppliedOrderSearch('');
                    }}
                    className="px-3 py-2 border border-brand-slate/25 text-sm rounded-lg hover:bg-brand-light"
                  >
                    Xóa lọc
                  </button>
                )}
              </form>
            </div>

            {/* Orders List */}
            {orders.length === 0 ? (
              <div className="bg-white border border-brand-slate/15 rounded-xl p-10 text-center space-y-1">
                <p className="text-base font-bold text-brand-dark">Không có đơn hàng nào khớp bộ lọc</p>
                <p className="text-sm text-brand-slate">
                  Mọi đơn hàng khách đặt tại chi nhánh <strong>{storeMeta.name || authUser?.store_id}</strong> sẽ hiển thị tại đây để bạn duyệt và xử lý.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {orders.map((ord) => {
                  const statusMeta = getOrderStatusMeta(ord.order_status);
                  const isBusy = updatingOrderId === ord.id;
                  const isExpress = ord.shipping_priority === 'EXPRESS';
                  return (
                    <div
                      key={ord.id}
                      className={`bg-white rounded-xl border p-5 space-y-4 ${
                        ord.order_status === 'PENDING' && isExpress
                          ? 'border-amber-400 ring-1 ring-amber-200'
                          : ord.order_status === 'PENDING'
                          ? 'border-brand-slate/25'
                          : 'border-brand-slate/15'
                      }`}
                    >
                      {/* Top Header Row */}
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-base font-extrabold text-brand-dark">{ord.order_code}</span>
                            <span className={`px-2 py-0.5 rounded text-xs font-bold border ${statusMeta.badgeClass}`}>
                              {statusMeta.label}
                            </span>
                            {isExpress ? (
                              <span className="px-2 py-0.5 rounded text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300">
                                ⚡ HỎA TỐC (EXPRESS)
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-brand-slate">
                                Tiêu chuẩn
                              </span>
                            )}
                            <span className="px-2 py-0.5 rounded text-xs font-medium bg-brand-light border border-brand-slate/15 text-brand-navy">
                              {ord.payment_method === 'BANKING_QR' ? 'Chuyển khoản VietQR' : 'Thanh toán COD'}
                            </span>
                          </div>
                          <p className="text-xs text-brand-slate">Đặt lúc: {ord.created_at}</p>
                        </div>

                        {/* Workflow Action Buttons */}
                        <div className="flex flex-wrap items-center gap-2">
                          {ord.order_status === 'PENDING' && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleUpdateOrderStatus(ord, 'PROCESSING')}
                                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-lg transition disabled:opacity-50"
                              >
                                {isBusy ? 'Đang xử lý...' : '✓ Duyệt Đơn (Đóng Gói)'}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setCancelOrderTarget(ord);
                                  setCancelOrderReason('');
                                }}
                                className="px-3 py-2 border border-rose-300 text-rose-700 hover:bg-rose-50 text-sm font-semibold rounded-lg transition disabled:opacity-50"
                              >
                                Từ Chối / Hủy Đơn
                              </button>
                            </>
                          )}
                          {ord.order_status === 'PROCESSING' && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleUpdateOrderStatus(ord, 'SHIPPED')}
                                className="px-3.5 py-2 bg-brand-dark hover:bg-brand-navy text-white text-sm font-bold rounded-lg transition disabled:opacity-50"
                              >
                                {isBusy ? 'Đang xử lý...' : 'Bàn Giao Vận Chuyển →'}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setCancelOrderTarget(ord);
                                  setCancelOrderReason('');
                                }}
                                className="px-3 py-2 border border-rose-300 text-rose-700 hover:bg-rose-50 text-sm font-semibold rounded-lg transition disabled:opacity-50"
                              >
                                Hủy &amp; Hoàn Kho
                              </button>
                            </>
                          )}
                          {ord.order_status === 'SHIPPED' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleUpdateOrderStatus(ord, 'DELIVERED')}
                              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-lg transition disabled:opacity-50"
                            >
                              {isBusy ? 'Đang xử lý...' : '✓ Xác Nhận Đã Giao'}
                            </button>
                          )}
                          {ord.order_status === 'DELIVERED' && (
                            <span className="text-sm font-semibold text-emerald-700">✓ Đã giao thành công</span>
                          )}
                          {ord.order_status === 'RETURN_REQUESTED' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleUpdateOrderStatus(ord, 'RETURNED')}
                              className="px-3.5 py-2 bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold rounded-lg transition disabled:opacity-50"
                            >
                              {isBusy ? 'Đang xử lý...' : '✓ Duyệt Trả Hàng - Hoàn Tiền'}
                            </button>
                          )}
                          {ord.order_status === 'RETURNED' && (
                            <span className="text-sm font-semibold text-purple-700">✓ Đã trả hàng - Hoàn tiền</span>
                          )}
                          {ord.order_status === 'CANCELLED' && (
                            <span className="text-sm font-semibold text-rose-700">
                              Đã hủy{ord.cancelled_at ? ` (${ord.cancelled_at})` : ''}
                            </span>
                          )}
                          {shippers.length > 0 &&
                            ord.order_status !== 'DELIVERED' &&
                            ord.order_status !== 'CANCELLED' &&
                            ord.order_status !== 'RETURNED' && (
                            <select
                              value={(ord as any).shipper_id || ''}
                              onChange={async (e) => {
                                try {
                                  await opsAssignShipper(token, ord.id, e.target.value || null);
                                  notify(`Đã phân công Shipper cho đơn ${ord.order_code}`);
                                  loadOrders(token);
                                } catch (err: any) {
                                  notify(err.message || 'Lỗi phân công shipper', true);
                                }
                              }}
                              className="px-2.5 py-1.5 rounded-lg border border-brand-accent/40 bg-[#F6EEF3] text-xs font-semibold text-[#6A1E55]"
                            >
                              <option value="">-- Giao Shipper --</option>
                              {shippers.map((sp) => (
                                <option key={sp.id} value={sp.id}>
                                  🚚 {sp.full_name}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </div>

                      {/* Progress Bar */}
                      <OrderStatusProgress status={ord.order_status} cancelReason={ord.cancel_reason} />

                      {/* Items List */}
                      <div className="border-t border-b border-gray-100 py-3 space-y-2">
                        {ord.items.map((item) => (
                          <div key={item.id} className="flex items-start justify-between gap-4 text-sm">
                            <div className="min-w-0">
                              <div className="font-semibold text-brand-dark">{item.product_title}</div>
                              <div className="text-xs text-brand-slate">
                                SKU: <span className="font-mono">{item.product_sku}</span> · {formatCurrency(item.unit_price)} × <strong>{item.quantity}</strong>
                              </div>
                            </div>
                            <span className="font-bold text-brand-dark whitespace-nowrap">{formatCurrency(item.subtotal)}</span>
                          </div>
                        ))}
                      </div>

                      {/* Customer & Total Footer */}
                      <div className="flex flex-wrap items-end justify-between gap-4 text-sm">
                        <div className="space-y-0.5 text-brand-slate">
                          <div>
                            Khách hàng: <strong className="text-brand-dark">{ord.customer_name}</strong> · {ord.customer_phone} · {ord.customer_email}
                          </div>
                          <div>Địa chỉ giao: <span className="text-gray-800">{ord.shipping_address}</span></div>
                          {ord.notes && (
                            <div className="text-amber-800">Ghi chú khách: <strong>{ord.notes}</strong></div>
                          )}
                        </div>
                        <div className="text-right space-y-0.5">
                          {ord.discount_amount > 0 && (
                            <div className="text-xs text-emerald-700 font-semibold">
                              Voucher {ord.voucher_code}: -{formatCurrency(ord.discount_amount)}
                            </div>
                          )}
                          <div className="text-base font-extrabold text-brand-dark">
                            Tổng thanh toán: {formatCurrency(ord.final_amount)}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 03: KHO HÀNG CƠ SỞ (2 SUBTABS: TỒN KHO & LOG NHẬP HÀNG) */}
        {activeTab === 'inventory' && (
          <div className="space-y-5">
            {/* Horizontal 2-Subtab Switcher inside Kho Hàng Cơ Sở */}
            <div className="bg-white border border-brand-slate/15 rounded-2xl p-2 shadow-sm">
              <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Danh mục con Kho Hàng Cơ Sở">
                <button
                  type="button"
                  role="tab"
                  aria-selected={inventorySubTab === 'stock'}
                  onClick={() => setInventorySubTab('stock')}
                  className={`px-3.5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition ${
                    inventorySubTab === 'stock'
                      ? 'bg-brand-dark text-white shadow-sm'
                      : 'text-brand-slate hover:text-brand-dark hover:bg-brand-light'
                  }`}
                >
                  <Package className={`w-3.5 h-3.5 ${inventorySubTab === 'stock' ? 'text-brand-accent' : ''}`} />
                  <span>1. Tồn Kho Cơ Sở</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      inventorySubTab === 'stock'
                        ? 'bg-brand-accent/20 text-brand-accent'
                        : outOfStockCount > 0
                        ? 'bg-rose-50 text-rose-700 border border-rose-200'
                        : 'bg-brand-light text-brand-slate'
                    }`}
                  >
                    {outOfStockCount > 0 ? `${outOfStockCount} hết hàng` : invTotal.toLocaleString('vi-VN')}
                  </span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={inventorySubTab === 'logs'}
                  onClick={() => setInventorySubTab('logs')}
                  className={`px-3.5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition ${
                    inventorySubTab === 'logs'
                      ? 'bg-brand-dark text-white shadow-sm'
                      : 'text-brand-slate hover:text-brand-dark hover:bg-brand-light'
                  }`}
                >
                  <History className={`w-3.5 h-3.5 ${inventorySubTab === 'logs' ? 'text-brand-accent' : ''}`} />
                  <span>2. Log Nhập Hàng Cơ Sở</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      inventorySubTab === 'logs'
                        ? 'bg-brand-accent/20 text-brand-accent'
                        : 'bg-teal-50 text-teal-700 border border-teal-200/70'
                    }`}
                  >
                    {branchLogCount}
                  </span>
                </button>
              </div>
            </div>

            {inventorySubTab === 'stock' && (
              <div className="space-y-6">
            {/* Out-of-stock branch alert banner */}
            {outOfStockCount > 0 && statusFilter !== 'OUT_OF_STOCK' && !dismissedOosBanner && (
              <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 text-rose-900">
                  <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-rose-600 text-white font-extrabold text-[11px] shrink-0">
                    !
                  </span>
                  <span>
                    Chi nhánh hiện có <strong>{outOfStockCount.toLocaleString('vi-VN')} sản phẩm hết hàng</strong> (tồn cơ sở = 0). Bấm xem để cập nhật trạng thái hoặc gửi phiếu yêu cầu nhập hàng cho Admin.
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter('OUT_OF_STOCK');
                      setInvPage(1);
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold transition"
                  >
                    Xem sản phẩm hết hàng ({outOfStockCount}) →
                  </button>
                  <button
                    type="button"
                    onClick={() => setDismissedOosBanner(true)}
                    aria-label="Tắt thông báo sản phẩm hết hàng"
                    title="Tắt thông báo này"
                    className="p-1.5 rounded-lg text-rose-700 hover:bg-rose-200/70 transition"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Filter & Search Bar */}
            <div className="bg-white border border-brand-slate/15 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2 text-sm">
                {[
                  { id: 'ALL', label: 'Tất cả sản phẩm', badge: null as number | null },
                  { id: 'OUT_OF_STOCK', label: 'Sản phẩm hết hàng', badge: outOfStockCount },
                  { id: 'ACTIVE', label: 'Đang bán (ACTIVE)', badge: null as number | null },
                  { id: 'PAUSED', label: 'Tạm ngưng (PAUSED)', badge: null as number | null },
                  { id: 'DISCONTINUED', label: 'Dừng bán / Ngừng KD (DISCONTINUED)', badge: null as number | null },
                ].map((f) => {
                  const isActive = statusFilter === f.id;
                  const isOos = f.id === 'OUT_OF_STOCK';
                  return (
                    <button
                      key={f.id}
                      onClick={() => {
                        setStatusFilter(f.id);
                        setInvPage(1);
                      }}
                      className={`px-3 py-1.5 rounded-lg font-semibold transition inline-flex items-center gap-1.5 ${
                        isActive
                          ? isOos
                            ? 'bg-rose-600 text-white'
                            : 'bg-brand-dark text-white'
                          : isOos && outOfStockCount > 0
                          ? 'bg-rose-50 text-rose-800 border border-rose-200 hover:bg-rose-100'
                          : 'bg-gray-100 text-brand-navy hover:bg-gray-200'
                      }`}
                    >
                      <span>{f.label}</span>
                      {isOos && (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                            isActive
                              ? 'bg-white/20 text-white'
                              : outOfStockCount > 0
                              ? 'bg-rose-600 text-white'
                              : 'bg-gray-200 text-brand-slate'
                          }`}
                        >
                          {outOfStockCount}
                        </span>
                      )}
                    </button>
                  );
                })}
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
                  className="flex-1 sm:w-64 px-3.5 py-2 border border-brand-slate/25 rounded-lg text-sm"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 bg-brand-dark text-white text-sm font-semibold rounded-lg hover:bg-brand-navy"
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
                    className="px-2.5 py-2 border border-brand-slate/25 text-sm rounded-lg hover:bg-brand-light"
                  >
                    Xóa
                  </button>
                )}
              </form>
            </div>

            {/* Inventory Table */}
            <div className="bg-white border border-brand-slate/15 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-brand-slate/15 flex flex-wrap justify-between items-center gap-2">
                <div>
                  <h2 className="text-base font-bold text-brand-dark">Kho Hàng Cơ Sở ({invTotal.toLocaleString('vi-VN')} sản phẩm)</h2>
                  <p className="text-xs text-brand-slate mt-0.5">
                    Trạng thái kinh doanh chỉ áp dụng riêng cho chi nhánh này. Để tăng tồn kho, bấm <strong>Yêu cầu nhập</strong> gửi Admin duyệt xuất từ Kho Tổng.
                  </p>
                </div>
                {loading && <span className="text-sm text-gray-400">Đang tải...</span>}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-brand-light border-b border-brand-slate/15 text-brand-slate uppercase text-xs">
                    <tr>
                      <th className="px-4 py-3">SKU</th>
                      <th className="px-4 py-3">Sản phẩm</th>
                      <th className="px-4 py-3 text-right">Giá bán</th>
                      <th className="px-4 py-3">Tồn cơ sở</th>
                      <th className="px-4 py-3">Trạng thái kinh doanh</th>
                      <th className="px-4 py-3 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-slate/10">
                    {rows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-brand-slate">
                          Chi nhánh hiện chưa có sản phẩm nào trong bộ lọc này.
                        </td>
                      </tr>
                    ) : (
                      rows.map((r) => (
                        <tr key={r.product_id} className="hover:bg-brand-light">
                          <td className="px-4 py-3 font-mono font-semibold text-brand-navy">{r.sku}</td>
                          <td className="px-4 py-3 font-medium text-brand-dark max-w-xs">{r.title}</td>
                          <td className="px-4 py-3 text-right font-semibold">{formatCurrency(r.price)}</td>
                          <td className="px-4 py-3">
                            {isAdminMode ? (
                              <input
                                type="number"
                                min={0}
                                value={r.stock}
                                onChange={(e) =>
                                  setRows((prev) =>
                                    prev.map((x) => (x.product_id === r.product_id ? { ...x, stock: Number(e.target.value) } : x))
                                  )
                                }
                                className="w-20 px-2 py-1 border border-brand-slate/25 rounded text-center font-bold"
                              />
                            ) : (
                              <span
                                className={`inline-flex items-center justify-center min-w-12 px-2.5 py-1 rounded-lg border font-bold ${
                                  r.stock <= 0
                                    ? 'bg-rose-50 border-rose-200 text-rose-700'
                                    : r.stock <= 3
                                    ? 'bg-amber-50 border-amber-200 text-amber-800'
                                    : 'bg-brand-light border-brand-slate/20 text-brand-dark'
                                }`}
                                title="Tồn kho cơ sở chỉ tăng khi Admin duyệt Phiếu yêu cầu nhập hàng từ Kho Tổng"
                              >
                                {r.stock}
                              </span>
                            )}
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
                                  : 'border-brand-slate/25 bg-white text-brand-dark'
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
                              className="px-2.5 py-1 bg-brand-dark text-white rounded text-xs font-semibold hover:bg-brand-navy"
                            >
                              Lưu
                            </button>
                            <button
                              onClick={() => {
                                setRestockTarget(r);
                                setRestockQty(15);
                                setRestockNote('');
                              }}
                              className="px-2.5 py-1 border border-brand-slate/25 text-gray-800 rounded text-xs font-semibold hover:bg-gray-100"
                            >
                              Yêu cầu nhập
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {invTotal > INV_PAGE_SIZE && (
                <div className="p-4 border-t border-brand-slate/15 bg-brand-light flex flex-wrap items-center justify-between gap-3 text-sm text-brand-slate">
                  <span>
                    Hiển thị {(invPage - 1) * INV_PAGE_SIZE + 1} – {Math.min(invPage * INV_PAGE_SIZE, invTotal)} trên tổng{' '}
                    <strong>{invTotal.toLocaleString('vi-VN')}</strong> sản phẩm
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={invPage <= 1 || loading}
                      onClick={() => setInvPage((p) => Math.max(1, p - 1))}
                      className="px-3 py-1.5 border border-brand-slate/25 bg-white rounded-lg font-semibold hover:bg-gray-100 disabled:opacity-40"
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
                      className="px-3 py-1.5 border border-brand-slate/25 bg-white rounded-lg font-semibold hover:bg-gray-100 disabled:opacity-40"
                    >
                      Trang sau →
                    </button>
                  </div>
                </div>
              )}
            </div>
              </div>
            )}

            {inventorySubTab === 'logs' && (
              <BranchInventoryLogsPanel
                token={token}
                storeId={isAdminMode ? managedStoreId : undefined}
                refreshKey={branchLogRefreshKey}
                onTotalChange={setBranchLogCount}
              />
            )}
          </div>
        )}

        {/* TAB 04: PHIẾU YÊU CẦU NHẬP HÀNG */}
        {activeTab === 'restocks' && (
          <div className="bg-white border border-brand-slate/15 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-brand-slate/15">
              <h2 className="text-base font-bold text-brand-dark">Phiếu Yêu Cầu Nhập Hàng Đã Gửi ({requests.length})</h2>
              <p className="text-xs text-brand-slate mt-0.5">
                Theo dõi phản hồi từ Admin Kho Tổng: số ngày hàng về dự kiến và thông báo ngay khi hàng đã về chi nhánh.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-brand-light border-b border-brand-slate/15 text-brand-slate uppercase text-xs">
                  <tr>
                    <th className="px-4 py-3">Sản phẩm</th>
                    <th className="px-4 py-3 text-center">SL xin nhập</th>
                    <th className="px-4 py-3">Ghi chú &amp; Phản hồi Kho Tổng</th>
                    <th className="px-4 py-3">Trạng thái &amp; Dự kiến về</th>
                    <th className="px-4 py-3">Ngày tạo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-slate/10">
                  {requests.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-brand-slate">Chưa có phiếu yêu cầu nhập hàng nào.</td>
                    </tr>
                  ) : (
                    requests.map((req) => (
                      <tr
                        key={req.id}
                        id={`manager-restock-${req.id}`}
                        className={focusItemId === req.id ? 'bg-teal-50 ring-2 ring-inset ring-brand-accent transition' : ''}
                      >
                        <td className="px-4 py-3 font-medium text-brand-dark">
                          {req.product_sku && req.product_title
                            ? `${req.product_sku} — ${req.product_title}`
                            : productTitleMap[req.product_id] || req.product_id}
                        </td>
                        <td className="px-4 py-3 text-center font-bold">{req.requested_qty}</td>
                        <td className="px-4 py-3 text-xs space-y-1">
                          <div className="text-brand-slate">{req.note || '—'}</div>
                          {req.admin_note && (
                            <div className="text-brand-navy font-medium">
                              Admin: {req.admin_note}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 space-y-1">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-xs font-bold ${
                              req.status === 'APPROVED'
                                ? 'bg-emerald-100 text-emerald-800'
                                : req.status === 'IN_TRANSIT'
                                ? 'bg-sky-100 text-sky-800'
                                : req.status === 'REJECTED'
                                ? 'bg-red-100 text-red-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {req.status === 'APPROVED'
                              ? 'Hàng đã về kho (+' + req.requested_qty + ')'
                              : req.status === 'IN_TRANSIT'
                              ? 'Admin đã duyệt · Đang về kho'
                              : req.status === 'REJECTED'
                              ? 'Từ chối'
                              : 'Chờ Admin duyệt'}
                          </span>
                          {req.estimated_days && (
                            <div className="text-[11px] font-semibold text-sky-900">
                              Dự kiến: {req.estimated_days} ngày
                              {req.expected_arrival_at ? ` (${req.expected_arrival_at})` : ''}
                            </div>
                          )}
                          {req.arrived_at && (
                            <div className="text-[11px] font-semibold text-emerald-800">
                              Đã nhập kho lúc: {req.arrived_at}
                            </div>
                          )}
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

        {/* TAB 05: QUẢN LÝ ĐẶT TRƯỚC (PRE-ORDER) */}
        {activeTab === 'preorders' && (
          <PreOrdersManagementPanel
            token={token}
            mode="manager"
            storeId={isAdminMode ? managedStoreId : undefined}
            focusId={focusItemId}
            refreshKey={preorderRefreshKey}
            onNotify={notify}
            onCountsChange={setPreorderCounts}
            onInventoryUpdated={() => {
              setBranchLogRefreshKey((k) => k + 1);
              loadData(token, statusFilter, invPage, appliedSearch);
            }}
          />
        )}

        {/* TAB 05: DANH MỤC, KHUYẾN MÃI & VẬN CHUYỂN */}
        {activeTab === 'ops' && (
          <OpsManagementPanel
            token={token}
            onNotify={notify}
            isAdmin={isAdminMode}
            branchStoreId={managedStoreId || authUser?.store_id || null}
          />
        )}

        {/* TAB 04: KHÁCH HÀNG CHI NHÁNH */}
        {activeTab === 'customers' && (
          <div className="bg-white border border-brand-slate/15 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-brand-slate/15">
              <h2 className="text-base font-bold text-brand-dark">Thông Tin Khách Hàng Chi Nhánh ({customers.length})</h2>
              <p className="mt-1 text-sm text-brand-slate">Khách đã đăng ký hoặc phát sinh đơn tại chi nhánh này.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-brand-light border-b border-brand-slate/15 text-brand-slate uppercase text-xs">
                  <tr>
                    <th className="px-4 py-3">Khách hàng</th>
                    <th className="px-4 py-3">Liên hệ</th>
                    <th className="px-4 py-3 text-center">Đơn hàng</th>
                    <th className="px-4 py-3 text-right">Đã chi</th>
                    <th className="px-4 py-3">Đơn gần nhất</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-slate/10">
                  {customers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-brand-slate">Chưa có thông tin khách hàng tại chi nhánh.</td>
                    </tr>
                  ) : (
                    customers.map((customer) => (
                      <tr key={customer.user_id || customer.email}>
                        <td className="px-4 py-3 font-semibold">{customer.full_name}</td>
                        <td className="px-4 py-3">
                          <div>{customer.email}</div>
                          <div className="text-brand-slate">{customer.phone || 'Chưa có số điện thoại'}</div>
                        </td>
                        <td className="px-4 py-3 text-center font-semibold">{customer.order_count}</td>
                        <td className="px-4 py-3 text-right font-semibold">{formatCurrency(customer.total_spent)}</td>
                        <td className="px-4 py-3">
                          <div>{customer.last_order_code || 'Chưa có đơn'}</div>
                          <div className="text-brand-slate">
                            {customer.order_status || (customer.is_verified ? 'Đã xác thực' : 'Chờ xác thực')}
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

        {/* TAB 5: BRANCH REVIEWS & Q&A */}
        {activeTab === 'reviews' && (
          <ReviewManagementPanel
            token={token}
            mode="manager"
            storeId={effectiveStoreId}
            storeLabel={storeMeta.name ? `${storeMeta.name} (${storeMeta.code})` : undefined}
            onCountsChange={setReviewCounts}
          />
        )}

        {/* TAB 08: BRANCH SHIPPER APPLICATIONS REVIEW */}
        {activeTab === 'shipper_apps' && (
          <ShipperApplicationsPanel
            token={token}
            mode="manager"
            storeId={effectiveStoreId}
            storeLabel={storeMeta.name ? `${storeMeta.name} (${storeMeta.code})` : undefined}
            onNotify={notify}
            onDecisionDone={() =>
              opsFetchShippers(token, isAdminMode ? managedStoreId : undefined)
                .then((list) => setShippers(list))
                .catch(() => {})
            }
            onCountsChange={setShipperAppCounts}
          />
        )}
        </div>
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

      {/* Cancel Order Modal (with stock restore notice) */}
      {cancelOrderTarget && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-brand-slate/15 w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-bold text-brand-dark">Từ Chối / Hủy Đơn Hàng</h3>
            <p className="text-sm text-brand-slate leading-relaxed">
              Bạn chắc chắn muốn hủy đơn <strong className="font-mono text-brand-dark">{cancelOrderTarget.order_code}</strong> của khách{' '}
              <strong>{cancelOrderTarget.customer_name}</strong>? Toàn bộ số lượng sản phẩm sẽ được{' '}
              <strong>tự động hoàn lại vào tồn kho chi nhánh</strong>.
            </p>
            <div className="space-y-1 text-sm">
              <label className="block font-semibold text-brand-navy">Lý do hủy (tùy chọn)</label>
              <textarea
                rows={3}
                value={cancelOrderReason}
                onChange={(e) => setCancelOrderReason(e.target.value)}
                placeholder="VD: Khách yêu cầu hủy qua điện thoại / Không liên hệ được xác nhận..."
                className="w-full px-3 py-2 border border-brand-slate/25 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setCancelOrderTarget(null);
                  setCancelOrderReason('');
                }}
                className="px-4 py-2 border border-brand-slate/25 text-sm font-semibold rounded-lg hover:bg-brand-light"
              >
                Quay lại
              </button>
              <button
                type="button"
                disabled={updatingOrderId === cancelOrderTarget.id}
                onClick={() => handleUpdateOrderStatus(cancelOrderTarget, 'CANCELLED', cancelOrderReason)}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold rounded-lg disabled:opacity-50"
              >
                {updatingOrderId === cancelOrderTarget.id ? 'Đang hủy...' : 'Xác Nhận Hủy & Hoàn Kho'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Restock Modal */}
      {restockTarget && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-brand-slate/15 w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-bold text-brand-dark">Gửi Yêu Cầu Nhập Hàng Lên Admin</h3>
            <p className="text-sm text-brand-slate">
              Sản phẩm: <strong>{restockTarget.title}</strong> ({restockTarget.sku})
            </p>
            <form onSubmit={handleSubmitRestock} className="space-y-3 text-sm">
              <div>
                <label className="block font-semibold mb-1">Số lượng cần nhập</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={restockQty}
                  onChange={(e) => setRestockQty(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-brand-slate/25 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Lý do / Ghi chú</label>
                <textarea
                  rows={3}
                  value={restockNote}
                  onChange={(e) => setRestockNote(e.target.value)}
                  placeholder="VD: Cơ sở sắp hết hàng, cần bổ sung gấp cho cuối tuần..."
                  className="w-full px-3 py-2 border border-brand-slate/25 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setRestockTarget(null)} className="px-4 py-2 border border-brand-slate/25 rounded-lg">
                  Hủy
                </button>
                <button type="submit" className="px-4 py-2 bg-brand-dark text-white font-semibold rounded-lg">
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
