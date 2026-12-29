'use client';

// Places and categories under the home page's search box. Fetched only once a guest has typed
// something, so the search client is not part of what the page needs to get ready.

import React, { useEffect } from 'react';
import { Compass, Tag, ChevronRight } from 'lucide-react';
import { motion } from 'framer-motion';
import { useTranslations } from 'next-intl';
import { liteClient as algoliasearch } from 'algoliasearch/lite';
import { InstantSearch, Index, useSearchBox, useHits, Configure } from 'react-instantsearch';
import { filterSearchHitsByTenant } from '@/lib/tenantSearchHitFilter';
import { contentPath } from '@/lib/content/contentUrl';
import { ALGOLIA_APP_ID, ALGOLIA_SEARCH_KEY, INDEX_CATEGORIES, INDEX_DESTINATIONS, INDEX_TOURS } from '@/lib/search/publicSearch';
import 'instantsearch.css/themes/satellite.css';

const searchClient = algoliasearch(ALGOLIA_APP_ID, ALGOLIA_SEARCH_KEY);

function CustomSearchBox({ searchQuery }: { searchQuery: string }) {
  const { refine } = useSearchBox();

  useEffect(() => {
    refine(searchQuery);
  }, [searchQuery, refine]);

  return null;
}

function DestinationHits({
  onHitClick,
  limit = 3,
  tenantId,
}: {
  onHitClick?: () => void;
  limit?: number;
  tenantId?: string;
}) {
  const t = useTranslations();
  const { hits } = useHits();
  const scopedHits = filterSearchHitsByTenant(hits as any[], tenantId)
    .filter((hit: any) => hit.isPublished !== false && !hit.archivedAt && (Number(hit.tourCount) || 0) > 0);
  const limitedHits = scopedHits.slice(0, limit);

  if (limitedHits.length === 0) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: 0.1 }}
    >
      <div className="px-5 md:px-6 py-3.5 md:py-4 bg-white/15 backdrop-blur-lg border-b border-white/20">
        <div className="flex items-center gap-2.5 md:gap-3">
          <div className="w-6 md:w-7 h-6 md:h-7 rounded-xl bg-gradient-to-br from-emerald-500 via-teal-500 to-teal-600 flex items-center justify-center shadow-lg shadow-emerald-500/30 ring-1 ring-white/30">
            <Compass className="w-3.5 md:w-4 h-3.5 md:h-4 text-white" strokeWidth={2.5} />
          </div>
          <div>
            <span className="text-xs md:text-sm font-bold text-gray-900 tracking-tight block drop-shadow-sm">
              {t('search.destinations')}
            </span>
            <span className="text-[10px] text-gray-600 font-medium drop-shadow-sm">
              {t('search.exploreNewPlaces')}
            </span>
          </div>
          <span className="ms-auto text-[10px] md:text-xs font-bold text-emerald-700 bg-white/50 backdrop-blur-md px-3 md:px-3.5 py-1 md:py-1.5 rounded-full border border-white/40 shadow-sm">
            {scopedHits.length} {t('search.found')}
          </span>
        </div>
      </div>
      {limitedHits.map((hit: any, index) => (
        <motion.a
          key={hit.objectID}
          href={contentPath('destination', hit.slug || hit.objectID, hit.urlType, null, hit.parentPage?.slug)}
          onClick={onHitClick}
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: index * 0.05 }}
          whileHover={{ x: 4, backgroundColor: 'rgba(16, 185, 129, 0.03)' }}
          className="block px-4 md:px-6 py-4 md:py-4.5 hover:bg-gradient-to-r hover:from-emerald-500/5 hover:via-teal-500/5 hover:to-transparent transition-all duration-300 border-b border-gray-50 last:border-0 group relative overflow-hidden"
        >
          <div className="absolute inset-0 bg-gradient-to-r from-emerald-500/0 via-teal-500/0 to-cyan-500/0 group-hover:from-emerald-500/8 group-hover:via-teal-500/8 group-hover:to-cyan-500/8 transition-all duration-500" />
          <div className="flex items-center gap-3 md:gap-4 relative z-10">
            <motion.div 
              whileHover={{ scale: 1.1, rotate: 5 }}
              className="w-14 md:w-16 h-14 md:h-16 rounded-2xl bg-gradient-to-br from-emerald-50 via-teal-50 to-cyan-50 flex items-center justify-center flex-shrink-0 shadow-md group-hover:shadow-xl transition-all duration-300 border-2 border-emerald-100/50"
            >
              <Compass className="w-7 md:w-8 h-7 md:h-8 text-emerald-600" strokeWidth={2.5} />
            </motion.div>
            <div className="flex-1 min-w-0">
              <div className="font-bold text-gray-900 text-sm md:text-base leading-snug mb-1.5 truncate group-hover:text-emerald-600 transition-colors duration-300">
                {hit.name }
              </div>
              <div className="text-[10px] md:text-xs text-gray-500 flex items-center gap-2 flex-wrap">
                {hit.country && (
                  <span className="bg-gray-100 backdrop-blur-sm px-2.5 py-1 rounded-lg font-semibold text-gray-700">
                    {hit.country}
                  </span>
                )}
                {hit.tourCount > 0 && (
                  <span className="bg-emerald-100 backdrop-blur-sm px-2.5 py-1 rounded-lg font-semibold text-emerald-700">
                    {t('guest.tripCount', { count: Number(hit.tourCount) })}
                  </span>
                )}
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-gray-300 group-hover:text-emerald-500 group-hover:translate-x-1 transition-all duration-300" strokeWidth={2.5} />
          </div>
        </motion.a>
      ))}
    </motion.div>
  );
}

function CategoryHits({
  onHitClick,
  limit = 3,
  tenantId,
}: {
  onHitClick?: () => void;
  limit?: number;
  tenantId?: string;
}) {
  const t = useTranslations();
  const { hits } = useHits();
  const scopedHits = filterSearchHitsByTenant(hits as any[], tenantId)
    .filter((hit: any) => hit.isPublished !== false && !hit.archivedAt && (Number(hit.tourCount) || 0) > 0);
  const limitedHits = scopedHits.slice(0, limit);

  if (limitedHits.length === 0) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: 0.2 }}
    >
      <div className="px-5 md:px-6 py-3.5 md:py-4 bg-white/15 backdrop-blur-lg border-b border-white/20">
        <div className="flex items-center gap-2.5 md:gap-3">
          <div className="w-6 md:w-7 h-6 md:h-7 rounded-xl bg-gradient-to-br from-purple-500 via-fuchsia-500 to-fuchsia-600 flex items-center justify-center shadow-lg shadow-purple-500/30 ring-1 ring-white/30">
            <Tag className="w-3.5 md:w-4 h-3.5 md:h-4 text-white" strokeWidth={2.5} />
          </div>
          <div>
            <span className="text-xs md:text-sm font-bold text-gray-900 tracking-tight block drop-shadow-sm">
              {t('search.categories')}
            </span>
            <span className="text-[10px] text-gray-600 font-medium drop-shadow-sm">
              {t('search.browseByInterest')}
            </span>
          </div>
          <span className="ms-auto text-[10px] md:text-xs font-bold text-purple-700 bg-white/50 backdrop-blur-md px-3 md:px-3.5 py-1 md:py-1.5 rounded-full border border-white/40 shadow-sm">
            {scopedHits.length} {t('search.found')}
          </span>
        </div>
      </div>
      {limitedHits.map((hit: any, index) => (
        <motion.a
          key={hit.objectID}
          href={contentPath('category', hit.slug || hit.objectID, hit.urlType, null, hit.parentPage?.slug)}
          onClick={onHitClick}
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: index * 0.05 }}
          whileHover={{ x: 4, backgroundColor: 'rgba(168, 85, 247, 0.03)' }}
          className="block px-4 md:px-6 py-4 md:py-4.5 hover:bg-gradient-to-r hover:from-purple-500/5 hover:via-fuchsia-500/5 hover:to-transparent transition-all duration-300 border-b border-gray-50 last:border-0 group relative overflow-hidden"
        >
          <div className="absolute inset-0 bg-gradient-to-r from-purple-500/0 via-fuchsia-500/0 to-pink-500/0 group-hover:from-purple-500/8 group-hover:via-fuchsia-500/8 group-hover:to-pink-500/8 transition-all duration-500" />
          <div className="flex items-center gap-3 md:gap-4 relative z-10">
            <motion.div 
              whileHover={{ scale: 1.1, rotate: -5 }}
              className="w-14 md:w-16 h-14 md:h-16 rounded-2xl bg-gradient-to-br from-purple-50 via-fuchsia-50 to-pink-50 flex items-center justify-center flex-shrink-0 shadow-md group-hover:shadow-xl transition-all duration-300 border-2 border-purple-100/50"
            >
              <Tag className="w-7 md:w-8 h-7 md:h-8 text-purple-600" strokeWidth={2.5} />
            </motion.div>
            <div className="flex-1 min-w-0">
              <div className="font-bold text-gray-900 text-sm md:text-base leading-snug mb-1.5 truncate group-hover:text-purple-600 transition-colors duration-300">
                {hit.name }
              </div>
              <div className="text-[10px] md:text-xs text-gray-500 flex items-center gap-2 flex-wrap">
                {hit.tourCount > 0 && (
                  <span className="bg-purple-100 backdrop-blur-sm px-2.5 py-1 rounded-lg font-semibold text-purple-700">
                    {t('guest.tripCount', { count: Number(hit.tourCount) })}
                  </span>
                )}
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-gray-300 group-hover:text-purple-500 group-hover:translate-x-1 transition-all duration-300" strokeWidth={2.5} />
          </div>
        </motion.a>
      ))}
    </motion.div>
  );
}

export default function HeroPlaceResults({ query, onHitClick, tenantId }: { query: string; onHitClick?: () => void; tenantId?: string }) {
  return (
    <InstantSearch searchClient={searchClient} indexName={INDEX_TOURS}>
      <CustomSearchBox searchQuery={query} />

      {/* Destinations Index */}
      <Index indexName={INDEX_DESTINATIONS}>
        <Configure hitsPerPage={3} />
        <DestinationHits onHitClick={onHitClick} limit={3} tenantId={tenantId} />
      </Index>

      {/* Categories Index */}
      <Index indexName={INDEX_CATEGORIES}>
        <Configure hitsPerPage={3} />
        <CategoryHits onHitClick={onHitClick} limit={3} tenantId={tenantId} />
      </Index>
    </InstantSearch>
  );
}
