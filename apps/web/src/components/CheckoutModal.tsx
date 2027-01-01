'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, ChevronDown, Lock, MapPin, Navigation, X } from 'lucide-react';
import { CartItem, Order, StoreInfo } from '../types';
import { formatCurrency } from './ProductCard';
import {
  AuthUser,
  calculateVoucherDiscount,
  checkStoreAvailability,
  fetchActiveCarriers,
  fetchActivePromotions,
  fetchDistricts,
  fetchProfile,
  fetchProvinces,
  fetchUserAddresses,
  fetchWards,
  LocationOption,
  PromotionDTO,
  ShippingCarrierDTO,
  StoreAvailabilityResponse,
  submitCheckout,
  UserAddressDTO,
} from '../services/api';
import {
  sanitizePhoneInput,
  validateStreetAddress,
  validateVietnamesePhone,
} from '../services/validation';

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  voucherCode: string;
  authUser: AuthUser | null;
  stores: StoreInfo[];
  selectedStoreId: string;
  onSelectStore: (storeId: string) => void;
  onOrderSuccess: (order: Order) => void;
  onEditCart?: () => void;
  preorderCode?: string;
  preorderDeadline?: string | null;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  isOpen,
  onClose,
  items,
  voucherCode,
  authUser,
  stores,
  selectedStoreId,
  onSelectStore,
  onOrderSuccess,
  onEditCart,
  preorderCode,
  preorderDeadline,
}) => {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    streetDetail: '',
    paymentMethod: 'BANKING_QR', // COD, BANKING_QR
    shippingPriority: 'NORMAL' as 'NORMAL' | 'EXPRESS',
    notes: '',
  });

  // Real Vietnam Administrative Address Picker (Province -> District -> Ward)
  const [provinces, setProvinces] = useState<LocationOption[]>([]);
  const [districts, setDistricts] = useState<LocationOption[]>([]);
  const [wards, setWards] = useState<LocationOption[]>([]);
  const [selectedProvinceCode, setSelectedProvinceCode] = useState<string>('');
  const [selectedDistrictCode, setSelectedDistrictCode] = useState<string>('');
  const [selectedWardCode, setSelectedWardCode] = useState<string>('');
  const [loadingDistricts, setLoadingDistricts] = useState(false);
  const [loadingWards, setLoadingWards] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ phone?: string; address?: string }>({});

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [availability, setAvailability] = useState<StoreAvailabilityResponse | null>(null);
  const [checkingAvailability, setCheckingAvailability] = useState(false);
  const [isStoreDropdownOpen, setIsStoreDropdownOpen] = useState(false);
  const [userManualStoreOverride, setUserManualStoreOverride] = useState(false);
  const storeDropdownRef = useRef<HTMLDivElement | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Saved addresses, carriers & dynamic promotions
  const [savedAddresses, setSavedAddresses] = useState<UserAddressDTO[]>([]);
  const [selectedSavedAddrId, setSelectedSavedAddrId] = useState<string>('');
  const [showNewAddressForm, setShowNewAddressForm] = useState<boolean>(false);
  const pendingDistrictNameRef = useRef<string>('');
  const pendingWardNameRef = useRef<string>('');
  const [carriers, setCarriers] = useState<ShippingCarrierDTO[]>([]);
  const [selectedCarrierId, setSelectedCarrierId] = useState<string>('');
  const [promotions, setPromotions] = useState<PromotionDTO[]>([]);
  const [activeVoucherCode, setActiveVoucherCode] = useState<string>(voucherCode || '');

  const itemsSignature = useMemo(
    () => items.map((i) => `${i.product.id}:${i.quantity}`).sort().join('|'),
    [items]
  );

  const selectedProvinceName = useMemo(
    () => provinces.find((p) => String(p.code) === selectedProvinceCode)?.name || '',
    [provinces, selectedProvinceCode]
  );
  const selectedDistrictName = useMemo(
    () => districts.find((d) => String(d.code) === selectedDistrictCode)?.name || '',
    [districts, selectedDistrictCode]
  );
  const selectedWardName = useMemo(
    () => wards.find((w) => String(w.code) === selectedWardCode)?.name || '',
    [wards, selectedWardCode]
  );

  const formatDistanceKm = (km?: number | null) => {
    if (km === null || km === undefined) return '';
    if (km < 1) return '< 1 km';
    if (km >= 100) return `~${Math.round(km).toLocaleString('vi-VN')} km`;
    return `~${km.toFixed(1)} km`;
  };

  const refreshAvailability = useCallback(
    async (forceRecommended = false) => {
      if (items.length === 0) {
        setAvailability(null);
        return null;
      }
      setCheckingAvailability(true);
      const res = await checkStoreAvailability(
        items.map((i) => ({ product_id: i.product.id, quantity: i.quantity })),
        selectedProvinceName
          ? { province_name: selectedProvinceName, district_name: selectedDistrictName || undefined }
          : undefined,
        preorderCode
      );
      setCheckingAvailability(false);
      setAvailability(res);
      if (res && res.stores.length > 0 && !preorderCode) {
        const currentOk = res.stores.find((s) => s.id === selectedStoreId && s.can_fulfill);
        const recId = res.recommended_store_id;
        if (forceRecommended && recId) {
          onSelectStore(recId);
        } else if (!currentOk) {
          const fallback = (recId && res.stores.find((s) => s.id === recId)) || res.stores.find((s) => s.can_fulfill);
          if (fallback) {
            onSelectStore(fallback.id);
          }
        }
      }
      return res;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [itemsSignature, selectedStoreId, selectedProvinceName, selectedDistrictName, preorderCode]
  );

  // Reset receipt & errors on open/close and auto-fill from the signed-in account (no hardcoded dummy info).
  useEffect(() => {
    if (!isOpen) {
      setConfirmedOrder(null);
      setErrorMsg('');
      setAvailability(null);
      setCheckingAvailability(false);
      setIsStoreDropdownOpen(false);
      setUserManualStoreOverride(false);
      setCopiedCode(false);
      setLoading(false);
      return;
    }

    setConfirmedOrder(null);
    setErrorMsg('');
    setFieldErrors({});
    setIsStoreDropdownOpen(false);
    setUserManualStoreOverride(false);
    setShowNewAddressForm(false);
    setSelectedSavedAddrId('');

    if (provinces.length === 0) {
      fetchProvinces().then((list) => setProvinces(list));
    }
    setActiveVoucherCode(voucherCode || '');
    fetchActiveCarriers().then((list) => {
      setCarriers(list);
      if (list.length > 0 && !selectedCarrierId) setSelectedCarrierId(list[0].id);
    });
    fetchActivePromotions().then((list) => setPromotions(list));

    if (authUser) {
      setFormData((prev) => ({
        ...prev,
        name: authUser.full_name || prev.name,
        email: authUser.email || prev.email,
      }));
      let addressApplied = false;
      fetchUserAddresses().then((addrs) => {
        setSavedAddresses(addrs);
        if (addrs.length > 0) {
          addressApplied = true;
        }
      });
      fetchProfile()
        .then((profile) => {
          setFormData((prev) => ({
            ...prev,
            // Never overwrite recipient name/phone if a saved address was already applied
            name: addressApplied && prev.name ? prev.name : (profile.full_name || prev.name),
            email: profile.email || prev.email,
            phone: addressApplied && prev.phone ? prev.phone : (profile.phone ? sanitizePhoneInput(profile.phone) : prev.phone),
          }));
        })
        .catch(() => {});
    }
  }, [isOpen, authUser]);

  const findLocationByName = (list: LocationOption[], targetName?: string | null): LocationOption | undefined => {
    if (!targetName) return undefined;
    const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
    const target = norm(targetName);
    if (!target) return undefined;
    return (
      list.find((item) => norm(item.name) === target) ||
      list.find((item) => norm(item.name).includes(target) || target.includes(norm(item.name)))
    );
  };

  const applySavedAddress = (addr: UserAddressDTO) => {
    setSelectedSavedAddrId(addr.id);
    setShowNewAddressForm(false);
    setFieldErrors({});
    setUserManualStoreOverride(false);

    // Fallback parsing from full_address ("Số nhà, Phường/Xã, Quận/Huyện, Tỉnh/TP") if structured fields are missing
    const parts = (addr.full_address || '').split(',').map((p) => p.trim()).filter(Boolean);
    const provinceName = addr.province_name || (parts.length >= 3 ? parts[parts.length - 1] : '');
    const districtName = addr.district_name || (parts.length >= 3 ? parts[parts.length - 2] : '');
    const wardName = addr.ward_name || (parts.length >= 4 ? parts[parts.length - 3] : '');
    const streetDetail =
      addr.street_detail ||
      (parts.length >= 4 ? parts.slice(0, parts.length - 3).join(', ') : parts[0] || '');

    setFormData((prev) => ({
      ...prev,
      name: addr.recipient_name,
      phone: sanitizePhoneInput(addr.phone),
      streetDetail,
    }));

    const matchedProvince = findLocationByName(provinces, provinceName);
    if (!matchedProvince) return;

    const nextProvCode = String(matchedProvince.code);
    if (nextProvCode === selectedProvinceCode) {
      const matchedDistrict = findLocationByName(districts, districtName);
      if (matchedDistrict) {
        const nextDistCode = String(matchedDistrict.code);
        if (nextDistCode === selectedDistrictCode) {
          const matchedWard = findLocationByName(wards, wardName);
          if (matchedWard) setSelectedWardCode(String(matchedWard.code));
        } else {
          pendingWardNameRef.current = wardName;
          setSelectedDistrictCode(nextDistCode);
        }
      }
    } else {
      pendingDistrictNameRef.current = districtName;
      pendingWardNameRef.current = wardName;
      setSelectedProvinceCode(nextProvCode);
    }
  };

  // Auto-select default saved address once addresses & provinces are loaded
  useEffect(() => {
    if (!isOpen || showNewAddressForm || selectedSavedAddrId || savedAddresses.length === 0 || provinces.length === 0) {
      return;
    }
    const defaultAddr = savedAddresses.find((a) => a.is_default) || savedAddresses[0];
    if (defaultAddr) {
      applySavedAddress(defaultAddr);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, savedAddresses, provinces, showNewAddressForm, selectedSavedAddrId]);

  // Load official districts when Province changes
  useEffect(() => {
    if (!selectedProvinceCode) {
      setDistricts([]);
      setSelectedDistrictCode('');
      setWards([]);
      setSelectedWardCode('');
      return;
    }
    let active = true;
    setLoadingDistricts(true);
    setDistricts([]);
    setSelectedDistrictCode('');
    setWards([]);
    setSelectedWardCode('');
    fetchDistricts(Number(selectedProvinceCode)).then((list) => {
      if (!active) return;
      setDistricts(list);
      setLoadingDistricts(false);
      if (pendingDistrictNameRef.current) {
        const matched = findLocationByName(list, pendingDistrictNameRef.current);
        pendingDistrictNameRef.current = '';
        if (matched) {
          setSelectedDistrictCode(String(matched.code));
        }
      }
    });
    return () => {
      active = false;
    };
  }, [selectedProvinceCode]);

  // Load official wards when District changes
  useEffect(() => {
    if (!selectedDistrictCode) {
      setWards([]);
      setSelectedWardCode('');
      return;
    }
    let active = true;
    setLoadingWards(true);
    setWards([]);
    setSelectedWardCode('');
    fetchWards(Number(selectedDistrictCode)).then((list) => {
      if (!active) return;
      setWards(list);
      setLoadingWards(false);
      if (pendingWardNameRef.current) {
        const matched = findLocationByName(list, pendingWardNameRef.current);
        pendingWardNameRef.current = '';
        if (matched) {
          setSelectedWardCode(String(matched.code));
        }
      }
    });
    return () => {
      active = false;
    };
  }, [selectedDistrictCode]);

  // Check per-branch real-time inventory availability & nearest store routing whenever modal opens, cart changes, or customer picks Province/District
  useEffect(() => {
    if (!isOpen || confirmedOrder) return;
    let active = true;
    setCheckingAvailability(true);
    checkStoreAvailability(
      items.map((i) => ({ product_id: i.product.id, quantity: i.quantity })),
      selectedProvinceName
        ? { province_name: selectedProvinceName, district_name: selectedDistrictName || undefined }
        : undefined,
      preorderCode
    ).then((res) => {
      if (!active) return;
      setCheckingAvailability(false);
      setAvailability(res);
      if (res && res.stores.length > 0 && !preorderCode) {
        const currentOk = res.stores.find((s) => s.id === selectedStoreId && s.can_fulfill);
        const recId = res.recommended_store_id;
        // Auto-select nearest eligible store when location is matched (unless user manually picked another eligible branch)
        if (res.location_matched && recId && !userManualStoreOverride) {
          if (selectedStoreId !== recId) {
            onSelectStore(recId);
          }
        } else if (!currentOk) {
          const fallback = (recId && res.stores.find((s) => s.id === recId)) || res.stores.find((s) => s.can_fulfill);
          if (fallback) {
            onSelectStore(fallback.id);
          }
        }
      }
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, itemsSignature, selectedProvinceName, selectedDistrictName, preorderCode]);

  // Close branch dropdown on outside click or Escape key
  useEffect(() => {
    if (!isStoreDropdownOpen) return;
    const handleOutsideClick = (ev: MouseEvent) => {
      if (storeDropdownRef.current && !storeDropdownRef.current.contains(ev.target as Node)) {
        setIsStoreDropdownOpen(false);
      }
    };
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setIsStoreDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isStoreDropdownOpen]);

  if (!isOpen) return null;

  const storeOptions = availability
    ? availability.stores
    : stores.map((st) => ({
        id: st.id,
        code: st.code,
        name: st.name,
        address: st.address,
        phone: st.phone,
        can_fulfill: true,
        status_label: checkingAvailability ? 'Đang kiểm tra...' : 'Còn đủ hàng',
        distance_km: null as number | null,
        is_recommended: false,
        shortages: [],
      }));

  const anyStoreAvailable = availability ? availability.any_store_available : storeOptions.length > 0;
  const globallyUnavailable = availability?.globally_unavailable_products || [];
  const recommendedStoreObj = availability?.recommended_store_id
    ? storeOptions.find((s) => s.id === availability.recommended_store_id)
    : undefined;
  const selectedStoreObj = storeOptions.find((s) => s.id === selectedStoreId);
  const selectedStoreCanFulfill = Boolean(selectedStoreObj && selectedStoreObj.can_fulfill);
  const canCheckout =
    !loading && !checkingAvailability && items.length > 0 && anyStoreAvailable && selectedStoreCanFulfill;

  const subtotal = items.reduce((s, i) => s + i.product.price * i.quantity, 0);
  const selectedCarrier = carriers.find((c) => c.id === selectedCarrierId) || carriers[0];
  const shippingFee = selectedCarrier
    ? formData.shippingPriority === 'EXPRESS'
      ? selectedCarrier.express_fee
      : selectedCarrier.base_fee
    : 0;

  const matchedPromo = promotions.find(
    (p) =>
      p.is_active !== false &&
      p.code.toUpperCase() === (activeVoucherCode || '').trim().toUpperCase() &&
      (!p.store_id || !selectedStoreId || p.store_id === selectedStoreId)
  );
  let discount = 0;
  let appliedVoucherCode = '';
  if (matchedPromo && subtotal >= (matchedPromo.min_order_amount || 0)) {
    appliedVoucherCode = matchedPromo.code;
    if (matchedPromo.discount_type === 'SHIPPING_PERCENT') {
      discount = Math.min(Math.round(shippingFee * (matchedPromo.discount_value / 100)), matchedPromo.max_discount || shippingFee, shippingFee);
    } else if (matchedPromo.discount_type === 'FIXED_AMOUNT') {
      discount = Math.min(Math.round(matchedPromo.discount_value), matchedPromo.max_discount || subtotal, subtotal);
    } else {
      discount = Math.min(Math.round(subtotal * (matchedPromo.discount_value / 100)), matchedPromo.max_discount || subtotal);
    }
  }
  const finalTotal = Math.max(0, subtotal + shippingFee - discount);

  const selectedSavedAddr = savedAddresses.find((a) => a.id === selectedSavedAddrId);
  const fullShippingAddress = selectedSavedAddr
    ? selectedSavedAddr.full_address
    : [
        formData.streetDetail.trim(),
        selectedWardName,
        selectedDistrictName,
        selectedProvinceName,
      ]
        .filter(Boolean)
        .join(', ');

  const phoneCheck = validateVietnamesePhone(formData.phone);
  const streetCheck = validateStreetAddress(formData.streetDetail);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCheckout) return;

    const nextFieldErrors: { phone?: string; address?: string } = {};
    if (!phoneCheck.valid) {
      nextFieldErrors.phone = phoneCheck.error;
    }
    if (!selectedSavedAddr) {
      if (!selectedProvinceCode || !selectedDistrictCode || !selectedWardCode) {
        nextFieldErrors.address = 'Vui lòng chọn đầy đủ Tỉnh/Thành phố, Quận/Huyện và Phường/Xã có thật.';
      } else if (!streetCheck.valid) {
        nextFieldErrors.address = streetCheck.error;
      }
    }

    if (nextFieldErrors.phone || nextFieldErrors.address) {
      setFieldErrors(nextFieldErrors);
      setErrorMsg(nextFieldErrors.phone || nextFieldErrors.address || 'Vui lòng kiểm tra lại thông tin nhận hàng.');
      return;
    }

    setFieldErrors({});
    setErrorMsg('');
    setLoading(true);

    const payload: any = {
      customer_name: formData.name.trim(),
      customer_email: formData.email.trim(),
      customer_phone: formData.phone.trim(),
      shipping_address: fullShippingAddress,
      payment_method: formData.paymentMethod,
      shipping_priority: formData.shippingPriority,
      voucher_code: appliedVoucherCode || undefined,
      carrier_id: selectedCarrier?.id || undefined,
      notes: formData.notes.trim() || undefined,
      items: items.map((i) => ({ product_id: i.product.id, quantity: i.quantity })),
      store_id: selectedStoreId || undefined,
      preorder_code: preorderCode || undefined,
    };

    const res = await submitCheckout(payload);
    setLoading(false);

    if (res.success && res.data) {
      setConfirmedOrder(res.data);
      onOrderSuccess(res.data);
    } else {
      // If stock changed concurrently between modal open and submit, refresh availability immediately
      if (res.error && (res.error.includes('không đủ hàng') || res.suggested_stores)) {
        const refreshed = await refreshAvailability();
        if (refreshed && refreshed.any_store_available) {
          setErrorMsg('Tồn kho chi nhánh vừa cập nhật theo thời gian thực. Hệ thống đã chuyển sang chi nhánh còn đủ hàng bên dưới, vui lòng kiểm tra và xác nhận lại.');
        } else {
          setErrorMsg('');
        }
      } else {
        setErrorMsg(res.error || 'Có lỗi xảy ra khi tạo đơn hàng.');
      }
    }
  };

  const handleCopyOrderCode = () => {
    if (confirmedOrder) {
      navigator.clipboard.writeText(confirmedOrder.order_code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/40 backdrop-blur-sm overflow-y-auto">
      <div className="relative w-full max-w-2xl bg-white border border-brand-slate/15 rounded-2xl shadow-2xl overflow-hidden my-auto max-h-[94vh] flex flex-col">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-brand-slate/15 flex items-center justify-between bg-brand-light">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-brand-dark uppercase tracking-wide">
              {confirmedOrder ? 'Đặt Hàng Thành Công' : 'Thanh Toán & Xác Nhận Đơn Hàng'}
            </h2>
            <p className="text-xs text-brand-slate">
              {confirmedOrder
                ? 'Đơn hàng đã được lưu vào tài khoản của bạn'
                : 'Tồn kho được giữ an toàn theo chi nhánh khi xác nhận'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-gray-200 text-brand-slate hover:text-black transition"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 sm:p-7 overflow-y-auto flex-1">
          {confirmedOrder ? (
            <div className="space-y-6 text-center py-2">
              <div className="w-12 h-12 mx-auto rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 font-bold text-lg">
                ✓
              </div>

              <div>
                <h3 className="text-lg font-bold text-brand-dark">Đơn Hàng Đã Được Tiếp Nhận!</h3>
                <p className="text-xs text-brand-slate mt-1 max-w-md mx-auto">
                  Thông tin xác nhận đã gửi tới <strong>{confirmedOrder.customer_email}</strong>. Bạn có thể xem lại hoặc hủy đơn (khi còn chờ xác nhận) trong mục <strong>Hồ sơ &amp; Đơn hàng</strong>.
                </p>
              </div>

              {/* Order Code Box */}
              <div className="p-4 rounded-xl bg-brand-light border border-brand-slate/15 max-w-md mx-auto space-y-2">
                <span className="text-xs text-brand-slate uppercase font-semibold">Mã Đơn Hàng Của Quý Khách</span>
                <div className="flex items-center justify-center gap-2">
                  <span className="text-base sm:text-lg font-mono font-bold text-brand-dark">
                    {confirmedOrder.order_code}
                  </span>
                  <button
                    onClick={handleCopyOrderCode}
                    className="px-2 py-1 bg-white border border-brand-slate/25 hover:border-brand-dark text-xs font-semibold text-gray-800 rounded transition"
                  >
                    {copiedCode ? 'Đã sao chép' : 'Sao chép'}
                  </button>
                </div>
                <div className="flex flex-wrap justify-center gap-2 pt-1 text-xs text-brand-slate">
                  {confirmedOrder.store_name && (
                    <span className="px-2 py-0.5 rounded bg-white border border-brand-slate/15">
                      Chi nhánh: <strong>{confirmedOrder.store_name}</strong>
                    </span>
                  )}
                  <span
                    className={`px-2 py-0.5 rounded font-semibold ${
                      confirmedOrder.shipping_priority === 'EXPRESS'
                        ? 'bg-amber-100 text-amber-900 border border-amber-200'
                        : 'bg-white border border-brand-slate/15 text-brand-navy'
                    }`}
                  >
                    {confirmedOrder.shipping_priority === 'EXPRESS' ? 'Giao Hỏa Tốc' : 'Giao Tiêu Chuẩn'}
                  </span>
                </div>
              </div>

              {/* Banking QR payment section if chosen */}
              {confirmedOrder.payment_method === 'BANKING_QR' && (
                <div className="p-5 rounded-xl border border-brand-slate/15 bg-white max-w-md mx-auto space-y-3 text-left">
                  <div className="text-xs font-bold text-brand-dark border-b border-gray-100 pb-2">
                    Thanh Toán Chuyển Khoản Nhanh VietQR 24/7
                  </div>
                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    <img
                      src={`https://api.vietqr.io/image/970422-0988776655-compact2.jpg?amount=${confirmedOrder.final_amount}&addInfo=${confirmedOrder.order_code}&accountName=PROTECHSTORE`}
                      alt="VietQR Chuyển Khoản"
                      className="w-36 h-36 border border-brand-slate/15 rounded-lg p-1 bg-white object-contain"
                    />
                    <div className="text-xs space-y-1 text-brand-slate flex-1">
                      <div>Ngân hàng: <strong className="text-brand-dark">MB Bank</strong></div>
                      <div>Số tài khoản: <strong className="text-brand-dark font-mono">0988776655</strong></div>
                      <div>Chủ tài khoản: <strong className="text-brand-dark">PROTECHSTORE</strong></div>
                      <div>Số tiền: <strong className="text-brand-dark font-bold">{formatCurrency(confirmedOrder.final_amount)}</strong></div>
                      <div>Nội dung: <strong className="text-brand-dark font-mono">{confirmedOrder.order_code}</strong></div>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap justify-center gap-3">
                <a
                  href="/profile"
                  className="px-5 py-2.5 bg-brand-dark hover:bg-brand-navy text-white text-xs font-semibold rounded-lg transition"
                >
                  Xem Đơn Hàng Của Tôi →
                </a>
                <button
                  onClick={onClose}
                  className="px-5 py-2.5 border border-brand-slate/25 hover:border-brand-accent text-gray-800 text-xs font-semibold rounded-lg transition"
                >
                  Tiếp Tục Mua Sắm
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {preorderCode && (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-950 text-xs flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">
                      Thanh toán Đơn Đặt Trước <span className="font-mono">{preorderCode}</span>
                    </p>
                    <p className="text-[11px] text-emerald-800 mt-0.5">
                      Hàng đặt trước đã về kho chi nhánh và sẵn sàng xuất giao cho bạn. Hoàn tất xác nhận bên dưới để tạo đơn hàng chính thức.
                    </p>
                    <p className="text-[11px] text-amber-900 font-semibold mt-1">
                      ⏱ Thời hạn thanh toán đặt trước: 7 ngày{preorderDeadline ? ` (Hạn chót: ${preorderDeadline})` : ''}. Quá 7 ngày không thanh toán, quản lý chi nhánh có quyền hủy suất đặt trước và mở bán lại.
                    </p>
                  </div>
                </div>
              )}

              {errorMsg && (
                <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium">
                  {errorMsg}
                </div>
              )}

              {/* Out-of-stock across ALL branches notice */}
              {!checkingAvailability && availability && !anyStoreAvailable && (
                <div
                  role="alert"
                  className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 space-y-2.5"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div className="space-y-1 flex-1">
                      <p className="text-xs font-bold">
                        Không thể tiến hành thanh toán — hiện không có chi nhánh nào khả dụng cho đơn của bạn
                      </p>
                      {globallyUnavailable.length > 0 ? (
                        <ul className="list-disc pl-4 space-y-1 text-xs text-amber-900">
                          {globallyUnavailable.map((prod) => (
                            <li key={prod.product_id}>
                              <span className="font-semibold">{prod.product_title}</span>: {prod.reason}.
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-amber-900">
                          Các sản phẩm trong giỏ hàng hiện nằm rải rác ở các chi nhánh khác nhau nên chưa có 1 chi nhánh nào đủ toàn bộ giỏ hàng. Vui lòng tách đơn hoặc điều chỉnh lại số lượng.
                        </p>
                      )}
                    </div>
                  </div>
                  {onEditCart && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={onEditCart}
                        className="px-3.5 py-1.5 bg-brand-dark hover:bg-brand-navy text-white text-xs font-semibold rounded-lg transition"
                      >
                        ← Quay lại điều chỉnh giỏ hàng
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Saved Address Quick Picker (top of form for one-click autofill) */}
              {savedAddresses.length > 0 && (
                <div className="space-y-2 pb-4 border-b border-gray-100">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-brand-dark uppercase tracking-wider">
                      Chọn nhanh từ Sổ Địa Chỉ ({savedAddresses.length})
                    </h3>
                    {!showNewAddressForm ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSavedAddrId('');
                          setShowNewAddressForm(true);
                          pendingDistrictNameRef.current = '';
                          pendingWardNameRef.current = '';
                          setSelectedProvinceCode('');
                          setFormData((prev) => ({ ...prev, streetDetail: '' }));
                        }}
                        className="text-xs text-[#6A1E55] underline font-semibold hover:text-[#6A1E55]"
                      >
                        + Nhập địa chỉ mới
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          const defaultAddr = savedAddresses.find((a) => a.is_default) || savedAddresses[0];
                          if (defaultAddr) applySavedAddress(defaultAddr);
                        }}
                        className="text-xs text-brand-slate underline font-semibold hover:text-brand-dark"
                      >
                        Dùng địa chỉ đã lưu
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    {savedAddresses.map((addr) => {
                      const active = selectedSavedAddrId === addr.id;
                      return (
                        <button
                          key={addr.id}
                          type="button"
                          onClick={() => applySavedAddress(addr)}
                          className={`text-left p-3 rounded-lg border text-xs transition ${
                            active
                              ? 'border-brand-accent bg-[#F6EEF3]'
                              : 'border-brand-slate/15 bg-white hover:border-brand-slate/40'
                          }`}
                        >
                          <div className="font-bold text-brand-dark">
                            {addr.recipient_name} · {addr.phone}{' '}
                            {addr.is_default && (
                              <span className="ml-1 text-xs px-1.5 py-0.5 rounded bg-brand-dark text-white">
                                Mặc định
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-brand-slate mt-0.5">{addr.full_address}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Customer Info & Delivery Address (placed BEFORE branch selector so nearest branch auto-recommends as customer picks Province/District) */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold text-brand-dark uppercase tracking-wider">
                  Thông Tin Người Nhận &amp; Địa Chỉ Giao Hàng
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-brand-navy block mb-1">
                      Họ và Tên *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      placeholder="Nhập họ và tên người nhận"
                      className="w-full px-3 py-2 bg-brand-light border border-brand-slate/25 rounded-lg text-xs text-brand-dark focus:bg-white focus:border-brand-dark focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-brand-navy block mb-1">
                      Số Điện Thoại Nhận Hàng * <span className="font-normal text-gray-400">(đúng 10 số)</span>
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      required
                      maxLength={15}
                      value={formData.phone}
                      onChange={(e) => {
                        const clean = sanitizePhoneInput(e.target.value);
                        setFormData({ ...formData, phone: clean });
                        if (fieldErrors.phone) setFieldErrors((prev) => ({ ...prev, phone: undefined }));
                      }}
                      placeholder="VD: 0912345678"
                      className={`w-full px-3 py-2 bg-brand-light border rounded-lg text-xs text-brand-dark font-mono focus:bg-white focus:outline-none ${
                        fieldErrors.phone || (formData.phone.length > 0 && !phoneCheck.valid)
                          ? 'border-rose-400 focus:border-rose-600'
                          : formData.phone.length === 10 && phoneCheck.valid
                          ? 'border-emerald-400 focus:border-emerald-600'
                          : 'border-brand-slate/25 focus:border-brand-dark'
                      }`}
                    />
                    {(fieldErrors.phone || (formData.phone.length > 0 && !phoneCheck.valid)) && (
                      <p className="text-xs text-rose-600 mt-1">
                        {fieldErrors.phone || phoneCheck.error}
                      </p>
                    )}
                    {formData.phone.length === 10 && phoneCheck.valid && (
                      <p className="text-xs text-emerald-700 mt-1">✓ Số điện thoại hợp lệ</p>
                    )}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-brand-navy block mb-1">
                    Email Nhận Xác Nhận &amp; Mã Đơn Hàng *
                  </label>
                  <input
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="you@example.com"
                    className="w-full px-3 py-2 bg-brand-light border border-brand-slate/25 rounded-lg text-xs text-brand-dark focus:bg-white focus:border-brand-dark focus:outline-none"
                  />
                </div>

                {/* Structured Real Vietnam Address — only shown when user has no saved addresses or clicks "Nhập địa chỉ mới" */}
                {(savedAddresses.length === 0 || showNewAddressForm) && (
                <div className="space-y-2.5">
                  <label className="text-xs font-semibold text-brand-navy block">
                    Địa Chỉ Giao Hàng Có Thật *{' '}
                    <span className="font-normal text-brand-slate">(hệ thống tự gợi ý cửa hàng gần nhất theo khu vực)</span>
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <select
                      required
                      aria-label="Tỉnh / Thành phố"
                      value={selectedProvinceCode}
                      onChange={(e) => {
                        setSelectedProvinceCode(e.target.value);
                        setUserManualStoreOverride(false);
                        if (fieldErrors.address) setFieldErrors((prev) => ({ ...prev, address: undefined }));
                      }}
                      className="w-full px-2.5 py-2 bg-brand-light border border-brand-slate/25 rounded-lg text-xs text-brand-dark focus:bg-white focus:border-brand-dark focus:outline-none"
                    >
                      <option value="">— Tỉnh / Thành phố —</option>
                      {provinces.map((p) => (
                        <option key={p.code} value={p.code}>
                          {p.name}
                        </option>
                      ))}
                    </select>

                    <select
                      required
                      aria-label="Quận / Huyện"
                      disabled={!selectedProvinceCode || loadingDistricts}
                      value={selectedDistrictCode}
                      onChange={(e) => {
                        setSelectedDistrictCode(e.target.value);
                        setUserManualStoreOverride(false);
                        if (fieldErrors.address) setFieldErrors((prev) => ({ ...prev, address: undefined }));
                      }}
                      className="w-full px-2.5 py-2 bg-brand-light border border-brand-slate/25 rounded-lg text-xs text-brand-dark focus:bg-white focus:border-brand-dark focus:outline-none disabled:opacity-50"
                    >
                      <option value="">
                        {loadingDistricts ? 'Đang tải Quận/Huyện...' : '— Quận / Huyện —'}
                      </option>
                      {districts.map((d) => (
                        <option key={d.code} value={d.code}>
                          {d.name}
                        </option>
                      ))}
                    </select>

                    <select
                      required
                      aria-label="Phường / Xã"
                      disabled={!selectedDistrictCode || loadingWards}
                      value={selectedWardCode}
                      onChange={(e) => {
                        setSelectedWardCode(e.target.value);
                        if (fieldErrors.address) setFieldErrors((prev) => ({ ...prev, address: undefined }));
                      }}
                      className="w-full px-2.5 py-2 bg-brand-light border border-brand-slate/25 rounded-lg text-xs text-brand-dark focus:bg-white focus:border-brand-dark focus:outline-none disabled:opacity-50"
                    >
                      <option value="">
                        {loadingWards ? 'Đang tải Phường/Xã...' : '— Phường / Xã —'}
                      </option>
                      {wards.map((w) => (
                        <option key={w.code} value={w.code}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <input
                      type="text"
                      required
                      minLength={5}
                      value={formData.streetDetail}
                      onChange={(e) => {
                        setFormData({ ...formData, streetDetail: e.target.value });
                        if (fieldErrors.address) setFieldErrors((prev) => ({ ...prev, address: undefined }));
                      }}
                      placeholder="Số nhà, tên đường / tòa nhà (VD: Số 1 Võ Văn Ngân hoặc 123/4 Nguyễn Trãi)"
                      className={`w-full px-3 py-2 bg-brand-light border rounded-lg text-xs text-brand-dark focus:bg-white focus:outline-none ${
                        fieldErrors.address || (formData.streetDetail.trim().length > 0 && !streetCheck.valid)
                          ? 'border-rose-400 focus:border-rose-600'
                          : formData.streetDetail.trim().length > 0 && streetCheck.valid
                          ? 'border-emerald-400 focus:border-emerald-600'
                          : 'border-brand-slate/25 focus:border-brand-dark'
                      }`}
                    />
                    {(fieldErrors.address || (formData.streetDetail.trim().length > 0 && !streetCheck.valid)) && (
                      <p className="text-xs text-rose-600 mt-1">
                        {fieldErrors.address || streetCheck.error}
                      </p>
                    )}
                    {selectedProvinceName && selectedDistrictName && selectedWardName && streetCheck.valid && (
                      <p className="text-xs text-emerald-700 mt-1">
                        ✓ Địa chỉ giao hàng: <strong>{fullShippingAddress}</strong>
                      </p>
                    )}
                  </div>
                </div>
                )}

                <div>
                  <label className="text-xs font-semibold text-brand-navy block mb-1">
                    Ghi Chú Giao Hàng (tùy chọn)
                  </label>
                  <input
                    type="text"
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    placeholder="VD: Giao giờ hành chính, gọi trước 15 phút"
                    className="w-full px-3 py-2 bg-brand-light border border-brand-slate/25 rounded-lg text-xs text-brand-dark focus:bg-white focus:border-brand-dark focus:outline-none"
                  />
                </div>
              </div>

              {/* Branch Selector — strictly locked when paying via a Pre-Order Payment Link; otherwise interactive dropdown */}
              {storeOptions.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-gray-100" ref={storeDropdownRef}>
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-brand-dark uppercase tracking-wider flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-brand-navy" />
                      Chi Nhánh Xuất Kho &amp; Giao Hàng *
                    </label>
                    {preorderCode ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                        <Lock className="w-3 h-3" />
                        Cố định theo Đơn Đặt Trước
                      </span>
                    ) : (
                      <span className="text-xs text-brand-slate">
                        {checkingAvailability
                          ? 'Đang tìm kho gần nhất & kiểm tra tồn...'
                          : `${storeOptions.filter((s) => s.can_fulfill).length}/${storeOptions.length} chi nhánh đủ hàng`}
                      </span>
                    )}
                  </div>

                  {preorderCode ? (
                    (() => {
                      const lockedStore =
                        selectedStoreObj || stores.find((s) => s.id === selectedStoreId);
                      return (
                        <div className="space-y-1.5">
                          <div
                            aria-label="Chi nhánh cố định theo đơn đặt trước"
                            className="w-full px-3.5 py-2.5 rounded-lg border border-emerald-300 bg-emerald-50/60 text-brand-dark flex items-center justify-between gap-3 cursor-not-allowed select-none"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold truncate">
                                {lockedStore ? lockedStore.name : 'Chi nhánh nhận đặt trước'}{' '}
                                {lockedStore?.code && (
                                  <span className="font-mono font-normal text-xs text-brand-slate">
                                    ({lockedStore.code})
                                  </span>
                                )}
                              </div>
                              {lockedStore?.address && (
                                <div className="text-[11px] text-brand-slate truncate mt-0.5">
                                  {lockedStore.address}
                                </div>
                              )}
                            </div>
                            <span className="shrink-0 inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-md bg-white border border-emerald-300 text-emerald-800">
                              <Lock className="w-3 h-3" />
                              Đã khóa chi nhánh
                            </span>
                          </div>
                          <p className="text-[11px] text-emerald-800">
                            Hàng đặt trước mã <strong className="font-mono">{preorderCode}</strong> được giữ suất riêng tại chi nhánh trên và không thể đổi sang cơ sở khác.
                          </p>
                        </div>
                      );
                    })()
                  ) : (
                    <>
                      <div className="relative">
                        <button
                          type="button"
                          aria-haspopup="listbox"
                          aria-expanded={isStoreDropdownOpen}
                          aria-label="Chọn chi nhánh xuất kho"
                          onClick={() => setIsStoreDropdownOpen((prev) => !prev)}
                          className={`w-full px-3.5 py-2.5 rounded-lg border text-left transition flex items-center justify-between gap-3 ${
                            !anyStoreAvailable
                              ? 'bg-gray-100 border-brand-slate/25 text-brand-slate'
                              : isStoreDropdownOpen
                              ? 'bg-white border-brand-accent ring-1 ring-brand-accent text-brand-dark'
                              : 'bg-brand-light border-brand-slate/25 hover:border-brand-accent text-brand-dark'
                          }`}
                        >
                          <div className="min-w-0 flex-1 flex items-center gap-2">
                            {selectedStoreCanFulfill && selectedStoreObj ? (
                              <span className="text-xs font-semibold truncate">
                                {selectedStoreObj.name}{' '}
                                <span className="font-mono font-normal text-xs text-brand-slate">
                                  ({selectedStoreObj.code})
                                </span>
                                {selectedStoreObj.distance_km !== null && selectedStoreObj.distance_km !== undefined ? (
                                  <span className="font-semibold text-xs text-brand-accent ml-1.5">
                                    · {formatDistanceKm(selectedStoreObj.distance_km)}
                                  </span>
                                ) : (
                                  <span className="font-normal text-brand-slate"> — {selectedStoreObj.address}</span>
                                )}
                              </span>
                            ) : (
                              <span className="text-xs font-medium text-brand-slate truncate">
                                {checkingAvailability
                                  ? 'Đang kiểm tra tồn kho các chi nhánh...'
                                  : 'Không có chi nhánh nào đủ hàng (bấm để xem chi tiết tồn kho)'}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {selectedStoreCanFulfill && selectedStoreObj?.is_recommended && (
                              <span className="hidden sm:inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-md bg-[#F6EEF3] border border-brand-accent/40 text-[#6A1E55]">
                                ★ Gần nhất
                              </span>
                            )}
                            {selectedStoreCanFulfill && selectedStoreObj ? (
                              <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" />
                                Còn đủ hàng
                              </span>
                            ) : !checkingAvailability && availability && !anyStoreAvailable ? (
                              <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-gray-200 border border-brand-slate/25 text-brand-slate">
                                Hết hàng
                              </span>
                            ) : null}
                            <ChevronDown
                              className={`w-4 h-4 text-brand-slate transition-transform ${
                                isStoreDropdownOpen ? 'rotate-180' : ''
                              }`}
                            />
                          </div>
                        </button>

                        {isStoreDropdownOpen && (
                          <div
                            role="listbox"
                            aria-label="Danh sách chi nhánh xuất kho"
                            className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-white border border-brand-slate/15 rounded-xl shadow-xl max-h-60 overflow-y-auto divide-y divide-brand-slate/10"
                          >
                            {storeOptions.map((st) => {
                              const isDisabled = !st.can_fulfill;
                              const isSelected = !isDisabled && selectedStoreId === st.id;
                              return (
                                <button
                                  key={st.id}
                                  type="button"
                                  role="option"
                                  aria-selected={isSelected}
                                  aria-disabled={isDisabled}
                                  disabled={isDisabled}
                                  onClick={() => {
                                    if (!isDisabled) {
                                      onSelectStore(st.id);
                                      setUserManualStoreOverride(st.id !== availability?.recommended_store_id);
                                      setErrorMsg('');
                                      setIsStoreDropdownOpen(false);
                                    }
                                  }}
                                  className={`w-full text-left px-3.5 py-2.5 transition flex items-center justify-between gap-3 ${
                                    isDisabled
                                      ? 'bg-brand-light/90 text-gray-400 opacity-50 cursor-not-allowed select-none'
                                      : isSelected
                                      ? 'bg-gray-100/90 text-brand-dark cursor-pointer'
                                      : 'bg-white hover:bg-brand-light text-brand-dark cursor-pointer'
                                  }`}
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <span className="w-4 h-4 flex items-center justify-center shrink-0">
                                      {isSelected && <Check className="w-4 h-4 text-brand-dark" />}
                                    </span>
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span
                                          className={`text-xs font-semibold truncate ${
                                            isDisabled ? 'line-through decoration-gray-400' : ''
                                          }`}
                                        >
                                          {st.name}{' '}
                                          <span className="font-mono font-normal text-xs opacity-80">({st.code})</span>
                                        </span>
                                        {st.is_recommended && !isDisabled && (
                                          <span className="text-xs font-bold px-1.5 py-0.5 rounded bg-[#F6EEF3] border border-brand-accent/40 text-[#6A1E55]">
                                            ★ Đề xuất gần nhất
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-xs opacity-75 truncate">
                                        {st.address}
                                        {st.distance_km !== null && st.distance_km !== undefined
                                          ? ` · Cách vị trí nhận ${formatDistanceKm(st.distance_km)}`
                                          : ''}
                                      </div>
                                    </div>
                                  </div>

                                  <span
                                    className={`shrink-0 text-xs font-bold px-2 py-0.5 rounded-md border ${
                                      isDisabled
                                        ? 'bg-gray-200/80 border-brand-slate/25 text-brand-slate'
                                        : 'bg-emerald-50 border-emerald-200 text-emerald-700 inline-flex items-center gap-1'
                                    }`}
                                  >
                                    {!isDisabled && <CheckCircle2 className="w-3 h-3" />}
                                    {st.status_label}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Geo-routing explanation / fallback notice */}
                      {availability?.location_matched && availability.routing_note && anyStoreAvailable && (
                        <div
                          className={`px-3 py-2 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-2 ${
                            availability.routing_note.includes('→')
                              ? 'bg-amber-50 border-amber-200 text-amber-900'
                              : 'bg-[#F6EEF3] border-brand-accent/40 text-[#6A1E55]'
                          }`}
                        >
                          <span className="flex items-start gap-1.5 flex-1">
                            <Navigation className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>{availability.routing_note}</span>
                          </span>
                          {userManualStoreOverride && recommendedStoreObj && recommendedStoreObj.id !== selectedStoreId && (
                            <button
                              type="button"
                              onClick={() => {
                                onSelectStore(recommendedStoreObj.id);
                                setUserManualStoreOverride(false);
                              }}
                              className="px-2 py-0.5 rounded bg-white border border-brand-accent/40 text-[#6A1E55] font-semibold hover:bg-[#EFE1EA] shrink-0"
                            >
                              Chọn lại kho gần nhất
                            </button>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Shipping Priority */}
              <div className="space-y-2.5 pt-2 border-t border-gray-100">
                <h3 className="text-xs font-bold text-brand-dark uppercase tracking-wider">
                  Mức Độ Ưu Tiên Giao Hàng
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div
                    onClick={() => setFormData({ ...formData, shippingPriority: 'NORMAL' })}
                    className={`p-3 rounded-xl border cursor-pointer transition ${
                      formData.shippingPriority === 'NORMAL'
                        ? 'border-brand-accent bg-brand-light'
                        : 'border-brand-slate/15 hover:border-gray-400 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <strong className="text-xs font-bold text-brand-dark">Giao Tiêu Chuẩn (NORMAL)</strong>
                      <span className="text-xs text-emerald-700 font-semibold">
                        {selectedCarrier ? formatCurrency(selectedCarrier.base_fee) : 'Phí tiêu chuẩn ĐVVC'}
                      </span>
                    </div>
                    <p className="text-xs text-brand-slate mt-1">Xử lý theo thứ tự thông thường (1–3 ngày).</p>
                  </div>
                  <div
                    onClick={() => setFormData({ ...formData, shippingPriority: 'EXPRESS' })}
                    className={`p-3 rounded-xl border cursor-pointer transition ${
                      formData.shippingPriority === 'EXPRESS'
                        ? 'border-amber-600 bg-amber-50/50'
                        : 'border-brand-slate/15 hover:border-gray-400 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <strong className="text-xs font-bold text-brand-dark">Giao Hỏa Tốc (EXPRESS)</strong>
                      <span className="text-xs px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold">
                        Ưu tiên duyệt
                      </span>
                    </div>
                    <p className="text-xs text-brand-slate mt-1">Ưu tiên đóng gói và giao nhanh trong ngày.</p>
                  </div>
                </div>
              </div>

              {/* Shipping Carrier Picker */}
              {carriers.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-gray-100">
                  <h3 className="text-xs font-bold text-brand-dark uppercase tracking-wider">
                    Đơn Vị Vận Chuyển
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {carriers.map((c) => {
                      const fee = formData.shippingPriority === 'EXPRESS' ? c.express_fee : c.base_fee;
                      const active = (selectedCarrier?.id || '') === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setSelectedCarrierId(c.id)}
                          className={`text-left p-2.5 rounded-xl border transition ${
                            active
                              ? 'border-brand-accent bg-brand-light'
                              : 'border-brand-slate/15 bg-white hover:border-gray-400'
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs">
                            <strong className="text-brand-dark">{c.name}</strong>
                            <span className="font-bold text-[#6A1E55]">{formatCurrency(fee)}</span>
                          </div>
                          <div className="text-xs text-brand-slate mt-0.5">Dự kiến: {c.estimated_days}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Promotion / Voucher Picker */}
              {promotions.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-gray-100">
                  <h3 className="text-xs font-bold text-brand-dark uppercase tracking-wider">
                    Chọn Mã Giảm Giá / Khuyến Mãi
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveVoucherCode('')}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${
                        !activeVoucherCode
                          ? 'bg-brand-dark text-white border-brand-dark'
                          : 'bg-white text-brand-slate border-brand-slate/20'
                      }`}
                    >
                      Không dùng mã
                    </button>
                    {promotions
                      .filter((p) => p.is_active !== false && (!p.store_id || !selectedStoreId || p.store_id === selectedStoreId))
                      .map((p) => {
                        const eligible = subtotal >= (p.min_order_amount || 0);
                        const active = activeVoucherCode.toUpperCase() === p.code.toUpperCase();
                        return (
                          <button
                            key={p.id}
                            type="button"
                            disabled={!eligible}
                            onClick={() => setActiveVoucherCode(p.code)}
                            className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition ${
                              active
                                ? 'bg-brand-accent text-white border-teal-700'
                                : eligible
                                ? 'bg-[#F6EEF3] text-[#6A1E55] border-brand-accent/40 hover:border-brand-accent/40'
                                : 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed'
                            }`}
                            title={p.name}
                          >
                            {p.code} · {p.discount_type === 'SHIPPING_PERCENT' ? `Giảm ${p.discount_value}% ship` : p.discount_type === 'FIXED_AMOUNT' ? `-${formatCurrency(p.discount_value)}` : `-${p.discount_value}%`}
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}

              {/* Payment Methods */}
              <div className="space-y-2.5 pt-2 border-t border-gray-100">
                <h3 className="text-xs font-bold text-brand-dark uppercase tracking-wider">
                  Phương Thức Thanh Toán
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div
                    onClick={() => setFormData({ ...formData, paymentMethod: 'BANKING_QR' })}
                    className={`p-3.5 rounded-xl border cursor-pointer transition ${
                      formData.paymentMethod === 'BANKING_QR'
                        ? 'border-brand-accent bg-brand-light'
                        : 'border-brand-slate/15 hover:border-gray-400 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <strong className="text-xs font-bold text-brand-dark">Chuyển Khoản VietQR</strong>
                      <span className="text-xs font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                        Khuyên dùng
                      </span>
                    </div>
                    <p className="text-xs text-brand-slate mt-1">Quét mã QR nhanh qua ứng dụng ngân hàng.</p>
                  </div>

                  <div
                    onClick={() => setFormData({ ...formData, paymentMethod: 'COD' })}
                    className={`p-3.5 rounded-xl border cursor-pointer transition ${
                      formData.paymentMethod === 'COD'
                        ? 'border-brand-accent bg-brand-light'
                        : 'border-brand-slate/15 hover:border-gray-400 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <strong className="text-xs font-bold text-brand-dark">Thanh Toán Khi Nhận (COD)</strong>
                      <span className="text-xs text-brand-slate">Đồng kiểm</span>
                    </div>
                    <p className="text-xs text-brand-slate mt-1">Kiểm tra nguyên seal trước khi thanh toán.</p>
                  </div>
                </div>
              </div>

              {/* Price Summary & Submit */}
              <div className="pt-3 border-t border-brand-slate/15 space-y-2">
                <div className="flex justify-between text-xs text-brand-slate">
                  <span>Tạm tính ({items.reduce((s, i) => s + i.quantity, 0)} sản phẩm):</span>
                  <span className="font-semibold text-brand-dark">{formatCurrency(subtotal)}</span>
                </div>
                {shippingFee > 0 && (
                  <div className="flex justify-between text-xs text-brand-slate">
                    <span>Phí vận chuyển ({selectedCarrier?.name}):</span>
                    <span className="font-semibold text-brand-dark">+{formatCurrency(shippingFee)}</span>
                  </div>
                )}
                {discount > 0 && (
                  <div className="flex justify-between text-xs text-emerald-700 font-semibold">
                    <span>Giảm giá voucher ({appliedVoucherCode}):</span>
                    <span>-{formatCurrency(discount)}</span>
                  </div>
                )}
                <div className="flex items-center justify-between pt-2">
                  <div>
                    <span className="text-xs text-brand-slate block">Tổng thanh toán thực tế:</span>
                    <span className="text-lg font-extrabold text-brand-dark">{formatCurrency(finalTotal)}</span>
                  </div>

                  <button
                    type="submit"
                    disabled={!canCheckout}
                    className="px-6 py-2.5 bg-brand-dark hover:bg-brand-navy text-white text-xs font-semibold rounded-lg shadow-sm transition disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    {loading
                      ? 'Đang khóa tồn kho & tạo đơn...'
                      : checkingAvailability
                      ? 'Đang kiểm tra tồn kho...'
                      : !anyStoreAvailable
                      ? 'Không Thể Thanh Toán (Hết Hàng)'
                      : 'Xác Nhận Đặt Hàng'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
