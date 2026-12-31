/**
 * @jest-environment node
 *
 * One public address per site (lib/routing/preferredHost.ts): the www twin of
 * each listed city site moves to its bare domain in one permanent step, for
 * public reads only. Writes, private paths and every other site on the
 * deployment keep the routing they had.
 */
import { NextRequest } from 'next/server';
import { proxy } from '@/proxy';
import { isHostBoundPath, preferredHostFor, preferredHostRedirect } from '@/lib/routing/preferredHost';

jest.mock('next-intl/middleware', () => {
  const { NextResponse } = jest.requireActual('next/server');
  return {
    __esModule: true,
    default: () => (incoming: NextRequest) =>
      NextResponse.next({ request: { headers: new Headers(incoming.headers) } }),
  };
});

// Bare domain → the brand it must keep resolving to.
const SITES: ReadonlyArray<readonly [string, string]> = [
  ['aswanexcursions.com', 'aswan-excursions'],
  ['cairoexcursionsonline.com', 'cairo-excursions-online'],
  ['dahabexcursions.com', 'dahab-excursions'],
  ['elgounaexcursions.com', 'el-gouna'],
  ['hurghadaexcursionsonline.com', 'hurghada-excursions-online'],
  ['luxorexcursions.com', 'luxor-excursions'],
  ['makadibayexcursions.com', 'makadi-bay'],
  ['marsaalamexcursions.online', 'marsa-alam-excursions'],
  ['sharmexcursionsonline.com', 'sharm-excursions-online'],
];

// Both addresses of sites that are not part of this change.
const UNTOUCHED: ReadonlyArray<readonly [string, string]> = [
  ['hurghadaspeedboat.com', 'hurghada-speedboat'],
  ['www.hurghadaspeedboat.com', 'hurghada-speedboat'],
  ['egypt-excursionsonline.com', 'default'],
  ['www.egypt-excursionsonline.com', 'default'],
  ['marsaalamexcursions.com', 'marsa-alam-excursions'],
  ['www.marsaalamexcursions.com', 'marsa-alam-excursions'],
  ['www.hurghadatours.com', 'hurghada'],
  ['www.cairo-excursions.com', 'cairo'],
];

const ask = (url: string, init: { method?: string; host?: string } = {}) =>
  proxy(new NextRequest(url, {
    method: init.method ?? 'GET',
    headers: { host: init.host ?? new URL(url).host },
  }));

// The brand a passed-on request is served as: the header the server reads.
const brandOf = (response: Response) =>
  response.headers.get('x-middleware-request-x-tenant-id') ?? response.headers.get('x-tenant-id');

describe('the www twin moves to the published address', () => {
  it.each(SITES)('www.%s keeps path, language and query in one permanent step', async (domain) => {
    const response = await ask(`https://www.${domain}/de/about?ref=mail&utm_source=a%20b&x=1`);

    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe(
      `https://${domain}/de/about?ref=mail&utm_source=a%20b&x=1`,
    );
    // A move carries no brand, no cookie and no page.
    expect(response.headers.get('x-tenant-id')).toBeNull();
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it.each(SITES)('www.%s home, sitemap and robots file all move', async (domain) => {
    for (const path of ['/', '/sitemap.xml', '/robots.txt', '/ar', '/images/logo.png']) {
      const response = await ask(`https://www.${domain}${path}`);
      expect(response.status).toBe(301);
      expect(response.headers.get('location')).toBe(`https://${domain}${path}`);
    }
  });

  it('answers the same whatever the case, trailing dot or port of the host asked', async () => {
    for (const host of ['WWW.LuxorExcursions.com', 'www.luxorexcursions.com.', 'www.luxorexcursions.com:443']) {
      const response = await ask('https://www.luxorexcursions.com/blog?page=2', { host });
      expect(response.status).toBe(301);
      expect(response.headers.get('location')).toBe('https://luxorexcursions.com/blog?page=2');
    }
  });

  it('sends an old shared trip link straight to its final address, without a second hop', async () => {
    for (const path of ['/tours/nile-cruise', '/tour/nile-cruise', '/tours/nile-cruise/']) {
      const response = await ask(`https://www.aswanexcursions.com${path}?d=2027-01-05`);
      expect(response.status).toBe(301);
      expect(response.headers.get('location')).toBe('https://aswanexcursions.com/nile-cruise?d=2027-01-05');
    }
  });

  it('moves a HEAD the same way as a GET', async () => {
    const head = await ask('https://www.dahabexcursions.com/contact?x=1', { method: 'HEAD' });
    expect(head.status).toBe(301);
    expect(head.headers.get('location')).toBe('https://dahabexcursions.com/contact?x=1');
  });

  it('cannot be steered to another site by the path or the query', async () => {
    const response = await ask('https://www.elgounaexcursions.com//other.example/%2e%2e?next=https://other.example');
    const location = new URL(response.headers.get('location') as string);

    expect(response.status).toBe(301);
    expect(location.origin).toBe('https://elgounaexcursions.com');
    expect(location.search).toBe('?next=https://other.example');
  });
});

describe('the published address never moves', () => {
  it.each(SITES)('%s serves its own brand with no redirect', async (domain, tenantId) => {
    for (const path of ['/', '/de/about?x=1', '/sitemap.xml', '/robots.txt', '/api/tours?limit=3']) {
      const response = await ask(`https://${domain}${path}`);
      expect(response.status).toBe(200);
      expect(response.headers.get('location')).toBeNull();
      expect(brandOf(response)).toBe(tenantId);
    }
  });

  it.each(SITES)('following www.%s ends after exactly one hop', async (domain) => {
    const first = await ask(`https://www.${domain}/blog?page=2`);
    const second = await ask(first.headers.get('location') as string);

    expect(second.status).toBe(200);
    expect(second.headers.get('location')).toBeNull();
  });
});

describe('writes never cross to another address', () => {
  it.each(SITES)('www.%s answers a write itself, as its own brand', async (domain, tenantId) => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
      for (const path of ['/contact', '/de/contact?x=1', '/', '/nile-cruise']) {
        const response = await ask(`https://www.${domain}${path}`, { method });
        expect(response.status).toBe(200);
        expect(response.headers.get('location')).toBeNull();
        expect(brandOf(response)).toBe(tenantId);
      }
    }
  });

  it('does not treat a missing or unknown method as a read', () => {
    for (const method of [undefined, null, '', 'POST', 'post', 'PROPFIND']) {
      expect(preferredHostRedirect('www.luxorexcursions.com', '/about', '', method)).toBeNull();
    }
    expect(preferredHostRedirect('www.luxorexcursions.com', '/about', '', 'get')?.status).toBe(301);
  });
});

// Private pages, each also behind every language prefix the site offers.
const PRIVATE_PAGES = [
  '/login', '/login?next=%2Fuser%2Fbookings', '/signup', '/forgot', '/forgot/reset?token=abc',
  '/auth/callback?code=abc', '/confirm-email?token=abc', '/accept-invitation?token=abc',
  '/redirecting', '/unsubscribe?token=abc',
  '/user', '/user/bookings', '/user/profile', '/account', '/profile', '/bookings', '/wishlist',
  '/cart', '/checkout', '/checkout?step=2', '/payment/success?ref=EEO-1',
  '/booking/verify/EEO-12345', '/booking/verify?ref=EEO-12345',
];
const LANGUAGES = ['', '/en', '/ar', '/es', '/fr', '/ru', '/de'];

describe('private pages keep their existing routing', () => {
  it.each(SITES)('www.%s serves sign-in, account, basket, checkout, payment and booking itself', async (domain, tenantId) => {
    for (const language of LANGUAGES) {
      for (const page of PRIVATE_PAGES) {
        for (const method of ['GET', 'HEAD', 'POST']) {
          const response = await ask(`https://www.${domain}${language}${page}`, { method });
          expect(response.status).toBe(200);
          expect(response.headers.get('location')).toBeNull();
          expect(brandOf(response)).toBe(tenantId);
        }
      }
    }
  });

  it.each(SITES)('www.%s staff paths keep the rule they had: back to the same host, never across', async (domain) => {
    for (const path of ['/admin', '/admin/bookings?x=1']) {
      const response = await ask(`https://www.${domain}${path}`);
      expect(response.status).toBe(307);
      expect(response.headers.get('location')).toBe(`https://www.${domain}/`);
    }
  });

  it('recognises a private path under odd spellings, and only a whole segment', () => {
    for (const path of ['/Login', '/DE/Checkout', '//checkout', '/de//cart', '/pt-br/login', '/it/user/bookings', '/cart/']) {
      expect(isHostBoundPath(path)).toBe(true);
    }
    // Public pages whose names merely begin like a private one still move.
    for (const path of ['/', '/de', '/about', '/de/about', '/cart-tours', '/booking-tips', '/user-guide',
      '/blog/login-help', '/tours', '/destinations/cairo', '/sitemap.xml', '/robots.txt']) {
      expect(isHostBoundPath(path)).toBe(false);
    }
  });
});

describe('host-bound paths answer where they were asked', () => {
  it.each(SITES)('www.%s APIs stay on www and keep their own brand', async (domain, tenantId) => {
    for (const [path, method] of [
      ['/api/tours?limit=3', 'GET'],
      ['/api/auth/login', 'POST'],
      ['/api/webhooks/stripe', 'POST'],
      ['/api', 'GET'],
    ] as const) {
      const response = await ask(`https://www.${domain}${path}`, { method });
      expect(response.status).toBe(200);
      expect(response.headers.get('location')).toBeNull();
      expect(response.headers.get('x-tenant-id')).toBe(tenantId);
    }
  });

  it('staff APIs stay closed on a brand address, www or not', async () => {
    for (const host of ['www.sharmexcursionsonline.com', 'sharmexcursionsonline.com']) {
      const response = await ask(`https://${host}/api/admin/tours`);
      expect(response.status).toBe(403);
      expect(response.headers.get('location')).toBeNull();
    }
  });

  it('leaves ownership checks and loaded assets on the address asked', () => {
    for (const path of ['/.well-known/assetlinks.json', '/.netlify/functions/x', '/_next/data/build/x.json']) {
      expect(preferredHostRedirect('www.luxorexcursions.com', path, '', 'GET')).toBeNull();
    }
    // A page whose name merely starts like one of them still moves.
    expect(preferredHostRedirect('www.luxorexcursions.com', '/apis-and-tours', '', 'GET')?.url.href)
      .toBe('https://luxorexcursions.com/apis-and-tours');
  });
});

describe('sites outside the list are untouched', () => {
  it.each(UNTOUCHED)('%s keeps answering under its own name as %s', async (host, tenantId) => {
    for (const path of ['/', '/de/about?x=1', '/sitemap.xml', '/robots.txt', '/api/tours']) {
      const response = await ask(`https://${host}${path}`);
      expect(response.status).toBe(200);
      expect(response.headers.get('location')).toBeNull();
      expect(brandOf(response)).toBe(tenantId);
    }
  });

  it('keeps the old trip-link step on its own host for sites outside the list', async () => {
    const response = await ask('https://www.hurghadaspeedboat.com/tours/orange-bay?d=1');
    expect(response.status).toBe(308);
    expect(response.headers.get('location')).toBe('https://www.hurghadaspeedboat.com/orange-bay?d=1');
  });

  it('does not move staff hosts, preview hosts, local copies or look-alike names', () => {
    for (const host of [
      'dashboard.egypt-excursionsonline.com',
      'main--egyptexcursions.netlify.app',
      'localhost',
      'www.localhost',
      'www.www.luxorexcursions.com',
      'm.luxorexcursions.com',
      'www.luxorexcursions.com.other.example',
      'luxorexcursions.com',
      'constructor',
      '',
    ]) {
      expect(preferredHostFor(host)).toBeNull();
      expect(preferredHostRedirect(host, '/de/about', '?x=1', 'GET')).toBeNull();
    }
  });
});

describe('each www twin moves only to its own site', () => {
  it('never names another brand as the destination', () => {
    const destinations = SITES.map(([domain]) => preferredHostFor(`www.${domain}`));

    expect(destinations).toEqual(SITES.map(([domain]) => domain));
    expect(new Set(destinations).size).toBe(SITES.length);
    // A destination is never itself a host that moves: no chain, no loop.
    for (const destination of destinations) {
      expect(preferredHostFor(destination as string)).toBeNull();
    }
  });
});
