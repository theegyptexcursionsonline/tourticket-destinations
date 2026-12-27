import { defaultLocale, locales } from '@/i18n/config';

function normalizePath(path: string): string {
  const trimmed = path.trim();
  if (!trimmed || trimmed === '/') return '/';
  const rooted = `/${trimmed.replace(/^\/+|\/+$/g, '')}`;
  return stripLocalePrefix(rooted);
}

/**
 * Drop a leading `/{locale}` so this helper can never double a prefix.
 *
 * This codebase has produced `/de/de/...` before, by feeding an
 * already-localized path into a function that localizes. Callers pass a
 * locale-less path by convention, but convention is not a defence: the guard
 * belongs where the prefix is added.
 */
function stripLocalePrefix(path: string): string {
  const [, head, ...rest] = path.split('/');
  if (!head || !(locales as readonly string[]).includes(head)) return path;
  const remainder = rest.join('/');
  return remainder ? `/${remainder}` : '/';
}

/**
 * Build a locale-aware path without pinning it to one tenant domain.
 * The root locale layout supplies a request-derived metadataBase, so relative
 * URLs remain correct for every white-label host.
 */
export function localePath(locale: string, path: string): string {
  const normalizedPath = normalizePath(path);
  const prefix = locale === defaultLocale ? '' : `/${locale}`;
  return normalizedPath === '/' ? prefix || '/' : `${prefix}${normalizedPath}`;
}

/**
 * The canonical address and the language links of one page.
 *
 * `languages` are those the page is really written in; the site's own language
 * always counts. An address in another language still opens, with translated
 * menus around the original text: it is not announced as a translation, and it
 * names the original as the main address, because it repeats it.
 */
export function metadataAlternates(
  currentLocale: string,
  path: string,
  languages: readonly string[] = locales,
) {
  const written = locales.filter((locale) => locale === defaultLocale || languages.includes(locale));
  const own = (written as readonly string[]).includes(currentLocale) ? currentLocale : defaultLocale;
  return {
    canonical: localePath(own, path),
    // One language has no other to point to.
    ...(written.length > 1
      ? {
          languages: Object.fromEntries([
            ...written.map((locale) => [locale, localePath(locale, path)]),
            ['x-default', localePath(defaultLocale, path)],
          ]) as Record<string, string>,
        }
      : {}),
  };
}

const filled = (value: unknown): boolean => typeof value === 'string' && value.trim().length > 0;

/**
 * The languages a trip, place, category, page or article is written in: its
 * name and its text both have to be there. A lone translated title is not one.
 */
export function languagesOfRecord(record: { translations?: unknown } | null | undefined): string[] {
  const translations = record?.translations;
  if (!translations || typeof translations !== 'object') return [];
  return locales.filter((locale) => {
    const words = (translations as Record<string, Record<string, unknown> | undefined>)[locale];
    return Boolean(words)
      && (filled(words!.title) || filled(words!.name))
      && (filled(words!.description) || filled(words!.longDescription) || filled(words!.content));
  });
}
