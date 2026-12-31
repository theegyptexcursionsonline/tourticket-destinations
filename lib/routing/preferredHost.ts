/**
 * One public address per site.
 *
 * These city sites answered on both the bare domain and its www twin, and each
 * copy named itself as the main address, so search engines saw two competing
 * sites with the same pages. The sitemap, robots.txt and the in-site links of
 * each of them already publish the bare domain (lib/seo/siteOrigin.ts), so the
 * bare domain is the one that stays and the www twin moves to it for good.
 *
 * The list is explicit on purpose: a site joins it only after both of its
 * addresses were checked live. Every other domain on this deployment keeps
 * answering exactly as before.
 */
const PREFERRED_HOSTS: Readonly<Record<string, string>> = {
  'www.aswanexcursions.com': 'aswanexcursions.com',
  'www.cairoexcursionsonline.com': 'cairoexcursionsonline.com',
  'www.dahabexcursions.com': 'dahabexcursions.com',
  'www.elgounaexcursions.com': 'elgounaexcursions.com',
  'www.hurghadaexcursionsonline.com': 'hurghadaexcursionsonline.com',
  'www.luxorexcursions.com': 'luxorexcursions.com',
  'www.makadibayexcursions.com': 'makadibayexcursions.com',
  'www.marsaalamexcursions.online': 'marsaalamexcursions.online',
  'www.sharmexcursionsonline.com': 'sharmexcursionsonline.com',
};

/**
 * Paths that keep answering on the address they were asked at, whatever the
 * language prefix in front of them.
 *
 * A sign-in, a basket and a booking live in the browser under the address they
 * were made at; moving the visitor mid-way would drop them. None of these is
 * in the sitemap or meant for search results, so leaving them where they are
 * costs nothing.
 *
 * - /api: payment and partner callbacks are sent to a fixed address and do not
 *   follow a redirect, and an open page still calls the address it was loaded from.
 * - /admin: staff routes keep their existing rules.
 * - /payment, /checkout, /cart: a purchase in progress.
 * - /booking, /bookings: a booking and its private reference.
 * - /user, /account, /profile, /wishlist: the signed-in account.
 * - /login, /signup, /forgot, /auth, /confirm-email, /accept-invitation,
 *   /redirecting, /unsubscribe: sign-in and one-time links.
 * - /_next: scripts and styles of a page that is already open.
 * - /.well-known and /.netlify: ownership and certificate checks are answered
 *   by the address being checked.
 */
const HOST_BOUND_PREFIXES = [
  '/api', '/admin',
  '/payment', '/checkout', '/cart',
  '/booking', '/bookings',
  '/user', '/account', '/profile', '/wishlist',
  '/login', '/signup', '/forgot', '/auth', '/confirm-email', '/accept-invitation',
  '/redirecting', '/unsubscribe',
  '/_next', '/.well-known', '/.netlify',
];

// Any two-letter language prefix, also one this site does not offer: when in
// doubt a path counts as host-bound and keeps its existing routing.
const LANGUAGE_PREFIX = /^\/[a-z]{2}(?:-[a-z]{2})?(?=\/|$)/;

// Old shared links to a trip. The storefront already sends them to the trip's
// root address; doing it in the same step avoids a second hop.
const LEGACY_TOUR_PATH = /^\/tours?\/([^/]+)\/?$/;

export interface PreferredHostRedirect {
  url: URL;
  status: 301;
}

function normalizeHost(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/\.$/, '');
}

/** The address a site is published under, or null when this host has no other. */
export function preferredHostFor(hostname: string): string | null {
  const host = normalizeHost(hostname);
  // Own-property lookup only: a host called "constructor" must not match.
  return Object.prototype.hasOwnProperty.call(PREFERRED_HOSTS, host) ? PREFERRED_HOSTS[host] : null;
}

function matchesHostBound(pathname: string): boolean {
  return HOST_BOUND_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/** True for a path that must stay on the address asked, with or without a language prefix. */
export function isHostBoundPath(pathname: string): boolean {
  // Collapse repeated slashes and case first: an odd spelling of a private
  // path is still that private path.
  const path = pathname.toLowerCase().replace(/\/{2,}/g, '/');
  return matchesHostBound(path) || matchesHostBound(path.replace(LANGUAGE_PREFIX, '') || '/');
}

/**
 * Where a public read of the retired address goes: the same path, language
 * prefix and query on the published address, in one permanent step.
 *
 * Only GET and HEAD move. A form post or any other write keeps its existing
 * routing, so no body and no session ever crosses to another address.
 *
 * Returns null for every host outside the list, for the published address
 * itself (so the two can never send visitors back and forth), for anything
 * that is not a read and for the host-bound paths above.
 */
export function preferredHostRedirect(
  hostname: string,
  pathname: string,
  search: string,
  method: string | null | undefined,
): PreferredHostRedirect | null {
  const preferredHost = preferredHostFor(hostname);
  if (!preferredHost) return null;

  // An unknown method is not assumed to be a read.
  const verb = (method || '').toUpperCase();
  if (verb !== 'GET' && verb !== 'HEAD') return null;
  if (isHostBoundPath(pathname)) return null;

  // The host is fixed first and the path assigned afterwards, so a path such as
  // "//elsewhere.example" stays a path and can never choose the destination.
  const url = new URL(`https://${preferredHost}`);
  const legacyTour = pathname.match(LEGACY_TOUR_PATH);
  url.pathname = legacyTour ? `/${legacyTour[1]}` : pathname;
  url.search = search;

  return { url, status: 301 };
}
