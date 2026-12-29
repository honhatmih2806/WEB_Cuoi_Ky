'use client';

import React, { useState, useEffect, useMemo } from 'react';

import { Product, Category, CartItem, Order, StoreInfo } from '../types';
import { AuthUser, clearStoredAuth, fetchProducts, fetchCategories, fetchProductBySlug, fetchStores, getStoredAuth, verifyStoredAuth } from '../services/api';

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

export default function StoreHomePage() {
  const PAGE_SIZE = 24;
  const [products, setProducts] = useState<Product[]>([]);
  const [totalProducts, setTotalProducts] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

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
  const [isTrackingOpen, setIsTrackingOpen] = useState<boolean>(false);
  const [isAdvisorOpen, setIsAdvisorOpen] = useState<boolean>(false);
  const [checkoutVoucher, setCheckoutVoucher] = useState<string>('');
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [isLoginOpen, setIsLoginOpen] = useState(false);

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

  // Load initial data from backend API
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
    setCategories(catRes);
    setLoading(false);
  };

  const handleSelectStore = (storeId: string) => {
    setSelectedStoreId(storeId);
    if (typeof window !== 'undefined') {
      if (storeId) window.localStorage.setItem('utetech_store_id', storeId);
      else window.localStorage.removeItem('utetech_store_id');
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
          setCart(loadUserCart(verified.user_id));
          setActiveCartOwnerId(verified.user_id);
        } else {
          setAuthUser(null);
          setCart([]);
          setActiveCartOwnerId(null);
        }
      });
    } else {
      setAuthUser(null);
      setCart([]);
      setActiveCartOwnerId(null);
    }

    // Load active store branches and restore saved branch selection
    fetchStores().then((list) => {
      if (!active) return;
      setStores(list);
      const savedStore = window.localStorage.getItem('utetech_store_id') || '';
      if (savedStore && list.some((s) => s.id === savedStore)) {
        setSelectedStoreId(savedStore);
      } else if (list.length > 0) {
        setSelectedStoreId(list[0].id);
        window.localStorage.setItem('utetech_store_id', list[0].id);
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

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedBrand, selectedCategory, selectedStoreId, priceRange, searchQuery, sortBy]);

  useEffect(() => {
    loadData(currentPage);
  }, [selectedBrand, selectedCategory, selectedStoreId, priceRange, searchQuery, sortBy, currentPage]);

  // Deep-link support: refreshing /?product=... reopens the product layer.
  useEffect(() => {
    const slug = new URLSearchParams(window.location.search).get('product');
    if (!slug) return;
    fetchProductBySlug(slug).then((deepLinkedProduct) => {
      if (deepLinkedProduct) setSelectedProduct(deepLinkedProduct);
    });
  }, []);

  // Cart operations (require login so guest never pollutes another account's cart)
  const mergeProductIntoCart = (items: CartItem[], product: Product, quantity: number): CartItem[] => {
    const existing = items.find((item) => item.product.id === product.id);
    if (existing) {
      return items.map((item) =>
        item.product.id === product.id ? { ...item, quantity: item.quantity + quantity } : item
      );
    }
    return [...items, { product, quantity }];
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
    setCart((prev) => mergeProductIntoCart(prev, product, quantity));
    showToast(`Đã thêm "${product.title}" vào giỏ hàng`);
  };

  const handleUpdateQuantity = (productId: string, quantity: number) => {
    if (!authUser) return;
    if (quantity <= 0) {
      handleRemoveFromCart(productId);
      return;
    }
    setCart((prev) =>
      prev.map((item) =>
        item.product.id === productId ? { ...item, quantity } : item
      )
    );
  };

  const handleRemoveFromCart = (productId: string) => {
    if (!authUser) return;
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
  };

  const handleOpenCheckout = (voucher: string) => {
    setCheckoutVoucher(voucher);
    setIsCartOpen(false);
    if (!authUser) { setIsLoginOpen(true); return; }
    setIsCheckoutOpen(true);
  };

  const handleOrderSuccess = (order: Order) => {
    setCart([]);
    if (typeof window !== 'undefined' && authUser) {
      window.localStorage.removeItem(getCartStorageKey(authUser.user_id));
    }
    loadData();
  };

  const handleLogout = () => {
    clearStoredAuth();
    setAuthUser(null);
    setActiveCartOwnerId(null);
    setCart([]);
    setPendingCartAdd(null);
    setIsCartOpen(false);
    setIsCheckoutOpen(false);
    showToast('Đã đăng xuất');
  };

  const handleAuthSuccess = (user: AuthUser) => {
    window.localStorage.setItem('utetech_auth', JSON.stringify(user));
    let nextCart = loadUserCart(user.user_id);
    if (pendingCartAdd) {
      nextCart = mergeProductIntoCart(nextCart, pendingCartAdd.product, pendingCartAdd.quantity);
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
  };

  const totalCartCount = useMemo(() => {
    return cart.reduce((sum, item) => sum + item.quantity, 0);
  }, [cart]);

  return (
    <div className="min-h-screen flex flex-col bg-white text-gray-950 font-sans">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-gray-950 text-white px-4 py-3 rounded-lg shadow-xl font-medium text-xs flex items-center gap-2 border border-gray-800">
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Main Navigation Bar */}
      <Navbar
        cartCount={totalCartCount}
        onOpenCart={() => {
          if (!authUser) {
            setIsLoginOpen(true);
            showToast('Vui lòng đăng nhập để xem giỏ hàng của bạn');
            return;
          }
          setIsCartOpen(true);
        }}
        onOpenAdvisor={() => setIsAdvisorOpen(true)}
        onOpenTracking={() => setIsTrackingOpen(true)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        selectedCategory={selectedCategory}
        onSelectCategory={setSelectedCategory}
        selectedBrand={selectedBrand}
        onSelectBrand={setSelectedBrand}
        onOpenLogin={() => setIsLoginOpen(true)}
        authUser={authUser}
        onLogout={handleLogout}
      />
      <AuthModal
        isOpen={isLoginOpen}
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

        {/* Store Branch Picker + Brand & Price Filter Bar */}
        <section id="catalog-section" className="mb-6 scroll-mt-24">
          {stores.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 py-2.5 border-b border-gray-100">
              <span className="text-[11px] font-bold text-gray-900 uppercase tracking-wider whitespace-nowrap mr-1">
                CHI NHÁNH MUA HÀNG:
              </span>
              {stores.map((st) => {
                const isSelected = selectedStoreId === st.id;
                return (
                  <button
                    key={st.id}
                    onClick={() => handleSelectStore(st.id)}
                    className={`whitespace-nowrap px-3 py-1.5 rounded-lg text-xs transition border ${
                      isSelected
                        ? 'bg-gray-950 text-white border-gray-950 font-semibold shadow-sm'
                        : 'bg-white text-gray-700 border-gray-300 hover:border-gray-900'
                    }`}
                    title={st.address}
                  >
                    {st.name}
                  </button>
                );
              })}
            </div>
          )}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-2 border-b border-gray-100">
            <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider whitespace-nowrap mr-2">
              HÃNG SẢN XUẤT:
            </span>
            {brandsList.map((b) => {
              const isSelected = selectedBrand === b.slug;
              return (
                <button
                  key={b.slug}
                  onClick={() => setSelectedBrand(b.slug)}
                  className={`whitespace-nowrap px-3 py-1.5 rounded text-xs transition ${
                    isSelected
                      ? 'bg-gray-950 text-white font-semibold'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  {b.name}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-2 border-b border-gray-100">
            <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider whitespace-nowrap mr-2">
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
                className={`whitespace-nowrap px-3 py-1.5 rounded text-xs transition ${
                  priceRange === pr.id
                    ? 'bg-gray-950 text-white font-semibold'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                {pr.label}
              </button>
            ))}
          </div>
        </section>

        {/* Product Catalog Controls Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <h2 className="text-xl font-bold text-gray-950 tracking-tight">
              Danh Mục Sản Phẩm Điện Tử
            </h2>
            <span className="text-xs bg-gray-100 text-gray-700 px-2.5 py-0.5 rounded-full font-semibold">
              {totalProducts.toLocaleString('vi-VN')} sản phẩm
            </span>
          </div>

          {/* Sorting Dropdown */}
          <div className="flex items-center gap-2 text-xs">
            <span className="text-gray-500 font-medium">Sắp xếp:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="bg-white border border-gray-300 text-xs font-medium text-gray-900 rounded-lg px-3 py-1.5 focus:outline-none focus:border-gray-950 cursor-pointer"
            >
              <option value="newest">Mới nhất 2026</option>
              <option value="price_asc">Giá: Thấp đến Cao</option>
              <option value="price_desc">Giá: Cao đến Thấp</option>
              <option value="rating">Đánh giá cao nhất</option>
            </select>
          </div>
        </div>

        {/* Loading State or Products Grid */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 animate-pulse">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
              <div key={i} className="h-96 rounded-xl bg-gray-100 border border-gray-200 p-4" />
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="text-center py-16 bg-gray-50 rounded-xl border border-gray-200 space-y-3">
            <h3 className="text-base font-bold text-gray-900">Không tìm thấy sản phẩm phù hợp</h3>
            <p className="text-xs text-gray-500 max-w-sm mx-auto">
              Hãy thử chọn lại danh mục hoặc đặt lại từ khóa tìm kiếm để duyệt toàn bộ danh mục sản phẩm.
            </p>
            <button
              onClick={() => {
                setSelectedBrand('all');
                setSelectedCategory('all');
                setPriceRange('all');
                setSearchQuery('');
              }}
              className="px-4 py-2 bg-gray-950 hover:bg-black text-xs font-semibold text-white rounded-lg transition"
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
                  onSelectProduct={setSelectedProduct}
                  onAddToCart={(p) => handleAddToCart(p, 1)}
                />
              ))}
            </div>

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
                <div className="mt-10 flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-gray-200 pt-6 text-xs">
                  <span className="text-gray-500">
                    Hiển thị <strong>{(currentPage - 1) * PAGE_SIZE + 1}</strong> –{' '}
                    <strong>{Math.min(currentPage * PAGE_SIZE, totalProducts)}</strong> trong tổng{' '}
                    <strong>{totalProducts.toLocaleString('vi-VN')}</strong> sản phẩm (Trang {currentPage}/{totalPages})
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={currentPage <= 1}
                      onClick={() => goToPage(currentPage - 1)}
                      className="px-3 py-1.5 rounded-lg border border-gray-300 bg-white font-semibold text-gray-800 hover:border-gray-950 disabled:opacity-40"
                    >
                      ← Trước
                    </button>
                    {pageNumbers.map((item, idx) =>
                      typeof item === 'string' ? (
                        <span key={`e-${idx}`} className="px-2 text-gray-400">…</span>
                      ) : (
                        <button
                          key={item}
                          type="button"
                          onClick={() => goToPage(item)}
                          className={`min-w-8 px-2.5 py-1.5 rounded-lg border font-semibold transition ${
                            item === currentPage
                              ? 'bg-gray-950 text-white border-gray-950'
                              : 'bg-white text-gray-700 border-gray-300 hover:border-gray-950'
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
                      className="px-3 py-1.5 rounded-lg border border-gray-300 bg-white font-semibold text-gray-800 hover:border-gray-950 disabled:opacity-40"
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
        <section className="mt-20 pt-12 border-t border-gray-200">
          <div className="text-center max-w-2xl mx-auto mb-10 space-y-2">
            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest block">
              ĐỌC THÔNG TIN TRƯỚC KHI MUA
            </span>
            <h3 className="text-2xl font-bold text-gray-950 tracking-tight">
              Mỗi sản phẩm phải trả lời được ba câu hỏi
            </h3>
            <p className="text-xs text-gray-500">
              Dữ liệu hiển thị tách rõ thông số, nguồn tham chiếu và tình trạng kho để bạn không phải đoán ý từ các câu marketing chung chung.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-6 rounded-xl bg-gray-50 border border-gray-200 space-y-3">
              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">01. THÔNG SỐ</span>
              <h4 className="text-sm font-bold text-gray-950">Thông số có ngữ cảnh</h4>
              <p className="text-xs text-gray-600 leading-relaxed">Mỗi thông số được đặt cạnh tên trường rõ ràng, đơn vị đo và cấu hình cụ thể thay vì chỉ dùng một đoạn mô tả dài.</p>
            </div>

            <div className="p-6 rounded-xl bg-gray-50 border border-gray-200 space-y-3">
              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">02. NGUỒN</span>
              <h4 className="text-sm font-bold text-gray-950">Có đường dẫn đối chiếu</h4>
              <p className="text-xs text-gray-600 leading-relaxed">Những sản phẩm đã gắn nguồn hãng sẽ có liên kết trực tiếp trong phần chi tiết. Mục nào chưa có nguồn sẽ được đánh dấu đang rà soát.</p>
            </div>

            <div className="p-6 rounded-xl bg-gray-50 border border-gray-200 space-y-3">
              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">03. QUYẾT ĐỊNH</span>
              <h4 className="text-sm font-bold text-gray-950">Tư vấn theo nhu cầu</h4>
              <p className="text-xs text-gray-600 leading-relaxed">Bạn có thể dùng bộ lọc hoặc công cụ tư vấn để chọn theo công việc, ngân sách và khả năng tương thích — không chỉ theo tên sản phẩm.</p>
            </div>
          </div>
        </section>

        {/* Corporate Consultation Callout Banner */}
        <section className="mt-16 p-8 sm:p-10 rounded-2xl bg-gray-950 text-white flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-gray-800 text-gray-300 uppercase tracking-wider">
              DÀNH CHO DOANH NGHIỆP & DỰ ÁN
            </span>
            <h3 className="text-xl sm:text-2xl font-bold tracking-tight">
              Cần Báo Giá Cấu Hình Dự Án Hoặc Mua Số Lượng Lớn?
            </h3>
            <p className="text-xs text-gray-400 leading-relaxed">
              UteTechStore cung cấp hợp đồng thương mại trọn gói: Hóa đơn điện tử VAT, chính sách chiết khấu theo khối lượng đơn hàng, và hỗ trợ bảo hành tận nơi cho doanh nghiệp trên toàn quốc.
            </p>
          </div>

          <button
            onClick={() => setIsAdvisorOpen(true)}
            className="px-6 py-3 bg-white hover:bg-gray-100 text-gray-950 text-xs font-bold rounded-lg transition flex-shrink-0"
          >
            Liên Hệ Tư Vấn Cấu Hình
          </button>
        </section>
      </main>

      {/* Global Modals & Drawers */}
      <ProductDetailModal
        product={selectedProduct}
        storeId={selectedStoreId || undefined}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={handleAddToCart}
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
        onClose={() => setIsCheckoutOpen(false)}
        items={cart}
        voucherCode={checkoutVoucher}
        authUser={authUser}
        stores={stores}
        selectedStoreId={selectedStoreId}
        onSelectStore={handleSelectStore}
        onOrderSuccess={handleOrderSuccess}
        onEditCart={() => {
          setIsCheckoutOpen(false);
          setIsCartOpen(true);
        }}
      />

      <OrderTrackingModal
        isOpen={isTrackingOpen}
        onClose={() => setIsTrackingOpen(false)}
        authUser={authUser}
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
