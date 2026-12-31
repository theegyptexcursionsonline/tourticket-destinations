// proxy.ts
// Multi-tenant + multi-locale proxy
// Composes domain-based tenant detection with next-intl locale routing
import { NextResponse, NextRequest } from 'next/server';
import createIntlMiddleware from 'next-intl/middleware';
import { withoutLanguageCookieInBackground } from '@/lib/i18n/languageCookie';
import { PAGE_PATH_HEADER } from './lib/seo/fixedPages';
import { routing } from './i18n/routing';
import {
  EDGE_VISITOR_HEADER,
  edgeConnectionAddress,
  runsOnNetlifyEdge,
  visitorSigningSecret,
  vouchForVisitor,
} from './lib/security/visitorAddress';
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SIGN_IN_PATH,
  hasPlausibleAdminSession,
  isAdminPagePath,
  isAdminSignInPath,
} from './lib/routing/adminSessionGate';
import { preferredHostRedirect } from './lib/routing/preferredHost';

// ============================================================================
// NEXT-INTL LOCALE MIDDLEWARE
// ============================================================================
const intlMiddleware = createIntlMiddleware(routing);

const CANONICAL_ADMIN_DASHBOARD_HOSTS = new Set([
  'dashboard.egypt-excursionsonline.com',
  'dashboard2.egypt-excursionsonline.com',
  'admin.egypt-excursionsonline.com',
]);
const CANONICAL_ADMIN_STOREFRONT_HOSTS = new Set([
  'egypt-excursionsonline.com',
  'www.egypt-excursionsonline.com',
]);
const LOCAL_ADMIN_DASHBOARD_HOSTS = new Set([
  'dashboard.localhost',
  'dashboard2.localhost',
  'admin.localhost',
]);

function normalizeHostname(hostname: string): string {
  return hostname.toLowerCase().replace(/\.$/, '');
}

interface RequestHost {
  hostname: string;
  port: string;
}

function getRequestHost(request: NextRequest): RequestHost {
  const hostHeader = request.headers.get('host');
  if (hostHeader) {
    try {
      if (hostHeader !== hostHeader.trim()) return { hostname: '', port: '' };
      const parsedHost = new URL(`http://${hostHeader}`);
      if (parsedHost.username || parsedHost.password || parsedHost.pathname !== '/') {
        return { hostname: '', port: '' };
      }
      return {
        hostname: normalizeHostname(parsedHost.hostname),
        port: parsedHost.port,
      };
    } catch {
      return { hostname: '', port: '' };
    }
  }

  return {
    hostname: normalizeHostname(request.nextUrl.hostname),
    port: request.nextUrl.port,
  };
}

function isLoopbackHostname(hostname: string): boolean {
  const normalizedHostname = normalizeHostname(hostname);
  return normalizedHostname === 'localhost'
    || normalizedHostname.endsWith('.localhost')
    || normalizedHostname === '127.0.0.1'
    || normalizedHostname === '::1'
    || normalizedHostname === '[::1]';
}

function isAdminDashboardHostname(hostname: string): boolean {
  const normalizedHostname = normalizeHostname(hostname);
  return CANONICAL_ADMIN_DASHBOARD_HOSTS.has(normalizedHostname)
    || LOCAL_ADMIN_DASHBOARD_HOSTS.has(normalizedHostname);
}

function resolveAdminRedirect(request: NextRequest, requestHost: RequestHost): URL | null {
  const adminPath = request.nextUrl.pathname.replace(/^\/admin/, '') || '/';

  if (isLoopbackHostname(requestHost.hostname)) {
    const localDashboardUrl = request.nextUrl.clone();
    localDashboardUrl.hostname = 'dashboard.localhost';
    localDashboardUrl.port = requestHost.port;
    localDashboardUrl.pathname = adminPath;
    return localDashboardUrl;
  }

  if (CANONICAL_ADMIN_STOREFRONT_HOSTS.has(requestHost.hostname)) {
    const dashboardUrl = new URL(`https://dashboard.egypt-excursionsonline.com${adminPath}`);
    dashboardUrl.search = request.nextUrl.search;
    return dashboardUrl;
  }

  return null;
}

// Admin pages are only rendered for requests that carry a plausible admin
// session; everything else gets the data-free sign-in screen. The admin APIs
// remain the authority (see lib/routing/adminSessionGate.ts).
function shouldRenderAdminPage(request: NextRequest, adminPathname: string): boolean {
  return (
    isAdminSignInPath(adminPathname)
    || hasPlausibleAdminSession(request.cookies.get(ADMIN_SESSION_COOKIE)?.value)
  );
}

// ============================================================================
// THE VISITOR'S ADDRESS
// ============================================================================
// This proxy runs as Netlify's edge function: the only place that still sees the
// visitor's connection. The server functions behind it see the edge as their client, so
// every request it passes on carries the edge's signed word for the visitor
// (lib/security/visitorAddress.ts), and never a copy the request arrived with.
async function edgeVisitor(request: NextRequest): Promise<string | null> {
  const secret = visitorSigningSecret();
  const connection = edgeConnectionAddress();
  const vouched = await vouchForVisitor(request.headers, secret, connection).catch(() => null);
  if (!vouched && runsOnNetlifyEdge()) {
    warnUnvouchedVisitors(
      !secret
        ? 'no signing secret (ABUSE_LIMIT_HASH_SECRET or JWT_SECRET) is available to it'
        : !connection
          ? 'Netlify gave it no connection address'
          : 'it could not read or sign the connection address',
    );
  }
  return vouched;
}

let unvouchedVisitorsWarned = false;

/** Once per edge instance: without the edge's word, request limits and audit rows count
 *  every visitor as the edge itself. */
function warnUnvouchedVisitors(reason: string) {
  if (unvouchedVisitorsWarned) return;
  unvouchedVisitorsWarned = true;
  console.error(
    `[visitor-address] The site's edge cannot vouch for visitors' addresses (${reason}): `
    + 'request limits and audit rows count every visitor as the edge.',
  );
}

/** Set (or, without a word, drop) the edge's word on headers being passed on. */
function withVisitor(headers: Headers, visitor: string | null): Headers {
  headers.delete(EDGE_VISITOR_HEADER);
  if (visitor) headers.set(EDGE_VISITOR_HEADER, visitor);
  return headers;
}

function forwardedHeaders(request: NextRequest, visitor: string | null): Headers {
  return withVisitor(new Headers(request.headers), visitor);
}

function adminSignInRewrite(request: NextRequest, visitor: string | null): NextResponse {
  const url = request.nextUrl.clone();
  url.pathname = ADMIN_SIGN_IN_PATH;
  const response = NextResponse.rewrite(url, { request: { headers: forwardedHeaders(request, visitor) } });
  // The same URL renders the sign-in screen or the page depending on the
  // session, so no shared cache may keep either answer.
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

// ============================================================================
// WEBSITE STATUS TYPES
// ============================================================================
type WebsiteStatus = 'active' | 'coming_soon' | 'maintenance' | 'offline';

// ============================================================================
// PREVIEW MODE CONFIGURATION
// ============================================================================
const ENABLE_TENANT_PREVIEW_ENV = process.env.ENABLE_TENANT_PREVIEW;

function isPreviewEnabled(hostname: string): boolean {
  if (ENABLE_TENANT_PREVIEW_ENV === 'false') return false;
  if (ENABLE_TENANT_PREVIEW_ENV === 'true') return true;
  if (process.env.NODE_ENV === 'development') return true;
  if (process.env.VERCEL_ENV === 'preview') return true;
  if (process.env.CONTEXT === 'deploy-preview') return true;
  if (hostname.endsWith('.netlify.app')) return true;
  if (hostname.endsWith('.vercel.app')) return true;
  if (hostname.startsWith('localhost')) return true;
  return false;
}

// ============================================================================
// GLOBAL COMING SOON MODE
// ============================================================================
const GLOBAL_COMING_SOON_MODE = false;

function getTenantStatusMapping(): Record<string, WebsiteStatus> {
  const envStatus = process.env.TENANT_WEBSITE_STATUS;
  if (envStatus) {
    try {
      return JSON.parse(envStatus);
    } catch (e) {
      console.error('Failed to parse TENANT_WEBSITE_STATUS env variable:', e);
    }
  }
  return {};
}

function getTenantWebsiteStatus(tenantId: string): WebsiteStatus {
  const statusMapping = getTenantStatusMapping();
  return statusMapping[tenantId] || 'active';
}

const COMING_SOON_ALLOWED_PATHS = [
  '/coming-soon',
  '/maintenance',
  '/api/subscribe',
  '/api/auth',
  '/_next',
  '/favicon.ico',
  '/images',
  '/static',
  '/robots.txt',
  '/sitemap.xml',
];

// ============================================
// TENANT DOMAIN CONFIGURATION
// ============================================

interface TenantDomainMapping {
  [domain: string]: string;
}

function getTenantDomains(): TenantDomainMapping {
  const envDomains = process.env.TENANT_DOMAINS;
  if (envDomains) {
    try {
      return JSON.parse(envDomains);
    } catch (e) {
      console.error('Failed to parse TENANT_DOMAINS env variable:', e);
    }
  }

  return {
    // ============================================
    // EXISTING TENANTS
    // ============================================
    'hurghadatours.com': 'hurghada',
    'www.hurghadatours.com': 'hurghada',
    'hurghada-excursions.com': 'hurghada',
    'www.hurghada-excursions.com': 'hurghada',
    'hurghadaspeedboat.com': 'hurghada-speedboat',
    'www.hurghadaspeedboat.com': 'hurghada-speedboat',
    'cairotours.com': 'cairo',
    'www.cairotours.com': 'cairo',
    'cairo-excursions.com': 'cairo',
    'www.cairo-excursions.com': 'cairo',
    'luxortours.com': 'luxor',
    'www.luxortours.com': 'luxor',
    'luxor-excursions.com': 'luxor',
    'www.luxor-excursions.com': 'luxor',
    'sharmtours.com': 'sharm',
    'www.sharmtours.com': 'sharm',
    'sharm-excursions.com': 'sharm',
    'www.sharm-excursions.com': 'sharm',
    'aswantours.com': 'aswan',
    'www.aswantours.com': 'aswan',
    'aswan-excursions.com': 'aswan',
    'www.aswan-excursions.com': 'aswan',
    'alexandriatours.com': 'alexandria',
    'www.alexandriatours.com': 'alexandria',
    'marsaalamtours.com': 'marsa-alam',
    'www.marsaalamtours.com': 'marsa-alam',
    'dahabtours.com': 'dahab',
    'www.dahabtours.com': 'dahab',
    'egypt-excursionsonline.com': 'default',
    'www.egypt-excursionsonline.com': 'default',
    'dashboard.egypt-excursionsonline.com': 'default',
    'dashboard2.egypt-excursionsonline.com': 'default',
    'admin.egypt-excursionsonline.com': 'default',

    // ============================================
    // NEW TENANTS - PRIORITY (Jan 2026)
    // ============================================
    'hurghadaexcursionsonline.com': 'hurghada-excursions-online',
    'www.hurghadaexcursionsonline.com': 'hurghada-excursions-online',
    'cairoexcursionsonline.com': 'cairo-excursions-online',
    'www.cairoexcursionsonline.com': 'cairo-excursions-online',
    'makadibayexcursions.com': 'makadi-bay',
    'www.makadibayexcursions.com': 'makadi-bay',
    'elgounaexcursions.com': 'el-gouna',
    'www.elgounaexcursions.com': 'el-gouna',
    'luxorexcursions.com': 'luxor-excursions',
    'www.luxorexcursions.com': 'luxor-excursions',
    'sharmexcursionsonline.com': 'sharm-excursions-online',
    'www.sharmexcursionsonline.com': 'sharm-excursions-online',

    // ============================================
    // FUTURE TENANTS
    // ============================================
    'aswanexcursions.com': 'aswan-excursions',
    'www.aswanexcursions.com': 'aswan-excursions',
    'marsaalamexcursions.com': 'marsa-alam-excursions',
    'www.marsaalamexcursions.com': 'marsa-alam-excursions',
    'marsaalamexcursions.online': 'marsa-alam-excursions',
    'www.marsaalamexcursions.online': 'marsa-alam-excursions',
    'dahabexcursions.com': 'dahab-excursions',
    'www.dahabexcursions.com': 'dahab-excursions',

    // ============================================
    // DEVELOPMENT & LOCALHOST
    // ============================================
    'localhost:3000': 'default',
    'localhost:3001': 'hurghada',
    'localhost:3002': 'cairo',
    'localhost:3003': 'luxor',
    'localhost:3004': 'hurghada-speedboat',
    'localhost:3005': 'hurghada-excursions-online',
    'localhost:3006': 'cairo-excursions-online',
    'localhost:3007': 'makadi-bay',
    'localhost:3008': 'el-gouna',
    'localhost:3009': 'luxor-excursions',
    'localhost:3010': 'sharm-excursions-online',
    'localhost:3011': 'aswan-excursions',
    'localhost:3012': 'marsa-alam-excursions',
    'localhost:3013': 'dahab-excursions',

    // ============================================
    // PREVIEW DEPLOYMENTS
    // ============================================
    'main--egyptexcursions.netlify.app': 'default',
    'egyptexcursions.vercel.app': 'default',
  };
}

const DEFAULT_TENANT_ID = process.env.DEFAULT_TENANT_ID || 'default';

function getValidTenantIds(): Set<string> {
  const tenantDomains = getTenantDomains();
  const tenantIds = new Set<string>();
  Object.values(tenantDomains).forEach(id => tenantIds.add(id));
  tenantIds.add(DEFAULT_TENANT_ID);
  return tenantIds;
}

function isValidTenantId(tenantId: string): boolean {
  return getValidTenantIds().has(tenantId);
}

function getTenantFromQueryParam(request: NextRequest, hostname: string): string | null {
  if (!isPreviewEnabled(hostname)) return null;
  const tenantParam = request.nextUrl.searchParams.get('tenant');
  if (tenantParam && isValidTenantId(tenantParam)) return tenantParam;
  return null;
}

// ============================================
// HELPER FUNCTIONS
// ============================================

function normalizeDomain(hostname: string): string {
  return hostname
    .toLowerCase()
    .replace(/^www\./, '')
    .split(':')[0];
}

function getTenantIdFromDomain(hostname: string): string {
  const tenantDomains = getTenantDomains();

  if (tenantDomains[hostname.toLowerCase()]) {
    return tenantDomains[hostname.toLowerCase()];
  }

  const normalizedDomain = normalizeDomain(hostname);
  if (tenantDomains[normalizedDomain]) {
    return tenantDomains[normalizedDomain];
  }

  if (tenantDomains[`www.${normalizedDomain}`]) {
    return tenantDomains[`www.${normalizedDomain}`];
  }

  const parts = normalizedDomain.split('.');
  if (parts.length >= 2) {
    const subdomain = parts[0];
    const subdomainMapping: Record<string, string> = {
      'hurghada': 'hurghada',
      'cairo': 'cairo',
      'luxor': 'luxor',
      'sharm': 'sharm',
      'aswan': 'aswan',
      'alexandria': 'alexandria',
      'dahab': 'dahab',
      'marsa-alam': 'marsa-alam',
      'marsaalam': 'marsa-alam',
      'hurghada-excursions-online': 'hurghada-excursions-online',
      'cairo-excursions-online': 'cairo-excursions-online',
      'makadi-bay': 'makadi-bay',
      'makadibay': 'makadi-bay',
      'el-gouna': 'el-gouna',
      'elgouna': 'el-gouna',
      'luxor-excursions': 'luxor-excursions',
      'sharm-excursions-online': 'sharm-excursions-online',
      'aswan-excursions': 'aswan-excursions',
      'marsa-alam-excursions': 'marsa-alam-excursions',
      'dahab-excursions': 'dahab-excursions',
    };

    if (subdomainMapping[subdomain]) {
      return subdomainMapping[subdomain];
    }
  }

  return DEFAULT_TENANT_ID;
}

function isStaticFile(pathname: string): boolean {
  return pathname.includes('.') && !pathname.endsWith('/');
}

function isAdminPath(pathname: string): boolean {
  return (
    pathname === '/admin' ||
    pathname.startsWith('/admin/') ||
    pathname.startsWith('/api/admin')
  );
}

// The team-invitation acceptance page is public (the invitee has no session
// yet) and must resolve on the admin dashboard host and in every status mode.
function isInvitationAcceptPath(pathname: string): boolean {
  return /^\/(?:[a-z]{2}\/)?accept-invitation(?:\/.*)?$/.test(pathname);
}

function isAllowedInComingSoonMode(pathname: string): boolean {
  if (isInvitationAcceptPath(pathname)) return true;
  return COMING_SOON_ALLOWED_PATHS.some(path =>
    pathname === path || pathname.startsWith(path + '/') || pathname.startsWith(path)
  );
}

// ============================================
// TENANT DETECTION (pure function - returns tenant info)
// ============================================
function detectTenant(request: NextRequest, hostname: string): {
  tenantId: string;
  isPreviewMode: boolean;
  previewTenantId: string | null;
} {
  const previewTenantId = getTenantFromQueryParam(request, hostname);
  const cookieTenantId = request.cookies.get('tenantId')?.value;
  const domainTenantId = getTenantIdFromDomain(hostname);

  let tenantId: string;
  let isPreviewMode = false;

  if (previewTenantId) {
    tenantId = previewTenantId;
    isPreviewMode = true;
  } else if (
    isPreviewEnabled(hostname) &&
    cookieTenantId &&
    isValidTenantId(cookieTenantId) &&
    cookieTenantId !== domainTenantId &&
    request.nextUrl.searchParams.get('reset_tenant') !== 'true'
  ) {
    tenantId = cookieTenantId;
    isPreviewMode = true;
  } else {
    tenantId = domainTenantId;
  }

  return { tenantId, isPreviewMode, previewTenantId };
}

// ============================================
// APPLY TENANT CONTEXT TO A RESPONSE
// ============================================

// Paths that must never be edge-cached (auth, commerce, admin, status pages).
// Everything else on the public storefront renders identical HTML for every
// visitor of a domain (personalisation is client-side), so it is safe to
// cache per host.
const UNCACHEABLE_PREFIXES = [
  '/api', '/admin', '/checkout', '/cart', '/user', '/account', '/booking',
  '/payment', '/auth', '/login', '/signup', '/monitoring', '/wishlist',
  '/profile', '/coming-soon', '/maintenance', '/offline',
];

function isCacheablePublicPage(request: NextRequest): boolean {
  if (request.method !== 'GET') return false;
  const pathname = request.nextUrl.pathname;
  const withoutLocale = pathname.replace(/^\/[a-z]{2}(?:-[A-Z]{2})?(?=\/|$)/, '') || '/';
  return !UNCACHEABLE_PREFIXES.some(
    (prefix) => withoutLocale === prefix || withoutLocale.startsWith(`${prefix}/`),
  );
}

function applyTenantToResponse(
  response: NextResponse,
  tenantId: string,
  hostname: string,
  isPreviewMode: boolean,
  request?: NextRequest
): NextResponse {
  // Set response headers
  response.headers.set('x-tenant-id', tenantId);
  response.headers.set('x-tenant-domain', hostname);
  if (isPreviewMode) {
    response.headers.set('x-tenant-preview', 'true');
  }

  // Host-keyed edge caching for public storefront pages. Netlify's cache key
  // includes the domain, so every tenant caches its own HTML — cross-tenant
  // isolation is structural. CDNs skip responses that set cookies, so this
  // only applies when the visitor already carries the matching tenant cookie
  // (any repeat visitor warms the cache for everyone on that domain).
  if (
    request &&
    !isPreviewMode &&
    response.status < 300 &&
    request.cookies.get('tenantId')?.value === tenantId &&
    !request.cookies.get('tenantPreview') &&
    isCacheablePublicPage(request)
  ) {
    response.headers.set(
      'Netlify-CDN-Cache-Control',
      'public, durable, s-maxage=900, stale-while-revalidate=86400',
    );
    // Tagging the durable entries is what makes an admin save able to purge
    // them; without it a curated change waits out s-maxage before appearing.
    response.headers.set('Netlify-Cache-Tag', `storefront,tenant-${tenantId}`);
    response.headers.set('Netlify-Vary', 'cookie=tenantId|NEXT_LOCALE');
    return response;
  }

  // Set cookies
  response.cookies.set('tenantId', tenantId, {
    httpOnly: false,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: isPreviewMode ? 60 * 60 * 24 : 60 * 60 * 24 * 365,
  });

  if (isPreviewMode) {
    response.cookies.set('tenantPreview', 'true', {
      httpOnly: false,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24,
    });
  } else {
    response.cookies.delete('tenantPreview');
  }

  return response;
}

// ============================================
// CREATE TENANT-AWARE NEXT RESPONSE
// ============================================
function createTenantResponse(
  request: NextRequest,
  tenantId: string,
  hostname: string,
  isPreviewMode: boolean,
  visitor: string | null,
): NextResponse {
  const requestHeaders = forwardedHeaders(request, visitor);
  requestHeaders.set('x-tenant-id', tenantId);
  requestHeaders.set('x-tenant-domain', hostname);
  if (isPreviewMode) {
    requestHeaders.set('x-tenant-preview', 'true');
  }

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });

  return applyTenantToResponse(response, tenantId, hostname, isPreviewMode);
}

// ============================================
// MAIN MIDDLEWARE
// ============================================

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const requestHost = getRequestHost(request);

  // One public address per site: a public read (GET/HEAD) of the retired www
  // twin of a listed site moves to its published address before anything else
  // runs, so no page, sitemap or robots file is written under two names.
  // Writes, APIs, staff, sign-in, account, basket, checkout, payment and
  // booking paths keep their existing routing (lib/routing/preferredHost.ts).
  const hostMove = preferredHostRedirect(
    requestHost.hostname,
    pathname,
    request.nextUrl.search,
    request.method,
  );
  if (hostMove) {
    return NextResponse.redirect(hostMove.url, hostMove.status);
  }

  const visitor = await edgeVisitor(request);
  const hostname = request.headers.get('host') || 'localhost:3000';
  const isDashboardSubdomain = isAdminDashboardHostname(requestHost.hostname);

  // Netlify executes this proxy before Next.js config rewrites. Preserve old
  // shared/search links while sending storefront visitors to the canonical
  // root URL. Dashboard paths such as /tours/new are application routes, not
  // legacy public-tour links — redirecting them broke tour creation.
  const legacyTourMatch = pathname.match(/^\/tours\/([^/]+)\/?$/);
  if (!isDashboardSubdomain && legacyTourMatch) {
    const url = request.nextUrl.clone();
    url.pathname = `/${legacyTourMatch[1]}`;
    return NextResponse.redirect(url, 308);
  }

  // These two look like files but are written for the brand that is asked: without its
  // name they answered for the network's first brand on every other site.
  if (pathname === '/robots.txt' || pathname === '/sitemap.xml') {
    const brand = detectTenant(request, hostname);
    return createTenantResponse(request, brand.tenantId, hostname, brand.isPreviewMode, visitor);
  }

  // Skip middleware for static files
  if (isStaticFile(pathname)) {
    return NextResponse.next({ request: { headers: forwardedHeaders(request, visitor) } });
  }

  // Detect tenant
  const { tenantId, isPreviewMode, previewTenantId } = detectTenant(request, hostname);

  // ============================================
  // API ROUTES — tenant only, no locale handling
  // ============================================
  if (pathname.startsWith('/api')) {
    // Admin panel access restriction for API routes. The content-engine adapter
    // (/api/admin/content/*) is Bearer-token authed and domain-independent, so
    // it's allowed on every tenant domain — the engine publishes per-tenant.
    if (pathname.startsWith('/api/admin') && !pathname.startsWith('/api/admin/content')) {
      const ADMIN_ALLOWED_TENANTS = ['default'];
      if (!ADMIN_ALLOWED_TENANTS.includes(tenantId)) {
        return NextResponse.json({ error: 'Admin access not available on this domain' }, { status: 403 });
      }
    }
    return createTenantResponse(request, tenantId, hostname, isPreviewMode, visitor);
  }

  // ============================================
  // ADMIN DASHBOARD SUBDOMAIN
  // ============================================

  if (isDashboardSubdomain) {
    // Serve the public invitation-acceptance page directly on the dashboard
    // host instead of rewriting it into the (nonexistent) /admin tree.
    if (!isInvitationAcceptPath(pathname) && !pathname.startsWith('/admin') && !pathname.startsWith('/api') && !pathname.startsWith('/_next') && !isStaticFile(pathname)) {
      const url = request.nextUrl.clone();
      url.pathname = pathname === '/' ? '/admin' : `/admin${pathname}`;
      if (!shouldRenderAdminPage(request, url.pathname)) {
        return applyTenantToResponse(adminSignInRewrite(request, visitor), tenantId, hostname, isPreviewMode);
      }
      const response = NextResponse.rewrite(url, { request: { headers: forwardedHeaders(request, visitor) } });
      return applyTenantToResponse(response, tenantId, hostname, isPreviewMode);
    }
  }

  // ============================================
  // REDIRECT MAIN DOMAIN /admin TO DASHBOARD SUBDOMAIN
  // ============================================
  if (!isDashboardSubdomain && isAdminPath(pathname)) {
    const dashboardUrl = resolveAdminRedirect(request, requestHost);
    if (dashboardUrl) {
      return NextResponse.redirect(dashboardUrl);
    }

    const ADMIN_ALLOWED_TENANTS = ['default'];
    if (ADMIN_ALLOWED_TENANTS.includes(tenantId)) {
      return NextResponse.json(
        { error: 'Admin access is not available on this host. Use the configured dashboard host.' },
        { status: 403 },
      );
    }
  }

  // ============================================
  // ADMIN PANEL ACCESS RESTRICTION (page routes)
  // ============================================
  if (isAdminPath(pathname)) {
    const ADMIN_ALLOWED_TENANTS = ['default'];
    if (!ADMIN_ALLOWED_TENANTS.includes(tenantId)) {
      const url = request.nextUrl.clone();
      url.pathname = '/';
      url.search = '';
      return NextResponse.redirect(url);
    }
  }

  // Admin pages served directly at /admin/* get the same session gate.
  if (isAdminPagePath(pathname) && !shouldRenderAdminPage(request, pathname)) {
    return applyTenantToResponse(adminSignInRewrite(request, visitor), tenantId, hostname, isPreviewMode);
  }

  // ============================================
  // WEBSITE STATUS CHECK
  // ============================================
  const websiteStatus = GLOBAL_COMING_SOON_MODE ? 'coming_soon' : getTenantWebsiteStatus(tenantId);

  if (websiteStatus !== 'active') {
    // Always allow admin paths
    if (isAdminPath(pathname)) {
      const response = createTenantResponse(request, tenantId, hostname, isPreviewMode, visitor);
      response.headers.set('x-website-status', websiteStatus);
      return response;
    }

    // Allow specific paths
    if (isAllowedInComingSoonMode(pathname)) {
      return createTenantResponse(request, tenantId, hostname, isPreviewMode, visitor);
    }

    // Determine redirect destination
    let redirectPath = '/coming-soon';
    if (websiteStatus === 'maintenance') redirectPath = '/maintenance';
    else if (websiteStatus === 'offline') redirectPath = '/offline';

    // Don't redirect if already on the status page
    if (pathname === redirectPath) {
      return createTenantResponse(request, tenantId, hostname, isPreviewMode, visitor);
    }

    // Redirect to status page
    const url = request.nextUrl.clone();
    url.pathname = redirectPath;
    if (isPreviewMode && previewTenantId) {
      url.searchParams.set('tenant', previewTenantId);
    }
    const redirectResponse = NextResponse.redirect(url);
    return applyTenantToResponse(redirectResponse, tenantId, hostname, isPreviewMode);
  }

  // ============================================
  // ADMIN ROUTES — bypass locale middleware (admin is English-only)
  // ============================================
  if (isAdminPath(pathname)) {
    return createTenantResponse(request, tenantId, hostname, isPreviewMode, visitor);
  }

  // ============================================
  // PAGE ROUTES — compose tenant + locale
  // ============================================

  // 1. Run next-intl middleware (handles locale detection and URL rewriting)
  const intlResponse = withoutLanguageCookieInBackground(request, intlMiddleware(request));

  // 2. If intlMiddleware issued a redirect, preserve the ?tenant= param so the
  //    next request can detect the preview tenant from the query string
  const isRedirect = intlResponse.status >= 300 && intlResponse.status < 400;
  if (isRedirect && previewTenantId) {
    const location = intlResponse.headers.get('location');
    if (location) {
      try {
        const redirectUrl = new URL(location, request.url);
        if (!redirectUrl.searchParams.has('tenant')) {
          redirectUrl.searchParams.set('tenant', previewTenantId);
          intlResponse.headers.set('location', redirectUrl.toString());
        }
      } catch { /* ignore malformed URLs */ }
    }
  }

  // 3. For non-redirect responses (rewrites / next), forward tenant info as
  //    REQUEST headers so server components can read them via headers().
  //    Next.js uses x-middleware-override-headers + x-middleware-request-* to
  //    pass custom request headers from middleware to server components.
  if (!isRedirect) {
    const existingOverrides = intlResponse.headers.get('x-middleware-override-headers') || '';
    const overrides = existingOverrides
      .split(',')
      .map(h => h.trim())
      .filter(Boolean);

    const tenantHeaders: [string, string][] = [
      ['x-tenant-id', tenantId],
      ['x-tenant-domain', hostname],
      [PAGE_PATH_HEADER, pathname],
    ];
    if (isPreviewMode) {
      tenantHeaders.push(['x-tenant-preview', 'true']);
    }
    // The edge's word for the visitor replaces any copy next-intl passed on from the
    // request; without a word, the copy is dropped.
    if (visitor) {
      tenantHeaders.push([EDGE_VISITOR_HEADER, visitor]);
    } else if (overrides.includes(EDGE_VISITOR_HEADER)) {
      overrides.splice(overrides.indexOf(EDGE_VISITOR_HEADER), 1);
      intlResponse.headers.delete(`x-middleware-request-${EDGE_VISITOR_HEADER}`);
    }

    for (const [name, value] of tenantHeaders) {
      if (!overrides.includes(name)) {
        overrides.push(name);
      }
      intlResponse.headers.set(`x-middleware-request-${name}`, value);
    }

    intlResponse.headers.set('x-middleware-override-headers', overrides.join(','));
  }

  // 4. Apply tenant cookies and response headers (public pages are eligible
  //    for host-keyed edge caching — pass the request so eligibility can be
  //    checked; admin/API/status flows above intentionally never cache)
  return applyTenantToResponse(intlResponse, tenantId, hostname, isPreviewMode, request);
}

// ============================================
// PROXY CONFIG
// ============================================

export const config = {
  matcher: [
    /*
     * Match all request paths except for:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public folder
     */
    '/((?!_next/static|_next/image|favicon.ico|public/).*)',
  ],
};
