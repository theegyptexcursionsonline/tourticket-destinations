type Brand = { name?: string | null; seo?: { titleSuffix?: string | null } | null } | null | undefined;

/**
 * A content page's browser title. The layout adds the brand to a plain title; one that
 * already names it (typed by an editor, or generated with it) is kept as it is, so the
 * brand is never printed twice.
 */
export function pageTitle(title: string, brand: Brand): string | { absolute: string } {
  const names = [brand?.name, brand?.seo?.titleSuffix?.replace(/^[\s|–-]+/, '')]
    .map((name) => name?.trim().toLowerCase())
    .filter((name): name is string => Boolean(name));
  return names.some((name) => title.toLowerCase().includes(name)) ? { absolute: title } : title;
}

/** "Safari" becomes "Safari Tours"; "Walking Tours" already says it. */
export function toursOf(name: string): string {
  return /(tours?|touren|ausfl[uü]ge?)$/i.test(name.trim()) ? name.trim() : `${name.trim()} Tours`;
}
