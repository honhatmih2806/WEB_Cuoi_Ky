'use client';

import React, { useEffect, useState } from 'react';
import {
  Bike,
  Camera,
  CheckCircle2,
  CreditCard,
  Lock,
  MapPin,
  Package,
  RefreshCw,
  ShieldCheck,
  Store as StoreIcon,
  Truck,
  Upload,
  User as UserIcon,
  X,
} from 'lucide-react';
import { Order, StoreInfo } from '../../types';
import {
  API_ORIGIN,
  clearStoredAuth,
  fetchDistricts,
  fetchProvinces,
  fetchShipperOrders,
  fetchShipperProfile,
  fetchShipperStats,
  fetchStores,
  fetchWards,
  getStoredAuth,
  LocationOption,
  ShipperProfileDTO,
  submitShipperApplication,
  updateShipperOrderStatus,
  uploadShipperPortrait,
  verifyStoredAuth,
} from '../../services/api';
import {
  sanitizePhoneInput,
  validateStreetAddress,
  validateVietnamesePhone,
} from '../../services/validation';
import { formatCurrency } from '../../components/ProductCard';
import { getOrderStatusMeta, OrderStatusProgress } from '../../components/OrderStatusProgress';
import { ForgotPasswordModal } from '../../components/ForgotPasswordModal';
import { AvatarUploadModal, UserAvatar } from '../../components/UserAvatar';
import { NotificationBell } from '../../components/NotificationBell';
import { usePortalUrls } from '../../services/portalUrls';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

export default function ShipperPortalPage() {
  const portalUrls = usePortalUrls();
  const [token, setToken] = useState('');
  const [authUser, setAuthUser] = useState<any>(null);
  const [shipperProfile, setShipperProfile] = useState<ShipperProfileDTO | null>(null);
  const [activeTab, setActiveTab] = useState<'orders' | 'profile'>('orders');
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [forbiddenRole, setForbiddenRole] = useState('');

  // Guest Auth View Mode: login vs job application registration
  const [authMode, setAuthMode] = useState<'login' | 'apply'>('login');
  const [loginEmail, setLoginEmail] = useState('shipper@utetechstore.com');
  const [loginPassword, setLoginPassword] = useState('');
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [loginStatusNotice, setLoginStatusNotice] = useState<{ type: 'pending' | 'rejected'; text: string } | null>(null);

  // Shipper Job Application Form States
  const [stores, setStores] = useState<StoreInfo[]>([]);
  const [provinces, setProvinces] = useState<LocationOption[]>([]);
  const [districts, setDistricts] = useState<LocationOption[]>([]);
  const [wards, setWards] = useState<LocationOption[]>([]);
  const [applyForm, setApplyForm] = useState({
    full_name: '',
    email: '',
    phone: '',
    password: '',
    confirm_password: '',
    date_of_birth: '',
    province_code: '',
    district_code: '',
    ward_code: '',
    street_detail: '',
    national_id: '',
    vehicle_type: 'MOTORBIKE' as 'MOTORBIKE' | 'TRUCK',
    vehicle_plate: '',
    work_shift: 'FULL_TIME' as 'FULL_TIME' | 'PART_TIME',
    experience_note: '',
    store_id: '',
    portrait_url: '',
  });
  const [uploadingPortrait, setUploadingPortrait] = useState(false);
  const [submittingApp, setSubmittingApp] = useState(false);
  const [submittedAppInfo, setSubmittedAppInfo] = useState<{
    full_name: string;
    email: string;
    store_name: string;
    message: string;
  } | null>(null);

  // Authenticated Shipper Portal States
  const [orders, setOrders] = useState<Order[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [toast, setToast] = useState('');

  const notify = (msg: string, isErr = false) => {
    if (isErr) {
      setErrorMsg(msg);
      setTimeout(() => setErrorMsg(''), 5000);
    } else {
      setToast(msg);
      setTimeout(() => setToast(''), 4000);
    }
  };

  const loadData = async (tok: string, stFilter = statusFilter) => {
    setLoading(true);
    try {
      const [ords, st, prof] = await Promise.all([
        fetchShipperOrders(tok, stFilter || undefined),
        fetchShipperStats(tok),
        fetchShipperProfile(tok).catch(() => null),
      ]);
      setOrders(ords);
      setStats(st);
      if (prof) setShipperProfile(prof);
    } catch (err: any) {
      const msg = String(err?.message || '');
      const lower = msg.toLowerCase();
      if (
        lower.includes('không còn hoạt động') ||
        lower.includes('hết hạn') ||
        lower.includes('đăng nhập') ||
        lower.includes('token') ||
        lower.includes('bị khóa')
      ) {
        clearStoredAuth();
        setToken('');
        setAuthUser(null);
        setShipperProfile(null);
        setErrorMsg(msg || 'Phiên đăng nhập đã hết hạn hoặc tài khoản không còn hoạt động.');
      } else {
        notify(msg || 'Không thể tải dữ liệu giao hàng', true);
      }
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

  // Load stores & VN provinces when opening the registration tab
  useEffect(() => {
    if (authMode !== 'apply') return;
    if (stores.length === 0) {
      fetchStores().then((list) => {
        setStores(list);
        if (list.length > 0 && !applyForm.store_id) {
          setApplyForm((prev) => ({ ...prev, store_id: prev.store_id || list[0].id }));
        }
      });
    }
    if (provinces.length === 0) {
      fetchProvinces().then(setProvinces);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authMode]);

  const handleShipperLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setLoginStatusNotice(null);
    try {
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail.trim(), password: loginPassword }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        const errCode = json?.error?.code || '';
        const errText = json?.error?.message || 'Sai thông tin đăng nhập';
        if (errCode === 'ERR_SHIPPER_PENDING') {
          setLoginStatusNotice({ type: 'pending', text: errText });
          return;
        }
        if (errCode === 'ERR_SHIPPER_REJECTED') {
          setLoginStatusNotice({ type: 'rejected', text: errText });
          return;
        }
        throw new Error(errText);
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

  const handlePortraitFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPortrait(true);
    setErrorMsg('');
    try {
      const res = await uploadShipperPortrait(file);
      setApplyForm((prev) => ({ ...prev, portrait_url: res.url }));
      notify('Đã tải lên ảnh chân dung thành công!');
    } catch (err: any) {
      notify(err.message || 'Lỗi tải ảnh chân dung', true);
    } finally {
      setUploadingPortrait(false);
      e.target.value = '';
    }
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const phoneCheck = validateVietnamesePhone(applyForm.phone);
    if (!phoneCheck.valid) {
      notify(phoneCheck.error || 'Số điện thoại không hợp lệ', true);
      return;
    }
    if (applyForm.password.length < 8) {
      notify('Mật khẩu phải có tối thiểu 8 ký tự', true);
      return;
    }
    if (applyForm.password !== applyForm.confirm_password) {
      notify('Mật khẩu xác nhận không khớp', true);
      return;
    }
    const cleanCccd = applyForm.national_id.replace(/\D/g, '');
    if (cleanCccd.length !== 12) {
      notify('Số CCCD phải gồm đúng 12 chữ số', true);
      return;
    }
    if (!applyForm.portrait_url) {
      notify('Vui lòng tải lên ảnh chân dung trước khi nộp hồ sơ', true);
      return;
    }
    if (!applyForm.store_id) {
      notify('Vui lòng chọn cửa hàng / chi nhánh bạn muốn đăng ký làm việc', true);
      return;
    }

    const pName = provinces.find((p) => String(p.code) === applyForm.province_code)?.name || '';
    const dName = districts.find((d) => String(d.code) === applyForm.district_code)?.name || '';
    const wName = wards.find((w) => String(w.code) === applyForm.ward_code)?.name || '';
    if (!pName || !dName || !wName) {
      notify('Vui lòng chọn đầy đủ Tỉnh/TP, Quận/Huyện và Phường/Xã thường trú', true);
      return;
    }
    const streetCheck = validateStreetAddress(applyForm.street_detail);
    if (!streetCheck.valid) {
      notify(streetCheck.error || 'Vui lòng nhập số nhà, tên đường hợp lệ', true);
      return;
    }

    const fullAddress = [applyForm.street_detail.trim(), wName, dName, pName].join(', ');
    setSubmittingApp(true);
    try {
      const data = await submitShipperApplication({
        full_name: applyForm.full_name.trim(),
        email: applyForm.email.trim(),
        phone: applyForm.phone.trim(),
        password: applyForm.password,
        date_of_birth: applyForm.date_of_birth || undefined,
        permanent_address: fullAddress,
        national_id: cleanCccd,
        vehicle_type: applyForm.vehicle_type,
        vehicle_plate: applyForm.vehicle_plate.trim().toUpperCase(),
        work_shift: applyForm.work_shift,
        experience_note: applyForm.experience_note.trim() || undefined,
        store_id: applyForm.store_id,
        portrait_url: applyForm.portrait_url,
      });
      const chosenStore = stores.find((s) => s.id === applyForm.store_id);
      setSubmittedAppInfo({
        full_name: applyForm.full_name.trim(),
        email: applyForm.email.trim().toLowerCase(),
        store_name: chosenStore ? `${chosenStore.name} (${chosenStore.code})` : 'Chi nhánh đã chọn',
        message: data.message,
      });
      setLoginEmail(applyForm.email.trim().toLowerCase());
    } catch (err: any) {
      notify(err.message || 'Không thể nộp hồ sơ ứng tuyển', true);
    } finally {
      setSubmittingApp(false);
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
      <main className="min-h-screen flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-rose-200 rounded-2xl p-8 text-center space-y-4 shadow-sm">
          <span className="inline-block px-2.5 py-1 rounded bg-rose-50 text-rose-700 text-xs font-bold uppercase">
            403 · KHÔNG CÓ QUYỀN TRUY CẬP
          </span>
          <h1 className="text-lg font-extrabold text-brand-dark">Khu vực dành riêng cho Shipper</h1>
          <p className="text-sm text-brand-slate">
            Bạn đang đăng nhập với quyền <strong>{forbiddenRole}</strong>, không được phép truy cập Cổng Giao Hàng.
          </p>
          <div className="flex gap-2 pt-2">
            <a href={portalUrls.shop} className="flex-1 py-2.5 rounded-lg bg-brand-dark text-white text-sm font-bold">
              Về Cửa Hàng
            </a>
            <button
              type="button"
              onClick={() => {
                clearStoredAuth();
                setForbiddenRole('');
              }}
              className="flex-1 py-2.5 rounded-lg border border-brand-slate/25 text-sm font-semibold hover:bg-brand-light"
            >
              Đăng xuất &amp; đổi tài khoản
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (!loading && !token) {
    const portraitPreview = applyForm.portrait_url
      ? applyForm.portrait_url.startsWith('http')
        ? applyForm.portrait_url
        : `${API_ORIGIN}${applyForm.portrait_url}`
      : null;

    return (
      <main className="min-h-screen flex items-center justify-center p-4 py-8">
        <div
          className={`w-full bg-white border border-brand-slate/15 rounded-2xl p-6 sm:p-8 shadow-sm space-y-5 transition-all ${
            authMode === 'apply' ? 'max-w-2xl' : 'max-w-md'
          }`}
        >
          {/* Header + Mode Switcher */}
          <div className="space-y-3">
            <div className="flex justify-between items-center">
              <span className="inline-block px-2.5 py-1 rounded bg-brand-dark text-white text-xs font-bold uppercase tracking-wider">
                SHIPPER PORTAL
              </span>
              <a href={portalUrls.shop} className="text-sm text-brand-slate hover:text-brand-dark underline">
                Về cửa hàng
              </a>
            </div>

            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-brand-light border border-brand-slate/15 text-sm font-bold">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setErrorMsg('');
                }}
                className={`py-2 rounded-lg transition ${
                  authMode === 'login' ? 'bg-brand-dark text-white shadow-sm' : 'text-brand-slate hover:text-brand-dark'
                }`}
              >
                Đăng Nhập Shipper
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('apply');
                  setErrorMsg('');
                  setSubmittedAppInfo(null);
                }}
                className={`py-2 rounded-lg transition ${
                  authMode === 'apply' ? 'bg-brand-dark text-white shadow-sm' : 'text-brand-slate hover:text-brand-dark'
                }`}
              >
                Đăng Ký Làm Shipper
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-700 font-medium">
              {errorMsg}
            </div>
          )}
          {toast && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 font-medium">
              {toast}
            </div>
          )}

          {authMode === 'login' ? (
            <>
              <div>
                <h1 className="text-2xl font-extrabold text-brand-dark">Cổng Giao Hàng (Shipper)</h1>
                <p className="text-sm text-brand-slate mt-1">
                  Đăng nhập tài khoản Shipper để nhận đơn phân công, cập nhật trạng thái giao hàng và xem hồ sơ chi nhánh.
                </p>
              </div>

              {loginStatusNotice && (
                <div
                  className={`p-4 rounded-xl border text-sm space-y-1 ${
                    loginStatusNotice.type === 'pending'
                      ? 'bg-amber-50 border-amber-300 text-amber-950'
                      : 'bg-rose-50 border-rose-300 text-rose-900'
                  }`}
                >
                  <div className="font-bold">
                    {loginStatusNotice.type === 'pending'
                      ? '⏳ Hồ sơ đang chờ xét duyệt'
                      : '✕ Hồ sơ ứng tuyển chưa được duyệt'}
                  </div>
                  <p className="leading-relaxed">{loginStatusNotice.text}</p>
                </div>
              )}

              <form onSubmit={handleShipperLogin} className="space-y-4 text-sm">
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
                    className="text-sm font-medium text-brand-slate hover:text-brand-dark underline underline-offset-2"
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
              <div className="pt-3 border-t border-gray-100 text-xs text-brand-slate space-y-1">
                <div>
                  Chưa có tài khoản?{' '}
                  <button
                    type="button"
                    onClick={() => setAuthMode('apply')}
                    className="text-[#6A1E55] font-bold hover:underline"
                  >
                    Nộp hồ sơ ứng tuyển Shipper ngay →
                  </button>
                </div>
              </div>
            </>
          ) : submittedAppInfo ? (
            <div className="py-6 text-center space-y-4">
              <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-extrabold text-brand-dark">Nộp Hồ Sơ Ứng Tuyển Thành Công!</h2>
                <p className="text-sm text-brand-slate max-w-md mx-auto leading-relaxed">
                  {submittedAppInfo.message}
                </p>
              </div>
              <div className="max-w-md mx-auto p-4 rounded-xl bg-brand-light border border-brand-slate/15 text-left text-sm space-y-1.5">
                <div>Ứng viên: <strong className="text-brand-dark">{submittedAppInfo.full_name}</strong></div>
                <div>Email đăng nhập: <strong className="text-brand-dark">{submittedAppInfo.email}</strong></div>
                <div>Chi nhánh đăng ký: <strong className="text-[#6A1E55]">{submittedAppInfo.store_name}</strong></div>
                <div>Trạng thái: <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold text-xs">CHỜ ADMIN / MANAGER DUYỆT</span></div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setSubmittedAppInfo(null);
                }}
                className="px-6 py-2.5 rounded-lg bg-brand-dark hover:bg-brand-navy text-white text-sm font-bold"
              >
                Quay Lại Trang Đăng Nhập
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmitApplication} className="space-y-5 text-sm">
              <div>
                <h1 className="text-xl font-extrabold text-brand-dark">Hồ Sơ Đăng Ký Làm Shipper ProtechStore</h1>
                <p className="text-sm text-brand-slate mt-1">
                  Điền đầy đủ thông tin cá nhân, CCCD, biển số xe, ảnh chân dung và chọn cửa hàng muốn làm việc. Admin hoặc Quản lý chi nhánh sẽ xét duyệt hồ sơ của bạn.
                </p>
              </div>

              {/* Section 1: Portrait Photo Upload */}
              <div className="p-4 rounded-xl bg-brand-light/70 border border-brand-slate/15 flex flex-col sm:flex-row items-center gap-4">
                <div className="shrink-0">
                  {portraitPreview ? (
                    <img
                      src={portraitPreview}
                      alt="Ảnh chân dung ứng viên"
                      className="w-20 h-20 rounded-xl object-cover border-2 border-brand-accent shadow-sm"
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-xl bg-white border-2 border-dashed border-brand-slate/30 flex flex-col items-center justify-center text-brand-slate">
                      <Camera className="w-6 h-6 mb-1" />
                      <span className="text-xs">Chân dung</span>
                    </div>
                  )}
                </div>
                <div className="flex-1 text-center sm:text-left space-y-1.5">
                  <div className="font-bold text-brand-dark">Ảnh chân dung ứng viên *</div>
                  <p className="text-xs text-brand-slate">
                    Chụp rõ mặt, định dạng JPG/PNG/WEBP (tối đa 5MB). Ảnh sẽ dùng làm hồ sơ xét duyệt và ảnh đại diện Shipper.
                  </p>
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-brand-dark hover:bg-brand-navy text-white font-semibold cursor-pointer transition">
                    <Upload className="w-3.5 h-3.5 text-brand-accent" />
                    <span>{uploadingPortrait ? 'Đang tải ảnh...' : portraitPreview ? 'Đổi ảnh chân dung' : 'Tải ảnh chân dung lên'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      disabled={uploadingPortrait}
                      onChange={handlePortraitFileChange}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {/* Section 2: Store Selection */}
              <div className="p-4 rounded-xl bg-[#F6EEF3] border border-brand-accent/40 space-y-2">
                <label className="block font-bold text-brand-dark inline-flex items-center gap-1.5">
                  <StoreIcon className="w-4 h-4 text-[#6A1E55]" />
                  Chọn Cửa Hàng / Chi Nhánh Đăng Ký Làm Việc *
                </label>
                <select
                  required
                  value={applyForm.store_id}
                  onChange={(e) => setApplyForm({ ...applyForm, store_id: e.target.value })}
                  className="w-full px-3 py-2.5 border border-brand-accent/40 rounded-lg bg-white font-semibold text-brand-dark"
                >
                  <option value="">— Chọn chi nhánh muốn ứng tuyển —</option>
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code}) — {s.address}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-[#6A1E55]">
                  Hồ sơ sẽ được gửi thẳng cho <strong>Quản lý chi nhánh này</strong> và <strong>Admin chuỗi</strong> xét duyệt.
                </p>
              </div>

              {/* Section 3: Personal & Account Info */}
              <div className="space-y-3">
                <h3 className="font-bold text-brand-navy uppercase text-xs tracking-wider border-b border-brand-slate/15 pb-1">
                  1. Thông tin cá nhân &amp; tài khoản đăng nhập
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Họ và tên đầy đủ *</label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      placeholder="VD: Nguyễn Văn Bình"
                      value={applyForm.full_name}
                      onChange={(e) => setApplyForm({ ...applyForm, full_name: e.target.value })}
                      className="w-full px-3 py-2 border border-brand-slate/25 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Ngày sinh</label>
                    <input
                      type="date"
                      value={applyForm.date_of_birth}
                      onChange={(e) => setApplyForm({ ...applyForm, date_of_birth: e.target.value })}
                      className="w-full px-3 py-2 border border-brand-slate/25 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Email (duy nhất) *</label>
                    <input
                      type="email"
                      required
                      placeholder="VD: shipper.binh@gmail.com"
                      value={applyForm.email}
                      onChange={(e) => setApplyForm({ ...applyForm, email: e.target.value })}
                      className="w-full px-3 py-2 border border-brand-slate/25 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Số điện thoại (10 số, duy nhất) *</label>
                    <input
                      type="tel"
                      required
                      inputMode="numeric"
                      maxLength={15}
                      placeholder="VD: 0912345678"
                      value={applyForm.phone}
                      onChange={(e) => setApplyForm({ ...applyForm, phone: sanitizePhoneInput(e.target.value) })}
                      className="w-full px-3 py-2 border border-brand-slate/25 rounded-lg font-mono"
                    />
                    {applyForm.phone.length > 0 && !validateVietnamesePhone(applyForm.phone).valid && (
                      <p className="text-xs text-rose-600 mt-1">{validateVietnamesePhone(applyForm.phone).error}</p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Mật khẩu đăng nhập (≥ 8 ký tự) *</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      placeholder="Tối thiểu 8 ký tự"
                      value={applyForm.password}
                      onChange={(e) => setApplyForm({ ...applyForm, password: e.target.value })}
                      className="w-full px-3 py-2 border border-brand-slate/25 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Xác nhận mật khẩu *</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      placeholder="Nhập lại mật khẩu"
                      value={applyForm.confirm_password}
                      onChange={(e) => setApplyForm({ ...applyForm, confirm_password: e.target.value })}
                      className="w-full px-3 py-2 border border-brand-slate/25 rounded-lg"
                    />
                  </div>
                </div>

                {/* Real VN 3-level Permanent Address */}
                <div className="space-y-2">
                  <label className="block font-semibold">Địa chỉ thường trú *</label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select
                      required
                      value={applyForm.province_code}
                      onChange={async (e) => {
                        const code = e.target.value;
                        setApplyForm((prev) => ({ ...prev, province_code: code, district_code: '', ward_code: '' }));
                        setDistricts(code ? await fetchDistricts(Number(code)) : []);
                        setWards([]);
                      }}
                      className="px-2.5 py-2 border border-brand-slate/25 rounded-lg bg-brand-light"
                    >
                      <option value="">Tỉnh / TP *</option>
                      {provinces.map((p) => (
                        <option key={p.code} value={p.code}>{p.name}</option>
                      ))}
                    </select>
                    <select
                      required
                      disabled={!applyForm.province_code}
                      value={applyForm.district_code}
                      onChange={async (e) => {
                        const code = e.target.value;
                        setApplyForm((prev) => ({ ...prev, district_code: code, ward_code: '' }));
                        setWards(code ? await fetchWards(Number(code)) : []);
                      }}
                      className="px-2.5 py-2 border border-brand-slate/25 rounded-lg bg-brand-light disabled:opacity-50"
                    >
                      <option value="">Quận / Huyện *</option>
                      {districts.map((d) => (
                        <option key={d.code} value={d.code}>{d.name}</option>
                      ))}
                    </select>
                    <select
                      required
                      disabled={!applyForm.district_code}
                      value={applyForm.ward_code}
                      onChange={(e) => setApplyForm({ ...applyForm, ward_code: e.target.value })}
                      className="px-2.5 py-2 border border-brand-slate/25 rounded-lg bg-brand-light disabled:opacity-50"
                    >
                      <option value="">Phường / Xã *</option>
                      {wards.map((w) => (
                        <option key={w.code} value={w.code}>{w.name}</option>
                      ))}
                    </select>
                  </div>
                  <input
                    type="text"
                    required
                    minLength={5}
                    placeholder="Số nhà, tên đường (VD: 120 Võ Văn Ngân)"
                    value={applyForm.street_detail}
                    onChange={(e) => setApplyForm({ ...applyForm, street_detail: e.target.value })}
                    className="w-full px-3 py-2 border border-brand-slate/25 rounded-lg"
                  />
                </div>
              </div>

              {/* Section 4: CCCD, Vehicle & Work Shift */}
              <div className="space-y-3">
                <h3 className="font-bold text-brand-navy uppercase text-xs tracking-wider border-b border-brand-slate/15 pb-1">
                  2. Hồ sơ giấy tờ &amp; phương tiện giao hàng
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Số CCCD (đúng 12 chữ số) *</label>
                    <input
                      type="text"
                      required
                      inputMode="numeric"
                      maxLength={12}
                      placeholder="VD: 079200012345"
                      value={applyForm.national_id}
                      onChange={(e) =>
                        setApplyForm({ ...applyForm, national_id: e.target.value.replace(/\D/g, '').slice(0, 12) })
                      }
                      className="w-full px-3 py-2 border border-brand-slate/25 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Biển số xe *</label>
                    <input
                      type="text"
                      required
                      placeholder="VD: 59X3-123.45"
                      value={applyForm.vehicle_plate}
                      onChange={(e) => setApplyForm({ ...applyForm, vehicle_plate: e.target.value.toUpperCase() })}
                      className="w-full px-3 py-2 border border-brand-slate/25 rounded-lg font-mono uppercase"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Loại phương tiện *</label>
                    <select
                      value={applyForm.vehicle_type}
                      onChange={(e) => setApplyForm({ ...applyForm, vehicle_type: e.target.value as 'MOTORBIKE' | 'TRUCK' })}
                      className="w-full px-3 py-2 border border-brand-slate/25 rounded-lg bg-white font-semibold"
                    >
                      <option value="MOTORBIKE">Xe máy cá nhân</option>
                      <option value="TRUCK">Xe bán tải / Xe tải nhỏ</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Hình thức làm việc *</label>
                    <select
                      value={applyForm.work_shift}
                      onChange={(e) => setApplyForm({ ...applyForm, work_shift: e.target.value as 'FULL_TIME' | 'PART_TIME' })}
                      className="w-full px-3 py-2 border border-brand-slate/25 rounded-lg bg-white font-semibold"
                    >
                      <option value="FULL_TIME">Toàn thời gian (Full-time)</option>
                      <option value="PART_TIME">Bán thời gian (Part-time)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold mb-1">Kinh nghiệm giao hàng / Ghi chú ứng tuyển (tùy chọn)</label>
                  <textarea
                    rows={2}
                    placeholder="VD: Đã có 2 năm giao hàng công nghệ khu vực Thủ Đức, thông thạo đường..."
                    value={applyForm.experience_note}
                    onChange={(e) => setApplyForm({ ...applyForm, experience_note: e.target.value })}
                    className="w-full px-3 py-2 border border-brand-slate/25 rounded-lg"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submittingApp || uploadingPortrait}
                className="w-full py-3 rounded-xl bg-brand-accent hover:bg-brand-accentHover text-white font-extrabold text-sm transition disabled:opacity-50"
              >
                {submittingApp ? 'Đang gửi hồ sơ ứng tuyển...' : 'Gửi Hồ Sơ Ứng Tuyển Shipper'}
              </button>
            </form>
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen text-brand-dark">
      <header className="bg-brand-dark text-white border-b border-brand-navy sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <a
              href={portalUrls.shop}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center hover:scale-105 transition-transform"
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
              <h1 className="text-base font-bold">Cổng Giao Hàng (Shipper Portal)</h1>
              <p className="text-xs text-brand-light/75">
                {authUser ? `${authUser.full_name} (${authUser.role})` : ''}
                {shipperProfile?.store_name ? ` · ${shipperProfile.store_name} (${shipperProfile.store_code})` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-brand-slate/50 text-brand-light rounded-lg hover:bg-brand-navy hover:text-brand-accent transition"
              title="Tải lại trang"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Tải lại</span>
            </button>
            {token && (
              <NotificationBell
                token={token}
                variant="dark"
                onActionClick={(notif) => {
                  const t = (notif.notif_type || '').toUpperCase();
                  const url = (notif.action_url || '').trim();
                  if (
                    url.startsWith('/admin') ||
                    url.startsWith('/manager') ||
                    url.startsWith('/profile') ||
                    url.startsWith('/?')
                  ) {
                    return false;
                  }
                  if (t.startsWith('ORDER_') || t.startsWith('SHIPPER_') || url.includes('/shipper')) {
                    setActiveTab('orders');
                    loadData(token, statusFilter);
                    return true;
                  }
                  return false;
                }}
              />
            )}
            <a
              href={portalUrls.shop}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 text-sm border border-brand-slate/50 rounded-lg hover:bg-brand-navy"
            >
              Về Cửa Hàng
            </a>
            <button
              onClick={() => {
                clearStoredAuth();
                setToken('');
                setAuthUser(null);
                setShipperProfile(null);
              }}
              className="px-3 py-1.5 text-sm font-semibold bg-brand-navy hover:bg-brand-slate rounded-lg"
            >
              Đăng Xuất
            </button>
          </div>
        </div>

        {/* Shipper Portal Tabs */}
        <div className="bg-white text-brand-dark border-t border-brand-slate/15">
          <div className="max-w-6xl mx-auto px-4 flex gap-6 text-sm font-semibold">
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`py-3 border-b-2 transition inline-flex items-center gap-1.5 ${
                activeTab === 'orders'
                  ? 'border-brand-accent text-brand-dark font-bold'
                  : 'border-transparent text-brand-slate hover:text-brand-dark'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              01. Đơn Giao Hàng ({orders.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className={`py-3 border-b-2 transition inline-flex items-center gap-1.5 ${
                activeTab === 'profile'
                  ? 'border-brand-accent text-brand-dark font-bold'
                  : 'border-transparent text-brand-slate hover:text-brand-dark'
              }`}
            >
              <UserIcon className="w-3.5 h-3.5" />
              02. Hồ Sơ &amp; Chi Nhánh Của Tôi
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {toast && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 font-semibold flex items-center justify-between gap-3">
            <span>{toast}</span>
            <button
              type="button"
              onClick={() => setToast('')}
              aria-label="Đóng thông báo"
              className="p-1 rounded hover:bg-emerald-200/60 text-emerald-800 shrink-0 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-700 font-semibold flex items-center justify-between gap-3">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg('')}
              aria-label="Đóng cảnh báo"
              className="p-1 rounded hover:bg-rose-200/60 text-rose-700 shrink-0 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {activeTab === 'orders' && (
          <>
            {/* KPI Stats */}
            {stats && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="bg-white border border-brand-slate/15 rounded-xl p-4">
                  <div className="text-xs font-bold uppercase text-brand-slate">Tổng đơn phân công</div>
                  <div className="text-2xl font-extrabold text-brand-dark mt-1">{stats.total_assigned}</div>
                </div>
                <div className="bg-white border border-brand-slate/15 rounded-xl p-4">
                  <div className="text-xs font-bold uppercase text-brand-slate">Chờ lấy hàng</div>
                  <div className="text-2xl font-extrabold text-amber-600 mt-1">{stats.waiting_pickup}</div>
                </div>
                <div className="bg-white border border-brand-slate/15 rounded-xl p-4">
                  <div className="text-xs font-bold uppercase text-brand-slate">Đang giao</div>
                  <div className="text-2xl font-extrabold text-indigo-600 mt-1">{stats.delivering}</div>
                </div>
                <div className="bg-white border border-brand-slate/15 rounded-xl p-4">
                  <div className="text-xs font-bold uppercase text-brand-slate">Giao thành công</div>
                  <div className="text-2xl font-extrabold text-emerald-600 mt-1">
                    {stats.delivered} <span className="text-sm font-semibold">({stats.success_rate}%)</span>
                  </div>
                </div>
                <div className="bg-white border border-brand-slate/15 rounded-xl p-4">
                  <div className="text-xs font-bold uppercase text-brand-slate">COD đã thu</div>
                  <div className="text-lg font-extrabold text-[#6A1E55] mt-1">{formatCurrency(stats.cod_collected)}</div>
                </div>
              </div>
            )}

            {/* Filter Bar */}
            <div className="flex flex-wrap gap-2 bg-white p-3 rounded-xl border border-brand-slate/15 text-sm">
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
                    statusFilter === f.id ? 'bg-brand-dark text-white' : 'bg-brand-light text-brand-slate'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {/* Orders List */}
            {loading ? (
              <p className="text-sm text-brand-slate">Đang tải danh sách đơn giao...</p>
            ) : orders.length === 0 ? (
              <div className="bg-white border border-brand-slate/15 rounded-2xl p-10 text-center text-sm text-brand-slate">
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
                            <span className="font-mono font-extrabold text-base text-brand-dark">{ord.order_code}</span>
                            <span className={`px-2 py-0.5 rounded border text-xs font-semibold ${meta.badgeClass}`}>
                              {meta.label}
                            </span>
                            {ord.carrier_name && (
                              <span className="px-2 py-0.5 rounded bg-brand-light border text-xs font-semibold text-brand-slate">
                                {ord.carrier_name}
                              </span>
                            )}
                          </div>
                          <p className="text-sm text-brand-slate mt-1">
                            Khách: <strong className="text-brand-dark">{ord.customer_name}</strong> · SĐT: {ord.customer_phone}
                          </p>
                          <p className="text-sm text-brand-slate">Địa chỉ: {ord.shipping_address}</p>
                        </div>
                        <div className="text-right">
                          <div className="text-xs text-brand-slate">Thanh toán: {ord.payment_method}</div>
                          <div className="text-lg font-extrabold text-brand-dark">{formatCurrency(ord.final_amount)}</div>
                        </div>
                      </div>

                      <OrderStatusProgress status={ord.order_status} cancelReason={ord.return_reason || ord.cancel_reason} />

                      <div className="flex flex-wrap justify-end gap-2 pt-1">
                        {(ord.order_status === 'PENDING' || ord.order_status === 'PROCESSING') && (
                          <button
                            type="button"
                            onClick={() => handleUpdateStatus(ord.id, 'SHIPPED')}
                            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold"
                          >
                            Đã Lấy Hàng → Bắt Đầu Giao
                          </button>
                        )}
                        {ord.order_status === 'SHIPPED' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleUpdateStatus(ord.id, 'DELIVERED')}
                              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
                            >
                              ✓ Xác Nhận Giao Thành Công
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateStatus(ord.id, 'RETURNED')}
                              className="px-4 py-2 rounded-lg border border-orange-300 text-orange-700 hover:bg-orange-50 text-sm font-bold"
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
          </>
        )}

        {activeTab === 'profile' && !shipperProfile && (
          <div className="bg-white border border-brand-slate/15 rounded-2xl p-8 text-center space-y-3 shadow-sm">
            <p className="text-sm font-semibold text-brand-dark">Không thể tải hồ sơ Shipper</p>
            <p className="text-xs text-brand-slate">
              Vui lòng thử tải lại dữ liệu hoặc đăng nhập lại nếu tài khoản vừa thay đổi trạng thái.
            </p>
            <button
              type="button"
              onClick={() => loadData(token, statusFilter)}
              className="px-4 py-2 rounded-lg bg-brand-dark text-white text-xs font-bold hover:bg-brand-navy"
            >
              Tải lại hồ sơ
            </button>
          </div>
        )}

        {activeTab === 'profile' && shipperProfile && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-sm">
            {/* Left Card: Personal Profile & Portrait */}
            <div className="lg:col-span-5 bg-white border border-brand-slate/15 rounded-2xl p-6 shadow-sm space-y-5">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => setShowAvatarModal(true)}
                  className="relative shrink-0 rounded-full focus:outline-none"
                  title="Đổi ảnh chân dung / đại diện"
                >
                  <UserAvatar name={shipperProfile.full_name} avatarUrl={shipperProfile.avatar_url} size="lg" />
                  <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-brand-accent text-white flex items-center justify-center shadow">
                    <Camera className="w-3 h-3" />
                  </span>
                </button>
                <div className="min-w-0">
                  <span className="inline-block px-2 py-0.5 rounded bg-brand-dark text-white text-xs font-bold uppercase">
                    {shipperProfile.role}
                  </span>
                  <h2 className="text-lg font-extrabold text-brand-dark mt-1 truncate">{shipperProfile.full_name}</h2>
                  <p className="text-brand-slate truncate">{shipperProfile.email}</p>
                </div>
              </div>

              <div className="divide-y divide-brand-slate/10 border-y border-brand-slate/10">
                <div className="py-2.5 flex justify-between gap-2">
                  <span className="text-brand-slate">Tên tài khoản</span>
                  <strong className="font-mono text-brand-dark">@{shipperProfile.username || '—'}</strong>
                </div>
                <div className="py-2.5 flex justify-between gap-2">
                  <span className="text-brand-slate">Số điện thoại</span>
                  <strong className="font-mono text-brand-dark">{shipperProfile.phone || '—'}</strong>
                </div>
                <div className="py-2.5 flex justify-between gap-2">
                  <span className="text-brand-slate">Trạng thái tài khoản</span>
                  <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-xs">
                    {shipperProfile.is_active ? 'ĐANG HOẠT ĐỘNG' : 'TẠM KHÓA'}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between gap-2">
                  <span className="text-brand-slate">Ngày tham gia</span>
                  <strong className="text-brand-dark">{shipperProfile.created_at || '—'}</strong>
                </div>
              </div>

              {/* Assigned Store Card — Read-only (Admin-only editable) */}
              <div className="p-4 rounded-xl bg-brand-light border border-brand-slate/15 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-brand-dark inline-flex items-center gap-1.5">
                    <StoreIcon className="w-4 h-4 text-brand-accent" />
                    Kho / Chi nhánh trực thuộc
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded bg-gray-200 text-brand-navy">
                    <Lock className="w-3 h-3" /> Chỉ đọc
                  </span>
                </div>
                {shipperProfile.store_name ? (
                  <div className="space-y-1">
                    <div className="text-base font-extrabold text-[#6A1E55]">
                      {shipperProfile.store_name} ({shipperProfile.store_code})
                    </div>
                    {shipperProfile.store_address && (
                      <p className="text-xs text-brand-slate">{shipperProfile.store_address}</p>
                    )}
                    {shipperProfile.store_phone && (
                      <p className="text-xs text-brand-slate">SĐT chi nhánh: {shipperProfile.store_phone}</p>
                    )}
                  </div>
                ) : (
                  <p className="text-brand-slate">Chưa gán chi nhánh cụ thể (Phục vụ toàn chuỗi).</p>
                )}
                <p className="text-xs text-brand-slate pt-1 border-t border-brand-slate/10">
                  Việc thay đổi kho/chi nhánh trực thuộc chỉ do <strong>Admin hệ thống</strong> thực hiện.
                </p>
              </div>
            </div>

            {/* Right Card: Job Application Record */}
            <div className="lg:col-span-7 bg-white border border-brand-slate/15 rounded-2xl p-6 shadow-sm space-y-5">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-brand-accent">
                  HỒ SƠ ĐỐI TÁC GIAO HÀNG
                </span>
                <h2 className="text-lg font-extrabold text-brand-dark mt-0.5">
                  Thông Tin CCCD, Phương Tiện &amp; Phê Duyệt
                </h2>
              </div>

              {shipperProfile.application ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="p-4 rounded-xl bg-brand-light/70 border border-brand-slate/10 space-y-1">
                      <span className="text-xs font-bold uppercase text-brand-slate inline-flex items-center gap-1">
                        <CreditCard className="w-3.5 h-3.5" /> Số CCCD (12 chữ số)
                      </span>
                      <p className="text-base font-mono font-extrabold text-brand-dark">
                        {shipperProfile.application.national_id}
                      </p>
                    </div>
                    <div className="p-4 rounded-xl bg-brand-light/70 border border-brand-slate/10 space-y-1">
                      <span className="text-xs font-bold uppercase text-brand-slate inline-flex items-center gap-1">
                        {shipperProfile.application.vehicle_type === 'TRUCK' ? (
                          <Truck className="w-3.5 h-3.5" />
                        ) : (
                          <Bike className="w-3.5 h-3.5" />
                        )}
                        Phương tiện &amp; Biển số xe
                      </span>
                      <p className="text-base font-extrabold text-brand-dark">
                        {shipperProfile.application.vehicle_type === 'TRUCK' ? 'Xe bán tải / Tải nhỏ' : 'Xe máy'} ·{' '}
                        <span className="font-mono text-[#6A1E55]">{shipperProfile.application.vehicle_plate}</span>
                      </p>
                    </div>
                    <div className="p-4 rounded-xl bg-brand-light/70 border border-brand-slate/10 space-y-1">
                      <span className="text-xs font-bold uppercase text-brand-slate">Ngày sinh</span>
                      <p className="font-bold text-brand-dark">{shipperProfile.application.date_of_birth || 'Chưa cập nhật'}</p>
                    </div>
                    <div className="p-4 rounded-xl bg-brand-light/70 border border-brand-slate/10 space-y-1">
                      <span className="text-xs font-bold uppercase text-brand-slate">Ca làm việc</span>
                      <p className="font-bold text-brand-dark">
                        {shipperProfile.application.work_shift === 'PART_TIME'
                          ? 'Bán thời gian (Part-time)'
                          : 'Toàn thời gian (Full-time)'}
                      </p>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-brand-light/70 border border-brand-slate/10 space-y-1">
                    <span className="text-xs font-bold uppercase text-brand-slate inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" /> Địa chỉ thường trú
                    </span>
                    <p className="font-semibold text-brand-dark">{shipperProfile.application.permanent_address}</p>
                  </div>

                  {shipperProfile.application.experience_note && (
                    <div className="p-4 rounded-xl bg-brand-light/70 border border-brand-slate/10 space-y-1">
                      <span className="text-xs font-bold uppercase text-brand-slate">Kinh nghiệm &amp; Ghi chú ứng tuyển</span>
                      <p className="text-brand-dark leading-relaxed">{shipperProfile.application.experience_note}</p>
                    </div>
                  )}

                  <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2 text-emerald-900 font-bold">
                      <ShieldCheck className="w-4 h-4 text-emerald-700" />
                      Hồ sơ đã được phê duyệt
                    </div>
                    <div className="text-xs text-emerald-800">
                      Người duyệt: <strong>{shipperProfile.application.reviewed_by_name || 'Quản trị viên'}</strong>
                      {shipperProfile.application.reviewed_by_role ? ` (${shipperProfile.application.reviewed_by_role})` : ''}
                      {shipperProfile.application.reviewed_at ? ` · ${shipperProfile.application.reviewed_at}` : ''}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-6 rounded-xl bg-brand-light/60 border border-brand-slate/15 text-brand-slate space-y-1">
                  <p className="font-bold text-brand-dark">Tài khoản Shipper được khởi tạo trực tiếp bởi Quản trị viên</p>
                  <p>Tài khoản này không đi qua biểu mẫu ứng tuyển công khai, nên chưa có bản ghi CCCD / biển số xe đính kèm.</p>
                </div>
              )}
            </div>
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
          setShipperProfile((prev) => (prev ? { ...prev, avatar_url: nextUrl } : prev));
          notify(nextUrl ? 'Đã cập nhật ảnh đại diện thành công!' : 'Đã gỡ ảnh đại diện.');
        }}
      />
    </main>
  );
}
