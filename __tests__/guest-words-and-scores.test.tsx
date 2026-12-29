/**
 * What a guest is told must be true and in the page's language: no score nobody gave, no
 * assistant that cannot answer, no empty search answer without a word.
 */
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { flattenMessages, messagesFor, SITE_LOCALES, strictTranslator } from '@/test-support/realIntl';

let mockLocale = 'en';
jest.mock('next-intl', () => require('@/test-support/realIntl').realIntl(() => mockLocale));
jest.mock('@/i18n/navigation', () => ({ Link: ({ href, children, ...rest }: any) => <a href={href} {...rest}>{children}</a> }));
jest.mock('@/contexts/TenantContext', () => ({ useTenant: () => ({ tenant: { tenantId: 'luxor-excursions' }, getSiteName: () => 'Luxor Excursions' }) }));
jest.mock('@/hooks/useSettings', () => ({ useSettings: () => ({ formatPrice: (n: number) => `€${n}` }) }));
jest.mock('algoliasearch/lite', () => ({ liteClient: () => ({ search: jest.fn() }) }));
jest.mock('react-instantsearch', () => ({
  InstantSearch: ({ children }: any) => <>{children}</>, Index: () => null, Configure: () => null,
  useSearchBox: () => ({ refine: () => undefined }), useHits: () => ({ hits: [] }),
}));
jest.mock('framer-motion', () => {
  const plain = (tag: string) => ({ children, initial: _i, animate: _a, exit: _e, transition: _t, whileHover: _h, whileTap: _w, ...rest }: any) => React.createElement(tag, rest, children);
  return { AnimatePresence: ({ children }: any) => <>{children}</>, motion: new Proxy({}, { get: (_x, tag: string) => plain(tag) }) };
});

import HeaderSearchPanel from '@/components/search/HeaderSearchPanel';
import { kindsWithTrips } from '@/components/search/TripKinds';
import { assistantWidgetFor } from '@/lib/search/assistantWidget';
import { withProvenScore } from '@/lib/tours/ratingDisplay';

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
beforeEach(() => { mockLocale = 'en'; });

describe('guest words', () => {
  it.each(SITE_LOCALES)('%s has every word, with the same fill-ins', (locale) => {
    const english = flattenMessages(messagesFor('en').guest);
    const mine = flattenMessages(messagesFor(locale).guest);
    expect(Object.keys(mine)).toEqual(Object.keys(english));
    const names = (text: string) => [...new Set([...text.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]).filter((n) => /^[a-z]+$/.test(n) && english[Object.keys(english).find((k) => english[k].includes(`{${n}`)) ?? ''] ))].sort();
    for (const [key, text] of Object.entries(mine)) {
      const wanted = [...english[key].matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]);
      for (const name of new Set(wanted)) expect({ key, has: text.includes(`{${name}`) }).toEqual({ key, has: true });
      expect(names(text).length).toBeLessThanOrEqual(new Set(wanted).size + 1);
      if (locale === 'ar') expect({ key, arabic: /[؀-ۿ]/.test(text) }).toEqual({ key, arabic: true });
      if (locale === 'ru') expect({ key, russian: /[а-яё]/i.test(text) }).toEqual({ key, russian: true });
    }
    const t = strictTranslator(locale, 'guest');
    for (const count of [0, 1, 2, 3, 11, 100]) {
      expect(t('tripCount', { count })).not.toMatch(/[{}]/);
      expect(t('ratingAndReviews', { rating: 4.8, count })).not.toMatch(/[{}]/);
    }
  });
});

describe('scores', () => {
  it('drops the 4.5 every trip is created with, and keeps what guests gave', () => {
    expect(withProvenScore({ title: 'A', rating: 4.5 })).toMatchObject({ title: 'A', rating: undefined });
    expect(withProvenScore({ rating: 4.5, reviewCount: 0, reviews: [] }).rating).toBeUndefined();
    expect(withProvenScore({ rating: 4.6, reviews: ['r1', 'r2'] })).toMatchObject({ rating: 4.6, reviewCount: 2 });
    expect(withProvenScore({ rating: 4.6, reviewCount: 3 })).toMatchObject({ rating: 4.6, reviewCount: 3 });
  });

  it.each([
    'app/[locale]/HomePageServer.tsx', 'app/[locale]/tours/page.tsx', 'app/[locale]/categories/[slug]/page.tsx',
    'app/[locale]/destinations/[slug]/page.tsx', 'app/[locale]/attraction/[slug]/page.tsx', 'app/[locale]/category/[category-name]/page.tsx',
    'app/[locale]/egypt/page.tsx', 'app/[locale]/[slug]/TourDetailContent.tsx', 'app/api/tours/public/route.ts',
    'app/api/search/live/route.ts', 'app/api/search/tours/route.ts', 'lib/content/blogReader.ts',
  ])('%s sends its trips through the rule', (file) => {
    expect(read(file)).toMatch(/withProvenScore\(/);
  });

  it.each(['components/BookingSidebar.tsx', 'components/shared/TourCard.tsx', 'components/user/TourCard.tsx', 'components/DayTrips.tsx',
    'components/FeaturedToursServer.tsx', 'components/InterestLandingPage.tsx', 'app/api/interests/[slug]/route.ts', 'app/api/attraction-pages/[slug]/route.ts'])('%s never fills in a score, a count of reviews or a promise', (file) => {
    const source = read(file);
    expect(source).not.toMatch(/(\|\||\?\?|=|:) ['"]?4\.\d['"]?/);
    expect(source).not.toMatch(/bookings\.toLocaleString\(\)\} reviews/);
    expect(source).not.toMatch(/'(10K\+|Expert guide included|Entry tickets|Most Popular)'/);
  });
});

describe('the assistant', () => {
  it('is shown only for a brand that has its own', () => {
    expect(assistantWidgetFor('dahab-excursions', undefined)).toBeNull();
    expect(assistantWidgetFor('dahab-excursions', '{"dahab-excursions":"wgt_own1"}')).toBe('wgt_own1');
    expect(assistantWidgetFor('luxor-excursions', '{"dahab-excursions":"wgt_own1"}')).toBeNull();
    expect(assistantWidgetFor('dahab-excursions', 'not json')).toBeNull();
    expect(assistantWidgetFor('dahab-excursions', '{"dahab-excursions":"<script>"}')).toBeNull();
    expect(assistantWidgetFor(undefined, '{}')).toBeNull();
  });

  it.each(['components/HeroSection.tsx', 'components/search/HeaderSearchPanel.tsx', 'app/[locale]/destinations/DestinationsClientPage.tsx', 'app/[locale]/destinations/[slug]/DestinationPageClient.tsx'])(
    '%s no longer opens the chat whose provider refuses every question', (file) => {
      expect(read(file)).not.toMatch(/agent-studio|useChat|useTravelChat|AGENT_ID/);
    });
});

describe('the search under the header', () => {
  const answer = (data: unknown[]) => ({ ok: true, status: 200, json: async () => ({ success: true, data }) });
  const type = (text: string) => fireEvent.change(screen.getByRole('textbox'), { target: { value: text } });

  it('says when nothing was found, in the page language, and offers all trips', async () => {
    mockLocale = 'ar';
    global.fetch = jest.fn().mockResolvedValue(answer([])) as any;
    render(<HeaderSearchPanel isOpen onClose={jest.fn()} />);
    type('zzqxv');
    expect(screen.queryByRole('status')).toBeNull();
    const said = await screen.findByRole('status');
    expect(said).toHaveTextContent('zzqxv');
    expect(said).toHaveTextContent('لا توجد نتائج');
    expect(said.querySelector('a')).toHaveAttribute('href', '/tours');
  });

  it('does not call the next words "nothing found" before they were asked', async () => {
    let later: (value: unknown) => void = () => undefined;
    global.fetch = jest.fn().mockResolvedValueOnce(answer([])).mockReturnValueOnce(new Promise((r) => { later = r; })) as any;
    render(<HeaderSearchPanel isOpen onClose={jest.fn()} />);
    type('zzqxv');
    await screen.findByRole('status');
    type('karnak');
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
    await act(async () => { later(answer([{ _id: '1', slug: 'karnak', title: 'Karnak', tenantId: 'luxor-excursions', discountPrice: 35 }])); });
    expect(await screen.findByText('Karnak')).toBeInTheDocument();
    expect(screen.getByText('€35')).toBeInTheDocument();
  });

  it('offers the kinds of trip this site sells, and only those', () => {
    const kinds = [{ name: 'Temple Tours', slug: 'temple-tours', tourCount: 4 }, { name: 'Photography', slug: 'photography-tours', tourCount: 0 }];
    render(<HeaderSearchPanel isOpen onClose={jest.fn()} kinds={kinds} />);
    expect(screen.getByRole('link', { name: 'Temple Tours' })).toHaveAttribute('href', '/categories/temple-tours');
    expect(screen.queryByText('Photography')).toBeNull();
    expect(screen.queryByText('Diving')).toBeNull();
    expect(kindsWithTrips(undefined)).toEqual([]);
  });
});
