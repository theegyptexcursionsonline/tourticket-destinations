'use client';

import { useLocale, useTranslations } from 'next-intl';
import { formatDuration } from '@/lib/i18n/displayValues';
import React, { useState, useMemo } from 'react';
import Image from 'next/image';
import { Link } from '@/i18n/navigation';
import { Clock, Star, MapPin, Search, X, SlidersHorizontal, Tag } from 'lucide-react';
import { ITour } from '@/lib/models/Tour';
import { useSettings } from '@/hooks/useSettings';
import { motion, AnimatePresence } from 'framer-motion';
import { compareFromPrice, tourFromPrice } from '@/lib/pricing/displayPrice';
import ListingPrice from '@/components/pricing/ListingPrice';
import { useTenant } from '@/contexts/TenantContext';

interface TourWithDetails extends Omit<ITour, 'destination' | 'categories'> {
  destination: { name: string };
  categories: { name: string }[];
  reviewCount?: number;
}

interface ToursClientPageProps {
  tours: TourWithDetails[];
}

const TourCard = ({ tour }: { tour: TourWithDetails }) => {
  const ui = useTranslations('ui');
  const tPages = useTranslations('sitePages');
  const tTour = useTranslations('tour');
  const locale = useLocale();
  const { formatPrice } = useSettings();
  const { tenantId } = useTenant();
  const fromPrice = tourFromPrice(tour, tenantId);
  const discountPercent = fromPrice?.discountApplied
    ? Math.round(((fromPrice.originalPrice - fromPrice.price) / fromPrice.originalPrice) * 100)
    : 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      whileHover={{ y: -8 }}
    >
      <Link href={`/${tour.slug}`} className="group block bg-white rounded-2xl transition-all duration-300 overflow-hidden border border-slate-100">
        <div className="relative h-56 overflow-hidden">
          <Image
            src={tour.image || '/images/placeholder.png'}
            alt={ui('imageOf', { name: tour.title })}
            fill
            className="object-cover transition-transform duration-500 group-hover:scale-110"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent"></div>

          {/* Destination Badge */}
          {tour.destination?.name && (
            <div className="absolute top-3 start-3 bg-white/95 backdrop-blur-sm px-3 py-1.5 rounded-full flex items-center gap-1.5 shadow-lg">
              <MapPin className="w-3.5 h-3.5 text-[var(--primary-color)]" />
              <span className="text-xs font-semibold text-slate-700">{tour.destination.name}</span>
            </div>
          )}

          {/* Discount Badge */}
          {discountPercent > 0 && (
            <div className="absolute top-3 end-3 rounded-full bg-[var(--primary-color)] px-3 py-1.5 text-white shadow-lg">
              <span className="text-xs font-bold">{ui('percentOff', { percent: discountPercent })}</span>
            </div>
          )}

          {/* Featured Badge */}
          {tour.isFeatured && (
            <div className="absolute bottom-3 start-3 flex items-center gap-1 rounded-full bg-slate-950/90 px-3 py-1.5 text-white shadow-lg backdrop-blur-sm">
              <Star className="w-3 h-3 fill-current" />
              <span className="text-xs font-bold">{tPages('featured')}</span>
            </div>
          )}
        </div>

        <div className="p-5">
          <h3 className="text-lg font-bold text-slate-900 group-hover:text-[var(--primary-color)] transition-colors mb-3 line-clamp-2 leading-snug min-h-[3.5rem]">
            {tour.title}
          </h3>

          <div className="space-y-2.5 mb-4">
            {/* Duration and Rating */}
            <div className="flex items-center justify-between text-sm">
              <div className="flex items-center gap-1.5 text-slate-600">
                <Clock className="w-4 h-4 text-[var(--primary-color)]" />
                <span className="font-medium">{formatDuration(tour.duration, locale)}</span>
              </div>
              {tour.rating && (
                <div className="flex items-center gap-1">
                  <Star className="w-4 h-4 text-[var(--primary-color)] fill-current" />
                  <span className="font-semibold text-slate-700">{tour.rating}</span>
                  {tour.reviewCount && (
                    <span className="text-xs text-slate-500">({tour.reviewCount})</span>
                  )}
                </div>
              )}
            </div>

            {/* Category Tags */}
            {tour.categories && tour.categories.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {tour.categories.slice(0, 2).map((cat, idx) => (
                  <span key={idx} className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">
                    <Tag className="w-3 h-3" />
                    {cat.name}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Price Section */}
          <div className="pt-4 border-t border-slate-100 flex justify-between items-end">
            <div>
              {fromPrice?.discountApplied && (
                <div className="text-sm text-slate-400 line-through">
                  {formatPrice(fromPrice.originalPrice)}
                </div>
              )}
              <div className="flex items-baseline gap-1">
                <span className="text-2xl font-bold text-[var(--primary-color)]">
                  <ListingPrice value={fromPrice?.price} formatPrice={formatPrice} />
                </span>
                {fromPrice && <span className="text-xs text-slate-500">{tTour('perPerson')}</span>}
              </div>
            </div>
            <span className="rounded-lg bg-[var(--primary-color)] px-4 py-2 text-sm font-semibold text-white transition-opacity group-hover:opacity-90">
              {ui('viewDetails')}
            </span>
          </div>
        </div>
      </Link>
    </motion.div>
  );
};

export default function ToursClientPage({ tours }: ToursClientPageProps) {
  const ui = useTranslations('ui');
  const tPages = useTranslations('sitePages');
  const { tenantId } = useTenant();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDestination, setSelectedDestination] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'price-low' | 'price-high' | 'rating'>('newest');
  const [showFilters, setShowFilters] = useState(false);

  // Extract unique destinations and categories
  const destinations = useMemo(() => {
    const destSet = new Set<string>();
    tours.forEach(tour => {
      if (tour.destination?.name) destSet.add(tour.destination.name);
    });
    return Array.from(destSet).sort();
  }, [tours]);

  const categories = useMemo(() => {
    const catSet = new Set<string>();
    tours.forEach(tour => {
      if (tour.categories) {
        tour.categories.forEach(cat => catSet.add(cat.name));
      }
    });
    return Array.from(catSet).sort();
  }, [tours]);

  // Filter and sort tours
  const filteredTours = useMemo(() => {
    let filtered = tours.filter(tour => {
      const matchesSearch = tour.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                           tour.description?.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesDestination = selectedDestination === 'all' || tour.destination?.name === selectedDestination;
      const matchesCategory = selectedCategory === 'all' ||
                             tour.categories?.some(cat => cat.name === selectedCategory);

      return matchesSearch && matchesDestination && matchesCategory;
    });

    // Sort
    switch (sortBy) {
      case 'price-low':
        filtered.sort((a, b) => compareFromPrice(tourFromPrice(a, tenantId), tourFromPrice(b, tenantId), 'asc'));
        break;
      case 'price-high':
        filtered.sort((a, b) => compareFromPrice(tourFromPrice(a, tenantId), tourFromPrice(b, tenantId), 'desc'));
        break;
      case 'rating':
        filtered.sort((a, b) => (b.rating || 0) - (a.rating || 0));
        break;
      case 'newest':
      default:
        // Already sorted by createdAt in server
        break;
    }

    return filtered;
  }, [tours, searchQuery, selectedDestination, selectedCategory, sortBy, tenantId]);

  const activeFiltersCount =
    (selectedDestination !== 'all' ? 1 : 0) +
    (selectedCategory !== 'all' ? 1 : 0);

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Hero Section */}
      <div className="bg-slate-950 px-4 py-16 text-white">
        <div className="container mx-auto max-w-7xl">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="text-center"
          >
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold mb-4">
              {tPages('allTours')}
            </h1>
            <p className="text-lg sm:text-xl text-slate-200 max-w-3xl mx-auto mb-8">
              {ui('toursText', { tours: tours.length, places: destinations.length })}
            </p>

            {/* Search Bar */}
            <div className="max-w-2xl mx-auto relative">
              <div className="relative">
                <Search className="absolute start-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                <input
                  type="text"
                  placeholder={ui('toursSearch')}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full ps-12 pe-12 py-4 rounded-2xl text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-4 focus:ring-white/20 shadow-2xl text-base"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute end-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      </div>

      {/* Main Content */}
      <div className="container mx-auto max-w-7xl px-4 py-8 sm:py-12">
        {/* Filters Section */}
        <div className="mb-8">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setShowFilters(!showFilters)}
                className="flex items-center gap-2 bg-white px-4 py-2.5 rounded-xl shadow-sm border border-slate-200 hover:border-slate-400 hover:shadow-md transition-all font-medium text-slate-700"
              >
                <SlidersHorizontal className="w-4 h-4" />
                <span>{ui('filters')}</span>
                {activeFiltersCount > 0 && (
                  <span className="bg-[var(--primary-color)] text-white text-xs font-bold px-2 py-0.5 rounded-full">
                    {activeFiltersCount}
                  </span>
                )}
              </button>

              {activeFiltersCount > 0 && (
                <button
                  onClick={() => {
                    setSelectedDestination('all');
                    setSelectedCategory('all');
                  }}
                  className="text-sm text-[var(--primary-color)] hover:opacity-80 font-medium"
                >
                  {ui('clearAll')}
                </button>
              )}
            </div>

            <div className="flex items-center gap-3 w-full sm:w-auto">
              <label className="text-sm font-medium text-slate-600 whitespace-nowrap">{ui('sortBy')}</label>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="flex-1 sm:flex-none bg-white px-4 py-2.5 rounded-xl shadow-sm border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[var(--primary-color)] text-sm font-medium text-slate-700"
              >
                <option value="newest">{ui('sortNewest')}</option>
                <option value="price-low">{ui('sortPriceLow')}</option>
                <option value="price-high">{ui('sortPriceHigh')}</option>
                {tours.some((tour) => tour.rating) && <option value="rating">{ui('sortRating')}</option>}
              </select>
            </div>
          </div>

          {/* Expandable Filters */}
          <AnimatePresence>
            {showFilters && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.3 }}
                className="overflow-hidden"
              >
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 space-y-6">
                  {/* Destination Filter */}
                  <div>
                    <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 mb-3">
                      <MapPin className="w-4 h-4 text-[var(--primary-color)]" />
                      {ui('destination')}
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => setSelectedDestination('all')}
                        className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                          selectedDestination === 'all'
                            ? 'bg-[var(--primary-color)] text-white shadow-md'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {ui('allDestinations')}
                      </button>
                      {destinations.map(dest => (
                        <button
                          key={dest}
                          onClick={() => setSelectedDestination(dest)}
                          className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                            selectedDestination === dest
                              ? 'bg-[var(--primary-color)] text-white shadow-md'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {dest}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Category Filter */}
                  <div>
                    <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 mb-3">
                      <Tag className="w-4 h-4 text-[var(--primary-color)]" />
                      {ui('category')}
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => setSelectedCategory('all')}
                        className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                          selectedCategory === 'all'
                            ? 'bg-[var(--primary-color)] text-white shadow-md'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {ui('allCategories')}
                      </button>
                      {categories.map(cat => (
                        <button
                          key={cat}
                          onClick={() => setSelectedCategory(cat)}
                          className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                            selectedCategory === cat
                              ? 'bg-[var(--primary-color)] text-white shadow-md'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Results Count */}
        <div className="mb-6">
          <p className="text-slate-600 font-medium">
            {ui('showingTours', { shown: filteredTours.length, total: tours.length })}
          </p>
        </div>

        {/* Tours Grid */}
        {filteredTours.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {filteredTours.map((tour) => (
              <TourCard key={String(tour._id)} tour={tour} />
            ))}
          </div>
        ) : (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="text-center py-20 bg-white rounded-2xl shadow-sm border border-slate-200"
          >
            <div className="w-20 h-20 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <Search className="w-10 h-10 text-slate-400" />
            </div>
            <h3 className="text-xl font-bold text-slate-900 mb-2">{ui('noTours')}</h3>
            <p className="text-slate-500 mb-6">{ui('noToursHint')}</p>
            <button
              onClick={() => {
                setSearchQuery('');
                setSelectedDestination('all');
                setSelectedCategory('all');
              }}
              className="bg-[var(--primary-color)] text-white px-6 py-3 rounded-lg font-semibold transition-opacity hover:opacity-90"
            >
              {ui('clearFilters')}
            </button>
          </motion.div>
        )}
      </div>
    </div>
  );
}
