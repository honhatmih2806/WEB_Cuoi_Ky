'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { ChevronDown, ChevronUp, SlidersHorizontal, X } from 'lucide-react';

import { Product, Category, CartItem, Order, StoreInfo } from '../types';
import {
  AuthUser,
  clearDbCart,
  clearStoredAuth,
  fetchCategories,
  fetchDbCart,
  fetchProductBySlug,
  fetchProducts,
  fetchRecentlyViewed,
  fetchStores,
  fetchWishlist,
  getStoredAuth,
  recordRecentlyViewed,
  removeDbCartItem,
  syncDbCart,
  toggleWishlistProduct,
  upsertDbCartItem,
  verifyStoredAuth,
} from '../services/api';

import { Navbar } from '../components/Navbar';
import { HeroBanner } from '../components/HeroBanner';
import { ProductCard } from '../components/ProductCard';
import { ProductDetailModal } from '../components/ProductDetailModal';
import { CartDrawer } from '../components/CartDrawer';
import { CheckoutModal } from '../components/CheckoutModal';
import { OrderTrackingModal } from '../components/OrderTrackingModal';
import { SynergyAdvisorModal } from '../components/SynergyAdvisorModal';
import { Footer } from '../components/Footer';
import { AuthModal } from '../components/AuthModal';
import { PreOrderModal } from '../components/PreOrderModal';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

export default function StoreHomePage() {
  const PAGE_SIZE = 20;
  const [products, setProducts] = useState<Product[]>([]);
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);
  const [recentlyViewed, setRecentlyViewed] = useState<Product[]>([]);
  const [totalProducts, setTotalProducts] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [isFallbackData, setIsFallbackData] = useState<boolean>(false);

  // Filter & Search states
  const [selectedBrand, setSelectedBrand] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [priceRange, setPriceRange] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<string>('price_desc');

  // Interactive Cart & Modals (per-account isolated cart)
  const [stores, setStores] = useState<StoreInfo[]>([]);
  const [selectedStoreId, setSelectedStoreId] = useState<string>('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [activeCartOwnerId, setActiveCartOwnerId] = useState<string | null>(null);
  const [pendingCartAdd, setPendingCartAdd] = useState<{ product: Product; quantity: number } | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [isCartOpen, setIsCartOpen] = useState<boolean>(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState<boolean>(false);
  const [pendingCheckout, setPendingCheckout] = useState<boolean>(false);
  const [isTrackingOpen, setIsTrackingOpen] = useState<boolean>(false);
  const [isAdvisorOpen, setIsAdvisorOpen] = useState<boolean>(false);
  const [checkoutVoucher, setCheckoutVoucher] = useState<string>('');
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState<boolean>(false);
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>('login');
  const [isHotlineOpen, setIsHotlineOpen] = useState(false);
  const [copiedHotline, setCopiedHotline] = useState(false);
  const [preOrderProduct, setPreOrderProduct] = useState<Product | null>(null);
  const [pendingPreOrderProduct, setPendingPreOrderProduct] = useState<Product | null>(null);
  const [preorderCheckout, setPreorderCheckout] = useState<{
    code: string;
    items: CartItem[];
    storeId: string;
    deadline?: string | null;
  } | null>(null);

  const getCartStorageKey = (userId: string) => `utetech_cart_${userId}`;

  const loadUserCart = (userId: string): CartItem[] => {
    try {
      const raw = window.localStorage.getItem(getCartStorageKey(userId));
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      window.localStorage.removeItem(getCartStorageKey(userId));
      return [];
    }
  };

  const saveUserCart = (userId: string, items: CartItem[]) => {
    try {
      window.localStorage.setItem(getCartStorageKey(userId), JSON.stringify(items));
    } catch {}
  };

  // Toast notification state
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isFilterCollapsed, setIsFilterCollapsed] = useState<boolean>(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('utetech_storefront_filters_collapsed');
      if (saved === '1') setIsFilterCollapsed(true);
    } catch {}
  }, []);

  const toggleFilterCollapsed = () => {
    setIsFilterCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('utetech_storefront_filters_collapsed', next ? '1' : '0');
      } catch {}
      return next;
    });
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Brands list for quick filtering
  const brandsList = [
    { slug: 'all', name: 'Tất cả hãng' },
    { slug: 'apple', name: 'Apple' },
    { slug: 'nvidia', name: 'NVIDIA' },
    { slug: 'sony', name: 'Sony' },
    { slug: 'samsung', name: 'Samsung' },
    { slug: 'dell', name: 'Dell' },
    { slug: 'asus', name: 'ASUS' },
    { slug: 'lenovo', name: 'Lenovo' },
    { slug: 'google', name: 'Google' },
    { slug: 'bang-olufsen', name: 'Bang & Olufsen' },
    { slug: 'nintendo', name: 'Nintendo' },
    { slug: 'logitech-keychron', name: 'Logitech & Keychron' },
  ];

  // Load catalog data from backend API
  const loadData = async (pageToLoad = currentPage) => {
    setLoading(true);
    let min_price: number | undefined;
    let max_price: number | undefined;
    if (priceRange === 'under_20') {
      max_price = 20000000;
    } else if (priceRange === '20_50') {
      min_price = 20000000;
      max_price = 50000000;
    } else if (priceRange === 'above_50') {
      min_price = 50000000;
    }

    const [prodRes, catRes] = await Promise.all([
      fetchProducts({
        brand_slug: selectedBrand !== 'all' ? selectedBrand : undefined,
        category_slug: selectedCategory !== 'all' ? selectedCategory : undefined,
        store_id: selectedStoreId || undefined,
        query: searchQuery || undefined,
        min_price,
        max_price,
        sort_by: sortBy,
        page: pageToLoad,
        page_size: PAGE_SIZE,
      }),
      fetchCategories(),
    ]);

    setProducts(prodRes.data);
    setTotalProducts(prodRes.total);
    setIsFallbackData(Boolean(prodRes.is_fallback));
    setCategories(catRes);
    setLoading(false);
  };

  const handleSelectStore = (storeId: string) => {
    setSelectedStoreId(storeId);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('utetech_store_id', storeId || 'ALL');
    }
  };

  useEffect(() => {
    let active = true;
    // Remove legacy global cart key so carts never leak across accounts
    window.localStorage.removeItem('utetech_cart');

    const stored = getStoredAuth();
    if (stored) {
      verifyStoredAuth().then((verified) => {
        if (!active) return;
        if (verified) {
          setAuthUser(verified);
          const localCart = loadUserCart(verified.user_id);
          setCart(localCart);
          setActiveCartOwnerId(verified.user_id);
          // Sync cart from persistent Database + load Wishlist & Recently Viewed
          fetchDbCart().then((dbItems) => {
            if (!active) return;
            if (dbItems.length > 0) {
              setCart(dbItems.map((i) => ({ product: i.product, quantity: i.quantity })));
            } else if (localCart.length > 0) {
              syncDbCart(localCart.map((i) => ({ product_id: i.product.id, quantity: i.quantity })));
            }
          });
          fetchWishlist().then((w) => {
            if (active) setWishlistIds(w.ids || []);
          });
          fetchRecentlyViewed().then((rv) => {
            if (active) setRecentlyViewed(rv || []);
          });
        } else {
          setAuthUser(null);
          setCart([]);
          setWishlistIds([]);
          setActiveCartOwnerId(null);
        }
        setAuthChecked(true);
      });
    } else {
      setAuthUser(null);
      setCart([]);
      setActiveCartOwnerId(null);
      setAuthChecked(true);
    }

    // Load active store branches and restore saved branch selection
    fetchStores().then((list) => {
      if (!active) return;
      setStores(list);
      const savedStore = window.localStorage.getItem('utetech_store_id') || '';
      if (savedStore === 'ALL') {
        setSelectedStoreId('');
      } else if (savedStore && list.some((s) => s.id === savedStore)) {
        setSelectedStoreId(savedStore);
      } else {
        setSelectedStoreId('');
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Persist cart strictly scoped to the currently signed-in account
  useEffect(() => {
    if (!authUser || activeCartOwnerId !== authUser.user_id) return;
    saveUserCart(authUser.user_id, cart);
  }, [cart, authUser, activeCartOwnerId]);

  const prevFilterSigRef = React.useRef<string>('');
  const fetchSeqRef = React.useRef<number>(0);

  useEffect(() => {
    const filterSig = JSON.stringify([
      selectedBrand,
      selectedCategory,
      selectedStoreId,
      priceRange,
      searchQuery,
      sortBy,
    ]);
    const filtersChanged = prevFilterSigRef.current !== '' && prevFilterSigRef.current !== filterSig;
    prevFilterSigRef.current = filterSig;

    // If filters changed while on page > 1, reset page to 1 and skip the stale-page fetch
    if (filtersChanged && currentPage !== 1) {
      setCurrentPage(1);
      return;
    }

    const trimmed = searchQuery.trim();
    const delay = trimmed ? 350 : 0;
    const seq = ++fetchSeqRef.current;
    const timer = setTimeout(async () => {
      if (seq !== fetchSeqRef.current) return;
      await loadData(currentPage);
      if (trimmed && seq === fetchSeqRef.current) {
        document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, delay);
    return () => clearTimeout(timer);
  }, [selectedBrand, selectedCategory, selectedStoreId, priceRange, searchQuery, sortBy, currentPage]);

  // Deep-link support: refreshing /?product=... reopens the product layer.
  useEffect(() => {
    const slug = new URLSearchParams(window.location.search).get('product');
    if (!slug) return;
    fetchProductBySlug(slug).then((deepLinkedProduct) => {
      if (deepLinkedProduct) setSelectedProduct(deepLinkedProduct);
    });
  }, []);

  // Deep-link support for Pre-Order direct payment link: /?preorder=PRE-XXXX
  useEffect(() => {
    if (typeof window === 'undefined' || !authChecked) return;
    const preCode = new URLSearchParams(window.location.search).get('preorder');
    if (!preCode) return;
    if (!authUser?.access_token) {
      setAuthInitialMode('login');
      setIsLoginOpen(true);
      showToast(`Vui lòng đăng nhập tài khoản đặt trước để thanh toán đơn ${preCode}`);
      return;
    }
    setIsLoginOpen(false);
    let active = true;
    fetch(`${API_BASE_URL}/preorders/by-code/${encodeURIComponent(preCode)}`, {
      headers: { Authorization: `Bearer ${authUser.access_token}` },
      cache: 'no-store',
    })
      .then((res) => res.json().then((json) => ({ ok: res.ok, json })))
      .then(({ ok, json }) => {
        if (!active) return;
        if (!ok || !json?.success || !json?.data) {
          showToast(json?.error?.message || `Không tìm thấy đơn đặt trước ${preCode}`);
          return;
        }
        const d = json.data;
        if (d.status === 'READY_TO_PAY' && d.product) {
          setIsLoginOpen(false);
          setPreorderCheckout({
            code: d.preorder_code,
            items: [{ product: d.product as Product, quantity: Number(d.quantity || 1) }],
            storeId: d.store_id,
            deadline: d.payment_deadline_at || null,
          });
          setIsCheckoutOpen(true);
        } else if (d.status === 'COMPLETED') {
          showToast(`Đơn đặt trước ${preCode} đã được thanh toán hoàn tất.`);
        } else {
          showToast(`Đơn đặt trước ${preCode} hiện chưa sẵn sàng thanh toán (${d.status}).`);
        }
      })
      .catch(() => {
        if (active) showToast(`Không thể tải thông tin đơn đặt trước ${preCode}`);
      });
    return () => {
      active = false;
    };
  }, [authChecked, authUser?.access_token]);

  // Cart operations (require login so guest never pollutes another account's cart)
  const getMaxCartQty = (product: Product): number => {
    const avail = Math.max(Number(product.chain_stock ?? 0), Number(product.stock ?? 0));
    if (avail > 0) return Math.min(99, avail);
    return 99;
  };

  const mergeProductIntoCart = (items: CartItem[], product: Product, quantity: number): { next: CartItem[]; capped: boolean; maxQty: number } => {
    const maxQty = getMaxCartQty(product);
    const existing = items.find((item) => item.product.id === product.id);
    if (existing) {
      const desired = existing.quantity + quantity;
      const clamped = Math.min(maxQty, desired);
      return {
        next: items.map((item) =>
          item.product.id === product.id ? { ...item, quantity: clamped } : item
        ),
        capped: desired > maxQty,
        maxQty,
      };
    }
    const clamped = Math.min(maxQty, Math.max(1, quantity));
    return {
      next: [...items, { product, quantity: clamped }],
      capped: quantity > maxQty,
      maxQty,
    };
  };

  const handleAddToCart = (product: Product, quantity = 1) => {
    if (!authUser) {
      setSelectedProduct(null);
      setIsAdvisorOpen(false);
      setPendingCartAdd({ product, quantity });
      setIsLoginOpen(true);
      showToast('Vui lòng đăng nhập để thêm sản phẩm vào giỏ hàng');
      return;
    }
    const { next, capped, maxQty } = mergeProductIntoCart(cart, product, quantity);
    const updated = next.find((i) => i.product.id === product.id);
    setCart(next);
    if (updated) {
      upsertDbCartItem(product.id, updated.quantity);
    }
    if (capped) {
      showToast(`Đã đạt số lượng tối đa có thể mua (${maxQty} máy) cho "${product.title}"`);
    } else {
      showToast(`Đã thêm "${product.title}" vào giỏ hàng`);
    }
  };

  const handleUpdateQuantity = (productId: string, quantity: number) => {
    if (!authUser) return;
    if (quantity <= 0) {
      handleRemoveFromCart(productId);
      return;
    }
    const existing = cart.find((item) => item.product.id === productId);
    const maxQty = existing ? getMaxCartQty(existing.product) : 99;
    const clamped = Math.min(maxQty, quantity);
    if (quantity > maxQty) {
      showToast(`Số lượng tối đa cho sản phẩm này là ${maxQty} máy.`);
    }
    setCart((prev) =>
      prev.map((item) =>
        item.product.id === productId ? { ...item, quantity: clamped } : item
      )
    );
    upsertDbCartItem(productId, clamped);
  };

  const handleRemoveFromCart = (productId: string) => {
    if (!authUser) return;
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
    removeDbCartItem(productId);
  };

  const handleToggleWishlist = async (product: Product) => {
    if (!authUser) {
      setIsLoginOpen(true);
      showToast('Vui lòng đăng nhập để lưu sản phẩm yêu thích');
      return;
    }
    try {
      const res = await toggleWishlistProduct(product.id);
      setWishlistIds((prev) =>
        res.liked ? Array.from(new Set([...prev, product.id])) : prev.filter((id) => id !== product.id)
      );
      showToast(res.liked ? `Đã thích "${product.title}"` : `Đã bỏ thích "${product.title}"`);
    } catch (err: any) {
      showToast(err.message || 'Không thể cập nhật yêu thích');
    }
  };

  const handleSelectProduct = (product: Product) => {
    setSelectedProduct(product);
    setRecentlyViewed((prev) => [product, ...prev.filter((p) => p.id !== product.id)].slice(0, 8));
    if (authUser) {
      recordRecentlyViewed(product.id);
    }
  };

  const handleRequestPreOrder = (product: Product) => {
    if (!authUser) {
      setSelectedProduct(null);
      setPendingPreOrderProduct(product);
      setAuthInitialMode('login');
      setIsLoginOpen(true);
      showToast('Vui lòng đăng nhập để đặt trước sản phẩm');
      return;
    }
    setPreOrderProduct(product);
  };

  // Guest → AuthModal → Auto-redirect to CheckoutModal upon authentication
  const handleOpenCheckout = (voucher: string) => {
    setPreorderCheckout(null);
    setCheckoutVoucher(voucher);
    setIsCartOpen(false);
    if (!authUser) {
      setPendingCheckout(true);
      setIsLoginOpen(true);
      return;
    }
    setIsCheckoutOpen(true);
  };

  const handleOrderSuccess = (_order: Order) => {
    if (preorderCheckout) {
      const doneCode = preorderCheckout.code;
      setPreorderCheckout(null);
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.delete('preorder');
        window.history.replaceState({}, '', url.toString());
      }
      showToast(`Thanh toán đơn đặt trước ${doneCode} thành công!`);
      loadData();
      return;
    }
    setCart([]);
    if (typeof window !== 'undefined' && authUser) {
      window.localStorage.removeItem(getCartStorageKey(authUser.user_id));
      clearDbCart();
    }
    loadData();
  };

  const handleLogout = () => {
    clearStoredAuth();
    setAuthUser(null);
    setActiveCartOwnerId(null);
    setCart([]);
    setWishlistIds([]);
    setRecentlyViewed([]);
    setPendingCartAdd(null);
    setIsCartOpen(false);
    setIsCheckoutOpen(false);
    showToast('Đã đăng xuất');
  };

  const handleAuthSuccess = (user: AuthUser) => {
    window.localStorage.setItem('utetech_auth', JSON.stringify(user));
    let nextCart = loadUserCart(user.user_id);
    if (pendingCartAdd) {
      nextCart = mergeProductIntoCart(nextCart, pendingCartAdd.product, pendingCartAdd.quantity).next;
      saveUserCart(user.user_id, nextCart);
      showToast(`Xin chào ${user.full_name} — đã thêm "${pendingCartAdd.product.title}" vào giỏ hàng`);
      setPendingCartAdd(null);
    } else {
      showToast(`Xin chào ${user.full_name}`);
    }
    setCart(nextCart);
    setActiveCartOwnerId(user.user_id);
    setAuthUser(user);
    setIsLoginOpen(false);
    if (pendingPreOrderProduct) {
      setPreOrderProduct(pendingPreOrderProduct);
      setPendingPreOrderProduct(null);
    }
    if (pendingCheckout) {
      setPendingCheckout(false);
      setIsCheckoutOpen(true);
    }
    // Sync persistent DB cart, wishlist & recently viewed
    syncDbCart(nextCart.map((i) => ({ product_id: i.product.id, quantity: i.quantity }))).then((synced) => {
      if (Array.isArray(synced) && synced.length > 0) {
        setCart(synced.map((i: any) => ({ product: i.product, quantity: i.quantity })));
      }
    });
    fetchWishlist().then((w) => setWishlistIds(w.ids || []));
    fetchRecentlyViewed().then((rv) => setRecentlyViewed(rv || []));
  };

  const totalCartCount = useMemo(() => {
    return cart.reduce((sum, item) => sum + item.quantity, 0);
  }, [cart]);

  return (
    <div className="min-h-screen flex flex-col text-brand-dark font-sans">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-brand-dark text-white px-4 py-3 rounded-lg shadow-xl font-medium text-xs flex items-center gap-2.5 border border-brand-accent max-w-md">
          <span className="w-2 h-2 rounded-full bg-brand-accent shrink-0" />
          <span className="flex-1">{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            aria-label="Đóng thông báo"
            className="p-0.5 rounded hover:bg-brand-navy text-brand-light/70 hover:text-white shrink-0 transition"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Navigation Bar */}
      <Navbar
        cartCount={totalCartCount}
        onOpenCart={() => {
          if (!authUser) {
            setAuthInitialMode('login');
            setIsLoginOpen(true);
            showToast('Vui lòng đăng nhập để xem giỏ hàng của bạn');
            return;
          }
          setIsCartOpen(true);
        }}
        onOpenTracking={() => setIsTrackingOpen(true)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onSearchSubmit={() => {
          document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }}
        selectedCategory={selectedCategory}
        onSelectCategory={(cat) => {
          setSelectedCategory(cat);
          document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }}
        selectedBrand={selectedBrand}
        onSelectBrand={setSelectedBrand}
        onOpenLogin={() => {
          setPendingCheckout(false);
          setAuthInitialMode('login');
          setIsLoginOpen(true);
        }}
        onOpenRegister={() => {
          setPendingCheckout(false);
          setAuthInitialMode('register');
          setIsLoginOpen(true);
        }}
        authUser={authUser}
        onLogout={handleLogout}
        onNotificationAction={(notif) => {
          const urlStr = notif.action_url || '';
          if (urlStr.includes('preorder=') && authUser?.access_token) {
            try {
              const parsed = new URL(urlStr, window.location.origin);
              const preCode = parsed.searchParams.get('preorder');
              if (preCode) {
                fetch(`${API_BASE_URL}/preorders/by-code/${encodeURIComponent(preCode)}`, {
                  headers: { Authorization: `Bearer ${authUser.access_token}` },
                  cache: 'no-store',
                })
                  .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
                  .then(({ ok, j }) => {
                    if (!ok || !j?.success || !j?.data) {
                      showToast(j?.error?.message || `Không thể mở đơn đặt trước ${preCode}`);
                      return;
                    }
                    const d = j.data;
                    if (d.status === 'READY_TO_PAY' && d.product) {
                      setPreorderCheckout({
                        code: d.preorder_code,
                        items: [{ product: d.product as Product, quantity: Number(d.quantity || 1) }],
                        storeId: d.store_id,
                        deadline: d.payment_deadline_at || null,
                      });
                      setIsCheckoutOpen(true);
                    } else {
                      window.location.href = `/profile?tab=preorders${notif.related_id ? `&focus=${encodeURIComponent(notif.related_id)}` : ''}`;
                    }
                  })
                  .catch(() => {
                    window.location.href = urlStr;
                  });
                return true;
              }
            } catch {}
          }
          return false;
        }}
      />
      <AuthModal
        isOpen={isLoginOpen}
        initialMode={authInitialMode}
        onClose={() => {
          setPendingCartAdd(null);
          setIsLoginOpen(false);
        }}
        onSuccess={handleAuthSuccess}
      />

      <main className="max-w-7xl mx-auto px-4 py-8 flex-1 w-full">
        {/* Editorial Hero Showcase Banner */}
        <HeroBanner
          onOpenAdvisor={() => setIsAdvisorOpen(true)}
          onExploreCategory={(cat) => {
            setSelectedCategory(cat);
            setSelectedBrand('all');
            setPriceRange('all');
            document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
          }}
        />

        {/* Explicit Fallback / Offline API Notice Banner (TEAM_TASKS.md compliance) */}
        {isFallbackData && !loading && (
          <div className="mb-6 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-3">
            <div>
              <strong>Chế độ danh mục dự phòng:</strong> Hiện chưa kết nối được tới máy chủ API thực tế, hệ thống đang hiển thị bộ dữ liệu mẫu cục bộ để tham khảo giao diện.
            </div>
            <button
              type="button"
              onClick={() => loadData(currentPage)}
              className="px-3 py-1.5 rounded-lg bg-brand-dark text-white font-semibold hover:bg-brand-navy transition shrink-0"
            >
              Thử kết nối lại API
            </button>
          </div>
        )}

        {/* Store Branch Picker + Brand & Price Filter Bar (Collapsible) */}
        <section
          id="catalog-section"
          className="mb-8 scroll-mt-40 bg-white border border-brand-slate/20 border-t-4 border-t-brand-accent rounded-2xl px-5 py-4 shadow-md shadow-brand-dark/5"
        >
          {/* Compact Collapsible Header Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={toggleFilterCollapsed}
                className="inline-flex items-center gap-2 text-sm font-bold text-brand-dark hover:text-brand-navy transition"
                aria-expanded={!isFilterCollapsed}
              >
                <SlidersHorizontal className="w-4 h-4 text-brand-accent" />
                <span>Bộ lọc &amp; Chi nhánh</span>
              </button>

              {isFilterCollapsed && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="px-2.5 py-0.5 rounded-md bg-brand-dark text-brand-accent font-semibold">
                    {selectedStoreId
                      ? stores.find((s) => s.id === selectedStoreId)?.name || 'Chi nhánh đã chọn'
                      : 'Toàn chuỗi hệ thống'}
                  </span>
                  {selectedBrand !== 'all' && (
                    <span className="px-2.5 py-0.5 rounded-md bg-brand-light border border-brand-slate/20 text-brand-dark font-semibold">
                      Hãng: {brandsList.find((b) => b.slug === selectedBrand)?.name || selectedBrand}
                    </span>
                  )}
                  {priceRange !== 'all' && (
                    <span className="px-2.5 py-0.5 rounded-md bg-teal-50 border border-teal-200 text-teal-800 font-semibold">
                      {priceRange === 'under_20'
                        ? 'Dưới 20 triệu'
                        : priceRange === '20_50'
                        ? 'Từ 20 - 50 triệu'
                        : 'Trên 50 triệu'}
                    </span>
                  )}
                  <span className="px-2.5 py-0.5 rounded-md bg-brand-light text-brand-slate font-medium">
                    {sortBy === 'bestseller'
                      ? '🔥 Bán chạy'
                      : sortBy === 'newest'
                      ? '✨ Mới nhất'
                      : sortBy === 'rating'
                      ? '⭐ Đánh giá cao'
                      : sortBy === 'most_liked'
                      ? '♥ Yêu thích nhất'
                      : sortBy === 'price_asc'
                      ? 'Giá tăng dần'
                      : '💎 Cao cấp nhất'}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {(selectedStoreId !== '' || selectedBrand !== 'all' || priceRange !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    handleSelectStore('');
                    setSelectedBrand('all');
                    setPriceRange('all');
                  }}
                  className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-semibold transition"
                >
                  Đặt lại lọc
                </button>
              )}
              <button
                type="button"
                onClick={toggleFilterCollapsed}
                aria-expanded={!isFilterCollapsed}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-brand-slate/25 bg-brand-light hover:bg-white hover:border-brand-accent text-xs font-semibold text-brand-dark transition"
              >
                {isFilterCollapsed ? (
                  <>
                    <span>Mở bộ lọc</span>
                    <ChevronDown className="w-4 h-4" />
                  </>
                ) : (
                  <>
                    <span>Thu gọn</span>
                    <ChevronUp className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </div>

          {!isFilterCollapsed && (
            <div className="mt-3 pt-3 border-t border-brand-slate/10 space-y-3">
              {stores.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pb-2.5 border-b border-brand-slate/10">
                  <span className="text-xs font-bold text-brand-dark uppercase tracking-wider whitespace-nowrap mr-1">
                    CHI NHÁNH MUA HÀNG:
                  </span>
                  <button
                    onClick={() => handleSelectStore('')}
                    className={`whitespace-nowrap px-3.5 py-1.5 rounded-lg text-sm transition border ${
                      selectedStoreId === ''
                        ? 'bg-brand-dark text-white border-brand-dark font-semibold shadow-sm'
                        : 'bg-brand-light text-brand-slate border-brand-slate/20 hover:border-brand-accent hover:text-brand-dark'
                    }`}
                    title="Xem tất cả sản phẩm của toàn chuỗi hệ thống"
                  >
                    Toàn chuỗi hệ thống
                  </button>
                  {stores.map((st) => {
                    const isSelected = selectedStoreId === st.id;
                    return (
                      <button
                        key={st.id}
                        onClick={() => handleSelectStore(st.id)}
                        className={`whitespace-nowrap px-3.5 py-1.5 rounded-lg text-sm transition border ${
                          isSelected
                            ? 'bg-brand-dark text-white border-brand-dark font-semibold shadow-sm'
                            : 'bg-brand-light text-brand-slate border-brand-slate/20 hover:border-brand-accent hover:text-brand-dark'
                        }`}
                        title={st.address}
                      >
                        {st.name}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-2 border-b border-brand-slate/10">
                <span className="text-xs font-bold text-brand-slate uppercase tracking-wider whitespace-nowrap mr-2">
                  HÃNG SẢN XUẤT:
                </span>
                {brandsList.map((b) => {
                  const isSelected = selectedBrand === b.slug;
                  return (
                    <button
                      key={b.slug}
                      onClick={() => setSelectedBrand(b.slug)}
                      className={`whitespace-nowrap px-3.5 py-1.5 rounded-lg text-sm transition ${
                        isSelected
                          ? 'bg-brand-dark text-white font-semibold'
                          : 'bg-brand-light text-brand-slate hover:text-brand-dark hover:bg-brand-slate/15'
                      }`}
                    >
                      {b.name}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-0.5">
                <span className="text-xs font-bold text-brand-slate uppercase tracking-wider whitespace-nowrap mr-2">
                  MỨC GIÁ:
                </span>
                {[
                  { id: 'all', label: 'Tất cả mức giá' },
                  { id: 'under_20', label: 'Dưới 20 triệu' },
                  { id: '20_50', label: 'Từ 20 - 50 triệu' },
                  { id: 'above_50', label: 'Trên 50 triệu' },
                ].map((pr) => (
                  <button
                    key={pr.id}
                    onClick={() => setPriceRange(pr.id)}
                    className={`whitespace-nowrap px-3.5 py-1.5 rounded-lg text-sm transition ${
                      priceRange === pr.id
                        ? 'bg-brand-accent text-white font-bold'
                        : 'bg-brand-light text-brand-slate hover:text-brand-dark hover:bg-brand-slate/15'
                    }`}
                  >
                    {pr.label}
                  </button>
                ))}
              </div>
              {/* Quick Showcase Tabs (20 sản phẩm/trang: Bán chạy >10, Mới nhất, Đánh giá cao, Yêu thích) */}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-brand-slate/10">
                <span className="text-xs font-bold text-brand-dark uppercase tracking-wider whitespace-nowrap mr-1">
                  BỘ SƯU TẬP (20 SP/TRANG):
                </span>
                {[
                  { id: 'bestseller', label: '🔥 Bán chạy (>10 lượt)' },
                  { id: 'newest', label: '✨ Mới nhất' },
                  { id: 'rating', label: '⭐ Đánh giá cao nhất' },
                  { id: 'most_liked', label: '♥ Yêu thích nhất' },
                  { id: 'price_desc', label: '💎 Cao cấp nhất' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSortBy(tab.id)}
                    className={`whitespace-nowrap px-3.5 py-1.5 rounded-lg text-sm transition border ${
                      sortBy === tab.id
                        ? 'bg-brand-dark text-white border-brand-dark font-bold shadow-sm'
                        : 'bg-brand-light text-brand-slate border-brand-slate/20 hover:border-brand-accent hover:text-brand-dark'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Product Catalog Controls Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-3 border-b border-brand-slate/20">
          <div className="flex items-center gap-3">
            <span className="w-1.5 h-7 rounded-full bg-brand-accent shrink-0" />
            <h2 className="text-2xl font-extrabold text-brand-dark tracking-tight">
              Danh Mục Sản Phẩm Điện Tử
            </h2>
            <span className="text-sm bg-brand-dark text-white px-3.5 py-1 rounded-full font-bold shadow-sm">
              {totalProducts.toLocaleString('vi-VN')} sản phẩm
            </span>
          </div>

          {/* Sorting Dropdown */}
          <div className="flex items-center gap-2 text-sm">
            <span className="text-brand-navy font-semibold">Sắp xếp:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="bg-white border border-brand-slate/25 text-sm font-semibold text-brand-dark rounded-xl px-3.5 py-2 shadow-sm focus:outline-none focus:border-brand-accent cursor-pointer"
            >
              <option value="bestseller">Bán chạy nhất (&gt;10 sản phẩm)</option>
              <option value="newest">Mới nhất 2026</option>
              <option value="rating">Đánh giá cao nhất</option>
              <option value="most_liked">Yêu thích nhất</option>
              <option value="price_asc">Giá: Thấp đến Cao</option>
              <option value="price_desc">Giá: Cao đến Thấp</option>
            </select>
          </div>
        </div>

        {/* Loading State or Products Grid */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 animate-pulse">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
              <div key={i} className="h-96 rounded-xl bg-white border border-brand-slate/15 p-4" />
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="text-center py-16 bg-white rounded-xl border border-brand-slate/15 space-y-3 shadow-sm">
            <h3 className="text-base font-bold text-brand-dark">Không tìm thấy sản phẩm phù hợp</h3>
            <p className="text-xs text-brand-slate max-w-sm mx-auto">
              Hãy thử chọn lại danh mục, mức giá hoặc đặt lại từ khóa tìm kiếm để duyệt toàn bộ danh mục sản phẩm.
            </p>
            <button
              onClick={() => {
                setSelectedBrand('all');
                setSelectedCategory('all');
                setPriceRange('all');
                setSearchQuery('');
              }}
              className="px-4 py-2 bg-brand-accent hover:bg-brand-accentHover text-xs font-bold text-white rounded-lg transition"
            >
              Xem tất cả sản phẩm
            </button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {products.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  onSelectProduct={handleSelectProduct}
                  onAddToCart={(p) => handleAddToCart(p, 1)}
                  onPreOrder={handleRequestPreOrder}
                  isLiked={wishlistIds.includes(product.id)}
                  onToggleWishlist={handleToggleWishlist}
                />
              ))}
            </div>

            {/* Recently Viewed Products Strip */}
            {recentlyViewed.length > 0 && (
              <section className="mt-10 bg-white border border-brand-slate/15 rounded-xl p-5 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-bold text-brand-dark">Sản phẩm bạn vừa xem gần đây</h3>
                  <span className="text-[11px] text-brand-slate">{recentlyViewed.length} sản phẩm</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
                  {recentlyViewed.slice(0, 6).map((rp) => (
                    <button
                      key={rp.id}
                      type="button"
                      onClick={() => handleSelectProduct(rp)}
                      className="text-left p-2.5 rounded-lg border border-brand-slate/15 hover:border-brand-accent bg-brand-light/40 transition"
                    >
                      <img src={rp.thumbnail} alt={rp.title} className="w-full h-20 object-contain mb-2" />
                      <div className="text-[11px] font-semibold text-brand-dark line-clamp-2">{rp.title}</div>
                      <div className="text-xs font-bold text-[#6A1E55] mt-1">
                        {new Intl.NumberFormat('vi-VN').format(rp.price)} ₫
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Storefront Pagination Bar */}
            {totalProducts > PAGE_SIZE && (() => {
              const totalPages = Math.ceil(totalProducts / PAGE_SIZE);
              const goToPage = (p: number) => {
                const target = Math.max(1, Math.min(totalPages, p));
                setCurrentPage(target);
                document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
              };
              const pageNumbers: (number | string)[] = [];
              if (totalPages <= 7) {
                for (let i = 1; i <= totalPages; i++) pageNumbers.push(i);
              } else {
                pageNumbers.push(1);
                if (currentPage > 3) pageNumbers.push('...');
                for (let i = Math.max(2, currentPage - 1); i <= Math.min(totalPages - 1, currentPage + 1); i++) {
                  pageNumbers.push(i);
                }
                if (currentPage < totalPages - 2) pageNumbers.push('...');
                pageNumbers.push(totalPages);
              }
              return (
                <div className="mt-10 flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-brand-slate/15 pt-6 text-xs">
                  <span className="text-brand-slate">
                    Hiển thị <strong className="text-brand-dark">{(currentPage - 1) * PAGE_SIZE + 1}</strong> –{' '}
                    <strong className="text-brand-dark">{Math.min(currentPage * PAGE_SIZE, totalProducts)}</strong> trong tổng{' '}
                    <strong className="text-brand-dark">{totalProducts.toLocaleString('vi-VN')}</strong> sản phẩm (Trang {currentPage}/{totalPages})
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={currentPage <= 1}
                      onClick={() => goToPage(currentPage - 1)}
                      className="px-3 py-1.5 rounded-lg border border-brand-slate/25 bg-white font-semibold text-brand-dark hover:border-brand-accent disabled:opacity-40"
                    >
                      ← Trước
                    </button>
                    {pageNumbers.map((item, idx) =>
                      typeof item === 'string' ? (
                        <span key={`e-${idx}`} className="px-2 text-brand-slate/60">…</span>
                      ) : (
                        <button
                          key={item}
                          type="button"
                          onClick={() => goToPage(item)}
                          className={`min-w-8 px-2.5 py-1.5 rounded-lg border font-semibold transition ${
                            item === currentPage
                              ? 'bg-brand-dark text-white border-brand-dark'
                              : 'bg-white text-brand-dark border-brand-slate/25 hover:border-brand-accent'
                          }`}
                        >
                          {item}
                        </button>
                      )
                    )}
                    <button
                      type="button"
                      disabled={currentPage >= totalPages}
                      onClick={() => goToPage(currentPage + 1)}
                      className="px-3 py-1.5 rounded-lg border border-brand-slate/25 bg-white font-semibold text-brand-dark hover:border-brand-accent disabled:opacity-40"
                    >
                      Sau →
                    </button>
                  </div>
                </div>
              );
            })()}
          </>
        )}

        {/* Data transparency section */}
        <section className="mt-20 pt-12 border-t border-brand-slate/15">
          <div className="text-center max-w-2xl mx-auto mb-10 space-y-2.5">
            <span className="text-xs font-bold text-brand-accent bg-brand-dark px-3.5 py-1 rounded-full uppercase tracking-widest inline-block">
              ĐỌC THÔNG TIN TRƯỚC KHI MUA
            </span>
            <h3 className="text-2xl sm:text-3xl font-bold text-brand-dark tracking-tight">
              Mỗi sản phẩm phải trả lời được ba câu hỏi
            </h3>
            <p className="text-sm text-brand-slate">
              Dữ liệu hiển thị tách rõ thông số, nguồn tham chiếu và tình trạng kho để bạn không phải đoán ý từ các câu quảng cáo chung chung.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-6 rounded-xl bg-white border border-brand-slate/15 border-t-2 border-t-brand-accent space-y-3 shadow-sm">
              <span className="text-xs font-bold text-brand-slate uppercase tracking-wider">THÔNG SỐ</span>
              <h4 className="text-base font-bold text-brand-dark">Thông số có ngữ cảnh</h4>
              <p className="text-sm text-brand-slate leading-relaxed">
                Mỗi thông số được đặt cạnh tên trường rõ ràng, đơn vị đo và cấu hình cụ thể thay vì chỉ dùng một đoạn mô tả dài.
              </p>
            </div>

            <div className="p-6 rounded-xl bg-white border border-brand-slate/15 border-t-2 border-t-brand-accent space-y-3 shadow-sm">
              <span className="text-xs font-bold text-brand-slate uppercase tracking-wider">NGUỒN</span>
              <h4 className="text-base font-bold text-brand-dark">Có đường dẫn đối chiếu</h4>
              <p className="text-sm text-brand-slate leading-relaxed">
                Những sản phẩm đã gắn nguồn hãng sẽ có liên kết trực tiếp trong phần chi tiết. Mục nào chưa có nguồn sẽ được đánh dấu đang rà soát.
              </p>
            </div>

            <div className="p-6 rounded-xl bg-white border border-brand-slate/15 border-t-2 border-t-brand-accent space-y-3 shadow-sm">
              <span className="text-xs font-bold text-brand-slate uppercase tracking-wider">QUYẾT ĐỊNH</span>
              <h4 className="text-base font-bold text-brand-dark">Tư vấn theo nhu cầu</h4>
              <p className="text-sm text-brand-slate leading-relaxed">
                Bạn có thể dùng bộ lọc hoặc công cụ tư vấn để chọn theo công việc, ngân sách và khả năng tương thích — không chỉ theo tên sản phẩm.
              </p>
            </div>
          </div>
        </section>

        {/* Corporate Consultation Callout Banner */}
        <section className="mt-16 p-8 sm:p-10 rounded-2xl bg-brand-dark border border-brand-navy text-white flex flex-col md:flex-row items-center justify-between gap-6 shadow-md">
          <div className="space-y-2.5 max-w-2xl">
            <span className="text-xs font-bold px-3 py-1 rounded bg-brand-navy text-white uppercase tracking-wider inline-block">
              DÀNH CHO DOANH NGHIỆP &amp; DỰ ÁN
            </span>
            <h3 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Cần Báo Giá Cấu Hình Dự Án Hoặc Mua Số Lượng Lớn?
            </h3>
            <p className="text-sm text-brand-light/80 leading-relaxed">
              ProtechStore cung cấp hợp đồng thương mại trọn gói: Hóa đơn điện tử VAT, chính sách chiết khấu theo khối lượng đơn hàng, và hỗ trợ bảo hành tận nơi cho doanh nghiệp trên toàn quốc.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setCopiedHotline(false);
              setIsHotlineOpen(true);
            }}
            className="px-6 py-3.5 bg-brand-accent hover:bg-brand-accentHover text-white text-sm font-bold rounded-xl transition shadow-sm flex-shrink-0"
          >
            Liên Hệ Tư Vấn Cấu Hình
          </button>
        </section>

        {/* Corporate Hotline Modal */}
        {isHotlineOpen && (
          <div
            onMouseDown={() => setIsHotlineOpen(false)}
            className="fixed inset-0 z-[85] flex items-center justify-center bg-brand-dark/60 backdrop-blur-sm p-4"
          >
            <div
              onMouseDown={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl bg-white border border-brand-slate/20 overflow-hidden shadow-2xl"
            >
              <div className="bg-brand-dark text-white px-6 py-4 flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-brand-accent">
                    HOTLINE DOANH NGHIỆP &amp; DỰ ÁN
                  </p>
                  <h3 className="text-base font-bold text-white mt-0.5">Liên Hệ Tư Vấn Trực Tiếp</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsHotlineOpen(false)}
                  className="text-2xl leading-none text-brand-light/70 hover:text-white"
                  aria-label="Đóng"
                >
                  ×
                </button>
              </div>
              <div className="p-6 space-y-4 text-center">
                <p className="text-xs text-brand-slate">
                  Gọi ngay tổng đài miễn phí 24/7 để nhận báo giá dự án, xuất hóa đơn VAT và chiết khấu số lượng lớn:
                </p>
                <div className="p-4 rounded-xl bg-brand-light border border-brand-slate/15 space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-brand-slate">
                    Tổng đài tư vấn miễn phí (24/7)
                  </div>
                  <a
                    href="tel:18008899"
                    className="block text-3xl font-black tracking-wider text-brand-dark hover:text-brand-navy font-mono"
                  >
                    1800-8899
                  </a>
                  <div className="text-[11px] text-brand-slate">
                    Email báo giá: <strong className="text-brand-dark">support@protechstore.vn</strong>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <a
                    href="tel:18008899"
                    className="flex-1 py-2.5 bg-brand-accent hover:bg-brand-accentHover text-white text-xs font-bold rounded-lg transition"
                  >
                    Gọi Ngay 1800-8899
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText('1800-8899');
                      setCopiedHotline(true);
                      setTimeout(() => setCopiedHotline(false), 2000);
                    }}
                    className="flex-1 py-2.5 border border-brand-slate/30 hover:border-brand-dark text-brand-dark text-xs font-semibold rounded-lg transition"
                  >
                    {copiedHotline ? 'Đã sao chép 1800-8899' : 'Sao chép số Hotline'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Global Modals & Drawers */}
      <ProductDetailModal
        product={selectedProduct}
        storeId={selectedStoreId || undefined}
        stores={stores}
        authUser={authUser}
        onOpenAuth={() => setIsLoginOpen(true)}
        onReviewSubmitted={() => loadData(currentPage)}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={handleAddToCart}
        onPreOrder={handleRequestPreOrder}
      />

      <PreOrderModal
        isOpen={Boolean(preOrderProduct)}
        product={preOrderProduct}
        stores={stores}
        selectedStoreId={selectedStoreId}
        authUser={authUser}
        onClose={() => setPreOrderProduct(null)}
        onSuccess={(code) => showToast(`Đã gửi yêu cầu đặt trước ${code} tới chi nhánh!`)}
      />

      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        items={cart}
        onUpdateQuantity={handleUpdateQuantity}
        onRemoveItem={handleRemoveFromCart}
        onOpenCheckout={handleOpenCheckout}
      />

      <CheckoutModal
        isOpen={isCheckoutOpen}
        onClose={() => {
          setIsCheckoutOpen(false);
          if (preorderCheckout && typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            if (url.searchParams.has('preorder')) {
              url.searchParams.delete('preorder');
              window.history.replaceState({}, '', url.pathname + url.search);
            }
          }
          setPreorderCheckout(null);
        }}
        items={preorderCheckout ? preorderCheckout.items : cart}
        voucherCode={checkoutVoucher}
        authUser={authUser}
        stores={stores}
        selectedStoreId={preorderCheckout ? preorderCheckout.storeId : selectedStoreId}
        onSelectStore={handleSelectStore}
        onOrderSuccess={handleOrderSuccess}
        preorderCode={preorderCheckout?.code}
        preorderDeadline={preorderCheckout?.deadline}
        onEditCart={
          preorderCheckout
            ? undefined
            : () => {
                setIsCheckoutOpen(false);
                setIsCartOpen(true);
              }
        }
      />

      <OrderTrackingModal
        isOpen={isTrackingOpen}
        onClose={() => setIsTrackingOpen(false)}
        authUser={authUser}
        onOpenLogin={() => setIsLoginOpen(true)}
        onSelectProductSlug={(slug, orderStoreId) => {
          setIsTrackingOpen(false);
          fetchProductBySlug(slug, orderStoreId || selectedStoreId || undefined).then((prod) => {
            if (prod) {
              setSelectedProduct(prod);
            } else {
              window.location.href = `/?product=${encodeURIComponent(slug)}`;
            }
          });
        }}
      />

      <SynergyAdvisorModal
        isOpen={isAdvisorOpen}
        onClose={() => setIsAdvisorOpen(false)}
        onAddProductToCart={(p) => handleAddToCart(p, 1)}
      />

      {/* Footer */}
      <Footer />
    </div>
  );
}
