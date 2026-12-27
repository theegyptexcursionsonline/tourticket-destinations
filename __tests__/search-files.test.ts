/** @jest-environment node */
// robots.txt and the site map answer for the site they are asked at.
import fs from 'node:fs';

let mockHost = 'localhost';
let mockStored: string | undefined = 'stored.example';
jest.mock('next/server', () => ({ NextResponse: class { constructor(private body: string) {} async text() { return this.body; } }, NextRequest: class {} }));
jest.mock('@/lib/tenant', () => ({
  getTenantDomainFromRequest: async () => mockHost,
  getTenantFromRequest: async () => 'brand',
  getTenantConfig: async () => (mockStored ? { domain: mockStored } : null),
}));

import { siteOrigin } from '@/lib/seo/siteOrigin';
import { GET as robots } from '@/app/robots.txt/route';

it.each([
  ['the site asked at', 'luxorexcursions.com', 'https://luxorexcursions.com'],
  ['with www', 'www.sharmausfluege.de', 'https://sharmausfluege.de'],
  ['a brand whose stored domain is another', 'kairoausfluege.de', 'https://kairoausfluege.de'],
  ['the hosting address', 'eeo-main.netlify.app', 'https://stored.example'],
  ['the staff host', 'dashboard.egypt-excursionsonline.com', 'https://stored.example'],
  ['a local copy', 'localhost:3000', 'https://stored.example'],
  ['nonsense', 'evil.example/<x>', 'https://stored.example'],
])('%s', async (_name, host, expected) => {
  mockHost = host;
  expect(await siteOrigin('stored.example')).toBe(expected);
});

it('robots.txt names the site’s own site map', async () => {
  mockHost = 'luxorexcursions.com';
  for (const stored of ['stored.example', undefined]) {
    mockStored = stored;
    const text = await (await robots({} as never)).text();
    expect(text).toContain('Sitemap: https://luxorexcursions.com/sitemap.xml');
    expect(text).not.toMatch(/stored\.example|egypt-excursionsonline\.com/);
  }
});

it('the proxy tells both files which brand is asked, before it lets files through', () => {
  const proxy = fs.readFileSync('proxy.ts', 'utf8');
  const brand = proxy.indexOf("if (pathname === '/robots.txt' || pathname === '/sitemap.xml')");
  expect(brand).toBeGreaterThan(0);
  expect(brand).toBeLessThan(proxy.indexOf('  if (isStaticFile(pathname)) {'));
});
