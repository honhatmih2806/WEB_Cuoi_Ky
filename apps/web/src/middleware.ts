import { NextRequest, NextResponse } from 'next/server';

const ENV_SHOP_URL = (process.env.NEXT_PUBLIC_SHOP_URL || '').replace(/\/+$/, '');
const ENV_MANAGER_URL = (process.env.NEXT_PUBLIC_MANAGER_URL || '').replace(/\/+$/, '');
const ENV_ADMIN_URL = (process.env.NEXT_PUBLIC_ADMIN_URL || '').replace(/\/+$/, '');
const ENV_SHIPPER_URL = (process.env.NEXT_PUBLIC_SHIPPER_URL || '').replace(/\/+$/, '');

function resolvePortalOrigins(request: NextRequest): {
  enabled: boolean;
  shopOrigin: string;
  managerOrigin: string;
  adminOrigin: string;
  shipperOrigin: string;
  roleHost: 'shop' | 'manager' | 'admin' | 'shipper';
} {
  const rawHost = (request.headers.get('host') || request.nextUrl.host || '').toLowerCase();
  const [hostname, portPart] = rawHost.split(':');
  const port = portPart ? `:${portPart}` : '';
  const proto = request.nextUrl.protocol || 'http:';

  const isAdminHost = hostname.startsWith('admin.');
  const isManagerHost = hostname.startsWith('manager.');
  const isShipperHost = hostname.startsWith('shipper.');
  const roleHost: 'shop' | 'manager' | 'admin' | 'shipper' = isAdminHost
    ? 'admin'
    : isManagerHost
    ? 'manager'
    : isShipperHost
    ? 'shipper'
    : 'shop';

  // Local multi-subdomain mode: localhost:3000 / manager.localhost:3000 / admin.localhost:3000 / shipper.localhost:3000
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) {
    return {
      enabled: true,
      shopOrigin: `${proto}//localhost${port}`,
      managerOrigin: `${proto}//manager.localhost${port}`,
      adminOrigin: `${proto}//admin.localhost${port}`,
      shipperOrigin: `${proto}//shipper.localhost${port}`,
      roleHost,
    };
  }

  // Production multi-subdomain mode when explicit portal URLs are configured
  if (ENV_SHOP_URL && ENV_MANAGER_URL && ENV_ADMIN_URL) {
    return {
      enabled: true,
      shopOrigin: ENV_SHOP_URL,
      managerOrigin: ENV_MANAGER_URL,
      adminOrigin: ENV_ADMIN_URL,
      shipperOrigin: ENV_SHIPPER_URL || ENV_SHOP_URL,
      roleHost,
    };
  }

  return {
    enabled: false,
    shopOrigin: `${proto}//${rawHost}`,
    managerOrigin: `${proto}//${rawHost}`,
    adminOrigin: `${proto}//${rawHost}`,
    shipperOrigin: `${proto}//${rawHost}`,
    roleHost: 'shop',
  };
}

function redirectTo(targetUrl: string, forceHtmlRedirect = false): NextResponse {
  if (forceHtmlRedirect) {
    // Next.js 14 dev server normalizes any Location header matching internal localhost:3000
    // into a relative path, which would loop on admin.localhost:3000/profile.
    // An HTML redirect guarantees the browser switches origin back to http://localhost:3000.
    const safeJson = JSON.stringify(targetUrl);
    const html = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${targetUrl}"><script>window.location.replace(${safeJson});</script></head><body>Redirecting...</body></html>`;
    return new NextResponse(html, {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
  return NextResponse.redirect(targetUrl, 307);
}

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // Skip Next.js internals, API routes, and static assets
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api') ||
    pathname === '/favicon.ico' ||
    /\.[a-zA-Z0-9]+$/.test(pathname)
  ) {
    return NextResponse.next();
  }

  const { enabled, shopOrigin, managerOrigin, adminOrigin, shipperOrigin, roleHost } = resolvePortalOrigins(request);
  if (!enabled) {
    return NextResponse.next();
  }

  // 1. Admin subdomain (admin.localhost:3000 or admin.domain.com)
  //    Allows /admin, /manager (for Admin operating a store), and /analytics.
  if (roleHost === 'admin') {
    if (pathname === '/') {
      return redirectTo(`${adminOrigin}/admin${search}`);
    }
    if (pathname.startsWith('/shipper')) {
      return redirectTo(`${shipperOrigin}${pathname}${search}`);
    }
    if (pathname.startsWith('/profile')) {
      return redirectTo(`${shopOrigin}${pathname}${search}`, true);
    }
    return NextResponse.next();
  }

  // 2. Manager subdomain (manager.localhost:3000 or manager.domain.com)
  //    Allows /manager and /analytics.
  if (roleHost === 'manager') {
    if (pathname === '/') {
      return redirectTo(`${managerOrigin}/manager${search}`);
    }
    if (pathname.startsWith('/admin')) {
      return redirectTo(`${adminOrigin}${pathname}${search}`);
    }
    if (pathname.startsWith('/shipper')) {
      return redirectTo(`${shipperOrigin}${pathname}${search}`);
    }
    if (pathname.startsWith('/profile')) {
      return redirectTo(`${shopOrigin}${pathname}${search}`, true);
    }
    return NextResponse.next();
  }

  // 3. Shipper subdomain (shipper.localhost:3000 or shipper.domain.com)
  //    Dedicated isolated origin for delivery shippers.
  if (roleHost === 'shipper') {
    if (pathname === '/') {
      return redirectTo(`${shipperOrigin}/shipper${search}`);
    }
    if (pathname.startsWith('/admin')) {
      return redirectTo(`${adminOrigin}${pathname}${search}`);
    }
    if (pathname.startsWith('/manager')) {
      return redirectTo(`${managerOrigin}${pathname}${search}`);
    }
    if (pathname.startsWith('/profile')) {
      return redirectTo(`${shopOrigin}${pathname}${search}`, true);
    }
    return NextResponse.next();
  }

  // 4. Shop / Customer host (localhost:3000 or shop.domain.com)
  //    Redirects /admin, /manager, /shipper to their dedicated subdomains
  //    so every role keeps an isolated browser Origin & localStorage session!
  if (pathname.startsWith('/admin')) {
    return redirectTo(`${adminOrigin}${pathname}${search}`);
  }
  if (pathname.startsWith('/manager')) {
    return redirectTo(`${managerOrigin}${pathname}${search}`);
  }
  if (pathname.startsWith('/shipper')) {
    return redirectTo(`${shipperOrigin}${pathname}${search}`);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
