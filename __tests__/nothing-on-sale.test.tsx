/** A kind of trip with nothing on sale offers what the site does sell, and is not sent to search engines. */
import React from 'react';
import { render, screen } from '@testing-library/react';

jest.mock('next-intl', () => require('@/test-support/realIntl').realIntl(() => 'en'));
jest.mock('@/i18n/navigation', () => ({ Link: ({ href, children, ...rest }: any) => <a href={href} {...rest}>{children}</a> }));
jest.mock('@/contexts/TenantContext', () => ({ useTenant: () => ({ tenantId: 'x', tenant: null, getSiteName: () => 'X' }) }));
jest.mock('@/hooks/useSettings', () => ({ useSettings: () => ({ formatPrice: (n: number) => `$${n}` }) }));
jest.mock('@/components/Header', () => () => null);
jest.mock('@/components/Footer', () => () => null);
jest.mock('@/components/BookingSidebar', () => () => null);
jest.mock('@/components/RelatedInterests', () => () => null);
jest.mock('@/lib/dbConnect', () => jest.fn());
jest.mock('@/lib/seo/siteOrigin', () => ({ siteOrigin: async () => 'https://x.test' }));
jest.mock('@/lib/tenant', () => ({
  getTenantFromRequest: async () => 'x',
  getTenantConfig: async () => ({ domain: 'x.test' }),
  getTenantByDomain: async () => null,
  getTenantDomainFromRequest: async () => 'x.test',
}));

const mockFound: Record<string, any> = {};
function mockModel(name: string) { return {
  __esModule: true,
  default: {
    find: () => ({
      select: () => ({
        lean: () => (mockFound[name] instanceof Error ? Promise.reject(mockFound[name]) : Promise.resolve(mockFound[name] ?? [])),
      }),
    }),
  },
}; }
jest.mock('@/lib/models/Tour', () => mockModel('tours'));
jest.mock('@/lib/models/Destination', () => mockModel('places'));
jest.mock('@/lib/models/Category', () => mockModel('kinds'));
jest.mock('@/lib/models/Blog', () => mockModel('blogs'));
jest.mock('@/lib/models/AttractionPage', () => mockModel('pages'));

import CategoryPageClient from '@/app/[locale]/categories/[slug]/CategoryPageClient';
import sitemap from '@/app/sitemap';

const kind = { _id: 'k1', name: 'Nightlife', slug: 'nightlife', description: 'Evenings out' } as any;
const trip = { _id: 't1', title: 'Boat trip', slug: 'boat-trip', image: '/b.jpg', duration: '2 hours', discountPrice: 30 } as any;

it('shows the trips that can be booked, and no empty figures', () => {
  const { container } = render(<CategoryPageClient category={kind} categoryTours={[]} otherTours={[trip]} />);
  expect(screen.getByText('Boat trip')).toBeInTheDocument();
  expect(screen.getByText('No trips of this kind right now')).toBeInTheDocument();
  expect(container).not.toHaveTextContent('0+ Tours');
  expect(container).not.toHaveTextContent('Price Range');
  expect(container.querySelector('.fill-current.text-yellow-500')).toBeNull();
});

it('shows the figures again once the kind has a trip', () => {
  const { container } = render(<CategoryPageClient category={kind} categoryTours={[trip]} />);
  expect(container).toHaveTextContent('1+ Tours');
  expect(container).toHaveTextContent('Price Range');
  expect(screen.queryByText('No trips of this kind right now')).toBeNull();
});

const listed = async () => (await sitemap()).map((entry) => entry.url);

beforeEach(() => {
  mockFound.tours = [{ slug: 'boat-trip', destination: 'p1', category: ['k2'] }];
  mockFound.places = [{ _id: 'p1', slug: 'marina' }, { _id: 'p2', slug: 'empty-reef' }];
  mockFound.kinds = [{ _id: 'k1', slug: 'nightlife' }, { _id: 'k2', slug: 'boats' }];
});

it('lists only places and kinds with a trip', async () => {
  const urls = await listed();
  expect(urls).toEqual(expect.arrayContaining(['https://x.test/boat-trip', 'https://x.test/destinations/marina', 'https://x.test/categories/boats']));
  expect(urls).not.toContain('https://x.test/destinations/empty-reef');
  expect(urls).not.toContain('https://x.test/categories/nightlife');
});

it('takes nothing out when the trips could not be read', async () => {
  mockFound.tours = new Error('no database');
  expect(await listed()).toEqual(expect.arrayContaining(['https://x.test/destinations/empty-reef', 'https://x.test/categories/nightlife']));
});
