import fs from 'node:fs';
import path from 'node:path';
import { findHardCodedCopy } from '@/test-support/hardCodedCopy';
import { flattenMessages, messagesFor, SITE_LOCALES, strictTranslator } from '@/test-support/realIntl';
import { formatDuration } from '@/lib/i18n/displayValues';
import { faqsFor } from '@/lib/content/faqs';

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

describe('words a visitor reads or hears outside checkout', () => {
  it.each(SITE_LOCALES)('%s has every word, well formed', (locale) => {
    const english = flattenMessages(messagesFor('en').ui);
    const mine = flattenMessages(messagesFor(locale).ui);
    expect(Object.keys(mine).sort()).toEqual(Object.keys(english).sort());
    const names = (text: string) => [...new Set([...text.matchAll(/\{(\w+)[,}]/g)].map((match) => match[1]))].filter((name) => ['tours', 'places', 'shown', 'total', 'percent', 'name', 'number', 'term', 'count'].includes(name)).sort();
    for (const [key, text] of Object.entries(mine)) {
      expect({ key, names: names(text) }).toEqual({ key, names: names(english[key]) });
      if (locale === 'ar') expect({ key, arabic: /[؀-ۿ]/.test(text) }).toEqual({ key, arabic: true });
      if (locale === 'ru') expect({ key, russian: /[а-яё]/i.test(text) }).toEqual({ key, russian: true });
    }
    const t = strictTranslator(locale, 'ui');
    for (const count of [1, 2, 3, 8, 23]) expect(t('toursText', { tours: count, places: count })).not.toMatch(/[{}]/);
  });

  it.each([
    'app/[locale]/tours/ToursClientPage.tsx',
    'app/[locale]/faqs/FAQsClientPage.tsx',
    'components/navigation/ContentBreadcrumbs.tsx',
    'components/navigation/InternalLinkBlock.tsx',
  ])('%s holds no wording of its own', (file) => {
    const found = findHardCodedCopy(file, read(file)).map(({ text }) => text)
      // Picture descriptions of a decorative background, the default titles matched against, and style values.
      .filter((text) => !/^Abstract dark background$|^(Top attraction categories|Popular attractions|Top Attractions in Egypt|Tours in Egypt|Things to do in Egypt|Explore Egypt)$/.test(text))
      .filter((text) => !/\b(bg|text|flex|px|py|border|hover|grid|rounded|transition)-|^smooth$/.test(text));
    expect(found).toEqual([]);
  });

  it.each(['components/Header.tsx', 'components/Headersearch.tsx', 'components/Footer.tsx', 'components/BookingSidebar.tsx', 'app/[locale]/[slug]/TourDetailClientPage.tsx'])('%s names its buttons in the page language', (file) => {
    expect(read(file).match(/aria-label="[A-Z][^"]*"/g) ?? []).toEqual([]);
  });

  it('says in the page language that an option has no extras', () => {
    expect(read('components/BookingSidebar.tsx')).toContain("{ui('noExtras')}");
    expect(read('components/BookingSidebar.tsx')).not.toContain('No add-ons are available');
    const words = SITE_LOCALES.map((locale) => strictTranslator(locale, 'ui')('noExtras'));
    expect(new Set(words).size).toBe(SITE_LOCALES.length);
  });

  it('keeps questions and answers on one side, whatever the page direction', () => {
    const block = read('app/[locale]/faqs/FAQsClientPage.tsx').match(/<div[^>]*lang=\{faqs\.language\}[^>]*>/)?.[0];
    expect(block).toContain('dir="ltr"');
    expect(block).toContain('text-left');
    expect(block).not.toContain('text-start');
  });

  it('never prints an escaped character on the trip page', () => {
    expect(read('app/[locale]/[slug]/TourDetailClientPage.tsx')).not.toMatch(/["'][^"'\n]*&(apos|amp|quot);[^"'\n]*["']/);
  });

  it('writes a range of hours or days in the page language', () => {
    expect(formatDuration('5-6 hours', 'de')).toBe('5-6 Stunden');
    expect(formatDuration('5 - 6 hours', 'ar')).toBe('5-6 ساعات');
    expect(formatDuration('2 to 3 days', 'fr')).toBe('2-3 jours');
    expect(formatDuration('6-7 hours', 'ru')).toBe('6-7 часов');
    expect(formatDuration('1-2 hours', 'ar')).toBe('1-2 hours');
    expect(formatDuration('Half day', 'de')).toBe('Half day');
    expect(formatDuration('8 hours', 'es')).toBe('8 horas');
  });

  it('says which currency the card is charged in, as checkout does', () => {
    expect(JSON.stringify(faqsFor('en'))).toContain('charged in US dollars');
    expect(JSON.stringify(faqsFor('de'))).toContain('in US-Dollar belastet');
    expect(JSON.stringify([faqsFor('en'), faqsFor('de')])).not.toMatch(/in your chosen currency|von Ihnen gewählten Währung/);
  });

  it('shows German questions in German, and marks the English ones as English elsewhere', () => {
    expect(faqsFor('de').language).toBe('de');
    expect(faqsFor('ar').language).toBe('en');
    const [en, de] = [faqsFor('en').categories, faqsFor('de').categories];
    expect(de.map((group) => group.faqs.length)).toEqual(en.map((group) => group.faqs.length));
    expect(read('app/[locale]/faqs/FAQsClientPage.tsx')).toContain('lang={faqs.language}');
  });
});
