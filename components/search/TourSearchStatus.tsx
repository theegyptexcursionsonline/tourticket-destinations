'use client';

import { useTranslations } from 'next-intl';
import type { SiteTourSearch } from '@/hooks/useSiteTourSearch';

/** What the results panel says while there is no trip to show. "None found" and "not working" are different answers. */
export default function TourSearchStatus({ search, query }: { search: SiteTourSearch; query: string }) {
  const t = useTranslations('search');
  if (search.status === 'searching') {
    return (
      <div role="status" className="space-y-3 px-5 py-4 md:px-6">
        <span className="sr-only">{t('searching')}</span>
        {[0, 1].map((row) => (
          <div key={row} className="flex animate-pulse items-center gap-3">
            <div className="h-14 w-14 flex-none rounded-xl bg-slate-200" />
            <div className="flex-1 space-y-2">
              <div className="h-3 w-3/4 rounded bg-slate-200" />
              <div className="h-3 w-1/3 rounded bg-slate-200" />
            </div>
          </div>
        ))}
      </div>
    );
  }
  if (search.status === 'failed') {
    return <p role="alert" data-testid="tour-search-error" className="px-5 py-4 text-sm font-medium text-slate-800 md:px-6">{t('unavailable')}</p>;
  }
  if (search.status === 'done' && search.tours.length === 0) {
    return <p role="status" data-testid="tour-search-empty" className="px-5 py-4 text-sm font-medium text-slate-800 md:px-6">{t('noResults', { query: query.trim() })}</p>;
  }
  return null;
}
