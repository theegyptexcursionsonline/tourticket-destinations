import { render, screen } from '@testing-library/react';

let mockConfig: unknown = null;
jest.mock('next/navigation', () => ({
  useParams: () => ({ tenantId: 'brand' }),
  useRouter: () => ({ push: jest.fn(), refresh: jest.fn() }),
  notFound: () => { throw new Error('not found'); },
}));
jest.mock('@/components/admin/withAuth', () => ({ __esModule: true, default: (page: unknown) => page }));
jest.mock('next/headers', () => ({ headers: async () => new Map() }));
jest.mock('next-intl/server', () => ({ getMessages: async () => ({}) }));
jest.mock('@/lib/tenant', () => ({ getTenantFromRequest: async () => 'brand', getTenantPublicConfig: async () => mockConfig }));
jest.mock('@/i18n/routing', () => ({ routing: { locales: ['en'] }, isRtlLocale: () => false }));
jest.mock('@/i18n/navigation', () => ({ Link: () => null, useRouter: () => ({}), usePathname: () => '/' }));

import EditTenantPage from '@/app/admin/tenants/[tenantId]/page';

it('offers only the visibility setting that works', async () => {
  global.fetch = jest.fn(async () => ({
    ok: true,
    json: async () => ({ success: true, data: { tenantId: 'brand', name: 'Brand', domain: 'brand.example', domains: [], isActive: true, isDefault: false, websiteStatus: 'active' } }),
  })) as unknown as typeof fetch;
  render(<EditTenantPage />);
  expect(await screen.findByText('Active (website is live)')).toBeTruthy();
  expect(screen.getByText(/visitors see a “coming soon” page/)).toBeTruthy();
  expect(screen.queryByText('Website Status')).toBeNull();
  expect(screen.queryByText('Maintenance')).toBeNull();
  expect(screen.queryByText('Offline')).toBeNull();
});

it('a brand that is not active shows the coming soon page, never the website', async () => {
  const { default: LocaleLayout } = await import('@/app/[locale]/layout');
  const page = await LocaleLayout({ children: 'THE WEBSITE', params: Promise.resolve({ locale: 'en' }) });
  const body = page.props.children;
  expect(body.props.children.type.name).toBe('ComingSoonPage');
  expect(JSON.stringify(page.props)).not.toContain('THE WEBSITE');
});
