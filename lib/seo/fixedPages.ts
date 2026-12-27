import { locales } from '@/i18n/config';
import { metadataAlternates } from '@/lib/i18n/metadataAlternates';

const ALL = locales;
/** Written once, in one language, whatever the menus around it say. */
const ONE = [] as const;

/**
 * Every fixed page that belongs in search results, with the languages its own
 * text is written in (read on the live sites, 27 Dec 2026). Translate a page
 * and add its language here in the same change. Trips, places, categories and
 * articles are not listed: they read theirs from the record. Accounts, checkout,
 * booking and status pages are left out on purpose, and so is a wrong address.
 */
export const FIXED_PAGE_LANGUAGES: Readonly<Record<string, readonly string[]>> = {
  '/': ALL,
  '/tours': ALL,
  '/destinations': ALL,
  '/interests': ALL,
  '/blog': ALL,
  '/search': ALL,
  '/about': ALL,
  '/contact': ALL,
  '/careers': ALL,
  '/faqs': ['en', 'de'],
  '/privacy': ONE,
  '/terms': ONE,
  '/egypt': ONE,
  '/tools': ONE,
  '/tools/trip-cost-calculator': ONE,
};

/** The page address the proxy saw, as a header for the server components. */
export const PAGE_PATH_HEADER = 'x-page-path';

/** Links for a fixed page; nothing for any other address. */
export function fixedPageLinks(locale: string, pagePath: string | null | undefined) {
  if (!pagePath) return undefined;
  const [, first, ...rest] = pagePath.split('/');
  const bare = (locales as readonly string[]).includes(first) ? `/${rest.join('/')}` : pagePath;
  const path = bare.replace(/\/+$/, '') || '/';
  const languages = Object.hasOwn(FIXED_PAGE_LANGUAGES, path) ? FIXED_PAGE_LANGUAGES[path] : undefined;
  return languages && metadataAlternates(locale, path, languages);
}
