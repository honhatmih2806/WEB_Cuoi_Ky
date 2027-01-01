'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck, ExternalLink, X } from 'lucide-react';
import { usePortalUrls } from '../services/portalUrls';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

export interface AppNotification {
  id: string;
  notif_type: string;
  title: string;
  message: string;
  action_url?: string | null;
  action_label?: string | null;
  related_id?: string | null;
  is_read: boolean;
  created_at: string | null;
}

interface NotificationBellProps {
  token: string;
  variant?: 'light' | 'dark';
  onActionClick?: (notif: AppNotification) => boolean | void;
}

function inferFallbackUrl(notif: AppNotification): string {
  const t = (notif.notif_type || '').toUpperCase();
  if (t.startsWith('RESTOCK_')) {
    if (t === 'RESTOCK_NEW') return '/admin?tab=warehouse_hub&sub=restocks';
    return '/manager?tab=restocks';
  }
  if (t === 'PREORDER_FORWARDED') return '/admin?tab=warehouse_hub&sub=preorders';
  if (t === 'PREORDER_NEW' || t === 'PREORDER_ARRIVED' || t === 'PREORDER_CANCELLED') {
    return '/manager?tab=preorders';
  }
  if (t.startsWith('PREORDER_')) return '/profile?tab=preorders';
  if (t.startsWith('ORDER_')) return '/profile?tab=orders';
  if (t.startsWith('REVIEW_') || t.startsWith('QA_')) return '/profile?tab=qa';
  if (t.startsWith('SHIPPER_')) return '/shipper';
  return '/';
}

export function NotificationBell({
  token,
  variant = 'light',
  onActionClick,
}: NotificationBellProps) {
  const portalUrls = usePortalUrls();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const authInvalidRef = useRef(false);

  const loadNotifications = useCallback(async () => {
    if (!token || authInvalidRef.current) return;
    try {
      const res = await fetch(`${API_BASE}/notifications?limit=25`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (res.status === 401 || res.status === 403) {
        authInvalidRef.current = true;
        return;
      }
      if (!res.ok) return;
      const json = await res.json();
      if (json?.success) {
        setItems(Array.isArray(json.data) ? json.data : []);
        setUnread(Number(json.meta?.unread_count || 0));
      }
    } catch {
      // ignore transient network errors
    }
  }, [token]);

  useEffect(() => {
    authInvalidRef.current = false;
    if (!token) {
      setItems([]);
      setUnread(0);
      return;
    }
    loadNotifications();
    const timer = setInterval(() => {
      if (!authInvalidRef.current) loadNotifications();
    }, 25000);
    return () => clearInterval(timer);
  }, [token, loadNotifications]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    if (open) document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  const markRead = async (id: string) => {
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    setUnread((u) => Math.max(0, u - 1));
    try {
      await fetch(`${API_BASE}/notifications/${id}/read`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
        keepalive: true,
      });
    } catch {}
  };

  const markAllRead = async () => {
    setLoading(true);
    try {
      await fetch(`${API_BASE}/notifications/read-all`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      });
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnread(0);
    } catch {
    } finally {
      setLoading(false);
    }
  };

  const resolvePortalTargetUrl = (notif: AppNotification): string => {
    const raw = (notif.action_url || '').trim() || inferFallbackUrl(notif);
    if (/^https?:\/\//i.test(raw)) return raw;

    const appendFocus = (baseUrl: string) => {
      if (!notif.related_id || baseUrl.includes('focus=') || baseUrl.includes('preorder=')) {
        return baseUrl;
      }
      const sep = baseUrl.includes('?') ? '&' : '?';
      return `${baseUrl}${sep}focus=${encodeURIComponent(notif.related_id)}`;
    };

    const withFocus = appendFocus(raw);
    const currentPath = typeof window !== 'undefined' ? window.location.pathname : '/';
    const currentHost = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
    const isOnAdminOrigin = currentHost.startsWith('admin.');

    if (withFocus.startsWith('/admin')) {
      if (currentPath.startsWith('/admin') || isOnAdminOrigin) return withFocus;
      const base = portalUrls.admin.replace(/\/admin\/?$/, '');
      return `${base}${withFocus}`;
    }
    if (withFocus.startsWith('/manager')) {
      // Keep Admin on admin.* origin when opening /manager?store_id=... so Admin does NOT lose session
      if (currentPath.startsWith('/manager') || isOnAdminOrigin) return withFocus;
      const base = portalUrls.manager.replace(/\/manager\/?$/, '');
      return `${base}${withFocus}`;
    }
    if (withFocus.startsWith('/shipper')) {
      if (currentPath.startsWith('/shipper')) return withFocus;
      const base = portalUrls.shipper.replace(/\/shipper\/?$/, '');
      return `${base}${withFocus}`;
    }
    if (withFocus.startsWith('/profile') || withFocus.startsWith('/?')) {
      const shopBase = portalUrls.shop.replace(/\/$/, '');
      if (typeof window !== 'undefined' && window.location.origin === shopBase) {
        return withFocus;
      }
      return `${shopBase}${withFocus}`;
    }
    return withFocus;
  };

  const handleNavigate = (notif: AppNotification) => {
    if (!notif.is_read) {
      markRead(notif.id);
    }
    const handled = onActionClick?.(notif);
    setOpen(false);
    if (handled === true) return;

    const targetUrl = resolvePortalTargetUrl(notif);
    if (targetUrl) {
      window.location.href = targetUrl;
    }
  };

  if (!token) return null;

  const btnCls =
    variant === 'dark'
      ? 'relative inline-flex items-center justify-center p-2 rounded-lg border border-brand-slate/50 text-brand-light hover:bg-brand-navy hover:text-brand-accent transition'
      : 'relative inline-flex items-center justify-center p-2 rounded-lg border border-brand-slate/25 text-brand-dark hover:bg-brand-light hover:border-brand-accent transition';

  return (
    <div className="relative" ref={boxRef}>
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) loadNotifications();
        }}
        className={btnCls}
        title="Thông báo đặt trước & nhập hàng"
        aria-label="Mở hộp thông báo"
      >
        <Bell className="w-4 h-4" />
        {unread > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center ring-2 ring-white">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white text-brand-dark border border-brand-slate/20 rounded-2xl shadow-2xl z-50 overflow-hidden">
          <div className="px-4 py-3 bg-brand-dark text-white flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-brand-accent" />
              <span className="text-xs font-bold">Thông Báo Hệ Thống</span>
              {unread > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold">
                  {unread} mới
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {unread > 0 && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={markAllRead}
                  className="text-[11px] text-brand-accent hover:text-white inline-flex items-center gap-1 font-semibold"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Đọc hết
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 rounded hover:bg-brand-navy text-brand-light/70 hover:text-white"
                aria-label="Đóng hộp thông báo"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-brand-slate/10">
            {items.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-brand-slate">
                Chưa có thông báo nào.
              </div>
            ) : (
              items.map((n) => (
                <div
                  key={n.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleNavigate(n)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleNavigate(n);
                    }
                  }}
                  className={`p-3.5 space-y-1.5 transition cursor-pointer ${
                    n.is_read ? 'bg-white hover:bg-brand-light/60' : 'bg-teal-50/50 hover:bg-teal-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {!n.is_read && <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />}
                      <p className="text-xs font-bold text-brand-dark leading-snug">{n.title}</p>
                    </div>
                    <span className="text-[10px] text-brand-slate whitespace-nowrap shrink-0">
                      {n.created_at}
                    </span>
                  </div>
                  <p className="text-xs text-brand-slate leading-relaxed">{n.message}</p>
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleNavigate(n);
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                        n.notif_type === 'PREORDER_PAY_LINK'
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                          : 'bg-brand-dark hover:bg-brand-navy text-brand-accent'
                      }`}
                    >
                      <span>{n.action_label || 'Đi đến chi tiết'}</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
