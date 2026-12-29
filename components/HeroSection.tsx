// components/HeroSection.tsx
'use client';

import React, { useEffect, useState, useRef, useCallback } from "react";
import dynamic from 'next/dynamic';
import TripKinds, { type TripKind } from '@/components/search/TripKinds';
import { cdnImg } from '@/utils/cloudinary';
import { useTenant } from '@/contexts/TenantContext';
import { Search, MapPin, Clock, X, ChevronUp, ChevronLeft, ChevronRight, Star } from "lucide-react";
import Image from "next/image";
import { motion, AnimatePresence } from 'framer-motion';
import { useLocale, useTranslations } from 'next-intl';
import { isRTL } from '@/i18n/config';
import TourSearchStatus from '@/components/search/TourSearchStatus';
import { useSiteTourSearch } from '@/hooks/useSiteTourSearch';
import { type SiteTourHit } from '@/lib/search/searchSiteTours';

// Loaded when a guest types or opens the assistant: the page does not wait for them.
const HeroPlaceResults = dynamic(() => import('@/components/search/HeroPlaceResults').catch(() => () => null), { ssr: false });

// --- Types and Constants ---
interface HeroSettings {
  backgroundImages: {
    desktop: string;
    mobile?: string;
    alt: string;
    isActive: boolean;
  }[];
  currentActiveImage: string;
  title: {
    main: string;
    highlight: string;
  };
  subtitle?: string;
  searchSuggestions: string[];
  trustIndicators: {
    travelers: string;
    rating: string;
    ratingText: string;
    isVisible: boolean;
  };
  overlaySettings: {
    opacity: number;
    gradientType: 'dark' | 'light' | 'custom';
    customGradient?: string;
  };
  animationSettings: {
    slideshowSpeed: number;
    fadeSpeed: number;
    enableAutoplay: boolean;
  };
  metaTitle?: string;
  metaDescription?: string;
}

// Default fallback settings
const DEFAULT_SETTINGS: HeroSettings = {
  backgroundImages: [
    { desktop: '/hero2.jpg', alt: 'Pyramids of Giza at sunrise', isActive: true },
    { desktop: '/hero1.jpg', alt: 'Felucca on the Nile at sunset', isActive: false },
    { desktop: '/hero3.jpg', alt: 'Luxor temple columns at golden hour', isActive: false }
  ],
  currentActiveImage: '/hero2.jpg',
  title: {
    main: 'Explore Amazing ',
    highlight: 'Tours & Experiences',
  },
  searchSuggestions: [
    "Where are you going?", "Find your next adventure", "Discover hidden gems",
    "Book unique experiences", "Explore new destinations", "Create lasting memories",
  ],
  trustIndicators: {
    travelers: '2M+ travelers',
    rating: '4.9/5 rating',
    ratingText: '★★★★★',
    isVisible: true,
  },
  overlaySettings: {
    opacity: 0.6,
    gradientType: 'dark',
  },
  animationSettings: {
    slideshowSpeed: 6,
    fadeSpeed: 900,
    enableAutoplay: true
  }
};

// --- Algolia Search Components ---
function TourHits({
  hits,
  onHitClick,
  limit = 5,
}: {
  hits: SiteTourHit[];
  onHitClick?: () => void;
  limit?: number;
}) {
  const t = useTranslations();
  const limitedHits = hits.slice(0, limit);
  const sliderRef = useRef<HTMLDivElement>(null);
  const [showLeftArrow, setShowLeftArrow] = useState(false);
  const [showRightArrow, setShowRightArrow] = useState(true);

  const scroll = useCallback((direction: 'left' | 'right') => {
    if (!sliderRef.current) return;
    const scrollAmount = 280;
    sliderRef.current.scrollBy({
      left: direction === 'left' ? -scrollAmount : scrollAmount,
      behavior: 'smooth',
    });
  }, []);

  const checkScrollPosition = useCallback(() => {
    if (!sliderRef.current) return;
    const { scrollLeft, scrollWidth, clientWidth } = sliderRef.current;
    setShowLeftArrow(scrollLeft > 10);
    setShowRightArrow(scrollLeft < scrollWidth - clientWidth - 10);
  }, []);

  useEffect(() => {
    const slider = sliderRef.current;
    if (slider && limitedHits.length > 0) {
      slider.addEventListener('scroll', checkScrollPosition);
      checkScrollPosition();
      return () => slider.removeEventListener('scroll', checkScrollPosition);
    }
  }, [limitedHits.length, checkScrollPosition]);

  if (limitedHits.length === 0) return null;

  // Transform hits to tour objects
  const tours = limitedHits.map((hit: any) => ({
    slug: hit.slug || hit.objectID,
    title: hit.title || 'Untitled Tour',
    image: hit.image || hit.images?.[0] || hit.primaryImage,
    location: hit.location,
    duration: hit.duration,
    rating: hit.rating,
    reviews: hit.reviews,
    price: hit.discountPrice || hit.price,
    isFeatured: hit.isFeatured,
    discountPrice: hit.discountPrice,
    originalPrice: hit.price,
  }));

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="px-5 md:px-6 py-3.5 md:py-4 bg-white/15 backdrop-blur-lg border-b border-white/20">
        <div className="flex items-center gap-2.5 md:gap-3">
          <div className="w-6 md:w-7 h-6 md:h-7 rounded-xl bg-gradient-to-br from-blue-500 via-blue-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-500/30 ring-1 ring-white/30">
            <MapPin className="w-3.5 md:w-4 h-3.5 md:h-4 text-white" strokeWidth={2.5} />
          </div>
          <div>
            <span className="text-xs md:text-sm font-bold text-gray-900 tracking-tight block drop-shadow-sm">
              {t('search.toursAndExperiences')}
            </span>
            <span className="text-[10px] text-gray-600 font-medium drop-shadow-sm">
              {t('search.handPickedForYou')}
            </span>
          </div>
          <span className="ms-auto text-[10px] md:text-xs font-bold text-blue-700 bg-white/50 backdrop-blur-md px-3 md:px-3.5 py-1 md:py-1.5 rounded-full border border-white/40 shadow-sm">
            {hits.length} {t('search.found')}
          </span>
        </div>
      </div>

      <div className="px-4 md:px-6 py-5">
        <div className="relative w-full">
          {tours.length > 1 && (
            <>
              <AnimatePresence>
                {showLeftArrow && (
                  <motion.button
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 10 }}
                    onClick={() => scroll('left')}
                    className="absolute start-0 top-1/2 -translate-y-1/2 z-10 w-9 h-9 bg-white/95 backdrop-blur-md rounded-xl shadow-xl flex items-center justify-center hover:bg-white transition-all hover:scale-110 active:scale-95 border border-gray-100"
                  >
                    <ChevronLeft className="w-4 h-4 text-gray-700" strokeWidth={2.5} />
                  </motion.button>
                )}
              </AnimatePresence>
              <AnimatePresence>
                {showRightArrow && (
                  <motion.button
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    onClick={() => scroll('right')}
                    className="absolute end-0 top-1/2 -translate-y-1/2 z-10 w-9 h-9 bg-white/95 backdrop-blur-md rounded-xl shadow-xl flex items-center justify-center hover:bg-white transition-all hover:scale-110 active:scale-95 border border-gray-100"
                  >
                    <ChevronRight className="w-4 h-4 text-gray-700" strokeWidth={2.5} />
                  </motion.button>
                )}
              </AnimatePresence>
            </>
          )}
          <div
            ref={sliderRef}
            className="flex gap-4 overflow-x-auto scrollbar-hide scroll-smooth py-1 px-1"
          >
            {tours.map((tour, idx) => (
              <motion.a
                key={limitedHits[idx]._id || tour.slug}
                href={`/${tour.slug}`}
                onClick={onHitClick}
                target="_blank"
                rel="noopener noreferrer"
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: idx * 0.05 }}
                whileHover={{ y: -6, scale: 1.02 }}
                className="group block flex-shrink-0 w-[270px] bg-white text-gray-900 rounded-2xl overflow-hidden border-2 border-gray-100 shadow-lg hover:shadow-2xl hover:border-blue-200 transition-all duration-300"
              >
                {tour.image && (
                  <div className="relative h-40 bg-gradient-to-br from-blue-50 via-purple-50 to-pink-50 overflow-hidden">
                    <Image
                      src={cdnImg(tour.image)}
                      alt={tour.title}
                      fill
                      unoptimized
                      sizes="270px"
                      className="object-cover group-hover:scale-110 transition-transform duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                    {tour.isFeatured && (
                      <motion.div
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        className="absolute top-3 start-3 bg-gradient-to-r from-yellow-400 via-orange-400 to-orange-500 text-white px-2.5 py-1 rounded-full text-[10px] font-bold flex items-center gap-1 shadow-lg"
                      >
                        <Star className="w-3 h-3 fill-current" strokeWidth={2} />
                        {t('tourCard.featured')}
                      </motion.div>
                    )}
                    {tour.originalPrice && tour.discountPrice && tour.discountPrice < tour.originalPrice && (
                      <motion.div 
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        className="absolute top-3 end-3 bg-gradient-to-r from-red-500 to-red-600 text-white px-2.5 py-1 rounded-full text-[10px] font-bold shadow-lg"
                      >
                        {t('ui.percentOff', { percent: Math.round(((tour.originalPrice - tour.discountPrice) / tour.originalPrice) * 100) })}
                      </motion.div>
                    )}
                    {tour.duration && (
                      <div className="absolute bottom-3 start-3 bg-black/70 backdrop-blur-md text-white px-2.5 py-1.5 rounded-xl text-[10px] font-semibold flex items-center gap-1.5 shadow-lg">
                        <Clock className="w-3 h-3" strokeWidth={2.5} />
                        {tour.duration}
                      </div>
                    )}
                  </div>
                )}
                <div className="p-4">
                  <h3 className="font-bold text-sm mb-2.5 line-clamp-2 group-hover:text-blue-600 transition-colors leading-snug min-h-[40px]">
                    {tour.title}
                  </h3>
                  {tour.location && (
                    <div className="flex items-center gap-1.5 text-gray-500 text-[11px] mb-3">
                      <MapPin className="w-3.5 h-3.5 text-blue-500" strokeWidth={2} />
                      <span className="line-clamp-1 font-medium">{tour.location}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between pt-3 border-t-2 border-gray-50">
                    <div className="flex items-center gap-1.5">
                      {tour.rating && (
                        <div className="flex items-center gap-1 bg-yellow-50 px-2 py-1 rounded-lg">
                          <Star className="w-3.5 h-3.5 fill-yellow-400 text-yellow-400" strokeWidth={2} />
                          <span className="text-[11px] font-bold text-gray-900">{tour.rating}</span>
                          {tour.reviews && <span className="text-[10px] text-gray-400">({tour.reviews})</span>}
                        </div>
                      )}
                    </div>
                    {tour.price && (
                      <div className="flex flex-col items-end">
                        {tour.originalPrice && tour.discountPrice && tour.discountPrice < tour.originalPrice ? (
                          <>
                            <span className="text-gray-400 text-[10px] line-through font-medium">${tour.originalPrice}</span>
                            <span className="text-blue-600 font-black text-lg leading-none">${tour.discountPrice}</span>
                          </>
                        ) : (
                          <span className="text-blue-600 font-black text-lg">${tour.price}</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </motion.a>
            ))}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

const useHeroSettings = (initialSettings?: HeroSettings | null) => {
  const [settings, setSettings] = useState<HeroSettings>(initialSettings || DEFAULT_SETTINGS);
  // NOTE: we keep isLoading for internal use, but default it to false so UI doesn't block
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    // Only fetch if data wasn't provided via props
    if (initialSettings) return;

    const fetchSettings = async () => {
      // If you want a visual indicator while loading, you can set isLoading(true) here
      try {
        const response = await fetch('/api/hero-settings');
        if (response.ok) {
          const result = await response.json();
          if (result.success) {
            setSettings(result.data);
          }
        }
      } catch (error) {
        console.error('Failed to load hero settings:', error);
        // Use default settings on error
      } finally {
        setIsLoading(false);
      }
    };

    // Fetch in background; UI is shown immediately without spinner
    fetchSettings();
  }, [initialSettings]);

  return { settings, isLoading };
};

const useSlidingText = (texts: string[], interval = 3000) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  
  useEffect(() => {
    if (texts.length === 0) return;
    const timer = setInterval(() => 
      setCurrentIndex((prev) => (prev + 1) % texts.length), 
      interval
    );
    return () => clearInterval(timer);
  }, [texts.length, interval]);
  
  return texts[currentIndex] || texts[0] || "Search...";
};

// --- Reusable Components ---
const HeroSearchBar = ({ suggestion, kinds }: { suggestion: string; kinds?: TripKind[] }) => {
  const { getSiteName, tenantId } = useTenant();
  const locale = useLocale();
  const rtl = isRTL(locale);
  const t = useTranslations();
  const [query, setQuery] = useState(''); // Unified input for both search and chat
  const [isExpanded, setIsExpanded] = useState(false);
  const tourSearch = useSiteTourSearch(query);
  const [isFocused, setIsFocused] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Click outside to close
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsExpanded(false);
      }
    };

    if (isExpanded) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isExpanded]);

  useEffect(() => {
    if (isExpanded && containerRef.current) {
      const timeout = setTimeout(() => {
        containerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 150);
      return () => clearTimeout(timeout);
    }
  }, [isExpanded]);

  const handleCloseDropdown = () => {
    setIsExpanded(false);
    
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;

    setIsExpanded(true);
  };

  return (
    <div className="mt-8 lg:mt-10 w-full flex justify-center md:justify-start pointer-events-auto" ref={containerRef} style={{ position: 'relative', zIndex: 1000 }}>
      <div className="relative w-full max-w-sm md:max-w-xl pointer-events-auto" style={{ zIndex: 1000 }}>
        <motion.div
          whileHover={{ y: -2, scale: 1.01 }}
          whileTap={{ scale: 0.99 }}
          transition={{ duration: 0.2, ease: [0.4, 0, 0.2, 1] }}
          className="relative group"
        >
          {/* Main Search/Chat Input Box - Enhanced */}
          <form method="post" onSubmit={handleSubmit}>
            <div
              className={`relative bg-white backdrop-blur-2xl rounded-full transition-all duration-500 ease-out ${
                isExpanded || isFocused
                  ? 'border-2 border-[var(--primary-color)] shadow-2xl ring-4 ring-white/30'
                  : 'border-2 border-white/60 shadow-[0_10px_40px_-10px_rgba(0,0,0,0.35)] hover:border-white'
              }`}
            >
              <div className="relative">
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onFocus={() => {
                    setIsExpanded(true);
                    setIsFocused(true);
                  }}
                  onBlur={() => setIsFocused(false)}
                  placeholder={suggestion}
                  className={`w-full py-4 md:py-5 text-sm md:text-base text-gray-900 placeholder:text-gray-500 placeholder:font-normal font-medium bg-transparent outline-none rounded-full relative z-10 transition-all duration-300 ${
                    rtl ? 'pe-16 md:pe-[70px] ps-14 md:ps-20 text-right' : 'ps-16 md:ps-[70px] pe-14 md:pe-20 text-left'
                  }`}
                  style={{
                    cursor: 'text',
                    color: '#111827',
                    caretColor: '#111827',
                  }}
                  autoComplete="off"
                />

              {/* Left Icon with Enhanced Animation */}
              <div className={`absolute top-1/2 transform -translate-y-1/2 z-10 ${rtl ? 'end-4 md:end-5' : 'start-4 md:start-5'}`}>
                <motion.div
                  className="relative"
                  animate={!isExpanded ? { 
                    scale: [1, 1.08, 1],
                    rotate: [0, 5, -5, 0]
                  } : {}}
                  transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
                >
                  <div className={`w-9 h-9 md:w-10 md:h-10 rounded-2xl flex items-center justify-center transition-all duration-500 ${
                    isExpanded || isFocused
                      ? 'bg-[var(--primary-color)] shadow-xl scale-110'
                      : 'bg-[var(--primary-color)] shadow-lg'
                  }`}>
                    <Search className={`w-4 h-4 md:w-5 md:h-5 transition-all duration-300 text-white ${isExpanded ? 'scale-110' : ''}`} strokeWidth={2.5} />
                  </div>
                  <motion.div
                    className="absolute -bottom-0.5 -end-0.5 w-3 h-3 bg-gradient-to-br from-green-400 to-emerald-500 rounded-full border-2 border-white shadow-md"
                    animate={{
                      scale: [1, 1.25, 1],
                      opacity: [1, 0.8, 1]
                    }}
                    transition={{
                      duration: 2.5,
                      repeat: Infinity,
                      ease: "easeInOut"
                    }}
                  />
                </motion.div>
              </div>

              {/* Right Side Elements with Enhanced Animation */}
              <div className={`absolute top-1/2 transform -translate-y-1/2 flex items-center gap-2 md:gap-2.5 z-10 ${rtl ? 'start-4 md:start-5' : 'end-4 md:end-5'}`}>
                {query ? (
                  <motion.button
                    type="button"
                    initial={{ scale: 0, rotate: -180 }}
                    animate={{ scale: 1, rotate: 0 }}
                    exit={{ scale: 0, rotate: 180 }}
                    transition={{ type: "spring", stiffness: 300, damping: 20 }}
                    onClick={() => {
                      setQuery('');
                      setIsExpanded(false);
                    }}
                    className="p-2 hover:bg-gray-100 rounded-xl transition-all duration-200 hover:scale-110 active:scale-95 group"
                    aria-label={t('search.clearSearch')}
                  >
                    <X className="w-4 h-4 text-gray-400 group-hover:text-gray-600 transition-colors" strokeWidth={2.5} />
                  </motion.button>
                ) : isExpanded ? (
                  <motion.div
                    initial={{ rotate: 180, opacity: 0, scale: 0.5 }}
                    animate={{ rotate: 0, opacity: 1, scale: 1 }}
                    transition={{ duration: 0.5, type: "spring", stiffness: 200 }}
                  >
                    <div className="w-8 h-8 md:w-9 md:h-9 rounded-xl bg-[var(--primary-color)] flex items-center justify-center shadow-xl">
                      <ChevronUp className="w-4 h-4 md:w-5 md:h-5 text-white" strokeWidth={2.5} />
                    </div>
                  </motion.div>
                ) : null}
              </div>
            </div>
          </div>
        </form>
        </motion.div>

        {/* Enhanced Glassmorphism Dropdown with Background */}
        <AnimatePresence>
          {isExpanded && (
            <motion.div
              ref={dropdownRef}
              initial={{ opacity: 0, y: -20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -20, scale: 0.95 }}
              transition={{ 
                duration: 0.35, 
                ease: [0.34, 1.56, 0.64, 1],
                opacity: { duration: 0.25 }
              }}
              className="absolute top-full mt-4 start-0 end-0 bg-white backdrop-blur-[40px] rounded-[28px] shadow-[0_8px_32px_0_rgba(31,38,135,0.37)] border border-white/30 overflow-hidden glass-dropdown flex flex-col"
              style={{
                maxHeight: '70vh',
                boxShadow: '0 8px 32px 0 rgba(31, 38, 135, 0.37), inset 0 1px 0 0 rgba(255, 255, 255, 0.3)',
                zIndex: 99999,
                position: 'absolute'
              }}
            >
              {/* Vibrant Background Layer for Glassmorphism */}
              <div className="absolute inset-0 z-0 opacity-90">
                <div className="absolute inset-0 bg-gradient-to-br from-blue-400/30 via-purple-400/30 to-pink-400/30" />
                <div className="absolute inset-0 bg-gradient-to-tr from-cyan-300/20 via-transparent to-orange-300/20" />
                {/* Animated mesh gradient */}
                <motion.div
                  className="absolute inset-0 opacity-60"
                  animate={{
                    background: [
                      'radial-gradient(circle at 20% 50%, rgba(59, 130, 246, 0.3) 0%, transparent 50%)',
                      'radial-gradient(circle at 80% 50%, rgba(168, 85, 247, 0.3) 0%, transparent 50%)',
                      'radial-gradient(circle at 50% 80%, rgba(236, 72, 153, 0.3) 0%, transparent 50%)',
                      'radial-gradient(circle at 20% 50%, rgba(59, 130, 246, 0.3) 0%, transparent 50%)',
                    ],
                  }}
                  transition={{
                    duration: 10,
                    repeat: Infinity,
                    ease: "linear"
                  }}
                />
                {/* Decorative circles */}
                <div className="absolute top-0 end-0 w-64 h-64 bg-gradient-to-br from-blue-400/20 to-transparent rounded-full blur-3xl" />
                <div className="absolute bottom-0 start-0 w-64 h-64 bg-gradient-to-tr from-purple-400/20 to-transparent rounded-full blur-3xl" />
              </div>
              
              {/* Content with glass effect */}
              <div className="relative z-10 bg-white/10 backdrop-blur-md flex flex-col flex-1 min-h-0"
                style={{
                  background: 'linear-gradient(135deg, rgba(255, 255, 255, 0.25) 0%, rgba(255, 255, 255, 0.15) 100%)',
                }}
              >
              {/* Enhanced Header with Glass Effect */}
              <div className="px-6 py-4 border-b border-white/20 bg-white/20 backdrop-blur-lg relative overflow-hidden">
                {/* Animated shimmer effect */}
                <motion.div
                  className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent"
                  animate={{
                    x: ['-100%', '200%'],
                  }}
                  transition={{
                    duration: 3,
                    repeat: Infinity,
                    ease: "linear",
                    repeatDelay: 1
                  }}
                />
                
                <div className="flex items-center justify-between relative z-10">
                  <div className="flex items-center gap-3">
                    
                    <motion.div 
                        className="flex items-center gap-3"
                        initial={{ x: -10, opacity: 0 }}
                        animate={{ x: 0, opacity: 1 }}
                      >
                        <motion.div 
                          className="w-2.5 h-2.5 rounded-full bg-gradient-to-r from-blue-500 to-blue-600 shadow-md shadow-blue-500/50"
                          animate={{
                            scale: [1, 1.4, 1],
                            opacity: [1, 0.7, 1]
                          }}
                          transition={{
                            duration: 2,
                            repeat: Infinity,
                            ease: "easeInOut"
                          }}
                        />
                        <div>
                          <span className="text-sm font-bold text-gray-900 tracking-tight block drop-shadow-sm">
                            {query ? t('search.searchResults') : t('search.searchTours')}
                          </span>
                          <span className="text-[10px] text-gray-600 font-medium drop-shadow-sm">
                            {query ? getSiteName() : t('search.browseByInterest')}
                          </span>
                        </div>
                      </motion.div>
                  </div>
                  <div className="flex items-center gap-2">
                    
                    <motion.button
                      onClick={() => {
                        setIsExpanded(false);
                        
                        setQuery('');
                      }}
                      whileHover={{ scale: 1.1, rotate: 90 }}
                      whileTap={{ scale: 0.9 }}
                      className="text-gray-400 hover:text-gray-700 transition-all duration-200 p-2.5 rounded-xl hover:bg-gray-100 hover:shadow-lg group"
                    >
                      <X className="w-4 h-4 transition-transform duration-300" strokeWidth={2.5} />
                    </motion.button>
                  </div>
                </div>
              </div>

              {/* Results Area */}
              <div ref={chatContainerRef} className="overflow-y-auto custom-scrollbar flex-1 min-h-0" style={{ overflowY: 'auto', WebkitOverflowScrolling: 'touch' }}>
                {query ? (
                  <>
                    <TourSearchStatus search={tourSearch} query={query} />
                    <TourHits hits={tourSearch.tours} onHitClick={handleCloseDropdown} limit={5} />
                    <HeroPlaceResults query={query} onHitClick={handleCloseDropdown} tenantId={tenantId} />
                  </>
                ) : (
                  <TripKinds title={t('search.browseByInterest')} kinds={kinds} onOpen={handleCloseDropdown} />
                )}
              </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};

const BackgroundSlideshow = ({
  slides = [],
  delay = 6000,
  fadeMs = 900,
  autoplay = true
}: {
  slides?: Array<{src: string, alt: string, caption?: string}>,
  delay?: number,
  fadeMs?: number,
  autoplay?: boolean
}) => {
  const [index, setIndex] = useState(0);
  // The photos behind the first one join once the page is ready: the first change is seconds
  // away, and on a slow phone they held up the page's code.
  const [othersJoin, setOthersJoin] = useState(false);
  useEffect(() => setOthersJoin(true), []);
  const timeoutRef = useRef<number | null>(null);

  useEffect(() => {
    if (!autoplay || slides.length <= 1) return;

    const next = () => setIndex((i) => (i + 1) % slides.length);
    timeoutRef.current = window.setTimeout(next, delay);

    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
    };
  }, [index, slides.length, delay, autoplay]);

  if (slides.length === 0) {
    return (
      <div className="absolute inset-0 z-0 overflow-hidden bg-slate-800">
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/30 to-transparent" />
      </div>
    );
  }

  return (
    <div className="absolute inset-0 z-0 overflow-hidden">
      {slides.map((s, i) => {
        const visible = i === index;
        const isPriority = i === 0; // First image gets priority loading
        if (!isPriority && !othersJoin) return null;
        return (
          <div
            key={`${s.src}-${i}`}
            aria-hidden={!visible}
            className="absolute inset-0 w-full h-full transition-opacity duration-700 ease-in-out"
            style={{
              opacity: visible ? 1 : 0,
              transitionDuration: `${fadeMs}ms`,
              transform: visible ? 'scale(1)' : 'scale(1.02)',
            }}
          >
            {/* Using Next.js Image for automatic optimization, WebP/AVIF conversion, and blur placeholder */}
            <Image
              src={s.src}
              alt={s.alt}
              fill
              priority={isPriority}
              quality={85}
              sizes="100vw"
              loading={isPriority ? 'eager' : 'lazy'}
              className="object-cover"
              style={{
                objectFit: 'cover',
              }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/30 to-transparent pointer-events-none" />
          </div>
        );
      })}
    </div>
  );
};

// --- Main HeroSection Component ---
interface HeroSectionProps {
  /** The kinds of trip this site sells, offered before a guest has typed anything. */
  kinds?: TripKind[];
  initialSettings?: HeroSettings | null;
}

export default function HeroSection({ initialSettings, kinds }: HeroSectionProps = {}) {
  const g = useTranslations('guest');
  const { settings } = useHeroSettings(initialSettings);
  const locale = useLocale();
  const rtl = isRTL(locale);

  // Create slides from settings
  const slides = settings.backgroundImages.map(img => ({
    src: img.desktop,
    alt: img.alt,
    caption: img.alt
  }));

  // Use settings for sliding text
  const currentSuggestion = useSlidingText(settings.searchSuggestions, 3000);

  // NOTE: no early return with spinner — UI renders immediately
  return (
    <>
      <section className="relative h-screen min-h-[600px] max-h-[900px] w-full flex items-center justify-center text-white font-sans" style={{ overflow: 'visible' }} dir={rtl ? 'rtl' : 'ltr'}>
        <BackgroundSlideshow
          slides={slides}
          delay={settings.animationSettings.slideshowSpeed * 1000}
          fadeMs={settings.animationSettings.fadeSpeed}
          autoplay={settings.animationSettings.enableAutoplay}
        />

        {/* Overlay with settings */}
        <div
          className="absolute inset-0 z-1 pointer-events-none"
          style={{
            background: settings.overlaySettings.gradientType === 'custom'
              ? settings.overlaySettings.customGradient
              : settings.overlaySettings.gradientType === 'dark'
                ? `linear-gradient(to bottom right, rgba(0,0,0,${settings.overlaySettings.opacity}), rgba(0,0,0,${settings.overlaySettings.opacity * 0.7}))`
                : `linear-gradient(to bottom right, rgba(255,255,255,${settings.overlaySettings.opacity}), rgba(255,255,255,${settings.overlaySettings.opacity * 0.7}))`
          }}
        />

        {/* One layer above the sections below, so an open results panel is never printed over. */}
        <div className="relative z-20 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col items-center justify-center h-full text-center md:items-start md:text-start" style={{ overflow: 'visible' }}>
          <div className="max-w-xl" style={{ overflow: 'visible', position: 'relative' }}>
            <h1 className="text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-extrabold uppercase leading-[0.98] tracking-tight text-shadow-lg">
              <span className="block text-white">{settings.title.main}</span>
              {settings.title.highlight && (
                  <span className="mt-2 block text-3xl font-bold tracking-wide text-white/90 sm:text-4xl md:text-5xl lg:text-6xl">
                    {settings.title.highlight}
                  </span>
              )}
            </h1>
            <p className="mt-4 text-base sm:text-lg md:text-xl text-shadow font-light max-w-md mx-auto md:mx-0">
              {settings.subtitle || g('heroText')}
            </p>

            <HeroSearchBar
              suggestion={currentSuggestion}
              kinds={kinds}
            />

            {/* Trust Indicators */}
            {settings.trustIndicators.isVisible && (
              <div className="mt-6 inline-flex flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-2xl border border-white/25 bg-slate-950/55 px-5 py-3 text-sm font-semibold text-white shadow-lg backdrop-blur-md md:justify-start sm:text-base">
                <span>{settings.trustIndicators.travelers}</span>
                <span className="text-[var(--primary-color)]" aria-hidden="true">{settings.trustIndicators.ratingText}</span>
                <span>{settings.trustIndicators.rating}</span>
              </div>
            )}
          </div>
        </div>
      </section>

      <style jsx global>{`
        @keyframes fade-in { 
          from { opacity: 0; } 
          to { opacity: 1; } 
        }
        
        @keyframes slide-from-top { 
          from { opacity: 0; transform: translateY(-30px); } 
          to { opacity: 1; transform: translateY(0); } 
        }
        
        @keyframes text-slide-in {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }

        @keyframes shimmer {
          0% { transform: translateX(-100%); }
          100% { transform: translateX(100%); }
        }

        @keyframes float {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-10px); }
        }

        /* Smooth pulse animation */
        @keyframes pulse-slow {
          0%, 100% { opacity: 0.4; }
          50% { opacity: 0.2; }
        }

        /* Gradient shift animation */
        @keyframes gradient-shift {
          0%, 100% { background-position: 0% 50%; }
          50% { background-position: 100% 50%; }
        }

        .animate-pulse-slow {
          animation: pulse-slow 4s ease-in-out infinite;
        }

        .animate-shimmer {
          animation: shimmer 2s infinite;
        }

        .animate-float {
          animation: float 3s ease-in-out infinite;
        }

        /* Enhanced Custom scrollbar */
        .custom-scrollbar {
          scrollbar-width: thin;
          scrollbar-color: #cbd5e1 transparent;
        }

        .custom-scrollbar::-webkit-scrollbar {
          width: 8px;
          height: 8px;
        }

        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
          border-radius: 10px;
        }

        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: linear-gradient(to bottom, #cbd5e1, #94a3b8);
          border-radius: 10px;
          border: 2px solid transparent;
          background-clip: content-box;
        }

        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: linear-gradient(to bottom, #94a3b8, #64748b);
          background-clip: content-box;
        }

        /* Hide scrollbar but keep functionality */
        .scrollbar-hide {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }

        .scrollbar-hide::-webkit-scrollbar {
          display: none;
        }

        .animate-fade-in { 
          animation: fade-in 0.3s ease-out forwards; 
        }
        
        .animate-slide-from-top { 
          animation: slide-from-top 0.4s cubic-bezier(0.25, 0.46, 0.45, 0.94) forwards; 
        }
        
        .animate-text-slide-in { 
          animation: text-slide-in 0.5s ease-out forwards; 
        }

        /* Enhanced text shadows */
        .text-shadow { 
          text-shadow: 1px 1px 6px rgb(0 0 0 / 0.5), 0 0 20px rgb(0 0 0 / 0.3); 
        }
        
        .text-shadow-lg { 
          text-shadow: 2px 2px 10px rgb(0 0 0 / 0.6), 0 0 30px rgb(0 0 0 / 0.4); 
        }
        
        .font-sans { 
          font-family: 'Inter', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; 
          -webkit-font-smoothing: antialiased;
          -moz-osx-font-smoothing: grayscale;
        }

        /* Image optimization */
        img { 
          backface-visibility: hidden; 
          -webkit-backface-visibility: hidden;
          transform: translateZ(0);
          -webkit-transform: translateZ(0);
        }

        /* Smooth transitions */
        * {
          scroll-behavior: smooth;
        }

        /* Hide default Algolia styling */
        .ais-InstantSearch {
          font-family: inherit;
        }

        .ais-SearchBox {
          display: none;
        }

        .ais-Hits-list {
          margin: 0;
          padding: 0;
          list-style: none;
        }

        .ais-Hits-item {
          margin: 0;
          padding: 0;
          border: none;
        }

        /* Glassmorphism dropdown effect */
        .glass-dropdown {
          -webkit-backdrop-filter: saturate(180%) blur(40px);
          backdrop-filter: saturate(180%) blur(40px);
          position: relative;
        }

        .glass-dropdown::before {
          content: '';
          position: absolute;
          inset: 0;
          border-radius: 28px;
          padding: 1px;
          background: linear-gradient(135deg, 
            rgba(255, 255, 255, 0.4) 0%, 
            rgba(255, 255, 255, 0.1) 50%,
            rgba(255, 255, 255, 0.4) 100%
          );
          -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
          -webkit-mask-composite: xor;
          mask-composite: exclude;
          pointer-events: none;
          z-index: 1;
        }

        /* Subtle noise texture for realism */
        .glass-dropdown::after {
          content: '';
          position: absolute;
          inset: 0;
          border-radius: 28px;
          background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)' opacity='0.05'/%3E%3C/svg%3E");
          opacity: 0.5;
          mix-blend-mode: overlay;
          pointer-events: none;
          z-index: 2;
        }

        /* Enhanced markdown prose styles */
        .prose {
          max-width: none;
        }

        .prose p {
          margin-bottom: 0.75em;
          line-height: 1.7;
        }

        .prose ul, .prose ol {
          margin-top: 0.5em;
          margin-bottom: 0.75em;
          padding-left: 1.5em;
        }

        .prose li {
          margin-bottom: 0.25em;
        }

        .prose strong {
          color: #1f2937;
          font-weight: 600;
        }

        .prose code {
          background-color: #f3f4f6;
          padding: 0.125rem 0.375rem;
          border-radius: 0.375rem;
          font-size: 0.875em;
          font-weight: 500;
        }

        /* Accessibility improvements */
        @media (prefers-reduced-motion: reduce) {
          *,
          *::before,
          *::after {
            animation-duration: 0.01ms !important;
            animation-iteration-count: 1 !important;
            transition-duration: 0.01ms !important;
          }
          
          .animate-text-slide-in,
          .animate-pulse-slow,
          .animate-shimmer,
          .animate-float {
            animation: none;
          }
        }

        /* Focus visible for keyboard navigation */
        *:focus-visible {
          outline: 2px solid #3b82f6;
          outline-offset: 2px;
        }

        /* Ensure hero section allows dropdown overflow */
        section {
          overflow: visible !important;
        }

        /* Ensure dropdown stays in hero section */
        .glass-dropdown {
          position: absolute !important;
        }
      `}</style>
    </>
  );
}
