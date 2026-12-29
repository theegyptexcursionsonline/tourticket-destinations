'use client';

// The search and assistant panel behind the header's search button. It is a file of its own
// because it carries the heaviest code on the site (search client, chat, text formatting):
// the header fetches it once the page is ready, so no menu waits for it.

import React, { useState, useEffect, useRef, FC } from 'react';
import { Search, X, Clock, MapPin, Compass, Tag, FileText,  } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import Image from 'next/image';
import { useLocale, useTranslations } from 'next-intl';
import { liteClient as algoliasearch } from 'algoliasearch/lite';
import { InstantSearch, Index, useSearchBox, useHits, Configure } from 'react-instantsearch';
import { formatDuration } from '@/lib/i18n/displayValues';
import { useSettings } from '@/hooks/useSettings';
import TripKinds, { type TripKind } from '@/components/search/TripKinds';
import { useTenant } from '@/contexts/TenantContext';
import useOnClickOutside from '@/hooks/useOnClickOutside';
import { isRTL } from '@/i18n/config';
import { contentPath } from '@/lib/content/contentUrl';
import { filterSearchHitsByTenant, filterTourSearchHitsByTenant } from '@/lib/tenantSearchHitFilter';
import { tourSearchHref } from '@/lib/search/tourSearchHref';
import { Link } from '@/i18n/navigation';
import 'instantsearch.css/themes/satellite.css';

// =================================================================
// --- ALGOLIA CONFIGURATION ---
// =================================================================
const ALGOLIA_APP_ID = process.env.NEXT_PUBLIC_ALGOLIA_APP_ID || 'WMDNV9WSOI';
const ALGOLIA_SEARCH_KEY = process.env.NEXT_PUBLIC_ALGOLIA_SEARCH_API_KEY || 'f485b4906072cedbd2f51a46e5ac2637';
const INDEX_TOURS = process.env.NEXT_PUBLIC_ALGOLIA_INDEX_NAME || 'foxes_technology';
const INDEX_DESTINATIONS = 'destinations';
const INDEX_CATEGORIES = 'categories';
const INDEX_BLOGS = 'blogs';

const searchClient = algoliasearch(ALGOLIA_APP_ID, ALGOLIA_SEARCH_KEY);

type LiveTourHit = {
  _id?: string;
  objectID?: string;
  slug?: string;
  title?: string;
  image?: string;
  images?: string[];
  primaryImage?: string;
  location?: string;
  duration?: string;
  price?: number;
  discountPrice?: number;
};

const TourResultSkeleton = () => (
  <div className="flex animate-pulse items-center gap-3 px-3 py-2">
    <div className="h-14 w-14 flex-none rounded-xl bg-slate-200" />
    <div className="min-w-0 flex-1">
      <div className="mb-2 h-4 w-2/3 rounded bg-slate-200" />
      <div className="h-3 w-2/5 rounded bg-slate-100" />
    </div>
  </div>
);

// =================================================================
// --- ALGOLIA SEARCH COMPONENTS ---
// =================================================================
function CustomSearchBox({ searchQuery, onSearchChange: _onSearchChange }: { searchQuery: string; onSearchChange: (value: string) => void }) {
  const { refine } = useSearchBox();

  useEffect(() => {
    refine(searchQuery);
  }, [searchQuery, refine]);

  return null;
}

function TenantSearchScopeNote({ tenantName }: { tenantName: string }) {
  const g = useTranslations('guest');
  return (
    <div className="px-4 md:px-6 py-3 text-xs font-medium text-gray-500 bg-white/80 border-t border-gray-100">
      {g('onlyThisSite', { brand: tenantName })}
    </div>
  );
}

function TourHits({
  hits,
  onHitClick,
  limit = 5,
  locale,
  tenantId,
}: {
  hits: LiveTourHit[];
  onHitClick?: () => void;
  limit?: number;
  locale: string;
  tenantId?: string;
}) {
  const t = useTranslations();
  const { formatPrice } = useSettings();
  const localizedHits = filterTourSearchHitsByTenant(hits, tenantId, locale);
  const limitedHits = localizedHits.slice(0, limit);

  if (limitedHits.length === 0) return null;

  return (
    <div>
      <div className="px-4 md:px-6 py-2.5 md:py-3.5 bg-gradient-to-r from-blue-500/5 via-indigo-500/5 to-purple-500/5 backdrop-blur-xl border-b border-white/10">
        <div className="flex items-center gap-2 md:gap-2.5">
          <div className="w-5 md:w-6 h-5 md:h-6 rounded-lg md:rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-500/25">
            <MapPin className="w-3 md:w-3.5 h-3 md:h-3.5 text-white" strokeWidth={2.5} />
          </div>
          <span className="text-[11px] md:text-xs font-semibold text-gray-700 tracking-wide">
            {t('search.tours')}
          </span>
          <span className="ms-auto text-[10px] md:text-xs font-medium text-gray-400 bg-gray-100/80 backdrop-blur-sm px-2 md:px-2.5 py-0.5 md:py-1 rounded-full">
            {localizedHits.length}
          </span>
        </div>
      </div>
      {limitedHits.map((hit: any, index) => (
        <motion.a
          key={hit.objectID || hit._id}
          href={tourSearchHref(String(hit.slug || hit.objectID || hit._id || ''), locale)}
          onClick={onHitClick}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: index * 0.05, duration: 0.3 }}
          className="block px-3 md:px-6 py-3 md:py-4 hover:bg-gradient-to-r hover:from-blue-500/5 hover:via-indigo-500/5 hover:to-transparent transition-all duration-300 border-b border-white/5 last:border-0 group relative overflow-hidden"
        >
          <div className="absolute inset-0 bg-gradient-to-r from-blue-500/0 via-indigo-500/0 to-purple-500/0 group-hover:from-blue-500/5 group-hover:via-indigo-500/5 group-hover:to-purple-500/5 transition-all duration-500" />
          <div className="flex items-center gap-2.5 md:gap-4 relative z-10">
            <div className="relative h-14 w-14 flex-shrink-0 overflow-hidden rounded-xl bg-slate-100 shadow-sm ring-1 ring-black/5 transition-shadow duration-200 group-hover:shadow-md md:h-16 md:w-16">
              {(hit.image || hit.images?.[0] || hit.primaryImage) ? (
                <Image
                  src={hit.image || hit.images?.[0] || hit.primaryImage}
                  alt={hit.title || ''}
                  fill
                  unoptimized
                  sizes="(max-width: 768px) 56px, 80px"
                  className="object-cover"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                    e.currentTarget.parentElement!.innerHTML = '<div class="w-full h-full flex items-center justify-center bg-gradient-to-br from-blue-100 to-indigo-200"><svg class="w-8 h-8 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/></svg></div>';
                  }}
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-blue-100 to-indigo-200">
                  <MapPin className="w-8 h-8 text-blue-600" strokeWidth={2.5} />
                </div>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-gray-900 text-sm md:text-[15px] leading-snug mb-1 md:mb-1.5 line-clamp-2 md:truncate group-hover:text-blue-600 transition-colors duration-300">
                {hit.title}
              </div>
              <div className="text-[10px] md:text-xs text-gray-500 flex items-center gap-1.5 md:gap-2.5 flex-wrap">
                {hit.location && (
                  <span className="flex items-center gap-1 md:gap-1.5 bg-gray-50/80 backdrop-blur-sm px-1.5 md:px-2.5 py-0.5 md:py-1 rounded-md md:rounded-lg">
                    <MapPin className="w-2.5 md:w-3 h-2.5 md:h-3 text-gray-400" strokeWidth={2.5} />
                    <span className="font-medium">{hit.location}</span>
                  </span>
                )}
                {hit.duration && (
                  <span className="flex items-center gap-1 md:gap-1.5 bg-gray-50/80 backdrop-blur-sm px-1.5 md:px-2.5 py-0.5 md:py-1 rounded-md md:rounded-lg">
                    <Clock className="w-2.5 md:w-3 h-2.5 md:h-3 text-gray-400" strokeWidth={2.5} />
                    <span className="font-medium">{formatDuration(hit.duration, locale)}</span>
                  </span>
                )}
                {Boolean(hit.price || hit.discountPrice) && (
                  <span className="flex items-center gap-1 bg-gradient-to-r from-blue-50 to-indigo-50 px-1.5 md:px-2.5 py-0.5 md:py-1 rounded-md md:rounded-lg font-bold text-blue-600 text-[10px] md:text-xs">
                    {formatPrice(hit.discountPrice || hit.price)}
                  </span>
                )}
              </div>
            </div>
          </div>
        </motion.a>
      ))}
    </div>
  );
}

function DestinationHits({
  onHitClick,
  limit = 5,
  tenantId,
}: {
  onHitClick?: () => void;
  limit?: number;
  tenantId?: string;
}) {
  const g = useTranslations('guest');
  const t = useTranslations();
  const { hits } = useHits();
  const tenantHits = filterSearchHitsByTenant(hits as any[], tenantId);
  const limitedHits = tenantHits.slice(0, limit);

  if (limitedHits.length === 0) return null;

  return (
    <div>
      <div className="px-4 md:px-6 py-2.5 md:py-3.5 bg-gradient-to-r from-emerald-500/5 via-teal-500/5 to-cyan-500/5 backdrop-blur-xl border-b border-white/10">
        <div className="flex items-center gap-2 md:gap-2.5">
          <div className="w-5 md:w-6 h-5 md:h-6 rounded-lg md:rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shadow-lg shadow-emerald-500/25">
            <Compass className="w-3 md:w-3.5 h-3 md:h-3.5 text-white" strokeWidth={2.5} />
          </div>
          <span className="text-[11px] md:text-xs font-semibold text-gray-700 tracking-wide">
            {t('search.destinations')}
          </span>
          <span className="ms-auto text-[10px] md:text-xs font-medium text-gray-400 bg-gray-100/80 backdrop-blur-sm px-2 md:px-2.5 py-0.5 md:py-1 rounded-full">
            {tenantHits.length}
          </span>
        </div>
      </div>
      {limitedHits.map((hit: any, index) => (
        <Link
          key={hit.objectID}
          href={contentPath('destination', hit.slug || hit.objectID, hit.urlType, null, hit.parentPage?.slug)}
          onClick={onHitClick}
          className="block"
        >
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.05, duration: 0.3 }}
            className="block px-3 md:px-6 py-3 md:py-4 hover:bg-gradient-to-r hover:from-emerald-500/5 hover:via-teal-500/5 hover:to-transparent transition-all duration-300 border-b border-white/5 last:border-0 group relative overflow-hidden"
          >
          <div className="absolute inset-0 bg-gradient-to-r from-emerald-500/0 via-teal-500/0 to-cyan-500/0 group-hover:from-emerald-500/5 group-hover:via-teal-500/5 group-hover:to-cyan-500/5 transition-all duration-500" />
          <div className="flex items-center gap-2.5 md:gap-4 relative z-10">
            <div className="w-12 md:w-14 h-12 md:h-14 rounded-lg md:rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-100 flex items-center justify-center flex-shrink-0 shadow-sm group-hover:shadow-xl group-hover:scale-105 transition-all duration-300 ring-1 ring-black/5">
              <Compass className="w-6 md:w-7 h-6 md:h-7 text-emerald-600" strokeWidth={2.5} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-gray-900 text-sm md:text-[15px] leading-snug mb-1 md:mb-1.5 truncate group-hover:text-emerald-600 transition-colors duration-300">
                {hit.name}
              </div>
              <div className="text-[10px] md:text-xs text-gray-500 flex items-center gap-1.5 md:gap-2.5 flex-wrap">
                {hit.country && (
                  <span className="bg-gray-50/80 backdrop-blur-sm px-1.5 md:px-2.5 py-0.5 md:py-1 rounded-md md:rounded-lg font-medium">{hit.country}</span>
                )}
                {hit.tourCount > 0 && (
                  <span className="bg-emerald-50/80 backdrop-blur-sm px-1.5 md:px-2.5 py-0.5 md:py-1 rounded-md md:rounded-lg font-medium text-emerald-700">
                    {g('tripCount', { count: Number(hit.tourCount) })}
                  </span>
                )}
              </div>
            </div>
          </div>
        </motion.div>
        </Link>
      ))}
    </div>
  );
}

function CategoryHits({
  onHitClick,
  limit = 5,
  tenantId,
}: {
  onHitClick?: () => void;
  limit?: number;
  tenantId?: string;
}) {
  const g = useTranslations('guest');
  const t = useTranslations();
  const { hits } = useHits();
  const tenantHits = filterSearchHitsByTenant(hits as any[], tenantId);
  const limitedHits = tenantHits.slice(0, limit);

  if (limitedHits.length === 0) return null;

  return (
    <div>
      <div className="px-4 md:px-6 py-2.5 md:py-3.5 bg-gradient-to-r from-purple-500/5 via-fuchsia-500/5 to-pink-500/5 backdrop-blur-xl border-b border-white/10">
        <div className="flex items-center gap-2 md:gap-2.5">
          <div className="w-5 md:w-6 h-5 md:h-6 rounded-lg md:rounded-xl bg-gradient-to-br from-purple-500 to-fuchsia-600 flex items-center justify-center shadow-lg shadow-purple-500/25">
            <Tag className="w-3 md:w-3.5 h-3 md:h-3.5 text-white" strokeWidth={2.5} />
          </div>
          <span className="text-[11px] md:text-xs font-semibold text-gray-700 tracking-wide">
            {t('search.categories')}
          </span>
          <span className="ms-auto text-[10px] md:text-xs font-medium text-gray-400 bg-gray-100/80 backdrop-blur-sm px-2 md:px-2.5 py-0.5 md:py-1 rounded-full">
            {tenantHits.length}
          </span>
        </div>
      </div>
      {limitedHits.map((hit: any, index) => (
        <motion.a
          key={hit.objectID}
          href={contentPath('category', hit.slug || hit.objectID, hit.urlType, null, hit.parentPage?.slug)}
          onClick={onHitClick}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: index * 0.05, duration: 0.3 }}
          className="block px-3 md:px-6 py-3 md:py-4 hover:bg-gradient-to-r hover:from-purple-500/5 hover:via-fuchsia-500/5 hover:to-transparent transition-all duration-300 border-b border-white/5 last:border-0 group relative overflow-hidden"
        >
          <div className="absolute inset-0 bg-gradient-to-r from-purple-500/0 via-fuchsia-500/0 to-pink-500/0 group-hover:from-purple-500/5 group-hover:via-fuchsia-500/5 group-hover:to-pink-500/5 transition-all duration-500" />
          <div className="flex items-center gap-2.5 md:gap-4 relative z-10">
            <div className="w-12 md:w-14 h-12 md:h-14 rounded-lg md:rounded-2xl bg-gradient-to-br from-purple-50 to-fuchsia-100 flex items-center justify-center flex-shrink-0 shadow-sm group-hover:shadow-xl group-hover:scale-105 transition-all duration-300 ring-1 ring-black/5">
              <Tag className="w-6 md:w-7 h-6 md:h-7 text-purple-600" strokeWidth={2.5} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-gray-900 text-sm md:text-[15px] leading-snug mb-1 md:mb-1.5 truncate group-hover:text-purple-600 transition-colors duration-300">
                {hit.name}
              </div>
              <div className="text-[10px] md:text-xs text-gray-500 flex items-center gap-1.5 md:gap-2.5">
                {hit.tourCount > 0 && (
                  <span className="bg-purple-50/80 backdrop-blur-sm px-1.5 md:px-2.5 py-0.5 md:py-1 rounded-md md:rounded-lg font-medium text-purple-700">
                    {g('tripCount', { count: Number(hit.tourCount) })}
                  </span>
                )}
              </div>
            </div>
          </div>
        </motion.a>
      ))}
    </div>
  );
}

function BlogHits({
  onHitClick,
  limit = 5,
  tenantId,
}: {
  onHitClick?: () => void;
  limit?: number;
  tenantId?: string;
}) {
  const g = useTranslations('guest');
  const { hits } = useHits();
  const tenantHits = filterSearchHitsByTenant(hits as any[], tenantId);
  const limitedHits = tenantHits.slice(0, limit);

  if (limitedHits.length === 0) return null;

  return (
    <div>
      <div className="px-4 md:px-6 py-2.5 md:py-3.5 bg-gradient-to-r from-amber-500/5 via-orange-500/5 to-red-500/5 backdrop-blur-xl border-b border-white/10">
        <div className="flex items-center gap-2 md:gap-2.5">
          <div className="w-5 md:w-6 h-5 md:h-6 rounded-lg md:rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center shadow-lg shadow-amber-500/25">
            <FileText className="w-3 md:w-3.5 h-3 md:h-3.5 text-white" strokeWidth={2.5} />
          </div>
          <span className="text-[11px] md:text-xs font-semibold text-gray-700 tracking-wide">
            {g('articles')}
          </span>
          <span className="ms-auto text-[10px] md:text-xs font-medium text-gray-400 bg-gray-100/80 backdrop-blur-sm px-2 md:px-2.5 py-0.5 md:py-1 rounded-full">
            {tenantHits.length}
          </span>
        </div>
      </div>
      {limitedHits.map((hit: any, index) => (
        <motion.a
          key={hit.objectID}
          href={`/blog/${hit.slug || hit.objectID}`}
          onClick={onHitClick}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: index * 0.05, duration: 0.3 }}
          className="block px-3 md:px-6 py-3 md:py-4 hover:bg-gradient-to-r hover:from-amber-500/5 hover:via-orange-500/5 hover:to-transparent transition-all duration-300 border-b border-white/5 last:border-0 group relative overflow-hidden"
        >
          <div className="absolute inset-0 bg-gradient-to-r from-amber-500/0 via-orange-500/0 to-red-500/0 group-hover:from-amber-500/5 group-hover:via-orange-500/5 group-hover:to-red-500/5 transition-all duration-500" />
          <div className="flex items-center gap-2.5 md:gap-4 relative z-10">
            <div className="w-12 md:w-14 h-12 md:h-14 rounded-lg md:rounded-2xl bg-gradient-to-br from-amber-50 to-orange-100 flex items-center justify-center flex-shrink-0 shadow-sm group-hover:shadow-xl group-hover:scale-105 transition-all duration-300 ring-1 ring-black/5">
              <FileText className="w-6 md:w-7 h-6 md:h-7 text-amber-600" strokeWidth={2.5} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-gray-900 text-sm md:text-[15px] leading-snug mb-1 md:mb-1.5 truncate group-hover:text-amber-600 transition-colors duration-300">
                {hit.title}
              </div>
              <div className="text-[10px] md:text-xs text-gray-500 flex items-center gap-1.5 md:gap-2.5 flex-wrap">
                {hit.category && (
                  <span className="bg-gray-50/80 backdrop-blur-sm px-1.5 md:px-2.5 py-0.5 md:py-1 rounded-md md:rounded-lg font-medium">{hit.category}</span>
                )}
                {hit.readTime && (
                  <span className="bg-amber-50/80 backdrop-blur-sm px-1.5 md:px-2.5 py-0.5 md:py-1 rounded-md md:rounded-lg font-medium text-amber-700">
                    {g('minutesToRead', { count: hit.readTime })}
                  </span>
                )}
              </div>
            </div>
          </div>
        </motion.a>
      ))}
    </div>
  );
}

// The search box under the header
const HeaderSearchPanel: FC<{ isOpen: boolean; onClose: () => void; kinds?: readonly TripKind[] }> = React.memo(({ isOpen, onClose, kinds }) => {
  const g = useTranslations('guest');
  const ui = useTranslations('ui');
  const t = useTranslations();
  const { tenant, getSiteName } = useTenant();
  const tenantId = tenant?.tenantId || 'default';
  const tenantName = getSiteName();
  const locale = useLocale();
  const rtl = isRTL(locale);
  const [inputValue, setInputValue] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [tourResults, setTourResults] = useState<LiveTourHit[]>([]);
  const [isTourSearching, setIsTourSearching] = useState(false);
  const [tourSearchFailed, setTourSearchFailed] = useState(false);
  // The words the trips on screen answer. While others are typed there is nothing to conclude.
  const [answeredFor, setAnsweredFor] = useState('');
  const [tourSearchAsked, setTourSearchAsked] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  useOnClickOutside(containerRef, onClose);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    const query = searchQuery.trim();
    if (query.length < 2) {
      setTourResults([]);
      setIsTourSearching(false);
      setTourSearchFailed(false);
      return;
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(async () => {
      setIsTourSearching(true);
      try {
        const response = await fetch(`/api/search/live?q=${encodeURIComponent(query)}&tenantId=${encodeURIComponent(tenantId)}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        const payload = await response.json();
        if (!response.ok || !payload.success || !Array.isArray(payload.data)) throw new Error(`HTTP ${response.status}`);
        setTourResults(payload.data);
        setAnsweredFor(query);
        setTourSearchFailed(false);
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error('Tenant tour search failed', error);
          setTourResults([]);
          setTourSearchFailed(true);
        }
      } finally {
        if (!controller.signal.aborted) setIsTourSearching(false);
      }
    }, 220);

    return () => {
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [searchQuery, tenantId, tourSearchAsked]);

  const handleInputChange = (value: string) => {
    setInputValue(value);
    setSearchQuery(value);
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -20 }}
        transition={{ duration: 0.3 }}
        className="fixed top-16 start-0 end-0 z-50"
        ref={containerRef}
      >
        <div className="max-w-7xl mx-auto px-4 py-4">
          <div className="relative">
            {/* Search Input */}
            <motion.div
              whileHover={{ y: -2, scale: 1.01 }}
              whileTap={{ scale: 0.99 }}
              transition={{ duration: 0.2 }}
              className="relative"
            >
              <div className="relative bg-white/95 backdrop-blur-xl border-2 border-blue-300 rounded-full shadow-2xl hover:shadow-2xl hover:border-blue-400 transition-all duration-300">
                <div className="relative">
                  <input
                    type="text"
                    value={inputValue}
                    onChange={(e) => handleInputChange(e.target.value)}
                    placeholder={g('searchHere')}
                    aria-label={g('searchHere')}
                    className={`w-full ps-14 pe-14 py-4 text-base text-black placeholder:text-gray-500 placeholder:font-normal font-medium bg-transparent outline-none rounded-full ${rtl ? 'text-right' : 'text-left'}`}
                    style={{ color: '#111827', WebkitTextFillColor: '#111827', caretColor: '#111827' }}
                  />

                  {/* Left Icon */}
                  <div className="absolute start-4 top-1/2 transform -translate-y-1/2">
                    <motion.div
                      animate={{ scale: [1, 1.1, 1] }}
                      transition={{ duration: 2, repeat: Infinity }}
                    >
                      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-500 to-purple-500 flex items-center justify-center shadow-lg">
                        <Search className="w-4 h-4 text-white" />
                      </div>
                    </motion.div>
                  </div>

                  {/* Right Side Buttons */}
                  <div className="absolute end-4 top-1/2 transform -translate-y-1/2 flex items-center gap-2">
                    <button
                      onClick={() => {
                        onClose();
                        setInputValue('');
                        setSearchQuery('');
                      }}
                      className="p-2 hover:bg-gray-100 rounded-full transition-colors"
                      aria-label={ui('closeSearch')}
                    >
                      <X className="w-5 h-5 text-gray-400" />
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>

            {/* Results Dropdown */}
            <AnimatePresence>
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.25 }}
                className="mt-3 bg-white/95 backdrop-blur-xl rounded-3xl shadow-2xl border border-gray-200/50 overflow-hidden"
                style={{ maxHeight: '65vh' }}
              >
                {/* Header */}
                <div className="px-5 py-3 border-b border-gray-100/50 bg-gradient-to-br from-white via-blue-50/30 to-purple-50/30">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Search className="w-4 h-4 text-blue-500" />
                      <span className="text-xs font-bold text-gray-700">
                        {searchQuery ? t('search.searchResults') : t('search.searchTours')}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Results Area */}
                <div className="overflow-y-auto" style={{ maxHeight: 'calc(65vh - 60px)' }}>
                  {searchQuery ? (
                    <>
                      {isTourSearching ? (
                        <div className="space-y-2 border-b border-slate-100 p-3" aria-label={ui('searching')}>
                          {[0, 1].map((item) => <TourResultSkeleton key={item} />)}
                        </div>
                      ) : tourSearchFailed ? (
                        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-amber-50 px-4 py-3 text-sm text-amber-900 md:px-6">
                          <span>{t('searchPage.searchFailedTitle')}</span>
                          <button type="button" onClick={() => setTourSearchAsked((n) => n + 1)} className="rounded-full border border-amber-400 bg-white px-4 py-1.5 font-semibold text-amber-900 hover:bg-amber-100">{t('searchPage.searchRetry')}</button>
                        </div>
                      ) : answeredFor === searchQuery.trim() && tourResults.length === 0 ? (
                        <div role="status" className="border-b border-slate-100 px-5 py-5 text-sm text-gray-800 md:px-6">
                          <p className="font-semibold">{g('nothingFor', { query: searchQuery.trim() })}</p>
                          <Link href="/tours" onClick={onClose} className="mt-3 inline-flex rounded-full bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-700">{g('seeAllTrips')}</Link>
                        </div>
                      ) : (
                        <TourHits hits={tourResults} onHitClick={onClose} limit={5} locale={locale} tenantId={tenantId} />
                      )}
                      <InstantSearch searchClient={searchClient} indexName={INDEX_TOURS}>
                        <CustomSearchBox searchQuery={searchQuery} onSearchChange={setSearchQuery} />

                        <Index indexName={INDEX_DESTINATIONS}>
                          <Configure hitsPerPage={3} />
                          <DestinationHits onHitClick={onClose} limit={3} tenantId={tenantId} />
                        </Index>

                        <Index indexName={INDEX_CATEGORIES}>
                          <Configure hitsPerPage={3} />
                          <CategoryHits onHitClick={onClose} limit={3} tenantId={tenantId} />
                        </Index>

                        <Index indexName={INDEX_BLOGS}>
                          <Configure hitsPerPage={3} />
                          <BlogHits onHitClick={onClose} limit={3} tenantId={tenantId} />
                        </Index>
                      </InstantSearch>
                      <TenantSearchScopeNote tenantName={tenantName} />
                    </>
                  ) : (
                    <TripKinds title={t('search.browseByInterest')} kinds={kinds} onOpen={onClose} />
                  )}
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
});
HeaderSearchPanel.displayName = 'HeaderSearchPanel';

export default HeaderSearchPanel;
