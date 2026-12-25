import fs from 'node:fs';
import path from 'node:path';
import { flattenMessages, messagesFor, SITE_LOCALES, strictTranslator } from '@/test-support/realIntl';
import { getAuthorRouteSlug } from '@/lib/blogAuthors';

import { pageTitle, toursOf } from '@/lib/seo/pageTitle';

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const PAGES = ['tours', 'contact', 'privacy', 'terms', 'destinations', 'about', 'search', 'blog', 'faqs', 'careers', 'interests', 'login', 'signup', 'forgot', 'checkout'];

describe('page titles, headings and lists in every site language', () => {
  it.each(SITE_LOCALES.filter((locale) => locale !== 'en'))('%s has the same words as English, translated', (locale) => {
    for (const name of ['pageMeta', 'sitePages', 'blogList']) {
      const english = flattenMessages(messagesFor('en')[name]);
      const mine = flattenMessages(messagesFor(locale)[name]);
      expect(Object.keys(mine).sort()).toEqual(Object.keys(english).sort());
      for (const [key, text] of Object.entries(mine)) {
        expect({ key, brand: text.includes('{brand}') }).toEqual({ key, brand: english[key].includes('{brand}') });
        if (/title|description|Text$/i.test(key)) expect({ key, same: text === english[key] }).toEqual({ key, same: false });
      }
    }
    const t = strictTranslator(locale, 'sitePages');
    for (const count of [1, 2, 5, 11]) for (const key of ['experiences', 'interestsFound']) expect(t(key, { count })).not.toMatch(/[{}]/);
    expect(strictTranslator(locale, 'blogList')('list.articleCount', { count: 3, n: 3 })).toContain('3');
  });

  it.each(PAGES)('/%s takes its title from the language files and names the brand once', (page) => {
    const source = read(`app/[locale]/${page}/page.tsx`);
    expect(source).toContain(`pageWords('${page}',`);
    expect(source).toContain('title: words.title');
  });

  it('never builds a "| |" title from a brand suffix that brings its own separator', () => {
    expect(read('app/[locale]/layout.tsx')).toContain("titleSuffix.replace(/^[\\s|–-]+/, '')");
  });

  it('keeps German umlauts in the search page', () => {
    expect(messagesFor('de').searchPage).toMatchObject({ title: 'Finden Sie Ihr nächstes Abenteuer', clearAll: 'Alles löschen' });
  });

  it('links only to pages that exist', () => {
    // There is no /categories index; every category is listed on /interests.
    expect(fs.existsSync(path.join(process.cwd(), 'app/[locale]/categories/page.tsx'))).toBe(false);
    for (const file of ['components/AttractionPageTemplate.tsx', 'app/[locale]/categories/[slug]/CategoryPageClient.tsx', 'app/[locale]/categories/[slug]/page.tsx']) {
      expect(read(file)).not.toMatch(/(rootHref|url): '\/categories'/);
    }
    expect(getAuthorRouteSlug({ name: 'EEO Editorial Team' })).toMatch(/^[a-z0-9-]+$/);
    expect(read('app/[locale]/blog/[slug]/BlogPostClient.tsx')).toContain('getAuthorRouteSlug(author)');
  });

  it('names the brand once in a content page title, however the brand is stored', () => {
    const brand = { name: 'Hurghada Speedboat Adventures', seo: { titleSuffix: ' | Hurghada Speedboat' } };
    expect(pageTitle('Dolphin Tours | Hurghada Speedboat Adventures', brand)).toEqual({ absolute: 'Dolphin Tours | Hurghada Speedboat Adventures' });
    expect(pageTitle('Dolphin trips by HURGHADA SPEEDBOAT', brand)).toEqual({ absolute: 'Dolphin trips by HURGHADA SPEEDBOAT' });
    expect(pageTitle('Dolphin Tours', brand)).toBe('Dolphin Tours');
    expect(pageTitle('Dolphin Tours', null)).toBe('Dolphin Tours');
  });

  it('puts every content page title through the same rule', () => {
    for (const file of ['[slug]/TourDetailContent', 'attraction/[slug]/page', 'blog/[slug]/page', 'destinations/[slug]/page', 'categories/[slug]/page', 'interests/[slug]/page', 'tools/page']) {
      expect({ file, ruled: /title: pageTitle\(/.test(read(`app/[locale]/${file}.tsx`)) }).toEqual({ file, ruled: true });
    }
  });

  it('never says "Tours Tours"', () => {
    expect(['Safari', 'Walking Tours', 'Luxor Tour', 'Tagesausflüge', 'Quad Touren'].map(toursOf)).toEqual(['Safari Tours', 'Walking Tours', 'Luxor Tour', 'Tagesausflüge', 'Quad Touren']);
  });
});
