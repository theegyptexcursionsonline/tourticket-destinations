// A trip taken off sale kept its full page, price and booking button, and the
// home page search read a shared index: one network showed no trips at all, the
// other showed trips of other brands that led to "not found".
import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';

type Trip = { _id: string; slug: string; title: string; tenantId: string; isPublished: boolean; archivedAt: Date | null; destination: null; discountPrice: number };
const mockTrips: Trip[] = [];
/** Just enough of the database to answer the reads under test honestly. */
const mockMatches = (row: Record<string, unknown>, query: Record<string, unknown>): boolean => Object.entries(query).every(([key, want]) => {
  if (key === '$or') return (want as Record<string, unknown>[]).some((part) => mockMatches(row, part));
  if (key === '$and') return (want as Record<string, unknown>[]).every((part) => mockMatches(row, part));
  return (row[key] ?? null) === want;
});
jest.mock('@/lib/models/Tour', () => ({
  __esModule: true,
  default: {
    findOne: (query: Record<string, unknown>) => {
      const found = mockTrips.find((trip) => mockMatches(trip as never, query)) ?? null;
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.populate = () => chain;
      chain.lean = async () => found;
      return chain;
    },
  },
}));
function mockNothing() {
  const chain: Record<string, unknown> = {};
  chain.select = () => chain;
  chain.populate = () => chain;
  chain.lean = async () => null;
  return { __esModule: true, default: { findOne: () => chain } };
}
const mockPlaces: Trip[] = [];
jest.mock('@/lib/models/Destination', () => ({
  __esModule: true,
  default: {
    findOne: (query: Record<string, unknown>) => {
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.lean = async () => mockPlaces.find((place) => mockMatches(place as never, query)) ?? null;
      return chain;
    },
  },
}));
jest.mock('@/lib/models/Category', () => mockNothing());
jest.mock('@/lib/models/AttractionPage', () => mockNothing());
jest.mock('@/lib/dbConnect', () => ({ __esModule: true, default: async () => undefined }));
jest.mock('@/lib/tenant', () => ({
  getTenantFromRequest: async () => 'luxor-excursions',
  buildStrictTenantQuery: (query: Record<string, unknown>, tenantId: string) => ({ ...query, tenantId }),
}));
let mockLocale = 'en';
jest.mock('next-intl', () => ({
  useTranslations: (space: string) => (key: string, values: Record<string, string> = {}) => {
    const words = JSON.parse(jest.requireActual('node:fs').readFileSync(`${process.cwd()}/messages/${mockLocale}.json`, 'utf8'))[space];
    if (!words?.[key]) throw new Error(`missing ${mockLocale} ${space}.${key}`);
    return words[key].replace(/\{(\w+)\}/g, (_: string, name: string) => values[name]);
  },
}));

import { decideForSegment } from '@/lib/content/resolveContentBySlug';
import { filterSearchHitsByTenant, filterTourSearchHitsByTenant } from '@/lib/tenantSearchHitFilter';
import { findSiteTour, searchSiteTours } from '@/lib/search/searchSiteTours';
import { useSiteTourSearch } from '@/hooks/useSiteTourSearch';
import TourSearchStatus from '@/components/search/TourSearchStatus';

const trip = (over: Partial<Trip>): Trip => ({ _id: '1', slug: 'karnak', title: 'Karnak', tenantId: 'luxor-excursions', isPublished: true, archivedAt: null, destination: null, discountPrice: 35, ...over });
const answer = (body: unknown, ok = true) => ({ ok, json: async () => body }) as Response;
const mockFetch = jest.fn();

beforeEach(() => {
  mockTrips.length = 0;
  mockPlaces.length = 0;
  mockLocale = 'en';
  mockFetch.mockReset();
  global.fetch = mockFetch as unknown as typeof fetch;
});

describe('opening a trip', () => {
  it('shows a trip that is on sale', async () => {
    mockTrips.push(trip({}));
    await expect(decideForSegment('karnak', '', 'en')).resolves.toMatchObject({ action: 'render', match: { type: 'tour', slug: 'karnak' } });
  });

  it.each([
    ['unpublished', trip({ isPublished: false })],
    ['archived', trip({ isPublished: false, archivedAt: new Date() })],
    ['archived but still marked published', trip({ archivedAt: new Date() })],
    ['another brand’s', trip({ tenantId: 'sharm-excursions-online' })],
  ])('answers "not found" for one that is %s', async (_, hidden) => {
    mockTrips.push(hidden);
    await expect(decideForSegment('karnak', '', 'en')).resolves.toEqual({ action: 'notFound' });
  });

  it('opens a published place, and answers "not found" for a draft or an archived one', async () => {
    mockPlaces.push(trip({ slug: 'alexandria', title: 'Alexandria' }), trip({ slug: 'alexandria-copy', isPublished: false }), trip({ slug: 'old', archivedAt: new Date() }));
    await expect(decideForSegment('alexandria', 'destinations', 'en')).resolves.toMatchObject({ action: 'render', match: { type: 'destination' } });
    for (const hidden of ['alexandria-copy', 'old']) await expect(decideForSegment(hidden, 'destinations', 'en')).resolves.toEqual({ action: 'notFound' });
  });

  it('never picks the unpublished copy when two share an address', async () => {
    mockTrips.push(trip({ _id: 'draft', isPublished: false }), trip({ _id: 'live', title: 'Live' }));
    await expect(decideForSegment('karnak', '', 'en')).resolves.toMatchObject({ action: 'render' });
  });
});

describe('results that come from the shared index', () => {
  const brand = { tenantId: 'luxor-excursions' };
  const hits = [
    { slug: 'on-sale', title: 'On sale', isPublished: true, archivedAt: null, ...brand },
    { slug: 'draft', title: 'Draft', isPublished: false, ...brand },
    { slug: 'trash', title: 'Trash', isPublished: true, archivedAt: '2026-09-02', ...brand },
    { slug: 'elsewhere', title: 'Elsewhere', isPublished: true, tenantId: 'sharm-excursions-online' },
    { slug: 'no-brand', title: 'No brand', isPublished: true },
  ];
  it('keeps only this brand’s published ones', () => {
    expect(filterSearchHitsByTenant(hits, 'luxor-excursions').map((hit) => hit.slug)).toEqual(['on-sale']);
    expect(filterTourSearchHitsByTenant(hits, 'luxor-excursions').map((hit) => hit.slug)).toEqual(['on-sale']);
  });
});

describe('the search boxes', () => {
  it('asks this site, and names no brand itself', async () => {
    mockFetch.mockResolvedValue(answer({ success: true, data: [trip({})] }));
    await expect(searchSiteTours('  karnak & more ')).resolves.toHaveLength(1);
    expect(mockFetch.mock.calls[0][0]).toBe('/api/search/live?q=karnak%20%26%20more');
  });

  it('does not ask for a single letter', async () => {
    await expect(searchSiteTours('k')).resolves.toEqual([]);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it.each([
    ['an error answer', answer({ success: false }, false)],
    ['an answer without a list', answer({ success: true })],
  ])('treats %s as a failure, not as "none found"', async (_, given) => {
    mockFetch.mockResolvedValue(given);
    await expect(searchSiteTours('karnak')).rejects.toThrow('Trip search failed');
  });

  it('looks for a trip named in a chat answer by its title, then by its longer words', async () => {
    mockFetch.mockResolvedValueOnce(answer({ success: true, data: [] })).mockResolvedValueOnce(answer({ success: true, data: [trip({})] }));
    await expect(findSiteTour('A day at Karnak and Luxor Temple')).resolves.toMatchObject({ slug: 'karnak' });
    expect(decodeURIComponent(mockFetch.mock.calls[1][0])).toBe('/api/search/live?q=Karnak Luxor Temple');
  });

  function Box({ text }: { text: string }) {
    const search = useSiteTourSearch(text);
    return <><TourSearchStatus search={search} query={text} /><ul>{search.tours.map((tour) => <li key={tour._id}>{tour.title}</li>)}</ul></>;
  }

  it('says it is searching, then shows the trips', async () => {
    mockFetch.mockResolvedValue(answer({ success: true, data: [trip({})] }));
    render(<Box text="karnak" />);
    expect(screen.getByRole('status')).toHaveTextContent('Searching');
    expect(await screen.findByText('Karnak')).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it.each([
    ['en', 'No tours found for "zzz"', 'not working right now'], ['de', 'zzz', 'funktioniert gerade nicht'],
    ['fr', 'zzz', 'ne fonctionne pas'], ['es', 'zzz', 'no funciona'], ['ru', 'zzz', 'не работает'], ['ar', 'zzz', 'لا يعمل'],
  ])('tells "none found" from "not working" in %s', async (locale, none, broken) => {
    mockLocale = locale;
    mockFetch.mockResolvedValue(answer({ success: true, data: [] }));
    const first = render(<Box text="zzz" />);
    expect(await screen.findByTestId('tour-search-empty')).toHaveTextContent(none);
    first.unmount();
    mockFetch.mockRejectedValue(new Error('offline'));
    render(<Box text="zzz" />);
    expect(await screen.findByRole('alert')).toHaveTextContent(broken);
  });

  it('never shows the answer to an earlier text', async () => {
    let first: (value: Response) => void = () => undefined;
    mockFetch.mockImplementationOnce(() => new Promise((resolve) => { first = resolve; }));
    const { rerender } = render(<Box text="nile" />);
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
    mockFetch.mockResolvedValue(answer({ success: true, data: [trip({ title: 'Karnak' })] }));
    rerender(<Box text="karnak" />);
    expect(await screen.findByText('Karnak')).toBeInTheDocument();
    await act(async () => first(answer({ success: true, data: [trip({ _id: '2', title: 'Nile' })] })));
    expect(screen.queryByText('Nile')).toBeNull();
  });
});

it('no page reads trips straight from the shared index any more', () => {
  const read = (file: string) => jest.requireActual('node:fs').readFileSync(`${process.cwd()}/${file}`, 'utf8') as string;
  for (const file of ['components/HeroSection.tsx', 'components/Headersearch.tsx', 'components/Header.tsx', 'app/[locale]/destinations/[slug]/DestinationPageClient.tsx']) {
    const source = read(file);
    expect(source).not.toMatch(/<Index indexName=\{INDEX_TOURS\}/);
    expect(source).not.toMatch(/search\(\[\{\s*indexName: INDEX_TOURS/);
  }
  expect(read('app/[locale]/[slug]/TourDetailContent.tsx')).not.toMatch(/slug, (?:\.\.\.tenantFilter, )?\.\.\.NOT_ARCHIVED_FILTER/);
  expect(read('app/api/offers/tour/[tourId]/route.ts')).toContain('Tour.findOne(buildStrictTenantQuery({ _id: tourId, ...PUBLIC_CONTENT_FILTER }, requestTenantId))');
});

