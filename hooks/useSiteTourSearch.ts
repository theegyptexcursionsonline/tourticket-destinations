import { useEffect, useState } from 'react';
import { searchSiteTours, type SiteTourHit } from '@/lib/search/searchSiteTours';

export type SiteTourSearch = { status: 'idle' | 'searching' | 'done' | 'failed'; tours: SiteTourHit[] };

const IDLE: SiteTourSearch = { status: 'idle', tours: [] };

/** Trips for what the guest is typing. A late answer to an earlier text is dropped. */
export function useSiteTourSearch(text: string): SiteTourSearch {
  const query = text.trim();
  const [answer, setAnswer] = useState<{ query: string } & SiteTourSearch>({ query: '', ...IDLE });

  useEffect(() => {
    if (query.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      searchSiteTours(query, controller.signal)
        .then((tours) => { if (!controller.signal.aborted) setAnswer({ query, status: 'done', tours }); })
        .catch(() => { if (!controller.signal.aborted) setAnswer({ query, status: 'failed', tours: [] }); });
    }, 220);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  if (query.length < 2) return IDLE;
  return answer.query === query ? answer : { status: 'searching', tours: [] };
}
