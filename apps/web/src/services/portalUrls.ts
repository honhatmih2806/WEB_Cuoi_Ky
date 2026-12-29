'use client';

import { useEffect, useState } from 'react';

/**
 * Portal URL resolver for multi-subdomain role isolation:
 * - Customer Shop: http://localhost:3000 (or NEXT_PUBLIC_SHOP_URL)
 * - Branch Manager: http://manager.localhost:3000 (or NEXT_PUBLIC_MANAGER_URL)
 * - Chain Admin: http://admin.localhost:3000 (or NEXT_PUBLIC_ADMIN_URL)
 * - Delivery Shipper: http://shipper.localhost:3000 (or NEXT_PUBLIC_SHIPPER_URL)
 *
 * Each subdomain is a distinct browser Origin with its own isolated localStorage,
 * allowing User, Manager, Admin, and Shipper sessions to run concurrently without logging out.
 */

const ENV_SHOP = (process.env.NEXT_PUBLIC_SHOP_URL || '').replace(/\/+$/, '');
const ENV_MANAGER = (process.env.NEXT_PUBLIC_MANAGER_URL || '').replace(/\/+$/, '');
const ENV_ADMIN = (process.env.NEXT_PUBLIC_ADMIN_URL || '').replace(/\/+$/, '');
const ENV_SHIPPER = (process.env.NEXT_PUBLIC_SHIPPER_URL || '').replace(/\/+$/, '');

function normalizePath(path: string): string {
  if (!path) return '/';
  return path.startsWith('/') ? path : `/${path}`;
}

function resolveOriginsClient(): { shop: string; manager: string; admin: string; shipper: string } | null {
  if (typeof window === 'undefined') return null;
  if (ENV_SHOP && ENV_MANAGER && ENV_ADMIN) {
    return {
      shop: ENV_SHOP,
      manager: ENV_MANAGER,
      admin: ENV_ADMIN,
      shipper: ENV_SHIPPER || ENV_SHOP,
    };
  }
  const hostname = window.location.hostname.toLowerCase();
  const port = window.location.port ? `:${window.location.port}` : '';
  const proto = window.location.protocol || 'http:';
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) {
    return {
      shop: `${proto}//localhost${port}`,
      manager: `${proto}//manager.localhost${port}`,
      admin: `${proto}//admin.localhost${port}`,
      shipper: `${proto}//shipper.localhost${port}`,
    };
  }
  return null;
}

export function getShopPortalUrl(path = '/'): string {
  const p = normalizePath(path);
  const origins = resolveOriginsClient();
  return origins ? `${origins.shop}${p}` : p;
}

export function getManagerPortalUrl(path = '/manager'): string {
  const p = normalizePath(path);
  const origins = resolveOriginsClient();
  return origins ? `${origins.manager}${p}` : p;
}

export function getAdminPortalUrl(path = '/admin'): string {
  const p = normalizePath(path);
  const origins = resolveOriginsClient();
  return origins ? `${origins.admin}${p}` : p;
}

export function getShipperPortalUrl(path = '/shipper'): string {
  const p = normalizePath(path);
  const origins = resolveOriginsClient();
  return origins ? `${origins.shipper}${p}` : p;
}

export function usePortalUrls() {
  const [urls, setUrls] = useState({
    shop: '/',
    manager: '/manager',
    admin: '/admin',
    shipper: '/shipper',
  });

  useEffect(() => {
    const origins = resolveOriginsClient();
    if (origins) {
      setUrls({
        shop: `${origins.shop}/`,
        manager: `${origins.manager}/manager`,
        admin: `${origins.admin}/admin`,
        shipper: `${origins.shipper}/shipper`,
      });
    }
  }, []);

  return urls;
}
