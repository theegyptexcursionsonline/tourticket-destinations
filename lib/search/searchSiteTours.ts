/**
 * Trips for a search box, from this site's own search (/api/search/live).
 *
 * The shared search index holds every brand's trips and names the brand on few
 * of them, so a browser reading it either showed other brands' trips or, once
 * filtered, none at all. This endpoint takes the brand from the host and
 * returns published trips only, whatever any stored index or price summary says.
 */
export interface SiteTourHit {
  _id?: string;
  slug?: string;
  title?: string;
  image?: string;
  location?: string;
  duration?: string;
  price?: number;
  discountPrice?: number;
  rating?: number;
}

export async function searchSiteTours(query: string, signal?: AbortSignal): Promise<SiteTourHit[]> {
  const wanted = query.trim();
  if (wanted.length < 2) return [];
  const locale = document.documentElement.lang;
  const response = await fetch(`/api/search/live?q=${encodeURIComponent(wanted)}${locale ? `&locale=${encodeURIComponent(locale)}` : ''}`, { cache: 'no-store', signal });
  const answer = await response.json();
  if (!response.ok || !answer?.success || !Array.isArray(answer.data)) throw new Error('Trip search failed');
  return answer.data;
}

/** One trip for a title named in a chat answer: the full title first, then its longer words. */
export async function findSiteTour(title: string): Promise<SiteTourHit | null> {
  const [exact] = await searchSiteTours(title);
  if (exact) return exact;
  const words = title.split(/\s+/).filter((word) => word.length > 3).slice(0, 4).join(' ');
  return (await searchSiteTours(words))[0] ?? null;
}
