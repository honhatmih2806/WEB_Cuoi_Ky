'use client';

import React, { useState, useEffect } from 'react';
import {
  BarChart3,
  CalendarClock,
  Camera,
  ClipboardCheck,
  Eye,
  EyeOff,
  History,
  LayoutDashboard,
  Menu,
  MessageSquare,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  ShoppingBag,
  Sliders,
  Store,
  Trash2,
  Truck,
  Users,
  X,
} from 'lucide-react';
import {
  fetchAdminDashboard,
  fetchAdminWarehouse,
  createAdminProduct,
  updateAdminProductStock,
  deleteAdminProduct,
  fetchAdminOrders,
  updateAdminOrderStatus,
  fetchProvinces,
  fetchDistricts,
  fetchWards,
  LocationOption,
  getStoredAuth,
  verifyStoredAuth,
} from '../../services/api';
import {
  generatePreviewStoreCode,
  sanitizePhoneInput,
  validateStreetAddress,
  validateVietnamesePhone,
} from '../../services/validation';
import { OpsManagementPanel } from '../../components/OpsManagementPanel';
import { opsAssignShipper, opsFetchShippers } from '../../services/api';
import { formatCurrency } from '../../components/ProductCard';
import { ForgotPasswordModal } from '../../components/ForgotPasswordModal';
import { AdminRevenueDashboard } from '../../components/AdminRevenueDashboard';
import { ReviewManagementPanel } from '../../components/ReviewManagementPanel';
import { ShipperApplicationsPanel } from '../../components/ShipperApplicationsPanel';
import { InventoryLogsPanel } from '../../components/InventoryLogsPanel';
import { NotificationBell } from '../../components/NotificationBell';
import { PreOrdersManagementPanel } from '../../components/PreOrdersManagementPanel';
import { AdminProductEditorModal } from '../../components/AdminProductEditorModal';
import { AdminUserDetailModal } from '../../components/AdminUserDetailModal';
import { AvatarUploadModal, UserAvatar } from '../../components/UserAvatar';
import { usePortalUrls } from '../../services/portalUrls';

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
  assigned_store_count?: number;
  pending_restock_qty?: number;
  shortage_qty?: number;
  suggested_import_qty?: number;
  pending_restock_stores?: string[];
}

interface ProductStoreAllocationRow {
  store_id: string;
  store_code: string;
  store_name: string;
  address: string;
  is_active: boolean;
  manager_name: string | null;
  manager_email: string | null;
  assigned: boolean;
  stock: number;
  business_status: 'ACTIVE' | 'PAUSED' | 'DISCONTINUED';
  initial_stock?: number;
  initial_assigned?: boolean;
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
  const portalUrls = usePortalUrls();
  const [token, setToken] = useState<string>('');
  const [currentAdminId, setCurrentAdminId] = useState<string>('');
  const [adminProfile, setAdminProfile] = useState<{ full_name: string; role: string; avatar_url?: string | null }>({
    full_name: 'Admin',
    role: 'ADMIN',
    avatar_url: null,
  });
  const [showAvatarModal, setShowAvatarModal] = useState<boolean>(false);
  const [sidebarMode, setSidebarMode] = useState<'expanded' | 'collapsed' | 'hidden'>('expanded');
  const [forbiddenRole, setForbiddenRole] = useState<string>('');
  const [username, setUsername] = useState<string>('admin@utetechstore.com');
  const [password, setPassword] = useState<string>('');
  const [loginError, setLoginError] = useState<string>('');
  const [loginSuccess, setLoginSuccess] = useState<string>('');
  const [showForgotModal, setShowForgotModal] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<
    'revenue' | 'warehouse_hub' | 'orders' | 'stores' | 'users' | 'reviews' | 'ops' | 'shipper_apps'
  >('revenue');
  const [warehouseSubTab, setWarehouseSubTab] = useState<'warehouse' | 'restocks' | 'preorders' | 'logs'>('warehouse');
  const [preorderCounts, setPreorderCounts] = useState<{ total: number; action_needed: number }>({ total: 0, action_needed: 0 });
  const [focusItemId, setFocusItemId] = useState<string>('');
  const [preorderRefreshKey, setPreorderRefreshKey] = useState<number>(0);
  const [restockEtaDraft, setRestockEtaDraft] = useState<Record<string, number>>({});
  const [restockNoteDraft, setRestockNoteDraft] = useState<Record<string, string>>({});
  const [whStockFilter, setWhStockFilter] = useState<'ALL' | 'OUT_OF_STOCK' | 'LOW_STOCK' | 'ALERT' | 'RESTOCK_SHORTAGE'>('ALL');
  const [whAlertCounts, setWhAlertCounts] = useState<{
    out_of_stock: number;
    low_stock: number;
    alert: number;
    restock_shortage: number;
  }>({
    out_of_stock: 0,
    low_stock: 0,
    alert: 0,
    restock_shortage: 0,
  });
  const [quickImportDraft, setQuickImportDraft] = useState<Record<string, number>>({});
  const [quickImportBusyId, setQuickImportBusyId] = useState<string>('');
  const [logTotalCount, setLogTotalCount] = useState<number>(0);
  const [logRefreshKey, setLogRefreshKey] = useState<number>(0);
  const [reviewCounts, setReviewCounts] = useState<{ total: number; unreplied: number }>({ total: 0, unreplied: 0 });
  const [shipperAppCounts, setShipperAppCounts] = useState<{ total: number; pending: number }>({ total: 0, pending: 0 });
  const [shippers, setShippers] = useState<{ id: string; full_name: string; email: string; store_id?: string | null; store_code?: string | null; store_name?: string | null }[]>([]);
  const [stores, setStores] = useState<any[]>([]);
  const [showCreateStoreModal, setShowCreateStoreModal] = useState<boolean>(false);
  const [newStore, setNewStore] = useState({
    code: '',
    name: '',
    streetDetail: '',
    phone: '',
    is_active: true,
    manager_id: '',
  });
  const [storeProvinces, setStoreProvinces] = useState<LocationOption[]>([]);
  const [storeDistricts, setStoreDistricts] = useState<LocationOption[]>([]);
  const [storeWards, setStoreWards] = useState<LocationOption[]>([]);
  const [storeProvinceCode, setStoreProvinceCode] = useState<string>('');
  const [storeDistrictCode, setStoreDistrictCode] = useState<string>('');
  const [storeWardCode, setStoreWardCode] = useState<string>('');
  const [loadingStoreDistricts, setLoadingStoreDistricts] = useState<boolean>(false);
  const [loadingStoreWards, setLoadingStoreWards] = useState<boolean>(false);
  const [createStoreError, setCreateStoreError] = useState<string>('');
  const [storeManagerDraft, setStoreManagerDraft] = useState<Record<string, string>>({});
  const [imports, setImports] = useState<any[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<string>('');
  const [importItems, setImportItems] = useState<any[]>([]);
  const [restocks, setRestocks] = useState<any[]>([]);

  // Users & RBAC management states
  const [users, setUsers] = useState<any[]>([]);
  const [userRoleFilter, setUserRoleFilter] = useState<string>('ALL');
  const [userSearch, setUserSearch] = useState<string>('');
  const [userEdits, setUserEdits] = useState<Record<string, { role: string; store_id: string }>>({});
  const [showCreateUserModal, setShowCreateUserModal] = useState<boolean>(false);
  const [detailUserId, setDetailUserId] = useState<string | null>(null);
  const [deleteUserTarget, setDeleteUserTarget] = useState<{
    id: string;
    full_name: string;
    email: string;
    role: string;
  } | null>(null);
  const [deletingUser, setDeletingUser] = useState<boolean>(false);
  const [newUser, setNewUser] = useState({
    full_name: '',
    email: '',
    phone: '',
    password: '',
    role: 'MANAGER',
    store_id: '',
  });
  const [whPage, setWhPage] = useState<number>(1);
  const [whTotal, setWhTotal] = useState<number>(0);
  const WH_PAGE_SIZE = 50;

  // Data states
  const [dashboard, setDashboard] = useState<any>(null);
  const [warehouse, setWarehouse] = useState<WarehouseItem[]>([]);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('ALL');
  const [orderSearch, setOrderSearch] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<string>('stock_asc');
  const [loading, setLoading] = useState<boolean>(false);
  const [toast, setToast] = useState<string>('');

  // Inline edit buffer: { [productId]: { stock, price } }
  const [editMap, setEditMap] = useState<Record<string, { stock: number; price: number }>>({});

  // Add / Edit Product Modal (Media + Video + Specs + Full Description)
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [editProductId, setEditProductId] = useState<string | null>(null);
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
  const [newProdStoreAllocs, setNewProdStoreAllocs] = useState<Record<string, { assigned: boolean; stock: number }>>({});

  // Product -> Branch Allocation Modal (per product)
  const [allocProduct, setAllocProduct] = useState<{
    id: string;
    sku: string;
    title: string;
    price: number;
    central_stock: number;
  } | null>(null);
  const [allocRows, setAllocRows] = useState<ProductStoreAllocationRow[]>([]);
  const [allocLoading, setAllocLoading] = useState<boolean>(false);
  const [allocSaving, setAllocSaving] = useState<boolean>(false);

  // Bulk Product Assignment (Warehouse multi-select)
  const [selectedProdIds, setSelectedProdIds] = useState<string[]>([]);
  const [bulkStoreId, setBulkStoreId] = useState<string>('');
  const [bulkStock, setBulkStock] = useState<number>(5);
  const [bulkMode, setBulkMode] = useState<'set' | 'add'>('set');
  const [bulkBusy, setBulkBusy] = useState<boolean>(false);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  const updateSidebarMode = (nextMode: 'expanded' | 'collapsed' | 'hidden') => {
    setSidebarMode(nextMode);
    try {
      window.localStorage.setItem('utetech_admin_sidebar_mode', nextMode);
    } catch {}
  };

  useEffect(() => {
    try {
      const savedMode = window.localStorage.getItem('utetech_admin_sidebar_mode');
      if (savedMode === 'expanded' || savedMode === 'collapsed' || savedMode === 'hidden') {
        setSidebarMode(savedMode);
      }
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get('tab');
      const subParam = params.get('sub');
      const focusParam = params.get('focus');
      if (focusParam) setFocusItemId(focusParam);
      if (
        tabParam === 'revenue' ||
        tabParam === 'warehouse_hub' ||
        tabParam === 'orders' ||
        tabParam === 'stores' ||
        tabParam === 'users' ||
        tabParam === 'reviews' ||
        tabParam === 'ops' ||
        tabParam === 'shipper_apps'
      ) {
        setActiveTab(tabParam);
      }
      if (
        subParam === 'warehouse' ||
        subParam === 'restocks' ||
        subParam === 'preorders' ||
        subParam === 'logs'
      ) {
        setActiveTab('warehouse_hub');
        setWarehouseSubTab(subParam);
      }
    } catch {}

    let active = true;
    const stored = getStoredAuth();
    if (!stored) return;
    verifyStoredAuth().then((verified) => {
      if (!active || !verified) return;
      if (verified.role === 'ADMIN' || verified.role === 'SUPERADMIN') {
        setToken(verified.access_token);
        setCurrentAdminId(verified.user_id || '');
        setAdminProfile({
          full_name: verified.full_name || 'Admin',
          role: verified.role || 'ADMIN',
          avatar_url: verified.avatar_url ?? null,
        });
        setForbiddenRole('');
      } else {
        setForbiddenRole(verified.role || 'USER');
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const loadAll = async (authToken: string, q = searchQuery, s = sortBy, page = whPage, sf = whStockFilter) => {
    setLoading(true);
    try {
      const headers = { Authorization: `Bearer ${authToken}` };
      const [dashData, whRes, ordData, storeData, importData, restockData, userData, logMeta, preMeta] = await Promise.all([
        fetchAdminDashboard(authToken),
        fetchAdminWarehouse(authToken, q, s, page, WH_PAGE_SIZE, sf),
        fetchAdminOrders(authToken),
        fetch(`${API_BASE}/admin/stores`, { headers }).then((r) => (r.ok ? r.json() : null)).then((j) => j?.data ?? j ?? []).catch(() => []),
        fetch(`${API_BASE}/admin/imports`, { headers }).then((r) => (r.ok ? r.json() : null)).then((j) => j?.data ?? j ?? []).catch(() => []),
        fetch(`${API_BASE}/admin/restock-requests`, { headers }).then((r) => (r.ok ? r.json() : null)).then((j) => j?.data ?? j ?? []).catch(() => []),
        fetch(`${API_BASE}/admin/users`, { headers }).then((r) => (r.ok ? r.json() : null)).then((j) => j?.data ?? j ?? []).catch(() => []),
        fetch(`${API_BASE}/admin/inventory-logs?page_size=1`, { headers, cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch(`${API_BASE}/preorders/admin`, { headers, cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ]);
      const whData = whRes.items;
      setDashboard(dashData);
      setWarehouse(whData);
      setWhTotal(whRes.total);
      setWhAlertCounts({
        out_of_stock: whRes.out_of_stock_count ?? 0,
        low_stock: whRes.low_stock_count ?? 0,
        alert: whRes.alert_count ?? 0,
        restock_shortage: whRes.restock_shortage_count ?? 0,
      });
      setOrders(ordData);
      const safeStores = Array.isArray(storeData) ? storeData : [];
      const safeUsers = Array.isArray(userData) ? userData : [];
      setStores(safeStores);
      setUsers(safeUsers);
      setImports(Array.isArray(importData) ? importData : []);
      const safeRestocks = Array.isArray(restockData) ? restockData : [];
      setRestocks(safeRestocks);
      setRestockEtaDraft((prev) => {
        const next = { ...prev };
        safeRestocks.forEach((rq: any) => {
          if (next[rq.id] === undefined) {
            next[rq.id] = Number(rq.estimated_days || rq.suggested_eta_days || 3);
          }
        });
        return next;
      });
      if (preMeta?.meta) {
        const pm = preMeta.meta;
        setPreorderCounts({
          total: Number(pm.total || 0),
          action_needed: Number(
            pm.action_needed ??
              (Number(pm.pending_admin || 0) + Number(pm.waiting_arrival || 0))
          ),
        });
      }
      if (logMeta?.meta?.summary) {
        setLogTotalCount(Number(logMeta.meta.summary.total || 0));
      }
      setLogRefreshKey((k) => k + 1);

      const stDrafts: Record<string, string> = {};
      safeStores.forEach((st: any) => {
        stDrafts[st.id] = st.manager_id || '';
      });
      setStoreManagerDraft(stDrafts);

      const uDrafts: Record<string, { role: string; store_id: string }> = {};
      safeUsers.forEach((u: any) => {
        uDrafts[u.id] = { role: u.role, store_id: u.store_id || '' };
      });
      setUserEdits(uDrafts);

      const initialEdits: Record<string, { stock: number; price: number }> = {};
      const initialQuickImports: Record<string, number> = {};
      whData.forEach((item: WarehouseItem) => {
        initialEdits[item.id] = { stock: item.stock, price: item.price };
        if (item.suggested_import_qty && item.suggested_import_qty > 0) {
          initialQuickImports[item.id] = item.suggested_import_qty;
        }
      });
      setEditMap(initialEdits);
      setQuickImportDraft(initialQuickImports);
    } catch (err: any) {
      const msg = String(err?.message || '');
      const lower = msg.toLowerCase();
      if (
        lower.includes('hết hạn') ||
        lower.includes('quyền') ||
        lower.includes('đăng nhập') ||
        lower.includes('chỉ admin') ||
        lower.includes('không còn hoạt động') ||
        lower.includes('bị khóa') ||
        lower.includes('token')
      ) {
        localStorage.removeItem('utetech_auth');
        localStorage.removeItem('utetech_admin_token');
        setToken('');
      }
      notify(msg || 'Không thể tải dữ liệu');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) loadAll(token, searchQuery, sortBy, whPage, whStockFilter);
  }, [token, sortBy, whPage, whStockFilter]);

  useEffect(() => {
    if (!token) return;
    fetch(`${API_BASE}/reviews/manage?page_size=1`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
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

    fetch(`${API_BASE}/shipper/applications`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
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
  }, [token]);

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
      setCurrentAdminId(data.user_id || '');
      setAdminProfile({
        full_name: data.full_name || 'Admin',
        role: data.role || 'ADMIN',
        avatar_url: data.avatar_url ?? null,
      });
      setForbiddenRole('');
    } catch (err: any) {
      setLoginError(err.message || 'Sai thông tin đăng nhập');
    }
  };

  useEffect(() => {
    if (showCreateStoreModal && storeProvinces.length === 0) {
      fetchProvinces().then(setStoreProvinces);
    }
  }, [showCreateStoreModal, storeProvinces.length]);

  useEffect(() => {
    if (!storeProvinceCode) {
      setStoreDistricts([]);
      setStoreDistrictCode('');
      setStoreWards([]);
      setStoreWardCode('');
      return;
    }
    let active = true;
    setLoadingStoreDistricts(true);
    setStoreDistricts([]);
    setStoreDistrictCode('');
    setStoreWards([]);
    setStoreWardCode('');
    fetchDistricts(Number(storeProvinceCode)).then((list) => {
      if (!active) return;
      setStoreDistricts(list);
      setLoadingStoreDistricts(false);
    });
    return () => {
      active = false;
    };
  }, [storeProvinceCode]);

  useEffect(() => {
    if (!storeDistrictCode) {
      setStoreWards([]);
      setStoreWardCode('');
      return;
    }
    let active = true;
    setLoadingStoreWards(true);
    setStoreWards([]);
    setStoreWardCode('');
    fetchWards(Number(storeDistrictCode)).then((list) => {
      if (!active) return;
      setStoreWards(list);
      setLoadingStoreWards(false);
    });
    return () => {
      active = false;
    };
  }, [storeDistrictCode]);

  const resetCreateStoreModal = () => {
    setShowCreateStoreModal(false);
    setCreateStoreError('');
    setNewStore({ code: '', name: '', streetDetail: '', phone: '', is_active: true, manager_id: '' });
    setStoreProvinceCode('');
    setStoreDistrictCode('');
    setStoreWardCode('');
  };

  const handleCreateStore = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateStoreError('');

    const provinceName = storeProvinces.find((p) => String(p.code) === storeProvinceCode)?.name || '';
    const districtName = storeDistricts.find((d) => String(d.code) === storeDistrictCode)?.name || '';
    const wardName = storeWards.find((w) => String(w.code) === storeWardCode)?.name || '';

    if (!provinceName || !districtName || !wardName) {
      setCreateStoreError('Vui lòng chọn đầy đủ Tỉnh/Thành phố, Quận/Huyện và Phường/Xã có thật cho chi nhánh.');
      return;
    }
    const streetCheck = validateStreetAddress(newStore.streetDetail);
    if (!streetCheck.valid) {
      setCreateStoreError(streetCheck.error || 'Vui lòng nhập đúng số nhà, tên đường có thật.');
      return;
    }
    if (newStore.phone.trim()) {
      const phoneCheck = validateVietnamesePhone(newStore.phone);
      if (!phoneCheck.valid) {
        setCreateStoreError(phoneCheck.error || 'Số điện thoại phải gồm đúng 10 chữ số Việt Nam.');
        return;
      }
    }

    const composedAddress = [newStore.streetDetail.trim(), wardName, districtName, provinceName].join(', ');
    try {
      const res = await fetch(`${API_BASE}/admin/stores`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          code: null, // Auto-generated authoritatively by Backend using CN-<PROVINCE>-<DISTRICT>-<SEQ>
          name: newStore.name.trim(),
          address: composedAddress,
          province_name: provinceName,
          district_name: districtName,
          phone: newStore.phone.trim() || null,
          is_active: newStore.is_active,
          manager_id: newStore.manager_id || null,
        }),
      });
      const raw = await res.json();
      if (!res.ok || raw?.success === false) {
        throw new Error(raw?.error?.message || raw?.detail || 'Không thể tạo chi nhánh');
      }
      resetCreateStoreModal();
      notify(`Đã tạo chi nhánh ${raw?.data?.name || ''} (mã tự động: ${raw?.data?.code || ''})!`);
      loadAll(token);
    } catch (err: any) {
      setCreateStoreError(err.message || 'Không thể tạo chi nhánh');
    }
  };

  const handleAssignStoreManager = async (storeId: string) => {
    try {
      const managerId = storeManagerDraft[storeId] || '';
      const res = await fetch(`${API_BASE}/admin/stores/${storeId}/assign-manager`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ manager_id: managerId || null, auto_promote: true }),
      });
      const raw = await res.json();
      if (!res.ok || raw?.success === false) {
        throw new Error(raw?.error?.message || raw?.detail || 'Không thể gán Manager cho kho');
      }
      notify(raw?.data?.message || 'Đã cập nhật Manager phụ trách kho');
      loadAll(token);
    } catch (err: any) {
      notify(err.message);
    }
  };

  const handleToggleStoreActive = async (st: any) => {
    try {
      const res = await fetch(`${API_BASE}/admin/stores/${st.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ is_active: !st.is_active }),
      });
      const raw = await res.json();
      if (!res.ok || raw?.success === false) {
        throw new Error(raw?.error?.message || 'Không thể đổi trạng thái chi nhánh');
      }
      notify(st.is_active ? `Đã tạm đóng ${st.name}` : `Đã mở lại ${st.name}`);
      loadAll(token);
    } catch (err: any) {
      notify(err.message);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = newUser.phone.trim();
    if (cleanPhone) {
      const pCheck = validateVietnamesePhone(cleanPhone);
      if (!pCheck.valid) {
        notify(pCheck.error || 'Số điện thoại không hợp lệ (10 số di động VN)');
        return;
      }
    }
    try {
      const res = await fetch(`${API_BASE}/admin/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          full_name: newUser.full_name.trim(),
          email: newUser.email.trim(),
          phone: cleanPhone || null,
          password: newUser.password,
          role: newUser.role,
          store_id: (newUser.role === 'MANAGER' || newUser.role === 'SHIPPER') && newUser.store_id ? newUser.store_id : null,
        }),
      });
      const raw = await res.json();
      if (!res.ok || raw?.success === false) {
        throw new Error(raw?.error?.message || raw?.detail || 'Không thể tạo tài khoản');
      }
      setShowCreateUserModal(false);
      setNewUser({ full_name: '', email: '', phone: '', password: '', role: 'MANAGER', store_id: '' });
      notify(raw?.data?.note || `Đã tạo tài khoản ${raw?.data?.role} (${raw?.data?.email}) thành công!`);
      loadAll(token);
    } catch (err: any) {
      notify(err.message);
    }
  };

  const handleSaveUserRole = async (u: any, overrideRole?: string, overrideStoreId?: string) => {
    const draft = userEdits[u.id] || { role: u.role, store_id: u.store_id || '' };
    const nextRole = overrideRole || draft.role;
    const nextStoreId = overrideStoreId !== undefined ? overrideStoreId : draft.store_id;
    try {
      const res = await fetch(`${API_BASE}/admin/users/${u.id}/role`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          role: nextRole,
          store_id: nextRole === 'MANAGER' || nextRole === 'SHIPPER' ? (nextStoreId || null) : null,
          clear_store: (nextRole === 'MANAGER' || nextRole === 'SHIPPER') && !nextStoreId,
        }),
      });
      const raw = await res.json();
      if (!res.ok || raw?.success === false) {
        throw new Error(raw?.error?.message || raw?.detail || 'Không thể cập nhật phân quyền');
      }
      notify(raw?.data?.note || `Đã cập nhật ${u.full_name} → ${nextRole}${raw?.data?.store_name ? ` (${raw.data.store_name})` : ''}`);
      loadAll(token);
    } catch (err: any) {
      notify(err.message);
    }
  };

  const handleToggleUserActive = async (u: any) => {
    try {
      const res = await fetch(`${API_BASE}/admin/users/${u.id}/role`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ is_active: !u.is_active }),
      });
      const raw = await res.json();
      if (!res.ok || raw?.success === false) {
        throw new Error(raw?.error?.message || 'Không thể đổi trạng thái tài khoản');
      }
      notify(u.is_active ? `Đã khóa tài khoản ${u.email}` : `Đã mở khóa tài khoản ${u.email}`);
      loadAll(token);
    } catch (err: any) {
      notify(err.message);
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteUserTarget) return;
    setDeletingUser(true);
    try {
      const res = await fetch(`${API_BASE}/admin/users/${deleteUserTarget.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const raw = await res.json();
      if (!res.ok || raw?.success === false) {
        throw new Error(raw?.error?.message || raw?.detail || 'Không thể xóa tài khoản');
      }
      const deletedInfo = raw?.data;
      setUsers((prev) => prev.filter((item) => item.id !== deleteUserTarget.id));
      if (detailUserId === deleteUserTarget.id) setDetailUserId(null);
      setDeleteUserTarget(null);
      notify(
        deletedInfo?.note ||
          `Đã xóa vĩnh viễn tài khoản ${deleteUserTarget.full_name} (${deleteUserTarget.email}).`
      );
      loadAll(token);
    } catch (err: any) {
      notify(err.message || 'Lỗi khi xóa tài khoản');
    } finally {
      setDeletingUser(false);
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

  const handleReviewRestock = async (
    reqId: string,
    status: 'IN_TRANSIT' | 'APPROVED' | 'REJECTED',
    estimatedDays?: number,
    adminNote?: string
  ) => {
    try {
      const payload: any = { status };
      if (status === 'IN_TRANSIT' && estimatedDays !== undefined) {
        payload.estimated_days = Math.max(1, Number(estimatedDays) || 3);
      }
      if (adminNote && adminNote.trim()) {
        payload.admin_note = adminNote.trim();
      }
      const res = await fetch(`${API_BASE}/admin/restock-requests/${reqId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      const raw = await res.json();
      if (!res.ok || raw?.success === false) {
        throw new Error(raw?.error?.message || raw?.detail || 'Lỗi duyệt yêu cầu');
      }
      if (status === 'IN_TRANSIT') {
        notify(`Đã duyệt & gửi thông báo dự kiến ${raw?.data?.estimated_days ?? payload.estimated_days} ngày tới Manager!`);
      } else if (status === 'APPROVED') {
        notify('Đã xác nhận hàng về chi nhánh, cộng tồn kho & gửi thông báo tới Manager!');
      } else {
        notify('Đã từ chối phiếu yêu cầu nhập hàng.');
      }
      loadAll(token, searchQuery, sortBy, whPage, whStockFilter);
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
    setWhPage(1);
    if (token) loadAll(token, searchQuery, sortBy, 1);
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
      loadAll(token, searchQuery, sortBy, whPage, whStockFilter);
    } catch (err: any) {
      notify(err.message);
    }
  };

  const handleQuickImportForShortage = async (item: WarehouseItem) => {
    const rawQty = quickImportDraft[item.id] ?? item.suggested_import_qty ?? 10;
    const addQty = Math.max(10, Math.ceil(Number(rawQty) / 10) * 10);
    setQuickImportBusyId(item.id);
    try {
      const nextStock = Number(item.stock || 0) + addQty;
      await updateAdminProductStock(token, item.id, {
        stock: nextStock,
        price: Number(item.price),
      });
      notify(
        `Đã nhập thêm +${addQty} máy về Kho Tổng cho ${item.sku} (Tồn mới: ${nextStock}). Bạn có thể sang tab 2. Duyệt Nhập Hàng để duyệt phiếu ngay!`
      );
      loadAll(token, searchQuery, sortBy, whPage, whStockFilter);
    } catch (err: any) {
      notify(err.message || 'Không thể nhập bổ sung về Kho Tổng');
    } finally {
      setQuickImportBusyId('');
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
      const store_allocations = Object.entries(newProdStoreAllocs)
        .filter(([, cfg]) => cfg.assigned)
        .map(([store_id, cfg]) => ({
          store_id,
          stock: Math.max(0, Number(cfg.stock) || 0),
          business_status: 'ACTIVE',
        }));
      await createAdminProduct(token, {
        ...newProd,
        store_allocations: store_allocations.length > 0 ? store_allocations : undefined,
      });
      setShowAddModal(false);
      setNewProd({ ...newProd, title: '', sku: '', brief_desc: '' });
      setNewProdStoreAllocs({});
      notify(
        store_allocations.length > 0
          ? `Đã nhập sản phẩm mới và gán cho ${store_allocations.length} cơ sở!`
          : 'Đã nhập sản phẩm mới vào kho!'
      );
      loadAll(token, searchQuery, sortBy);
    } catch (err: any) {
      notify(err.message);
    }
  };

  const handleOpenAllocModal = async (item: WarehouseItem) => {
    setAllocProduct({
      id: item.id,
      sku: item.sku,
      title: item.title,
      price: item.price,
      central_stock: item.stock,
    });
    setAllocRows([]);
    setAllocLoading(true);
    try {
      const res = await fetch(`${API_BASE}/admin/products/${item.id}/stores`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || 'Không thể tải danh sách cơ sở');
      }
      setAllocProduct(json.data.product);
      setAllocRows(
        (json.data.stores || []).map((r: ProductStoreAllocationRow) => ({
          ...r,
          initial_stock: r.stock,
          initial_assigned: r.assigned,
        }))
      );
    } catch (err: any) {
      notify(err.message || 'Lỗi tải phân bổ cơ sở');
      setAllocProduct(null);
    } finally {
      setAllocLoading(false);
    }
  };

  const handleSaveAllocations = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocProduct) return;
    setAllocSaving(true);
    try {
      const res = await fetch(`${API_BASE}/admin/products/${allocProduct.id}/stores`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          deduct_from_central: true,
          allocations: allocRows.map((r) => ({
            store_id: r.store_id,
            assigned: r.assigned,
            stock: Math.max(0, Number(r.stock) || 0),
            business_status: r.business_status,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || 'Không thể lưu phân bổ cho cơ sở');
      }
      notify(
        `Đã lưu phân bổ ${allocProduct.sku} cho ${json.data.assigned_store_count}/${allocRows.length} cơ sở (Kho Tổng còn ${json.data.central_stock} máy)!`
      );
      setAllocProduct(null);
      loadAll(token, searchQuery, sortBy, whPage);
    } catch (err: any) {
      notify(err.message || 'Lỗi lưu phân bổ');
    } finally {
      setAllocSaving(false);
    }
  };

  const handleBulkAssignProducts = async () => {
    if (selectedProdIds.length === 0) return;
    const targetStoreId = bulkStoreId || stores[0]?.id;
    if (!targetStoreId) {
      notify('Vui lòng chọn cơ sở Manager cần gán sản phẩm');
      return;
    }
    setBulkBusy(true);
    try {
      const res = await fetch(`${API_BASE}/admin/stores/${targetStoreId}/assign-products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          product_ids: selectedProdIds,
          stock: Math.max(0, Number(bulkStock) || 0),
          business_status: 'ACTIVE',
          mode: bulkMode,
          deduct_from_central: true,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || 'Không thể gán sản phẩm hàng loạt');
      }
      notify(
        `Đã gán ${json.data.total_processed} sản phẩm vào ${json.data.store_name} (${json.data.store_code}) — mới: ${json.data.created_count}, cập nhật: ${json.data.updated_count}`
      );
      setSelectedProdIds([]);
      loadAll(token, searchQuery, sortBy, whPage);
    } catch (err: any) {
      notify(err.message || 'Lỗi gán hàng loạt');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkUnassignProducts = async (allStores: boolean) => {
    if (selectedProdIds.length === 0) return;
    const targetStoreId = allStores ? null : (bulkStoreId || stores[0]?.id || null);
    const targetStoreObj = targetStoreId ? stores.find((s) => s.id === targetStoreId) : null;
    const scopeLabel = allStores
      ? 'TOÀN BỘ CÁC CƠ SỞ'
      : targetStoreObj
      ? `${targetStoreObj.name} (${targetStoreObj.code})`
      : 'cơ sở đang chọn';
    if (
      !confirm(
        `Bạn chắc chắn muốn bỏ gán ${selectedProdIds.length} sản phẩm khỏi ${scopeLabel}?\nToàn bộ tồn kho tại cơ sở sẽ được tự động hoàn trả về Kho Tổng.`
      )
    ) {
      return;
    }
    setBulkBusy(true);
    try {
      const res = await fetch(`${API_BASE}/admin/stores/unassign-products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          product_ids: selectedProdIds,
          store_id: targetStoreId,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || 'Không thể bỏ gán sản phẩm');
      }
      notify(
        `Đã bỏ gán ${json.data.affected_products} sản phẩm khỏi ${json.data.scope} và hoàn +${json.data.refunded_units} máy về Kho Tổng!`
      );
      setSelectedProdIds([]);
      loadAll(token, searchQuery, sortBy, whPage);
    } catch (err: any) {
      notify(err.message || 'Lỗi bỏ gán hàng loạt');
    } finally {
      setBulkBusy(false);
    }
  };

  useEffect(() => {
    if (!token) return;
    opsFetchShippers(token).then((list) => setShippers(list)).catch(() => {});
  }, [token]);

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
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-red-200 rounded-2xl p-8 shadow-sm space-y-4 text-center">
          <span className="inline-block text-xs font-bold tracking-widest uppercase px-2.5 py-1 bg-red-50 text-red-700 rounded">
            403 · KHÔNG CÓ QUYỀN TRUY CẬP
          </span>
          <h1 className="text-xl font-extrabold text-brand-dark">Khu vực dành riêng cho Quản trị viên</h1>
          <p className="text-sm text-brand-slate leading-relaxed">
            Bạn đang đăng nhập bằng tài khoản có quyền <strong className="text-brand-dark">{forbiddenRole}</strong>, không được phép truy cập Trang Quản Trị Hệ Thống.
          </p>
          <div className="flex flex-col sm:flex-row gap-2 pt-2">
            <a
              href={forbiddenRole === 'MANAGER' ? portalUrls.manager : portalUrls.shop}
              className="flex-1 py-2.5 bg-brand-accent hover:bg-brand-accentHover text-white text-sm font-bold rounded-lg"
            >
              {forbiddenRole === 'MANAGER' ? 'Về Cổng Manager' : 'Về Trang Cửa Hàng'}
            </a>
            <button
              onClick={handleLogout}
              className="flex-1 py-2.5 border border-brand-slate/30 text-brand-dark text-sm font-semibold rounded-lg hover:bg-brand-light"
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
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-brand-slate/20 rounded-2xl overflow-hidden shadow-md">
          <div className="bg-brand-dark text-white p-6">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold tracking-widest uppercase px-2 py-0.5 bg-brand-navy text-white rounded">
                PROTECHSTORE ADMIN
              </span>
              <a href={portalUrls.shop} className="text-sm text-brand-light/80 hover:text-brand-accent underline">
                Về cửa hàng
              </a>
            </div>
            <h1 className="text-2xl font-extrabold text-white tracking-tight">
              Quản Trị Hệ Thống &amp; Chuỗi Kho
            </h1>
            <p className="text-sm text-brand-light/75 mt-1">
              Đăng nhập quyền Quản trị viên để điều phối chuỗi cửa hàng, duyệt nhập kho và quản lý phân quyền.
            </p>
          </div>

          <div className="p-6">
          {loginSuccess && (
            <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
              {loginSuccess}
            </div>
          )}

          {loginError && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {loginError}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-brand-slate mb-1">Email Quản Trị</label>
              <input
                type="email"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 bg-brand-light border border-brand-slate/25 rounded-lg text-base text-brand-dark focus:bg-white focus:outline-none focus:border-brand-accent"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-brand-slate mb-1">Mật khẩu</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                placeholder="Nhập mật khẩu quản trị"
                className="w-full px-3.5 py-2.5 bg-brand-light border border-brand-slate/25 rounded-lg text-base text-brand-dark focus:bg-white focus:outline-none focus:border-brand-accent"
              />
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
            <button
              type="submit"
              className="w-full py-2.5 bg-brand-accent hover:bg-brand-accentHover text-white text-sm font-bold rounded-lg transition"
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

          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen text-brand-dark">
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 bg-brand-dark text-white px-4 py-3 rounded-lg shadow-xl text-sm font-medium flex items-center gap-2.5 border border-brand-accent max-w-md">
          <span className="w-2 h-2 rounded-full bg-brand-accent shrink-0" />
          <span className="flex-1">{toast}</span>
          <button
            type="button"
            onClick={() => setToast('')}
            aria-label="Đóng thông báo"
            className="p-0.5 rounded hover:bg-brand-navy text-brand-light/70 hover:text-white shrink-0 transition"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Top Bar */}
      <header className="bg-brand-dark text-white border-b border-brand-navy sticky top-0 z-30">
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
              className="p-2 rounded-lg border border-brand-slate/40 bg-brand-navy/60 hover:bg-brand-navy text-brand-light hover:text-brand-accent transition"
              title={
                sidebarMode === 'expanded'
                  ? 'Thu gọn thanh danh mục'
                  : sidebarMode === 'collapsed'
                  ? 'Ẩn hoàn toàn thanh danh mục'
                  : 'Hiện thanh danh mục quản trị'
              }
              aria-label="Đổi chế độ thanh danh mục"
            >
              {sidebarMode === 'hidden' ? (
                <Menu className="w-4 h-4 text-brand-accent" />
              ) : sidebarMode === 'collapsed' ? (
                <PanelLeftOpen className="w-4 h-4 text-brand-accent" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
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
            <div>
              <h1 className="text-base font-bold text-white tracking-tight">
                ProtechStore — Trung Tâm Quản Trị Chuỗi &amp; Kho Tổng
              </h1>
              <p className="text-xs text-brand-light/75">
                Thống kê doanh thu, điều phối kho tổng, chuỗi chi nhánh và phân quyền 4 cấp
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {sidebarMode === 'hidden' && (
              <button
                type="button"
                onClick={() => updateSidebarMode('expanded')}
                className="px-3 py-1.5 text-sm font-bold bg-brand-accent text-white rounded-lg hover:bg-brand-accentHover transition inline-flex items-center gap-1.5"
              >
                <Menu className="w-3.5 h-3.5" />
                Hiện Menu
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowAvatarModal(true)}
              className="inline-flex items-center gap-2 px-2 py-1 rounded-lg border border-brand-slate/40 bg-brand-navy/60 hover:bg-brand-navy transition"
              title="Bấm để thêm / đổi ảnh đại diện Admin"
            >
              <span className="relative">
                <UserAvatar name={adminProfile.full_name} avatarUrl={adminProfile.avatar_url} size="sm" />
                <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-brand-accent text-white flex items-center justify-center">
                  <Camera className="w-2 h-2" />
                </span>
              </span>
              <span className="hidden sm:inline text-sm font-semibold text-white max-w-[110px] truncate">
                {adminProfile.full_name}
              </span>
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-brand-slate/50 text-brand-light rounded-lg hover:bg-brand-navy hover:text-brand-accent transition"
              title="Tải lại trang"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Tải lại</span>
            </button>
            <NotificationBell
              token={token}
              variant="dark"
              onActionClick={(notif) => {
                const t = (notif.notif_type || '').toUpperCase();
                const url = (notif.action_url || '').trim();
                // Allow cross-portal notifications (e.g. personal preorder link or manager/shipper portal) to navigate cleanly
                if (
                  url.startsWith('/manager') ||
                  url.startsWith('/profile') ||
                  url.startsWith('/shipper') ||
                  url.startsWith('/?') ||
                  t === 'PREORDER_PAY_LINK'
                ) {
                  return false;
                }
                if (url.includes('sub=preorders') || t.startsWith('PREORDER_')) {
                  setActiveTab('warehouse_hub');
                  setWarehouseSubTab('preorders');
                  setPreorderRefreshKey((k) => k + 1);
                  if (notif.related_id) setFocusItemId(notif.related_id);
                  return true;
                }
                if (url.includes('sub=restocks') || t.startsWith('RESTOCK_')) {
                  setActiveTab('warehouse_hub');
                  setWarehouseSubTab('restocks');
                  if (notif.related_id) {
                    setFocusItemId(notif.related_id);
                    setTimeout(() => {
                      document.getElementById(`admin-restock-${notif.related_id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }, 250);
                    setTimeout(() => setFocusItemId(''), 4000);
                  }
                  loadAll(token, searchQuery, sortBy, whPage, whStockFilter);
                  return true;
                }
                if (url.includes('tab=orders') || t.startsWith('ORDER_')) {
                  setActiveTab('orders');
                  loadAll(token, searchQuery, sortBy, whPage, whStockFilter);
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
                if (url.includes('tab=warehouse_hub')) {
                  setActiveTab('warehouse_hub');
                  return true;
                }
                return false;
              }}
            />
            <a
              href={portalUrls.shop}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 text-sm font-medium border border-brand-slate/50 text-brand-light rounded-lg hover:bg-brand-navy transition"
            >
              Xem Cửa Hàng
            </a>
            <button
              onClick={handleLogout}
              className="px-3 py-1.5 text-sm font-semibold bg-brand-navy hover:bg-brand-slate text-white rounded-lg transition"
            >
              Đăng Xuất
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-[1440px] mx-auto px-4 lg:px-6 py-6 flex flex-col lg:flex-row gap-6 items-start">
        {/* Left Vertical Sidebar Navigation (Expanded / Collapsed Icon Rail / Hidden) */}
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
                  <span className="text-xs font-bold uppercase tracking-wider text-brand-slate truncate">
                    Danh Mục Quản Trị
                  </span>
                  <span className="text-xs font-semibold text-[#6A1E55] bg-[#F6EEF3] border border-brand-accent/40 px-1.5 py-0.5 rounded shrink-0">
                    8 mục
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
              aria-label="Điều hướng quản trị"
            >
              {[
                {
                  id: 'revenue',
                  index: '01',
                  label: 'Doanh Thu & Biểu Đồ',
                  subtitle: 'Cửa hàng · Bán chạy · Vùng miền',
                  icon: BarChart3,
                  badge: 'Live',
                  badgeType: 'accent',
                },
                {
                  id: 'warehouse_hub',
                  index: '02',
                  label: 'Kho Hàng',
                  subtitle: 'Điều phối · Nhập hàng · Đặt trước · Log',
                  icon: Package,
                  badge: (() => {
                    const needAction =
                      restocks.filter((r) => r.status === 'PENDING' || r.status === 'IN_TRANSIT').length +
                      preorderCounts.action_needed;
                    if (needAction > 0) return `${needAction} duyệt`;
                    if (whAlertCounts.out_of_stock > 0) return `${whAlertCounts.out_of_stock} hết`;
                    return String(dashboard?.total_products || whTotal || warehouse.length);
                  })(),
                  badgeType:
                    restocks.filter((r) => r.status === 'PENDING' || r.status === 'IN_TRANSIT').length +
                      preorderCounts.action_needed >
                      0 || whAlertCounts.out_of_stock > 0
                      ? 'warn'
                      : 'neutral',
                },
                {
                  id: 'orders',
                  index: '03',
                  label: 'Đơn Hàng Khách Đặt',
                  subtitle: 'Theo dõi & duyệt đơn toàn chuỗi',
                  icon: ShoppingBag,
                  badge: String(orders.length),
                  badgeType: 'neutral',
                },
                {
                  id: 'stores',
                  index: '04',
                  label: 'Chuỗi Cửa Hàng',
                  subtitle: 'Chi nhánh, vị trí & Manager',
                  icon: Store,
                  badge: String(stores.length),
                  badgeType: 'neutral',
                },
                {
                  id: 'users',
                  index: '05',
                  label: 'Quản Lý User & Manager',
                  subtitle: 'Phân quyền & gán chi nhánh',
                  icon: Users,
                  badge: String(users.length),
                  badgeType: 'neutral',
                },
                {
                  id: 'reviews',
                  index: '06',
                  label: 'Đánh Giá & Hỏi Đáp',
                  subtitle: 'Sao vàng & bình luận toàn chuỗi',
                  icon: MessageSquare,
                  badge: reviewCounts.unreplied > 0 ? `${reviewCounts.unreplied} mới` : String(reviewCounts.total),
                  badgeType: reviewCounts.unreplied > 0 ? 'warn' : 'neutral',
                },
                {
                  id: 'ops',
                  index: '07',
                  label: 'Danh Mục, KM & Vận Chuyển',
                  subtitle: 'CRUD danh mục, mã giảm & đối tác',
                  icon: Sliders,
                  badge: 'CRUD',
                  badgeType: 'neutral',
                },
                {
                  id: 'shipper_apps',
                  index: '08',
                  label: 'Duyệt Hồ Sơ Shipper',
                  subtitle: 'Ứng tuyển & phân công chi nhánh',
                  icon: Truck,
                  badge: shipperAppCounts.pending > 0 ? `${shipperAppCounts.pending} mới` : String(shipperAppCounts.total),
                  badgeType: shipperAppCounts.pending > 0 ? 'warn' : 'neutral',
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
                      onClick={() => setActiveTab(item.id as any)}
                      title={`${item.index}. ${item.label}${item.badge ? ` (${item.badge})` : ''}`}
                      aria-label={`${item.index}. ${item.label}`}
                      className={`relative w-11 h-11 rounded-xl transition flex items-center justify-center shrink-0 ${
                        isActive
                          ? 'bg-brand-dark text-white shadow-sm'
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
                    onClick={() => setActiveTab(item.id as any)}
                    className={`w-full text-left px-3 py-2.5 rounded-xl transition flex items-center gap-3 group ${
                      isActive
                        ? 'bg-brand-dark text-white shadow-sm'
                        : 'text-brand-dark hover:bg-brand-light'
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition ${
                        isActive
                          ? 'bg-brand-accent text-white'
                          : 'bg-brand-light text-brand-slate group-hover:bg-white group-hover:text-brand-dark'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className={`text-sm font-bold truncate ${isActive ? 'text-white' : 'text-brand-dark'}`}>
                          {item.index}. {item.label}
                        </span>
                        {item.badge !== undefined && (
                          <span
                            className={`text-xs font-bold px-1.5 py-0.5 rounded-full shrink-0 ${
                              isActive
                                ? 'bg-brand-accent/20 text-brand-accent'
                                : item.badgeType === 'accent'
                                ? 'bg-[#F6EEF3] text-[#6A1E55] border border-brand-accent/40/70'
                                : item.badgeType === 'warn'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-gray-100 text-brand-slate'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </div>
                      <p className={`text-xs truncate mt-0.5 ${isActive ? 'text-brand-light/75' : 'text-brand-slate'}`}>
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
        <main className="flex-1 min-w-0 w-full">
          {/* TAB 1: REVENUE & CHARTS */}
          {activeTab === 'revenue' && (
            <AdminRevenueDashboard
              token={token}
              onNavigateTab={(tabId) => {
                if (tabId === 'warehouse_hub' || tabId === 'inventory_oos' || tabId === 'inventory') {
                  setWhStockFilter('OUT_OF_STOCK');
                  setWhPage(1);
                  setWarehouseSubTab('warehouse');
                  setActiveTab('warehouse_hub');
                } else if (tabId === 'restocks') {
                  setWarehouseSubTab('restocks');
                  setActiveTab('warehouse_hub');
                } else {
                  setActiveTab(tabId as any);
                }
              }}
            />
          )}

          {/* TAB 9: CUSTOMER REVIEWS & Q&A */}
          {activeTab === 'reviews' && (
            <ReviewManagementPanel token={token} mode="admin" onCountsChange={setReviewCounts} />
          )}

          {activeTab !== 'revenue' && activeTab !== 'reviews' && loading && !dashboard ? (
            <div className="text-center py-12 text-sm text-gray-500">Đang tải dữ liệu kho hàng...</div>
          ) : null}

        {/* TAB 02: WAREHOUSE HUB (3 HORIZONTAL SUBTABS) */}
        {activeTab === 'warehouse_hub' && (
          <div className="space-y-5">
            {/* Horizontal 3-Subtab Navigation Bar */}
            <div className="bg-white border border-brand-slate/15 rounded-2xl p-2 shadow-sm">
              <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Danh mục con Kho Hàng">
                {[
                  {
                    id: 'warehouse' as const,
                    label: '1. Kho Hàng & Điều Phối',
                    icon: Package,
                    badge:
                      whAlertCounts.out_of_stock > 0
                        ? `${whAlertCounts.out_of_stock} hết hàng`
                        : String(dashboard?.total_products || whTotal || warehouse.length),
                    badgeTone: whAlertCounts.out_of_stock > 0 ? ('warn' as const) : ('neutral' as const),
                  },
                  {
                    id: 'restocks' as const,
                    label: '2. Duyệt Nhập Hàng',
                    icon: ClipboardCheck,
                    badge: String(restocks.filter((r) => r.status === 'PENDING' || r.status === 'IN_TRANSIT').length),
                    badgeTone:
                      restocks.filter((r) => r.status === 'PENDING' || r.status === 'IN_TRANSIT').length > 0
                        ? ('warn' as const)
                        : ('neutral' as const),
                  },
                  {
                    id: 'preorders' as const,
                    label: '3. Duyệt Đặt Trước (Pre-Order)',
                    icon: CalendarClock,
                    badge:
                      preorderCounts.action_needed > 0
                        ? `${preorderCounts.action_needed} cần duyệt`
                        : String(preorderCounts.total),
                    badgeTone: preorderCounts.action_needed > 0 ? ('warn' as const) : ('neutral' as const),
                  },
                  {
                    id: 'logs' as const,
                    label: '4. Log Nhập / Xuất Kho',
                    icon: History,
                    badge: String(logTotalCount),
                    badgeTone: 'accent' as const,
                  },
                ].map((sub) => {
                  const SubIcon = sub.icon;
                  const active = warehouseSubTab === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setWarehouseSubTab(sub.id)}
                      className={`px-3.5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition ${
                        active
                          ? 'bg-brand-dark text-white shadow-sm'
                          : 'text-brand-slate hover:text-brand-dark hover:bg-brand-light'
                      }`}
                    >
                      <SubIcon className={`w-3.5 h-3.5 ${active ? 'text-brand-accent' : ''}`} />
                      <span>{sub.label}</span>
                      {sub.badge !== undefined && (
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                            active
                              ? 'bg-brand-accent/20 text-brand-accent'
                              : sub.badgeTone === 'warn'
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : sub.badgeTone === 'accent'
                              ? 'bg-teal-50 text-teal-700 border border-teal-200/70'
                              : 'bg-brand-light text-brand-slate'
                          }`}
                        >
                          {sub.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

        {/* SUBTAB 1: WAREHOUSE, OVERVIEW KPIS, LOW-STOCK PRIORITY & BRANCH ALLOCATION */}
        {warehouseSubTab === 'warehouse' && (
          <div className="space-y-4">
            {/* Overview KPI Cards merged into Kho Hàng & Điều Phối */}
            {dashboard && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-brand-slate/15 border-t-2 border-t-brand-accent rounded-xl p-4 shadow-sm">
                  <span className="text-[10px] font-bold text-brand-slate uppercase tracking-wider">01. TỔNG DOANH THU</span>
                  <p className="text-xl font-extrabold text-brand-dark mt-1.5">{formatCurrency(dashboard.total_revenue)}</p>
                  <p className="text-[11px] text-brand-slate mt-0.5">Từ {dashboard.total_orders} đơn hàng hợp lệ</p>
                </div>
                <div className="bg-white border border-brand-slate/15 border-t-2 border-t-brand-accent rounded-xl p-4 shadow-sm">
                  <span className="text-[10px] font-bold text-brand-slate uppercase tracking-wider">02. ĐƠN CHỜ XỬ LÝ</span>
                  <p className="text-xl font-extrabold text-brand-dark mt-1.5">{dashboard.pending_orders}</p>
                  <p className="text-[11px] text-brand-slate mt-0.5">Cần xác nhận &amp; đóng gói giao hàng</p>
                </div>
                <div className="bg-white border border-brand-slate/15 border-t-2 border-t-brand-accent rounded-xl p-4 shadow-sm">
                  <span className="text-[10px] font-bold text-brand-slate uppercase tracking-wider">03. TỒN KHO HIỆN CÓ</span>
                  <p className="text-xl font-extrabold text-brand-dark mt-1.5">
                    {Number(dashboard.total_stock_units || 0).toLocaleString('vi-VN')}{' '}
                    <span className="text-xs font-normal text-brand-slate">máy</span>
                  </p>
                  <p className="text-[11px] text-brand-slate mt-0.5">
                    Trên {Number(dashboard.total_products || 0).toLocaleString('vi-VN')} mã sản phẩm
                  </p>
                </div>
                <div className="bg-white border border-brand-slate/15 border-t-2 border-t-brand-accent rounded-xl p-4 shadow-sm">
                  <span className="text-[10px] font-bold text-brand-slate uppercase tracking-wider">04. TỔNG GIÁ TRỊ KHO</span>
                  <p className="text-xl font-extrabold text-brand-dark mt-1.5">{formatCurrency(dashboard.total_inventory_value)}</p>
                  <p className="text-[11px] text-brand-slate mt-0.5">Định giá theo giá bán niêm yết</p>
                </div>
              </div>
            )}

            {/* Low-Stock Alert Quick-Filter Bar */}
            <div className="bg-white border border-brand-slate/15 rounded-xl p-3.5 shadow-sm flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  {
                    id: 'ALL' as const,
                    label: 'Tất cả sản phẩm',
                    count: dashboard?.total_products ?? whTotal,
                    tone: 'default' as const,
                  },
                  {
                    id: 'OUT_OF_STOCK' as const,
                    label: 'Hết hàng (0)',
                    count: whAlertCounts.out_of_stock,
                    tone: 'danger' as const,
                  },
                  {
                    id: 'LOW_STOCK' as const,
                    label: 'Sắp hết hàng (1–10)',
                    count: whAlertCounts.low_stock,
                    tone: 'warn' as const,
                  },
                  {
                    id: 'ALERT' as const,
                    label: 'Cần nhập gấp (≤ 10)',
                    count: whAlertCounts.alert,
                    tone: 'alert' as const,
                  },
                  {
                    id: 'RESTOCK_SHORTAGE' as const,
                    label: 'Manager yêu cầu · Kho thiếu',
                    count: whAlertCounts.restock_shortage,
                    tone: 'shortage' as const,
                  },
                ].map((flt) => {
                  const isActive = whStockFilter === flt.id;
                  return (
                    <button
                      key={flt.id}
                      type="button"
                      onClick={() => {
                        setWhStockFilter(flt.id);
                        setWhPage(1);
                        if (flt.id !== 'ALL') setSortBy('stock_asc');
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition ${
                        isActive
                          ? flt.tone === 'danger'
                            ? 'bg-rose-600 text-white shadow-sm'
                            : flt.tone === 'shortage'
                            ? 'bg-indigo-600 text-white shadow-sm'
                            : flt.tone === 'warn' || flt.tone === 'alert'
                            ? 'bg-amber-600 text-white shadow-sm'
                            : 'bg-brand-dark text-white shadow-sm'
                          : flt.tone === 'danger' && flt.count > 0
                          ? 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                          : flt.tone === 'shortage' && flt.count > 0
                          ? 'bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100'
                          : (flt.tone === 'warn' || flt.tone === 'alert') && flt.count > 0
                          ? 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                          : 'bg-brand-light text-brand-slate hover:text-brand-dark'
                      }`}
                    >
                      <span>{flt.label}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                          isActive
                            ? 'bg-white/20 text-white'
                            : flt.tone === 'danger' && flt.count > 0
                            ? 'bg-rose-200/80 text-rose-900'
                            : flt.tone === 'shortage' && flt.count > 0
                            ? 'bg-indigo-200/80 text-indigo-900'
                            : (flt.tone === 'warn' || flt.tone === 'alert') && flt.count > 0
                            ? 'bg-amber-200/80 text-amber-950'
                            : 'bg-white text-brand-slate'
                        }`}
                      >
                        {Number(flt.count || 0).toLocaleString('vi-VN')}
                      </span>
                    </button>
                  );
                })}
              </div>
              <span className="text-[11px] text-brand-slate">
                {whStockFilter === 'RESTOCK_SHORTAGE' ? (
                  <>
                    Tự động set sẵn số nhập về Kho Tổng theo <strong className="text-indigo-700">bội số của 10</strong> (VD: Manager yêu cầu 18 → nhập sẵn +20).
                  </>
                ) : (
                  <>
                    Mặc định ưu tiên <strong className="text-brand-dark">Hết hàng → Sắp hết</strong> lên đầu để nhập kho ngay.
                  </>
                )}
              </span>
            </div>

            <div className="bg-white border border-gray-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <form onSubmit={handleSearchWarehouse} className="flex flex-1 min-w-[260px] gap-2">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm nhanh theo mã SKU hoặc tên sản phẩm..."
                  className="flex-1 px-3.5 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:border-gray-950"
                />
                <button type="submit" className="px-4 py-2 bg-gray-950 text-white text-sm font-semibold rounded-lg">
                  Tìm Kiếm
                </button>
              </form>

              <div className="flex items-center gap-2">
                <select
                  value={sortBy}
                  onChange={(e) => {
                    setSortBy(e.target.value);
                    setWhPage(1);
                  }}
                  className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white font-medium"
                >
                  <option value="stock_asc">Ưu tiên hết / sắp hết (Tồn tăng dần)</option>
                  <option value="stock_desc">Tồn kho nhiều nhất</option>
                  <option value="value_desc">Giá trị kho cao nhất</option>
                  <option value="sku_asc">Mã SKU (A-Z)</option>
                  <option value="price_desc">Giá bán giảm dần</option>
                </select>
                <button
                  onClick={() => setShowAddModal(true)}
                  className="px-4 py-2 bg-gray-950 hover:bg-black text-white text-sm font-semibold rounded-lg"
                >
                  + Nhập Sản Phẩm Mới
                </button>
              </div>
            </div>

            {/* Bulk Assign Products to Store Bar */}
            {selectedProdIds.length > 0 && stores.length > 0 && (
              <div className="bg-gray-950 text-white rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-white text-gray-950 font-extrabold">
                    {selectedProdIds.length}
                  </span>
                  <span className="font-semibold">sản phẩm đã chọn để gán hàng loạt cho cơ sở Manager:</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={bulkStoreId || stores[0]?.id || ''}
                    onChange={(e) => setBulkStoreId(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-white text-gray-950 font-semibold text-sm"
                  >
                    {stores.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name} ({st.code}) {st.manager_name ? `· Manager: ${st.manager_name}` : '· chưa gán Manager'}
                      </option>
                    ))}
                  </select>
                  <select
                    value={bulkMode}
                    onChange={(e) => setBulkMode(e.target.value as 'set' | 'add')}
                    className="px-2.5 py-1.5 rounded-lg bg-white text-gray-950 text-sm"
                  >
                    <option value="set">Đặt tồn cơ sở =</option>
                    <option value="add">Cộng thêm vào tồn +</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    value={bulkStock}
                    onChange={(e) => setBulkStock(Number(e.target.value))}
                    className="w-16 px-2 py-1.5 rounded-lg bg-white text-gray-950 text-center font-bold text-sm"
                    title="Số lượng tồn gán cho cơ sở"
                  />
                  <span className="px-2 py-1 rounded bg-gray-800 text-emerald-300 text-xs font-medium">
                    Tự động trừ/hoàn Kho Tổng
                  </span>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={handleBulkAssignProducts}
                    className="px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-600 text-white font-bold rounded-lg transition disabled:opacity-50"
                  >
                    {bulkBusy ? 'Đang xử lý...' : 'Gán Vào Cơ Sở'}
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => handleBulkUnassignProducts(false)}
                    className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-lg transition disabled:opacity-50"
                    title="Gỡ các sản phẩm đang chọn khỏi cơ sở đang chọn trong ô danh sách và hoàn tồn về Kho Tổng"
                  >
                    Gỡ Khỏi Cơ Sở Này
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => handleBulkUnassignProducts(true)}
                    className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded-lg transition disabled:opacity-50"
                    title="Bỏ gán các sản phẩm đang chọn khỏi toàn bộ các cơ sở và hoàn tồn về Kho Tổng"
                  >
                    Bỏ Gán Toàn Cơ Sở
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedProdIds([])}
                    className="px-2.5 py-1.5 border border-gray-600 hover:bg-gray-800 text-gray-200 rounded-lg"
                  >
                    Bỏ chọn
                  </button>
                </div>
              </div>
            )}

            <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase text-xs">
                    <tr>
                      <th className="px-3 py-3 w-9 text-center">
                        <input
                          type="checkbox"
                          aria-label="Chọn tất cả sản phẩm trang này"
                          checked={warehouse.length > 0 && warehouse.every((w) => selectedProdIds.includes(w.id))}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedProdIds((prev) => Array.from(new Set([...prev, ...warehouse.map((w) => w.id)])));
                            } else {
                              const pageIds = new Set(warehouse.map((w) => w.id));
                              setSelectedProdIds((prev) => prev.filter((id) => !pageIds.has(id)));
                            }
                          }}
                        />
                      </th>
                      <th className="px-4 py-3">SKU</th>
                      <th className="px-4 py-3">Sản phẩm</th>
                      <th className="px-4 py-3">Hãng / Danh mục</th>
                      <th className="px-4 py-3">Giá bán (VNĐ)</th>
                      <th className="px-4 py-3">Tồn kho tổng</th>
                      <th className="px-4 py-3 text-right">Giá trị kho</th>
                      <th className="px-4 py-3 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {warehouse.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-10 text-center text-gray-500">
                          Không có sản phẩm nào khớp điều kiện lọc hiện tại.
                        </td>
                      </tr>
                    ) : (
                      warehouse.map((item) => {
                      const edit = editMap[item.id] || { stock: item.stock, price: item.price };
                      const isChecked = selectedProdIds.includes(item.id);
                      const assignedCnt = item.assigned_store_count ?? 0;
                      const isOut = item.stock <= 0;
                      const isCritical = item.stock > 0 && item.stock <= 5;
                      const isLow = item.stock > 5 && item.stock <= 10;
                      return (
                        <tr
                          key={item.id}
                          className={`hover:bg-gray-50 ${
                            isChecked
                              ? 'bg-gray-50/90'
                              : isOut
                              ? 'bg-rose-50/45'
                              : isCritical
                              ? 'bg-amber-50/35'
                              : ''
                          }`}
                        >
                          <td className="px-3 py-3 text-center">
                            <input
                              type="checkbox"
                              aria-label={`Chọn ${item.sku}`}
                              checked={isChecked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedProdIds((prev) => [...prev, item.id]);
                                } else {
                                  setSelectedProdIds((prev) => prev.filter((id) => id !== item.id));
                                }
                              }}
                            />
                          </td>
                          <td className="px-4 py-3 font-mono font-semibold text-gray-700">{item.sku}</td>
                          <td className="px-4 py-3 font-medium text-gray-950 max-w-xs">
                            <div>{item.title}</div>
                            {(item.shortage_qty ?? 0) > 0 && (
                              <div className="mt-1.5 p-2 rounded-lg bg-indigo-50 border border-indigo-200/80 text-[11px] text-indigo-900 space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-bold text-indigo-700">
                                    Manager yêu cầu: {item.pending_restock_qty}
                                  </span>
                                  <span>·</span>
                                  <span className="font-bold text-rose-700">
                                    Kho thiếu: {item.shortage_qty}
                                  </span>
                                  <span>·</span>
                                  <span className="font-semibold text-emerald-700">
                                    Gợi ý nhập: +{item.suggested_import_qty}
                                  </span>
                                </div>
                                {item.pending_restock_stores && item.pending_restock_stores.length > 0 && (
                                  <div className="text-[10px] text-indigo-700/80">
                                    Chi nhánh: {item.pending_restock_stores.join(', ')}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-gray-500">
                            <div>{item.brand_name}</div>
                            <div className="text-xs text-gray-400">{item.category_name}</div>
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
                              className="w-28 px-2 py-1 border border-gray-300 rounded text-sm"
                            />
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5">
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
                                className={`w-16 px-2 py-1 border rounded text-xs text-center font-bold ${
                                  isOut
                                    ? 'border-rose-300 bg-rose-50 text-rose-700'
                                    : isCritical || isLow
                                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                                    : 'border-gray-300'
                                }`}
                              />
                              {isOut ? (
                                <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-200 text-[9px] font-extrabold whitespace-nowrap">
                                  HẾT HÀNG
                                </span>
                              ) : isCritical ? (
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 text-[9px] font-extrabold whitespace-nowrap">
                                  SẮP HẾT
                                </span>
                              ) : isLow ? (
                                <span className="px-1.5 py-0.5 rounded bg-yellow-100 text-yellow-800 border border-yellow-200 text-[9px] font-bold whitespace-nowrap">
                                  CẦN NHẬP
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-semibold">
                            {formatCurrency(item.inventory_value)}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="flex flex-col items-end gap-1.5">
                              {(item.shortage_qty ?? 0) > 0 && (
                                <div className="inline-flex items-center gap-1 bg-indigo-50 border border-indigo-200 rounded-lg p-1">
                                  <input
                                    type="number"
                                    min={10}
                                    step={10}
                                    value={quickImportDraft[item.id] ?? item.suggested_import_qty ?? 10}
                                    onChange={(e) =>
                                      setQuickImportDraft((prev) => ({
                                        ...prev,
                                        [item.id]: Math.max(10, Number(e.target.value) || 10),
                                      }))
                                    }
                                    title="Số lượng nhập thêm về Kho Tổng (làm tròn lên bội số của 10)"
                                    className="w-14 px-1.5 py-0.5 bg-white border border-indigo-300 rounded text-[11px] font-bold text-center text-indigo-900"
                                  />
                                  <button
                                    type="button"
                                    disabled={quickImportBusyId === item.id}
                                    onClick={() => handleQuickImportForShortage(item)}
                                    className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-[11px] font-bold transition disabled:opacity-50"
                                    title="Nhập thêm số lượng (bội số của 10) về Kho Tổng"
                                  >
                                    {quickImportBusyId === item.id
                                      ? 'Đang nhập...'
                                      : `+ Nhập +${Math.max(
                                          10,
                                          Math.ceil(
                                            Number(quickImportDraft[item.id] ?? item.suggested_import_qty ?? 10) / 10
                                          ) * 10
                                        )} về Kho`}
                                  </button>
                                </div>
                              )}
                              <div className="space-x-1.5">
                                <button
                                  type="button"
                                  onClick={() => setEditProductId(item.id)}
                                  className="px-2.5 py-1 border border-teal-600/40 text-teal-800 bg-teal-50 hover:bg-teal-100 rounded text-[11px] font-semibold"
                                  title="Bổ sung / chỉnh sửa ảnh, video, thông số kỹ thuật và mô tả sản phẩm"
                                >
                                  Media &amp; Thông số
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleOpenAllocModal(item)}
                                  className="px-2.5 py-1 border border-gray-900 text-gray-950 bg-white hover:bg-gray-100 rounded text-[11px] font-semibold"
                                  title="Gán sản phẩm và tồn kho cho từng cơ sở Manager"
                                >
                                  Gán Cơ Sở ({assignedCnt}/{stores.length || '?'})
                                </button>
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
                              </div>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                    )}
                  </tbody>
                </table>
              </div>
              {whTotal > WH_PAGE_SIZE && (
                <div className="p-4 border-t border-gray-200 flex items-center justify-between text-sm text-gray-600 bg-gray-50">
                  <span>
                    Hiển thị {(whPage - 1) * WH_PAGE_SIZE + 1} – {Math.min(whPage * WH_PAGE_SIZE, whTotal)} trên tổng{' '}
                    <strong>{whTotal.toLocaleString('vi-VN')}</strong> sản phẩm
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      disabled={whPage <= 1 || loading}
                      onClick={() => setWhPage((p) => Math.max(1, p - 1))}
                      className="px-3 py-1.5 border border-gray-300 bg-white rounded-lg font-semibold hover:bg-gray-100 disabled:opacity-40"
                    >
                      ← Trang trước
                    </button>
                    <span className="font-mono font-bold text-gray-900">
                      {whPage} / {Math.ceil(whTotal / WH_PAGE_SIZE)}
                    </span>
                    <button
                      disabled={whPage * WH_PAGE_SIZE >= whTotal || loading}
                      onClick={() => setWhPage((p) => p + 1)}
                      className="px-3 py-1.5 border border-gray-300 bg-white rounded-lg font-semibold hover:bg-gray-100 disabled:opacity-40"
                    >
                      Trang sau →
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* SUBTAB 3: RESTOCK REQUESTS */}
        {warehouseSubTab === 'restocks' && (
          <div className="bg-white border border-brand-slate/15 rounded-xl overflow-hidden shadow-sm">
            <div className="p-5 border-b border-brand-slate/15">
              <h2 className="text-sm font-bold text-brand-dark">Yêu Cầu Nhập Hàng Từ Quản Lý Chi Nhánh</h2>
              <p className="text-xs text-brand-slate mt-0.5">
                Kiểm tra tồn kho tổng hiện tại và phê duyệt hoặc từ chối phiếu xin bổ sung hàng từ các cơ sở.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-brand-light text-brand-slate font-semibold border-b border-brand-slate/15 uppercase text-[10px]">
                  <tr>
                    <th className="py-3 px-4 whitespace-nowrap">Chi Nhánh</th>
                    <th className="py-3 px-4 min-w-[220px]">Sản Phẩm</th>
                    <th className="py-3 px-4 text-center whitespace-nowrap">Số Lượng Yêu Cầu</th>
                    <th className="py-3 px-4">Ghi Chú</th>
                    <th className="py-3 px-4 whitespace-nowrap">Trạng Thái</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Thao Tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-slate/10">
                  {restocks.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 px-4 text-center text-brand-slate">
                        Chưa có yêu cầu nhập hàng nào từ quản lý cơ sở.
                      </td>
                    </tr>
                  ) : (
                    restocks.map((rq) => (
                      <tr
                        key={rq.id}
                        id={`admin-restock-${rq.id}`}
                        className={
                          focusItemId === rq.id
                            ? 'bg-teal-50 ring-2 ring-inset ring-brand-accent transition'
                            : 'hover:bg-brand-light/50'
                        }
                      >
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-semibold text-brand-dark">{rq.store_name || rq.store_id}</div>
                          {rq.store_code && <div className="text-[10px] font-mono text-brand-slate">{rq.store_code}</div>}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-brand-dark max-w-xs">{rq.product_title || rq.product_id}</div>
                          <div className="text-[10px] text-brand-slate mt-0.5">
                            {rq.product_sku && <span className="font-mono mr-2">{rq.product_sku}</span>}
                            {rq.warehouse_stock !== undefined && rq.warehouse_stock !== null && (
                              <span>Kho tổng còn: <strong className="text-brand-dark">{rq.warehouse_stock}</strong></span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-center font-bold text-brand-dark whitespace-nowrap">{rq.requested_qty}</td>
                        <td className="py-3 px-4 text-brand-slate max-w-xs">{rq.note || '—'}</td>
                        <td className="py-3 px-4 whitespace-nowrap space-y-1">
                          <span
                            className={`inline-block px-2 py-0.5 rounded font-bold text-[10px] ${
                              rq.status === 'APPROVED'
                                ? 'bg-emerald-100 text-emerald-800'
                                : rq.status === 'IN_TRANSIT'
                                ? 'bg-sky-100 text-sky-800'
                                : rq.status === 'REJECTED'
                                ? 'bg-red-100 text-red-700'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {rq.status === 'APPROVED'
                              ? 'ĐÃ VỀ CHI NHÁNH'
                              : rq.status === 'IN_TRANSIT'
                              ? 'ĐANG VỀ CHI NHÁNH'
                              : rq.status === 'REJECTED'
                              ? 'TỪ CHỐI'
                              : 'CHỜ DUYỆT'}
                          </span>
                          {rq.estimated_days && (
                            <div className="text-[11px] font-semibold text-sky-900">
                              Dự kiến: {rq.estimated_days} ngày
                              {rq.expected_arrival_at ? ` (${rq.expected_arrival_at})` : ''}
                            </div>
                          )}
                          {rq.arrived_at && (
                            <div className="text-[11px] font-semibold text-emerald-800">
                              Về kho: {rq.arrived_at}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {rq.status === 'PENDING' && (() => {
                            const insufficient =
                              rq.warehouse_stock !== undefined &&
                              rq.warehouse_stock !== null &&
                              Number(rq.warehouse_stock) < Number(rq.requested_qty);
                            const etaVal =
                              restockEtaDraft[rq.id] ?? Number(rq.suggested_eta_days || (insufficient ? 10 : 3));
                            return (
                              <div className="flex flex-col items-end gap-1.5">
                                <div className="flex flex-wrap items-center justify-end gap-1.5">
                                  <label className="text-[11px] text-brand-slate inline-flex items-center gap-1">
                                    <span>Dự kiến</span>
                                    <input
                                      type="number"
                                      min={1}
                                      max={60}
                                      value={etaVal}
                                      onChange={(e) =>
                                        setRestockEtaDraft((prev) => ({
                                          ...prev,
                                          [rq.id]: Math.max(1, Number(e.target.value) || 1),
                                        }))
                                      }
                                      className="w-14 px-1.5 py-1 border border-brand-slate/30 rounded text-center font-bold text-brand-dark bg-white"
                                      title={
                                        insufficient
                                          ? 'Kho Tổng không đủ — gợi ý 10 ngày chờ nhập hãng'
                                          : 'Kho Tổng còn đủ — gợi ý 3 ngày điều chuyển'
                                      }
                                    />
                                    <span>ngày</span>
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleReviewRestock(rq.id, 'IN_TRANSIT', etaVal, restockNoteDraft[rq.id])
                                    }
                                    className="px-3 py-1.5 bg-brand-accent hover:bg-brand-accentHover text-brand-dark rounded-lg font-bold transition whitespace-nowrap"
                                  >
                                    Duyệt &amp; Báo Dự Kiến ({etaVal} ngày)
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleReviewRestock(rq.id, 'REJECTED')}
                                    className="px-2.5 py-1.5 border border-brand-slate/30 text-brand-dark rounded-lg hover:bg-brand-light font-semibold transition"
                                  >
                                    Từ Chối
                                  </button>
                                </div>
                                {insufficient && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setWhStockFilter('RESTOCK_SHORTAGE');
                                      setWhPage(1);
                                      setWarehouseSubTab('warehouse');
                                    }}
                                    className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-md text-[11px] font-bold transition"
                                    title="Kho Tổng chưa đủ hàng — chuyển tới mục nhập nhanh theo bội số của 10"
                                  >
                                    Kho tổng thiếu · Nhập nhanh +{Math.ceil(Number(rq.requested_qty) / 10) * 10}
                                  </button>
                                )}
                              </div>
                            );
                          })()}
                          {rq.status === 'IN_TRANSIT' && (
                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleReviewRestock(rq.id, 'APPROVED')}
                                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold transition whitespace-nowrap"
                              >
                                Xác Nhận Hàng Đã Về Chi Nhánh (+{rq.requested_qty})
                              </button>
                              <button
                                type="button"
                                onClick={() => handleReviewRestock(rq.id, 'REJECTED')}
                                className="px-2.5 py-1.5 border border-rose-200 text-rose-700 rounded-lg hover:bg-rose-50 font-semibold transition"
                              >
                                Hủy
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* SUBTAB 3: PRE-ORDER APPROVALS */}
        {warehouseSubTab === 'preorders' && (
          <PreOrdersManagementPanel
            token={token}
            mode="admin"
            focusId={focusItemId}
            refreshKey={preorderRefreshKey}
            onNotify={(msg) => notify(msg)}
            onCountsChange={setPreorderCounts}
            onInventoryUpdated={() => loadAll(token, searchQuery, sortBy, whPage, whStockFilter)}
          />
        )}

        {/* SUBTAB 4: INVENTORY AUDIT LOGS & AUTO-IMPORT HISTORY */}
        {warehouseSubTab === 'logs' && (
          <InventoryLogsPanel
            token={token}
            refreshKey={logRefreshKey}
            imports={imports}
            selectedBatchId={selectedBatchId}
            importItems={importItems}
            onSelectBatch={handleSelectBatch}
            onTriggerAutoImport={handleTriggerAutoImport}
            onTotalChange={setLogTotalCount}
          />
        )}
          </div>
        )}

        {/* TAB 3: ORDERS */}
        {activeTab === 'orders' && (() => {
          const filteredOrders = orders.filter((ord) => {
            if (orderStatusFilter === 'RETURN') {
              if (ord.order_status !== 'RETURN_REQUESTED' && ord.order_status !== 'RETURNED') return false;
            } else if (orderStatusFilter !== 'ALL' && ord.order_status !== orderStatusFilter) {
              return false;
            }
            const q = orderSearch.trim().toLowerCase();
            if (!q) return true;
            return (
              (ord.order_code || '').toLowerCase().includes(q) ||
              (ord.customer_name || '').toLowerCase().includes(q) ||
              (ord.customer_phone || '').toLowerCase().includes(q)
            );
          });

          const statusTabs = [
            { id: 'ALL', label: `Tất cả (${orders.length})` },
            { id: 'PENDING', label: `Chờ xác nhận (${orders.filter((o) => o.order_status === 'PENDING').length})` },
            { id: 'PROCESSING', label: `Đang đóng gói (${orders.filter((o) => o.order_status === 'PROCESSING').length})` },
            { id: 'SHIPPED', label: `Đang giao (${orders.filter((o) => o.order_status === 'SHIPPED').length})` },
            { id: 'DELIVERED', label: `Đã giao (${orders.filter((o) => o.order_status === 'DELIVERED').length})` },
            { id: 'RETURN', label: `Trả hàng (${orders.filter((o) => o.order_status === 'RETURN_REQUESTED' || o.order_status === 'RETURNED').length})` },
            { id: 'CANCELLED', label: `Đã hủy (${orders.filter((o) => o.order_status === 'CANCELLED').length})` },
          ];

          return (
          <div className="bg-white border border-brand-slate/15 rounded-xl overflow-hidden shadow-sm">
            <div className="p-5 border-b border-brand-slate/15 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-brand-dark">Danh Sách Đơn Hàng Thực Tế</h2>
                  <p className="text-sm text-brand-slate">Theo dõi thông tin khách hàng, sản phẩm đã đặt và cập nhật trạng thái giao vận.</p>
                </div>
                <input
                  type="text"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Tìm mã đơn, tên khách, SĐT..."
                  className="w-full sm:w-72 px-3.5 py-2 border border-brand-slate/25 rounded-lg text-sm text-brand-dark focus:outline-none focus:border-brand-accent"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                {statusTabs.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setOrderStatusFilter(st.id)}
                    className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition ${
                      orderStatusFilter === st.id
                        ? 'bg-brand-dark text-white'
                        : 'bg-brand-light text-brand-slate hover:text-brand-dark'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-brand-light border-b border-brand-slate/15 text-brand-slate uppercase text-xs">
                  <tr>
                    <th className="px-4 py-3">Mã đơn</th>
                    <th className="px-4 py-3">Khách hàng</th>
                    <th className="px-4 py-3">Sản phẩm đặt</th>
                    <th className="px-4 py-3">Thanh toán</th>
                    <th className="px-4 py-3 text-right">Tổng thu</th>
                    <th className="px-4 py-3">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-slate/10">
                  {filteredOrders.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-brand-slate">
                        Không có đơn hàng nào khớp bộ lọc hiện tại.
                      </td>
                    </tr>
                  ) : (
                    filteredOrders.map((ord) => (
                      <tr key={ord.id} className="hover:bg-brand-light/50 align-top">
                        <td className="px-4 py-3 font-mono font-bold text-brand-dark">
                          <div>{ord.order_code}</div>
                          <div className="text-xs font-normal text-brand-slate">{ord.created_at}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-brand-dark">{ord.customer_name}</div>
                          <div className="text-brand-slate">{ord.customer_phone}</div>
                          <div className="text-xs text-brand-slate/80 max-w-xs">{ord.shipping_address}</div>
                        </td>
                        <td className="px-4 py-3">
                          {ord.items.map((it, idx) => (
                            <div key={idx} className="mb-1">
                              <span className="font-medium text-brand-dark">{it.product_title}</span> × {it.quantity}
                            </div>
                          ))}
                        </td>
                        <td className="px-4 py-3 font-medium text-brand-dark">{ord.payment_method}</td>
                        <td className="px-4 py-3 text-right font-bold text-brand-dark">
                          {formatCurrency(ord.final_amount)}
                        </td>
                        <td className="px-4 py-3 space-y-1.5 min-w-[210px]">
                          <select
                            value={ord.order_status}
                            disabled={ord.order_status === 'CANCELLED' || ord.order_status === 'RETURNED'}
                            onChange={(e) => handleOrderStatusChange(ord.id, e.target.value)}
                            className="w-full px-2.5 py-1.5 border border-brand-slate/25 rounded-lg text-sm bg-white font-semibold text-brand-dark focus:outline-none focus:border-brand-accent disabled:opacity-60 disabled:bg-gray-100 disabled:cursor-not-allowed"
                          >
                            <option value="PENDING">Chờ xác nhận</option>
                            <option value="PROCESSING">Đang đóng gói</option>
                            <option value="SHIPPED">Đang giao hàng</option>
                            <option value="DELIVERED">Đã giao thành công</option>
                            <option value="RETURN_REQUESTED">Yêu cầu trả hàng</option>
                            <option value="RETURNED">Đã trả hàng - Hoàn tiền</option>
                            <option value="CANCELLED">Đã hủy</option>
                          </select>
                          {shippers.length > 0 &&
                            ord.order_status !== 'DELIVERED' &&
                            ord.order_status !== 'CANCELLED' &&
                            ord.order_status !== 'RETURNED' && (
                            <select
                              value={(ord as any).shipper_id || ''}
                              onChange={async (e) => {
                                try {
                                  await opsAssignShipper(token, ord.id, e.target.value || null);
                                  notify('Đã cập nhật phân công Shipper cho đơn ' + ord.order_code);
                                  loadAll(token);
                                } catch (err: any) {
                                  notify(err.message || 'Lỗi phân công shipper');
                                }
                              }}
                              className="w-full px-2.5 py-1.5 border border-brand-accent/40 bg-[#F6EEF3] rounded-lg text-xs font-semibold text-[#6A1E55]"
                            >
                              <option value="">-- Phân công Shipper --</option>
                              {shippers.map((sp) => (
                                <option key={sp.id} value={sp.id}>
                                  🚚 {sp.full_name}{sp.store_code ? ` (${sp.store_code})` : ''}
                                </option>
                              ))}
                            </select>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
          );
        })()}
        {/* TAB 8: CATEGORIES, PROMOTIONS & SHIPPING CARRIERS */}
        {activeTab === 'ops' && (
          <OpsManagementPanel token={token} onNotify={(msg) => notify(msg)} />
        )}

        {/* TAB 11: SHIPPER APPLICATIONS REVIEW */}
        {activeTab === 'shipper_apps' && (
          <ShipperApplicationsPanel
            token={token}
            mode="admin"
            stores={stores}
            onNotify={(msg) => notify(msg)}
            onDecisionDone={() => {
              loadAll(token);
              opsFetchShippers(token).then(setShippers).catch(() => {});
            }}
            onCountsChange={setShipperAppCounts}
          />
        )}

        {/* TAB 4: STORES CHAIN */}
        {activeTab === 'stores' && (
          <div className="space-y-6">
            <div className="bg-white border border-brand-slate/15 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
              <div>
                <h2 className="text-base font-bold text-brand-dark">Chuỗi Cửa Hàng &amp; Kho Cơ Sở ({stores.length})</h2>
                <p className="text-sm text-brand-slate mt-0.5">
                  Quản lý chi nhánh, phân công Manager phụ trách hoặc bấm vào từng cửa hàng để điều hành trực tiếp.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCreateStoreError('');
                  setShowCreateStoreModal(true);
                }}
                className="px-4 py-2 bg-brand-dark hover:bg-brand-navy text-white text-sm font-semibold rounded-lg transition"
              >
                + Thêm Chi Nhánh Mới
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {stores.map((st) => {
                const eligibleUsers = users.filter(
                  (u) => u.is_active && (u.role === 'MANAGER' || u.role === 'USER')
                );
                return (
                  <div key={st.id} className="bg-white border border-gray-200 rounded-xl p-5 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-mono px-2 py-0.5 bg-gray-100 rounded text-gray-700 font-semibold">
                          {st.code}
                        </span>
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-xs font-bold px-2 py-0.5 rounded ${
                              st.is_active ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'
                            }`}
                          >
                            {st.is_active ? 'HOẠT ĐỘNG' : 'TẠM ĐÓNG'}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleToggleStoreActive(st)}
                            className="text-xs underline text-gray-500 hover:text-gray-950"
                          >
                            {st.is_active ? 'Đóng' : 'Mở lại'}
                          </button>
                        </div>
                      </div>
                      <a
                        href={`/manager?store_id=${st.id}`}
                        className="text-base font-bold text-gray-950 hover:text-brand-accent hover:underline inline-block"
                        title={`Mở trang quản lý cửa hàng ${st.name}`}
                      >
                        {st.name}
                      </a>
                      <p className="text-sm text-gray-500 mt-1">{st.address || 'Chưa cập nhật địa chỉ'}</p>
                      {st.phone && <p className="text-sm text-gray-500">{st.phone}</p>}

                      {/* Current Manager Badge */}
                      <div className="mt-3 p-2.5 rounded-lg bg-gray-50 border border-gray-200 text-sm space-y-1">
                        <span className="text-xs font-bold uppercase text-gray-500 block">Manager Phụ Trách Kho</span>
                        {st.manager_name ? (
                          <div>
                            <strong className="text-gray-950">{st.manager_name}</strong>
                            <div className="text-xs text-gray-500">{st.manager_email}</div>
                          </div>
                        ) : (
                          <span className="text-xs font-semibold text-amber-700">Chưa gán Manager cho kho này</span>
                        )}
                      </div>

                      {/* Assign Manager Controls */}
                      <div className="mt-2.5 flex gap-2">
                        <select
                          value={storeManagerDraft[st.id] ?? st.manager_id ?? ''}
                          onChange={(e) =>
                            setStoreManagerDraft((prev) => ({ ...prev, [st.id]: e.target.value }))
                          }
                          className="flex-1 min-w-0 px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs bg-white"
                        >
                          <option value="">— Chưa gán / Gỡ Manager —</option>
                          {eligibleUsers.map((u) => (
                            <option key={u.id} value={u.id}>
                              [{u.role === 'MANAGER' ? 'MANAGER' : 'USER → nâng Manager'}] {u.full_name} ({u.email})
                              {u.store_code && u.store_id !== st.id ? ` · đang ở ${u.store_code}` : ''}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => handleAssignStoreManager(st.id)}
                          className="px-3 py-1.5 bg-gray-950 hover:bg-black text-white text-xs font-semibold rounded-lg whitespace-nowrap"
                        >
                          Gán kho
                        </button>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-gray-100 space-y-3">
                      <div className="flex justify-between text-sm">
                        <div>
                          <span className="text-gray-500 block">Tổng đơn hàng</span>
                          <span className="font-bold text-gray-950">{st.total_orders} đơn</span>
                        </div>
                        <div className="text-right">
                          <span className="text-gray-500 block">Doanh thu</span>
                          <span className="font-bold text-gray-950">{formatCurrency(st.total_revenue)}</span>
                        </div>
                      </div>
                      <a
                        href={`/manager?store_id=${st.id}`}
                        className="w-full py-2 px-3 bg-brand-dark hover:bg-brand-navy text-white text-sm font-semibold rounded-lg transition flex items-center justify-center gap-1.5"
                      >
                        Vào Quản Lý Cửa Hàng (Chức năng Manager) →
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 05: USER & MANAGER MANAGEMENT + WAREHOUSE ASSIGNMENT */}
        {activeTab === 'users' && (
          <div className="space-y-6">
            {/* KPI Summary */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
              <div className="bg-white border border-brand-slate/15 rounded-xl p-4 shadow-sm">
                <span className="text-xs font-bold text-brand-slate uppercase tracking-wider">TỔNG TÀI KHOẢN</span>
                <p className="text-2xl font-extrabold text-brand-dark mt-1">{users.length}</p>
              </div>
              <div className="bg-white border border-brand-slate/15 rounded-xl p-4 shadow-sm">
                <span className="text-xs font-bold text-brand-slate uppercase tracking-wider">ADMIN / QUẢN TRỊ</span>
                <p className="text-2xl font-extrabold text-brand-dark mt-1">
                  {users.filter((u) => u.role === 'ADMIN' || u.role === 'SUPERADMIN').length}
                </p>
              </div>
              <div className="bg-white border border-brand-slate/15 rounded-xl p-4 shadow-sm">
                <span className="text-xs font-bold text-brand-slate uppercase tracking-wider">MANAGER CHI NHÁNH</span>
                <p className="text-2xl font-extrabold text-brand-dark mt-1">
                  {users.filter((u) => u.role === 'MANAGER').length}
                </p>
                <p className="text-xs text-brand-slate mt-0.5">
                  Đã gán kho: {users.filter((u) => u.role === 'MANAGER' && u.store_id).length}
                </p>
              </div>
              <div className="bg-white border border-brand-slate/15 rounded-xl p-4 shadow-sm">
                <span className="text-xs font-bold text-[#6A1E55] uppercase tracking-wider">SHIPPER GIAO HÀNG</span>
                <p className="text-2xl font-extrabold text-brand-dark mt-1">
                  {users.filter((u) => u.role === 'SHIPPER').length}
                </p>
                <p className="text-xs text-brand-slate mt-0.5">
                  Đang hoạt động: {users.filter((u) => u.role === 'SHIPPER' && u.is_active).length}
                </p>
              </div>
              <div className="bg-white border border-brand-slate/15 rounded-xl p-4 shadow-sm">
                <span className="text-xs font-bold text-brand-slate uppercase tracking-wider">KHÁCH HÀNG (USER)</span>
                <p className="text-2xl font-extrabold text-brand-dark mt-1">
                  {users.filter((u) => u.role === 'USER').length}
                </p>
              </div>
            </div>

            {/* Filter & Create Bar */}
            <div className="bg-white border border-brand-slate/15 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
              <div className="flex flex-wrap gap-2 text-sm">
                {[
                  { id: 'ALL', label: `Tất cả (${users.length})` },
                  { id: 'USER', label: `Khách hàng (${users.filter((u) => u.role === 'USER').length})` },
                  { id: 'SHIPPER', label: `Shipper (${users.filter((u) => u.role === 'SHIPPER').length})` },
                  { id: 'MANAGER', label: `Manager (${users.filter((u) => u.role === 'MANAGER').length})` },
                  { id: 'ADMIN', label: `Admin (${users.filter((u) => u.role === 'ADMIN' || u.role === 'SUPERADMIN').length})` },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setUserRoleFilter(f.id)}
                    className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                      userRoleFilter === f.id
                        ? 'bg-brand-dark text-white'
                        : 'bg-brand-light text-brand-slate hover:text-brand-dark'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Tìm theo tên, email, username..."
                  className="w-64 px-3.5 py-2 border border-brand-slate/25 rounded-lg text-sm text-brand-dark focus:outline-none focus:border-brand-accent"
                />
                <button
                  type="button"
                  onClick={() => setShowCreateUserModal(true)}
                  className="px-4 py-2 bg-brand-accent hover:bg-brand-accentHover text-white text-sm font-bold rounded-lg transition"
                >
                  + Tạo Tài Khoản Manager / User
                </button>
              </div>
            </div>

            {/* Users Table */}
            <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-gray-200">
                <h2 className="text-base font-bold text-gray-950">Danh Sách Tài Khoản &amp; Phân Quyền Kho</h2>
                <p className="text-sm text-gray-500 mt-0.5">
                  Xem chi tiết hồ sơ từng User / Manager / Shipper / Admin, nâng quyền, gán kho chi nhánh (1 Manager – 1 Kho), khóa/mở hoặc xóa tài khoản.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase text-[11px]">
                    <tr>
                      <th className="px-2.5 py-3">Tài khoản</th>
                      <th className="px-2 py-3">Vai trò</th>
                      <th className="px-2 py-3">Chi nhánh phụ trách</th>
                      <th className="px-2 py-3">Trạng thái</th>
                      <th className="px-2.5 py-3 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {(() => {
                      const activeAdminCount = users.filter(
                        (x) => (x.role === 'ADMIN' || x.role === 'SUPERADMIN') && x.is_active
                      ).length;
                      const isCurrentSuper = adminProfile.role === 'SUPERADMIN';
                      return users
                        .filter((u) => {
                          if (userRoleFilter === 'ADMIN') {
                            if (u.role !== 'ADMIN' && u.role !== 'SUPERADMIN') return false;
                          } else if (userRoleFilter !== 'ALL' && u.role !== userRoleFilter) {
                            return false;
                          }
                          const q = userSearch.trim().toLowerCase();
                          if (!q) return true;
                          return (
                            (u.full_name || '').toLowerCase().includes(q) ||
                            (u.email || '').toLowerCase().includes(q) ||
                            (u.username || '').toLowerCase().includes(q)
                          );
                        })
                        .map((u) => {
                          const isSelf = u.id === currentAdminId;
                          const isSuper = u.role === 'SUPERADMIN';
                          const canManage = !isSelf && (!isSuper || isCurrentSuper);
                          const isLastActiveAdmin =
                            (u.role === 'ADMIN' || u.role === 'SUPERADMIN') &&
                            u.is_active &&
                            activeAdminCount <= 1;
                          const canDeleteRow = canManage && !isLastActiveAdmin;
                          const draft = userEdits[u.id] || { role: u.role, store_id: u.store_id || '' };
                          return (
                            <tr key={u.id} className="hover:bg-gray-50 align-middle">
                              <td className="px-2.5 py-2.5">
                                <button
                                  type="button"
                                  onClick={() => setDetailUserId(u.id)}
                                  className="flex items-center gap-2 text-left group min-w-0 max-w-[215px]"
                                  title="Bấm để xem thông tin chi tiết tài khoản"
                                >
                                  <UserAvatar name={u.full_name} avatarUrl={u.avatar_url} size="sm" />
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <span className="font-bold text-sm text-gray-950 group-hover:text-brand-accent group-hover:underline truncate">
                                        {u.full_name}
                                      </span>
                                      {isSelf && (
                                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-gray-900 text-white font-semibold shrink-0">
                                          Bạn
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11px] text-gray-600 truncate">{u.email}</div>
                                    <div className="text-[10px] text-gray-400 truncate">
                                      @{u.username || '—'} {u.phone ? `· ${u.phone}` : ''}
                                    </div>
                                  </div>
                                </button>
                              </td>
                              <td className="px-2 py-2.5">
                                <div className="flex flex-col items-start gap-1">
                                  <select
                                    disabled={!canManage}
                                    value={draft.role}
                                    onChange={(e) => {
                                      const nextR = e.target.value;
                                      setUserEdits((prev) => ({
                                        ...prev,
                                        [u.id]: {
                                          role: nextR,
                                          store_id:
                                            nextR === 'MANAGER' || nextR === 'SHIPPER'
                                              ? prev[u.id]?.store_id || u.store_id || ''
                                              : '',
                                        },
                                      }));
                                    }}
                                    className="w-[104px] px-1.5 py-1 border border-gray-300 rounded-lg text-xs font-semibold bg-white disabled:bg-gray-100 disabled:text-gray-500"
                                  >
                                    {isSuper && <option value="SUPERADMIN">SUPERADMIN</option>}
                                    <option value="USER">USER</option>
                                    <option value="SHIPPER">SHIPPER</option>
                                    <option value="MANAGER">MANAGER</option>
                                    <option value="ADMIN">ADMIN</option>
                                  </select>
                                  {u.role === 'USER' && !isSelf && (
                                    <button
                                      type="button"
                                      onClick={() => handleSaveUserRole(u, 'MANAGER', draft.store_id)}
                                      className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 hover:bg-emerald-100 text-[10px] font-semibold whitespace-nowrap"
                                    >
                                      ↑ Manager
                                    </button>
                                  )}
                                </div>
                              </td>
                              <td className="px-2 py-2.5">
                                {draft.role === 'MANAGER' || draft.role === 'SHIPPER' ? (
                                  <select
                                    value={draft.store_id}
                                    onChange={(e) =>
                                      setUserEdits((prev) => ({
                                        ...prev,
                                        [u.id]: { ...draft, store_id: e.target.value },
                                      }))
                                    }
                                    className="w-36 px-1.5 py-1 border border-gray-300 rounded-lg text-xs bg-white"
                                  >
                                    <option value="">
                                      {draft.role === 'SHIPPER' ? '— Toàn chuỗi —' : '— Chưa gán kho —'}
                                    </option>
                                    {stores.map((st) => (
                                      <option key={st.id} value={st.id}>
                                        {st.name} ({st.code})
                                        {draft.role === 'MANAGER' && st.manager_name && st.manager_id !== u.id
                                          ? ` · ${st.manager_name}`
                                          : ''}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <span className="text-gray-400 text-[11px] block max-w-[140px]">
                                    {draft.role === 'ADMIN' || draft.role === 'SUPERADMIN'
                                      ? 'Toàn hệ thống'
                                      : 'Cho MANAGER / SHIPPER'}
                                  </span>
                                )}
                              </td>
                              <td className="px-2 py-2.5 whitespace-nowrap">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                    u.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                                  }`}
                                >
                                  {u.is_active ? 'HOẠT ĐỘNG' : 'ĐÃ KHÓA'}
                                </span>
                              </td>
                              <td className="px-2.5 py-2.5 text-right whitespace-nowrap">
                                <div className="inline-flex items-center justify-end gap-1">
                                  <button
                                    type="button"
                                    onClick={() => setDetailUserId(u.id)}
                                    title="Xem chi tiết tài khoản"
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border border-brand-accent/30 text-brand-accent bg-[#F6EEF3] hover:bg-brand-accent hover:text-white transition"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    <span>Xem</span>
                                  </button>
                                  {canManage && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleSaveUserRole(u)}
                                        title="Lưu thay đổi vai trò và chi nhánh"
                                        className="px-2 py-1 bg-brand-dark hover:bg-brand-primary text-white rounded-lg text-[11px] font-semibold transition"
                                      >
                                        Lưu
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleToggleUserActive(u)}
                                        title={u.is_active ? 'Khóa tài khoản' : 'Mở khóa tài khoản'}
                                        className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition ${
                                          u.is_active
                                            ? 'border-amber-200 text-amber-800 bg-amber-50 hover:bg-amber-100'
                                            : 'border-emerald-200 text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                                        }`}
                                      >
                                        {u.is_active ? 'Khóa' : 'Mở'}
                                      </button>
                                      <button
                                        type="button"
                                        disabled={!canDeleteRow}
                                        onClick={() =>
                                          setDeleteUserTarget({
                                            id: u.id,
                                            full_name: u.full_name,
                                            email: u.email,
                                            role: u.role,
                                          })
                                        }
                                        title={
                                          isLastActiveAdmin
                                            ? 'Không thể xóa quản trị viên cuối cùng đang hoạt động'
                                            : 'Xóa vĩnh viễn tài khoản này'
                                        }
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border border-rose-200 text-rose-700 bg-rose-50 hover:bg-rose-600 hover:text-white hover:border-rose-600 disabled:opacity-40 disabled:cursor-not-allowed transition"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        <span>Xóa</span>
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        });
                    })()}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
        </main>
      </div>

      <AvatarUploadModal
        isOpen={showAvatarModal}
        onClose={() => setShowAvatarModal(false)}
        currentAvatarUrl={adminProfile.avatar_url}
        fullName={adminProfile.full_name}
        role={adminProfile.role}
        token={token}
        onUpdated={(nextUrl) => {
          setAdminProfile((prev) => ({ ...prev, avatar_url: nextUrl }));
          setUsers((prev) =>
            prev.map((u) => (u.id === currentAdminId ? { ...u, avatar_url: nextUrl } : u))
          );
          notify(nextUrl ? 'Đã cập nhật ảnh đại diện Admin thành công!' : 'Đã gỡ ảnh đại diện Admin.');
        }}
      />

      <AdminUserDetailModal
        userId={detailUserId}
        token={token}
        onClose={() => setDetailUserId(null)}
        onRequestDelete={(target) => {
          setDetailUserId(null);
          setDeleteUserTarget(target);
        }}
      />

      {/* DELETE USER CONFIRMATION MODAL */}
      {deleteUserTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
          onMouseDown={() => {
            if (!deletingUser) setDeleteUserTarget(null);
          }}
        >
          <div
            className="bg-white rounded-2xl border border-gray-200 w-full max-w-md p-6 space-y-4 shadow-2xl"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-950">Xác nhận xóa tài khoản</h3>
                  <p className="text-xs text-gray-500">Hành động này không thể hoàn tác</p>
                </div>
              </div>
              <button
                type="button"
                disabled={deletingUser}
                onClick={() => setDeleteUserTarget(null)}
                className="p-1 text-gray-400 hover:text-gray-700 rounded-lg"
                aria-label="Đóng"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200 text-sm space-y-1">
              <p className="font-bold text-gray-950">{deleteUserTarget.full_name}</p>
              <p className="text-xs text-gray-600">{deleteUserTarget.email}</p>
              <p className="text-xs">
                Vai trò:{' '}
                <span className="font-bold text-rose-800">{deleteUserTarget.role}</span>
              </p>
            </div>

            <div className="text-xs text-gray-600 space-y-1.5 leading-relaxed">
              <p>
                • Tài khoản, giỏ hàng, sổ địa chỉ, thông báo, yêu cầu đặt trước và hồ sơ ứng tuyển gắn với tài khoản này sẽ bị xóa vĩnh viễn.
              </p>
              <p>
                • Lịch sử đơn hàng, doanh thu, đánh giá sản phẩm và nhật ký kho trước đây vẫn được giữ lại để không sai lệch sổ sách kế toán.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
              <button
                type="button"
                disabled={deletingUser}
                onClick={() => setDeleteUserTarget(null)}
                className="px-4 py-2 rounded-lg border border-gray-300 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={deletingUser}
                onClick={handleDeleteUser}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                <span>{deletingUser ? 'Đang xóa...' : 'Xác nhận xóa vĩnh viễn'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CREATE USER / MANAGER MODAL */}
      {showCreateUserModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onMouseDown={() => setShowCreateUserModal(false)}>
          <div className="bg-white rounded-2xl border border-gray-200 w-full max-w-lg p-6 space-y-4 shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-gray-950">Tạo Tài Khoản Manager / User Mới</h3>
              <button onClick={() => setShowCreateUserModal(false)} className="text-sm text-gray-500 hover:text-black">
                Đóng
              </button>
            </div>
            <form onSubmit={handleCreateUser} className="space-y-3 text-sm">
              <div>
                <label className="block font-semibold mb-1">Họ và tên *</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={newUser.full_name}
                  onChange={(e) => setNewUser({ ...newUser, full_name: e.target.value })}
                  placeholder="VD: Nguyễn Minh Khoa"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Email đăng nhập *</label>
                  <input
                    type="email"
                    required
                    value={newUser.email}
                    onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                    placeholder="manager.hn@utetechstore.com"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Số điện thoại (10 số, duy nhất)</label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={15}
                    value={newUser.phone}
                    onChange={(e) => setNewUser({ ...newUser, phone: sanitizePhoneInput(e.target.value) })}
                    placeholder="0912345678"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg font-mono"
                  />
                  {newUser.phone.length > 0 && !validateVietnamesePhone(newUser.phone).valid && (
                    <p className="text-xs text-rose-600 mt-1">{validateVietnamesePhone(newUser.phone).error}</p>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Mật khẩu (≥ 8 ký tự) *</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newUser.password}
                    onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                    placeholder="Tối thiểu 8 ký tự"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Vai trò *</label>
                  <select
                    value={newUser.role}
                    onChange={(e) =>
                      setNewUser({
                        ...newUser,
                        role: e.target.value,
                        store_id: e.target.value === 'MANAGER' || e.target.value === 'SHIPPER' ? newUser.store_id : '',
                      })
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white font-semibold"
                  >
                    <option value="MANAGER">MANAGER (Quản lý kho chi nhánh)</option>
                    <option value="SHIPPER">SHIPPER (Nhân viên giao hàng)</option>
                    <option value="USER">USER (Khách hàng)</option>
                    <option value="ADMIN">ADMIN (Quản trị viên)</option>
                  </select>
                </div>
              </div>
              {(newUser.role === 'MANAGER' || newUser.role === 'SHIPPER') && (
                <div>
                  <label className="block font-semibold mb-1">
                    {newUser.role === 'SHIPPER' ? 'Gán Kho / Chi Nhánh cho Shipper' : 'Gán Kho / Chi Nhánh phụ trách'}
                  </label>
                  <select
                    value={newUser.store_id}
                    onChange={(e) => setNewUser({ ...newUser, store_id: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white"
                  >
                    <option value="">— Chưa gán kho (gán sau) —</option>
                    {stores.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name} ({st.code})
                        {newUser.role === 'MANAGER' ? (st.manager_name ? ` · đang có ${st.manager_name}` : ' · trống') : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateUserModal(false)}
                  className="px-4 py-2 border border-gray-300 rounded-lg"
                >
                  Hủy
                </button>
                <button type="submit" className="px-4 py-2 bg-gray-950 hover:bg-black text-white font-semibold rounded-lg">
                  Tạo Tài Khoản
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CREATE STORE MODAL (with Real Vietnam Geographic Address Picker) */}
      {showCreateStoreModal && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-brand-slate/15 w-full max-w-xl p-6 space-y-4 my-auto shadow-2xl">
            <div className="flex justify-between items-center border-b border-gray-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-brand-dark">Thêm Chi Nhánh / Kho Hàng Mới</h3>
                <p className="text-xs text-brand-slate mt-0.5">
                  Chọn đúng vị trí hành chính thực tế để hệ thống tự định vị tọa độ đề xuất kho gần nhất cho khách.
                </p>
              </div>
              <button
                type="button"
                onClick={resetCreateStoreModal}
                className="text-sm text-brand-slate hover:text-brand-dark"
              >
                Đóng
              </button>
            </div>

            {createStoreError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium">
                {createStoreError}
              </div>
            )}

            <form onSubmit={handleCreateStore} className="space-y-3.5 text-sm">
              {(() => {
                const pName = storeProvinces.find((p) => String(p.code) === storeProvinceCode)?.name || '';
                const dName = storeDistricts.find((d) => String(d.code) === storeDistrictCode)?.name || '';
                const autoCode = generatePreviewStoreCode(
                  pName,
                  dName,
                  stores.map((s) => s.code || '')
                );
                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-brand-navy mb-1">
                        Mã chi nhánh <span className="font-normal text-[#6A1E55]">(tự động tạo)</span>
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={autoCode}
                        placeholder="Chọn Tỉnh/Quận để tạo mã (VD: CN-DN-HC-01)"
                        className="w-full px-3 py-2 border border-brand-slate/20 bg-gray-100 text-brand-dark rounded-lg font-mono font-bold uppercase cursor-default focus:outline-none"
                      />
                      <p className="text-xs text-brand-slate mt-1">
                        Quy tắc: <code>CN-[Mã Tỉnh]-[Mã Quận/Huyện]-[STT]</code>
                      </p>
                    </div>
                    <div>
                      <label className="block font-semibold text-brand-navy mb-1">Tên chi nhánh *</label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        placeholder={dName ? `VD: ProtechStore ${dName}` : 'VD: ProtechStore Đà Nẵng'}
                        value={newStore.name}
                        onChange={(e) => setNewStore({ ...newStore, name: e.target.value })}
                        className="w-full px-3 py-2 border border-brand-slate/25 rounded-lg focus:outline-none focus:border-brand-dark"
                      />
                    </div>
                  </div>
                );
              })()}

              {/* Real Vietnam Administrative Address Picker */}
              <div className="space-y-2">
                <label className="block font-semibold text-brand-navy">
                  Vị trí thực tế chi nhánh * <span className="font-normal text-brand-slate">(dùng để tính khoảng cách giao hàng)</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    required
                    aria-label="Tỉnh / Thành phố chi nhánh"
                    value={storeProvinceCode}
                    onChange={(e) => {
                      setStoreProvinceCode(e.target.value);
                      setCreateStoreError('');
                    }}
                    className="w-full px-2.5 py-2 border border-brand-slate/25 rounded-lg bg-brand-light focus:bg-white focus:outline-none focus:border-brand-dark"
                  >
                    <option value="">— Tỉnh / Thành phố —</option>
                    {storeProvinces.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.name}
                      </option>
                    ))}
                  </select>

                  <select
                    required
                    aria-label="Quận / Huyện chi nhánh"
                    disabled={!storeProvinceCode || loadingStoreDistricts}
                    value={storeDistrictCode}
                    onChange={(e) => {
                      setStoreDistrictCode(e.target.value);
                      setCreateStoreError('');
                    }}
                    className="w-full px-2.5 py-2 border border-brand-slate/25 rounded-lg bg-brand-light focus:bg-white focus:outline-none focus:border-brand-dark disabled:opacity-50"
                  >
                    <option value="">
                      {loadingStoreDistricts ? 'Đang tải Quận/Huyện...' : '— Quận / Huyện —'}
                    </option>
                    {storeDistricts.map((d) => (
                      <option key={d.code} value={d.code}>
                        {d.name}
                      </option>
                    ))}
                  </select>

                  <select
                    required
                    aria-label="Phường / Xã chi nhánh"
                    disabled={!storeDistrictCode || loadingStoreWards}
                    value={storeWardCode}
                    onChange={(e) => {
                      setStoreWardCode(e.target.value);
                      setCreateStoreError('');
                    }}
                    className="w-full px-2.5 py-2 border border-brand-slate/25 rounded-lg bg-brand-light focus:bg-white focus:outline-none focus:border-brand-dark disabled:opacity-50"
                  >
                    <option value="">
                      {loadingStoreWards ? 'Đang tải Phường/Xã...' : '— Phường / Xã —'}
                    </option>
                    {storeWards.map((w) => (
                      <option key={w.code} value={w.code}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>

                {(() => {
                  const stStreetCheck = validateStreetAddress(newStore.streetDetail);
                  const pName = storeProvinces.find((p) => String(p.code) === storeProvinceCode)?.name || '';
                  const dName = storeDistricts.find((d) => String(d.code) === storeDistrictCode)?.name || '';
                  const wName = storeWards.find((w) => String(w.code) === storeWardCode)?.name || '';
                  return (
                    <div>
                      <input
                        type="text"
                        required
                        minLength={5}
                        value={newStore.streetDetail}
                        onChange={(e) => {
                          setNewStore({ ...newStore, streetDetail: e.target.value });
                          setCreateStoreError('');
                        }}
                        placeholder="Số nhà, tên đường / tòa nhà (VD: 120 Nguyễn Văn Linh)"
                        className={`w-full px-3 py-2 border rounded-lg bg-brand-light focus:bg-white focus:outline-none ${
                          newStore.streetDetail.trim().length > 0 && !stStreetCheck.valid
                            ? 'border-rose-400 focus:border-rose-600'
                            : newStore.streetDetail.trim().length > 0 && stStreetCheck.valid
                            ? 'border-emerald-400 focus:border-emerald-600'
                            : 'border-brand-slate/25 focus:border-brand-dark'
                        }`}
                      />
                      {newStore.streetDetail.trim().length > 0 && !stStreetCheck.valid && (
                        <p className="text-xs text-rose-600 mt-1">{stStreetCheck.error}</p>
                      )}
                      {pName && dName && wName && stStreetCheck.valid && (
                        <p className="text-xs text-emerald-700 mt-1">
                          ✓ Địa chỉ chi nhánh: <strong>{[newStore.streetDetail.trim(), wName, dName, pName].join(', ')}</strong>
                        </p>
                      )}
                    </div>
                  );
                })()}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-brand-navy mb-1">
                    Số điện thoại chi nhánh <span className="font-normal text-brand-slate">(10 số, tùy chọn)</span>
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={15}
                    placeholder="VD: 0912345678"
                    value={newStore.phone}
                    onChange={(e) => {
                      setNewStore({ ...newStore, phone: sanitizePhoneInput(e.target.value) });
                      setCreateStoreError('');
                    }}
                    className="w-full px-3 py-2 border border-brand-slate/25 rounded-lg font-mono focus:outline-none focus:border-brand-dark"
                  />
                  {newStore.phone.length > 0 && !validateVietnamesePhone(newStore.phone).valid && (
                    <p className="text-xs text-rose-600 mt-1">{validateVietnamesePhone(newStore.phone).error}</p>
                  )}
                </div>

                <div>
                  <label className="block font-semibold text-brand-navy mb-1">Gán Manager phụ trách (tùy chọn)</label>
                  <select
                    value={newStore.manager_id}
                    onChange={(e) => setNewStore({ ...newStore, manager_id: e.target.value })}
                    className="w-full px-3 py-2 border border-brand-slate/25 rounded-lg bg-white focus:outline-none focus:border-brand-dark"
                  >
                    <option value="">— Chưa gán Manager (gán sau) —</option>
                    {users
                      .filter((u) => u.is_active && (u.role === 'MANAGER' || u.role === 'USER'))
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          [{u.role}] {u.full_name} ({u.email})
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={resetCreateStoreModal}
                  className="px-4 py-2 border border-brand-slate/25 rounded-lg font-semibold hover:bg-brand-light"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-brand-dark hover:bg-brand-navy text-white font-semibold rounded-lg transition"
                >
                  + Tạo Chi Nhánh
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD / EDIT PRODUCT MODAL (Images + Video + Specs + Full Description) */}
      <AdminProductEditorModal
        isOpen={showAddModal || Boolean(editProductId)}
        mode={editProductId ? 'edit' : 'create'}
        productId={editProductId}
        token={token}
        stores={stores}
        onClose={() => {
          setShowAddModal(false);
          setEditProductId(null);
        }}
        onSaved={(msg) => {
          notify(msg);
          loadAll(token, searchQuery, sortBy, whPage, whStockFilter);
        }}
      />

      {/* PRODUCT -> BRANCH ALLOCATION MODAL */}
      {allocProduct && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-gray-200 w-full max-w-3xl p-6 space-y-4 my-auto max-h-[90vh] flex flex-col">
            <div className="flex items-start justify-between gap-4 border-b border-gray-100 pb-3">
              <div className="min-w-0">
                <span className="text-xs font-bold uppercase tracking-wider px-2 py-0.5 bg-gray-100 text-gray-700 rounded">
                  PHÂN BỔ SẢN PHẨM CHO CƠ SỞ MANAGER
                </span>
                <h3 className="text-base font-bold text-gray-950 mt-1.5 leading-snug">{allocProduct.title}</h3>
                <p className="text-sm text-gray-500 mt-0.5">
                  SKU: <span className="font-mono font-semibold text-gray-800">{allocProduct.sku}</span> · Giá:{' '}
                  <strong>{formatCurrency(allocProduct.price)}</strong> · Tồn Kho Tổng:{' '}
                  <strong className="text-gray-950">{allocProduct.central_stock} máy</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAllocProduct(null)}
                className="text-sm text-gray-500 hover:text-black shrink-0"
              >
                Đóng
              </button>
            </div>

            {allocLoading ? (
              <div className="py-10 text-center text-sm text-gray-500">Đang tải danh sách cơ sở...</div>
            ) : (
              <form onSubmit={handleSaveAllocations} className="space-y-4 overflow-y-auto flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="text-gray-600">
                    Đang gán cho <strong>{allocRows.filter((r) => r.assigned).length}/{allocRows.length}</strong> cơ sở
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setAllocRows((prev) =>
                          prev.map((r) => ({
                            ...r,
                            assigned: true,
                            stock: r.assigned ? r.stock : 5,
                            business_status: r.assigned ? r.business_status : 'ACTIVE',
                          }))
                        )
                      }
                      className="px-2.5 py-1 border border-gray-300 rounded-lg hover:bg-gray-50 font-semibold text-xs"
                    >
                      ✓ Gán tất cả cơ sở (mặc định 5)
                    </button>
                    <button
                      type="button"
                      onClick={() => setAllocRows((prev) => prev.map((r) => ({ ...r, assigned: false })))}
                      className="px-2.5 py-1 border border-gray-300 rounded-lg hover:bg-gray-50 text-gray-600 text-xs"
                    >
                      Bỏ chọn tất cả
                    </button>
                  </div>
                </div>

                <div className="border border-gray-200 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase text-xs">
                        <tr>
                          <th className="px-3 py-2.5 text-center">Gán</th>
                          <th className="px-3 py-2.5">Cơ sở / Chi nhánh</th>
                          <th className="px-3 py-2.5">Manager phụ trách</th>
                          <th className="px-3 py-2.5 text-center">Tồn cơ sở</th>
                          <th className="px-3 py-2.5">Trạng thái bán</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {allocRows.map((row) => (
                          <tr
                            key={row.store_id}
                            className={row.assigned ? 'bg-white' : 'bg-gray-50/70 text-gray-400'}
                          >
                            <td className="px-3 py-2.5 text-center">
                              <input
                                type="checkbox"
                                checked={row.assigned}
                                onChange={(e) =>
                                  setAllocRows((prev) =>
                                    prev.map((r) =>
                                      r.store_id === row.store_id
                                        ? {
                                            ...r,
                                            assigned: e.target.checked,
                                            stock: e.target.checked && r.stock === 0 ? 5 : r.stock,
                                          }
                                        : r
                                    )
                                  )
                                }
                              />
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="font-bold text-gray-950">
                                {row.store_name}{' '}
                                <span className="font-mono font-normal text-xs text-gray-500">({row.store_code})</span>
                              </div>
                              <div className="text-xs text-gray-500">{row.address}</div>
                            </td>
                            <td className="px-3 py-2.5">
                              {row.manager_name ? (
                                <div>
                                  <div className="font-semibold text-gray-900">{row.manager_name}</div>
                                  <div className="text-xs text-gray-500">{row.manager_email}</div>
                                </div>
                              ) : (
                                <span className="text-xs italic text-amber-700">Chưa gán Manager</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              <input
                                type="number"
                                min={0}
                                disabled={!row.assigned}
                                value={row.stock}
                                onChange={(e) =>
                                  setAllocRows((prev) =>
                                    prev.map((r) =>
                                      r.store_id === row.store_id ? { ...r, stock: Number(e.target.value) } : r
                                    )
                                  )
                                }
                                className="w-20 px-2 py-1 border border-gray-300 rounded text-center font-bold text-gray-950 bg-white disabled:opacity-40"
                              />
                            </td>
                            <td className="px-3 py-2.5">
                              <select
                                disabled={!row.assigned}
                                value={row.business_status}
                                onChange={(e) =>
                                  setAllocRows((prev) =>
                                    prev.map((r) =>
                                      r.store_id === row.store_id
                                        ? {
                                            ...r,
                                            business_status: e.target.value as ProductStoreAllocationRow['business_status'],
                                          }
                                        : r
                                    )
                                  )
                                }
                                className="px-2 py-1 border border-gray-300 rounded text-sm bg-white text-gray-900 font-semibold disabled:opacity-40"
                              >
                                <option value="ACTIVE">ACTIVE (Đang bán)</option>
                                <option value="PAUSED">PAUSED (Tạm ngưng)</option>
                                <option value="DISCONTINUED">DISCONTINUED (Dừng bán)</option>
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Always-on 2-tier central warehouse transfer summary */}
                {(() => {
                  const delta = allocRows.reduce((sum, r) => {
                    const prev = r.initial_assigned ? (r.initial_stock || 0) : 0;
                    const next = r.assigned ? (Number(r.stock) || 0) : 0;
                    return sum + (next - prev);
                  }, 0);
                  const remaining = allocProduct.central_stock - delta;
                  const exceedsCentral = remaining < 0;
                  return (
                    <>
                      <div
                        className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-sm ${
                          exceedsCentral
                            ? 'bg-rose-50 border-rose-300 text-rose-900'
                            : 'bg-gray-50 border-gray-200 text-gray-800'
                        }`}
                      >
                        <span className="font-medium">
                          Đồng bộ Kho Tổng tự động (hiện còn <strong>{allocProduct.central_stock}</strong> máy)
                        </span>
                        <span className={`font-bold ${exceedsCentral ? 'text-rose-700' : 'text-emerald-700'}`}>
                          {exceedsCentral
                            ? `Vượt Kho Tổng! Cần trích thêm ${delta} nhưng chỉ còn ${allocProduct.central_stock} máy`
                            : delta > 0
                            ? `Xuất từ Kho Tổng: -${delta} (còn ${remaining} máy)`
                            : delta < 0
                            ? `Hoàn về Kho Tổng: +${Math.abs(delta)} (còn ${remaining} máy)`
                            : 'Không đổi Kho Tổng'}
                        </span>
                      </div>

                      <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
                        <button
                          type="button"
                          onClick={() => setAllocProduct(null)}
                          className="px-4 py-2 border border-gray-300 rounded-lg text-sm font-semibold hover:bg-gray-50"
                        >
                          Hủy
                        </button>
                        <button
                          type="submit"
                          disabled={allocSaving || exceedsCentral}
                          className="px-5 py-2 bg-gray-950 hover:bg-black text-white rounded-lg text-sm font-bold disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          {allocSaving
                            ? 'Đang lưu phân bổ...'
                            : exceedsCentral
                            ? 'Kho Tổng Không Đủ Hàng'
                            : 'Lưu Phân Bổ Cho Cơ Sở'}
                        </button>
                      </div>
                    </>
                  );
                })()}
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
