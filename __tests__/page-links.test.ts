/** @jest-environment node */
// Each page names its own address, and only the languages it is really written in.
import fs from 'node:fs';
import path from 'node:path';
import { defaultLocale, locales } from '@/i18n/config';
import { languagesOfRecord, metadataAlternates } from '@/lib/i18n/metadataAlternates';
import { FIXED_PAGE_LANGUAGES, fixedPageLinks } from '@/lib/seo/fixedPages';

const other = locales.find((locale) => locale !== defaultLocale)!;
const read = (file: string) => fs.readFileSync(file, 'utf8');

it('a page in every language: its own address and one link per language, the site’s own without a prefix', () => {
  const links = fixedPageLinks(other, `/${other}/tours`)!;
  expect(links.canonical).toBe(`/${other}/tours`);
  expect(links.languages).toEqual({
    ...Object.fromEntries(locales.map((locale) => [locale, locale === defaultLocale ? '/tours' : `/${locale}/tours`])),
    'x-default': '/tours',
  });
  expect(Object.values(links.languages!)).not.toContain(`/${defaultLocale}/tours`);
});

it('the home page, with and without a language', () => {
  expect(fixedPageLinks(defaultLocale, '/')!.canonical).toBe('/');
  expect(fixedPageLinks(other, `/${other}`)!.canonical).toBe(`/${other}`);
});

it('a page written once names no other language, and its copies name the original', () => {
  for (const locale of locales) {
    expect(fixedPageLinks(locale, locale === defaultLocale ? '/privacy' : `/${locale}/privacy`)).toEqual({ canonical: '/privacy' });
  }
});

it('a page in some languages names exactly those', () => {
  const links = fixedPageLinks('de', '/de/faqs')!;
  expect(Object.keys(links.languages!).sort()).toEqual(['de', 'en', 'x-default']);
  expect(links.canonical).toBe(defaultLocale === 'de' ? '/faqs' : '/de/faqs');
  expect(fixedPageLinks('ar', '/ar/faqs')!.canonical).toBe('/faqs');
});

it('says nothing for private pages, unknown addresses and nonsense', () => {
  for (const address of ['/checkout', '/login', '/user/bookings', '/confirm-email', '/no-such-page', '/a-trip', '/constructor', '/__proto__', '', null, undefined]) {
    expect([address, fixedPageLinks(defaultLocale, address)]).toEqual([address, undefined]);
  }
});

it('reads a record’s languages from the texts it holds', () => {
  const full = { title: 'T', description: 'D' };
  expect(languagesOfRecord({ translations: { fr: full, ar: { name: 'N', content: 'C' }, es: { title: 'only a title' }, ru: { title: ' ', description: 'D' }, xx: full } }).sort()).toEqual(['ar', 'fr']);
  expect([languagesOfRecord({}), languagesOfRecord(null), languagesOfRecord({ translations: 'x' })]).toEqual([[], [], []]);
  expect(metadataAlternates('fr', '/boat', ['fr'])).toEqual({ canonical: '/fr/boat', languages: { [defaultLocale]: '/boat', fr: '/fr/boat', 'x-default': '/boat' } });
  expect(metadataAlternates('ru', '/boat', ['fr']).canonical).toBe('/boat');
});

it('no second list of languages is sent in the answer’s header', () => {
  expect(read('i18n/routing.ts')).toContain('  alternateLinks: false,');
});

// A new page has to be placed on purpose: in the table, with its record, or out of search.
const FROM_RECORD = ['/[slug]', '/[slug]/[child]', '/tour/[slug]', '/experience/[slug]', '/destination/[slug]', '/destinations/[slug]', '/categories/[slug]',
  '/category/[category-name]', '/attraction/[slug]', '/interests/[slug]', '/blog/[slug]', '/author/[slug]', '/tools/[tool]'];
const NOT_FOR_SEARCH = ['/accept-invitation', '/booking/verify/[reference]', '/checkout', '/checkout/return', '/coming-soon', '/confirm-email', '/forgot', '/login', '/signup', '/unsubscribe/[token]',
  '/maintenance', '/offline', '/offer/[token]', '/redirecting', '/user/bookings', '/user/bookings/[id]', '/user/dashboard', '/user/favorites', '/user/profile'];
it('every page of the site is accounted for', () => {
  const pages = (folder: string): string[] => fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => (
    entry.isDirectory() ? pages(path.join(folder, entry.name)) : entry.name === 'page.tsx' ? [folder.replace('app/[locale]', '') || '/'] : []));
  const unplaced = pages('app/[locale]').filter((page) => !Object.hasOwn(FIXED_PAGE_LANGUAGES, page) && !FROM_RECORD.includes(page) && !NOT_FOR_SEARCH.includes(page));
  expect(unplaced).toEqual([]);
});

it('no page writes its links by hand, and the proxy hands the address on', () => {
  const sources = (folder: string): string[] => fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => (
    entry.isDirectory() ? (entry.name === '__tests__' ? [] : sources(path.join(folder, entry.name))) : /\.tsx?$/.test(entry.name) ? [path.join(folder, entry.name)] : []));
  const byHand = sources('app').filter((file) => /canonical: ['"`]|alternates: \{|hreflang/i.test(read(file).replace(/\/\/.*/g, '')));
  expect(byHand).toEqual([]);
  expect(read('proxy.ts')).toContain('[PAGE_PATH_HEADER, pathname]');
});
