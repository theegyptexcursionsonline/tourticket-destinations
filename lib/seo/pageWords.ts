import { getTranslations } from 'next-intl/server';

export type PageWordsKey =
  | 'tours' | 'contact' | 'privacy' | 'terms' | 'destinations' | 'about' | 'search' | 'blog'
  | 'faqs' | 'careers' | 'interests' | 'login' | 'signup' | 'forgot' | 'checkout';

/**
 * Browser and search-result title and description of a fixed page, in the page's
 * language. `title` already carries the brand, so it is absolute: the layout's own
 * "%s | brand" pattern would print the brand twice.
 */
export async function pageWords(page: PageWordsKey, brand: string) {
  const t = await getTranslations('pageMeta');
  const title = `${t(`${page}.title`)} | ${brand}`;
  return { title: { absolute: title }, shareTitle: title, description: t(`${page}.description`, { brand }) };
}
