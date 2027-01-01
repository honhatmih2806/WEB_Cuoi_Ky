'use client';

import React from 'react';
import { RefreshCw, ShoppingBag, Search } from 'lucide-react';
import { AuthUser } from '../services/api';
import { usePortalUrls } from '../services/portalUrls';
import { UserAvatar } from './UserAvatar';
import { AppNotification, NotificationBell } from './NotificationBell';

interface NavbarProps {
  cartCount: number;
  onOpenCart: () => void;
  onOpenTracking: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedCategory: string;
  onSelectCategory: (categorySlug: string) => void;
  selectedBrand: string;
  onSelectBrand: (brandSlug: string) => void;
  onOpenLogin: () => void;
  onOpenRegister: () => void;
  authUser: AuthUser | null;
  onLogout: () => void;
  onNotificationAction?: (notif: AppNotification) => boolean | void;
}

export const Navbar: React.FC<NavbarProps> = ({
  cartCount,
  onOpenCart,
  onOpenTracking,
  searchQuery,
  onSearchChange,
  selectedCategory,
  onSelectCategory,
  selectedBrand,
  onSelectBrand,
  onOpenLogin,
  onOpenRegister,
  authUser,
  onLogout,
  onNotificationAction,
}) => {
  const portalUrls = usePortalUrls();
  const categoriesList = [
    { slug: 'all', name: 'Tất cả sản phẩm' },
    { slug: 'laptops', name: 'Máy tính xách tay' },
    { slug: 'pc-components', name: 'Linh kiện & AI' },
    { slug: 'memory', name: 'RAM & Bộ nhớ' },
    { slug: 'monitors', name: 'Màn hình' },
    { slug: 'smartphones', name: 'Điện thoại' },
    { slug: 'tablets', name: 'Máy tính bảng' },
    { slug: 'audio', name: 'Âm thanh Hi-Fi' },
    { slug: 'accessories', name: 'Phụ kiện cao cấp' },
  ];

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-brand-slate/15 transition-all">
      {/* Top Announcement Bar */}
      <div className="bg-brand-dark border-b border-brand-navy py-2 px-4 text-xs text-brand-light">
        <div className="max-w-7xl mx-auto flex flex-wrap justify-between items-center gap-2">
          <div className="flex items-center gap-3 sm:gap-4 text-xs font-medium tracking-wide text-brand-light/90">
            <span>Giao hàng bảo hiểm hỏa tốc toàn quốc</span>
            <span className="hidden sm:inline text-brand-slate">•</span>
            <span className="hidden sm:inline">Hiển thị rõ nguồn tham chiếu sản phẩm</span>
            <span className="hidden lg:inline text-brand-slate">•</span>
            <span className="hidden lg:inline">Bảo hành 1 đổi 1 trong 30 ngày</span>
          </div>
          <div className="flex items-center gap-3 sm:gap-4 text-xs">
            {(authUser?.role === 'ADMIN' || authUser?.role === 'SUPERADMIN') && (
              <>
                <a
                  href={portalUrls.admin}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-brand-accent hover:text-white transition font-semibold"
                >
                  Quản trị Hệ thống
                </a>
                <span className="text-brand-slate">•</span>
              </>
            )}
            {authUser?.role === 'MANAGER' && (
              <>
                <a
                  href={portalUrls.manager}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-brand-accent hover:text-white transition font-semibold"
                >
                  Quản lý Chi nhánh
                </a>
                <span className="text-brand-slate">•</span>
              </>
            )}
            {authUser?.role === 'SHIPPER' && (
              <>
                <a
                  href={portalUrls.shipper}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-brand-accent hover:text-white transition font-semibold"
                >
                  Cổng Giao Hàng (Shipper)
                </a>
                <span className="text-brand-slate">•</span>
              </>
            )}
            {authUser && (
              <>
                <a
                  href="/profile?tab=preorders"
                  className="text-amber-300 hover:text-white transition font-semibold"
                >
                  Đặt trước của tôi
                </a>
                <span className="text-brand-slate">•</span>
                <a
                  href="/profile?tab=qa"
                  className="text-brand-light hover:text-brand-accent transition font-medium"
                >
                  Hỏi đáp &amp; Phản hồi
                </a>
                <span className="text-brand-slate">•</span>
              </>
            )}
            <button
              onClick={onOpenTracking}
              className="text-brand-accent hover:text-white transition underline underline-offset-2 font-medium"
            >
              Tra cứu đơn hàng
            </button>
            <span className="hidden sm:inline text-brand-slate">•</span>
            <span className="hidden sm:inline text-brand-light/75 font-medium">Hotline: 1800-8899 (24/7)</span>
          </div>
        </div>
      </div>

      {/* Main Header */}
      <div className="max-w-7xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3 sm:gap-4">
        {/* Brand Logo */}
        <div
          onClick={() => {
            onSelectCategory('all');
            onSelectBrand('all');
          }}
          className="cursor-pointer group flex items-center gap-2.5 sm:gap-3 select-none shrink-0"
        >
          <img
            src="/images/logo-p.jpg"
            alt="ProtechStore Logo"
            className="w-10 h-10 rounded-xl object-cover border border-brand-accent/40 shadow-sm shrink-0 group-hover:scale-105 transition-transform"
          />
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base sm:text-lg font-bold tracking-tight text-brand-dark group-hover:text-brand-slate transition-colors">
                ProtechStore
              </span>
              <span className="hidden xs:inline-block sm:inline-block text-xs font-bold tracking-widest px-1.5 py-0.5 bg-brand-navy text-white uppercase rounded">
                PREMIUM
              </span>
            </div>
            <p className="text-xs text-brand-slate tracking-wider font-medium uppercase hidden sm:block">
              Bảo vệ trải nghiệm công nghệ của bạn
            </p>
          </div>
        </div>

        {/* Search Bar */}
        <div className="flex-1 max-w-md hidden md:block">
          <div className="relative">
            <Search className="w-4 h-4 text-brand-slate/70 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Tìm theo tên sản phẩm, thương hiệu hoặc nhu cầu..."
              className="w-full pl-10 pr-4 py-2.5 bg-brand-light border border-brand-slate/20 rounded-lg text-sm text-brand-dark placeholder-brand-slate/60 focus:outline-none focus:border-brand-accent focus:bg-white transition"
            />
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-brand-slate/25 px-2.5 py-2 text-xs font-medium text-brand-slate hover:border-brand-accent hover:text-brand-dark hover:bg-brand-light transition shrink-0"
            title="Tải lại trang"
            aria-label="Tải lại trang"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Tải lại</span>
          </button>
          {authUser?.access_token && (
            <NotificationBell
              token={authUser.access_token}
              variant="light"
              onActionClick={onNotificationAction}
            />
          )}
          {authUser ? (
            <div className="flex items-center gap-1.5">
              <a
                href="/profile"
                className="inline-flex items-center gap-1.5 max-w-[170px] sm:max-w-[230px] truncate rounded-lg border border-brand-slate/25 bg-brand-light/70 px-2.5 sm:px-3 py-2 text-sm font-semibold text-brand-dark hover:border-brand-accent hover:bg-white transition"
                title="Hồ sơ & Đơn hàng của tôi"
              >
                <UserAvatar name={authUser.full_name} avatarUrl={authUser.avatar_url} size="xs" />
                <span className="truncate">{authUser.full_name}</span>
                <span className="hidden sm:inline text-xs px-1.5 py-0.5 rounded bg-brand-dark text-white font-bold">
                  {authUser.role}
                </span>
              </a>
              <button
                onClick={onLogout}
                className="rounded-lg border border-brand-slate/20 px-3 py-2 text-sm font-medium text-brand-slate hover:border-brand-dark hover:text-brand-dark transition"
                title="Đăng xuất"
              >
                Thoát
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                onClick={onOpenLogin}
                className="rounded-lg border border-brand-slate/30 px-3 sm:px-4 py-2 text-sm font-semibold text-brand-dark hover:border-brand-navy hover:bg-brand-light transition whitespace-nowrap"
              >
                Đăng nhập
              </button>
              <button
                onClick={onOpenRegister}
                className="rounded-lg border border-brand-slate/30 px-3 sm:px-4 py-2 text-sm font-semibold text-brand-dark hover:border-brand-navy hover:bg-brand-light transition whitespace-nowrap"
              >
                Đăng ký
              </button>
            </div>
          )}

          <button
            onClick={onOpenCart}
            className="relative flex items-center gap-2 px-3.5 sm:px-4 py-2 bg-brand-dark hover:bg-brand-navy text-white text-sm font-semibold rounded-lg transition"
          >
            <ShoppingBag className="w-4 h-4 text-brand-accent" />
            <span className="hidden sm:inline">Giỏ hàng</span>
            {cartCount > 0 && (
              <span className="w-5 h-5 rounded-full bg-brand-accent text-brand-dark text-xs font-black flex items-center justify-center">
                {cartCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Mobile Search Bar */}
      <div className="px-4 pb-3 md:hidden">
        <div className="relative">
          <Search className="w-4 h-4 text-brand-slate/70 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Tìm theo sản phẩm hoặc thương hiệu..."
            className="w-full pl-10 pr-3 py-2.5 bg-brand-light border border-brand-slate/20 rounded-lg text-sm text-brand-dark placeholder-brand-slate/60 focus:outline-none focus:border-brand-accent focus:bg-white transition"
          />
        </div>
      </div>

      {/* Category Navigation Bar */}
      <nav className="border-t border-brand-slate/15 bg-[#EFE6EC]">
        <div className="max-w-7xl mx-auto px-4 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1.5">
          {categoriesList.map((cat) => {
            const isActive = selectedCategory === cat.slug;
            return (
              <button
                key={cat.slug}
                onClick={() => {
                  onSelectCategory(cat.slug);
                  onSelectBrand('all');
                }}
                className={`whitespace-nowrap px-3.5 py-2 text-sm font-medium transition-colors border-b-2 ${
                  isActive
                    ? 'border-brand-accent text-brand-dark font-semibold'
                    : 'border-transparent text-brand-slate hover:text-brand-dark hover:border-brand-slate/30'
                }`}
              >
                {cat.name}
              </button>
            );
          })}
        </div>
      </nav>
    </header>
  );
};
