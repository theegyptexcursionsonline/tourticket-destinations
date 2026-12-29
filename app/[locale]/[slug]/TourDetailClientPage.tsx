'use client';

import { formatDuration } from '@/lib/i18n/displayValues';
import React, { useCallback, useState, useRef, useEffect, useMemo } from 'react';
import SafeImage from '@/components/shared/SafeImage';
import { Link } from '@/i18n/navigation';
import { AnimatePresence, motion, useInView } from 'framer-motion';
import {
  Star, Clock, Users, MapPin, Calendar, Heart, Share2, ArrowLeft,
  Check, X, Camera, Shield, ChevronDown, ChevronUp, MessageCircle,
  PenLine, Phone, Mail, ShoppingCart, Info, CheckCircle,
  Umbrella, Bus, Utensils, Mountain, Languages,
  CreditCard, Navigation, Backpack,
  Sun, Snowflake, Eye, Accessibility,
  Smartphone, Headphones, ChevronLeft,
  ChevronRight, ZoomIn
} from 'lucide-react';

// Components
import BookingSidebar from '@/components/BookingSidebar';
import StickyBookButton from '@/components/StickyBookButton';
import ReviewList from '@/components/reviews/ReviewList';
import ReviewForm from '@/components/reviews/ReviewForm';
import TourPriceDisplay from '@/components/pricing/TourPriceDisplay';

// Hooks and contexts
import { useSettings } from '@/hooks/useSettings';
import { useWishlist } from '@/contexts/WishlistContext';
import { useTenant } from '@/contexts/TenantContext';
import { useLocale, useTranslations } from 'next-intl';
import type { Review, Tour } from '@/types';
import toast from 'react-hot-toast';
import { sanitizeRichHtml } from '@/lib/security/sanitizeRichHtml';
import { formatExperienceDescription } from '@/lib/content/experienceDescription';
import { imageMetadataFor } from '@/lib/content/imageMetadata';
import { buildContentBreadcrumbs } from '@/lib/content/breadcrumbs';
import ContentBreadcrumbs from '@/components/navigation/ContentBreadcrumbs';
import InteractiveItineraryMap from '@/components/tours/InteractiveItineraryMap';
import {
  itineraryCoordinateAnchors,
  itineraryDirectionsUrl,
  itineraryAutomaticRouteBase,
  itineraryMapStops,
  itineraryStoredDirectionsUrl,
} from '@/lib/tours/itineraryMap';
import { meetingPointEmbedUrl, meetingPointMapUrl } from '@/lib/tours/meetingPointMap';
import { provableRating } from '@/lib/tours/ratingDisplay';
import { effectiveTourPrice } from '@/lib/pricing/effectivePrice';
import { bookableTripPrice } from '@/lib/pricing/displayPrice';
import { enhancementSections, hasGroupSize, hasList, hasText } from '@/lib/tours/enhancementSections';
import ListingPrice from '@/components/pricing/ListingPrice';
import { bookingTerms } from '@/lib/policy/bookingTerms';
import { answeringTime } from '@/lib/content/answeringTime';

// Enhanced interfaces for additional tour data
interface ItineraryItem {
  time?: string;
  title: string;
  description: string;
  duration?: string;
  location?: string;
  coordinates?: { lat?: number | null; lng?: number | null } | null;
  includes?: string[];
  icon?: string;
}

interface TabItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}

interface TabNavigationProps {
  activeTab: string;
  tabs: TabItem[];
  scrollToSection: (id: string) => void;
  isHeaderVisible: boolean;
}

interface FAQ {
  question: string;
  answer: string;
}

interface TourEnhancement {
  itinerary?: ItineraryItem[];
  whatToBring?: string[];
  whatToWear?: string[];
  physicalRequirements?: string;
  accessibilityInfo?: string[];
  groupSize?: { min: number; max: number };
  transportationDetails?: string;
  mealInfo?: string;
  weatherPolicy?: string;
  photoPolicy?: string;
  tipPolicy?: string;
  healthSafety?: string[];
  culturalInfo?: string[];
  seasonalVariations?: string;
  localCustoms?: string[];
  notSuitableFor?: string[];
  needToKnow?: string[];
}

const cleanPracticalList = (values?: string[]) =>
  Array.isArray(values) ? values.map((value) => value?.trim()).filter(Boolean) as string[] : [];

const cleanPracticalText = (value?: string) => value?.trim() || undefined;

// Only explicit tour content reaches the page. Recommended defaults are copied
// into the tour by an editor, so an empty field always means "hide it".
const extractEnhancementData = (tour: Tour): TourEnhancement => ({
  itinerary: tour.itinerary && tour.itinerary.length > 0 ? tour.itinerary.map(item => ({
    ...item,
    icon: item.icon || 'location',
  })) : [],
  whatToBring: cleanPracticalList(tour.whatToBring),
  whatToWear: cleanPracticalList(tour.whatToWear),
  physicalRequirements: cleanPracticalText(tour.physicalRequirements),
  accessibilityInfo: cleanPracticalList(tour.accessibilityInfo),
  groupSize: tour.groupSize || (tour.maxGroupSize ? { min: 1, max: tour.maxGroupSize } : undefined),
  transportationDetails: cleanPracticalText(tour.transportationDetails),
  mealInfo: cleanPracticalText(tour.mealInfo),
  weatherPolicy: cleanPracticalText(tour.weatherPolicy),
  photoPolicy: cleanPracticalText(tour.photoPolicy),
  tipPolicy: cleanPracticalText(tour.tipPolicy),
  healthSafety: cleanPracticalList(tour.healthSafety),
  culturalInfo: cleanPracticalList(tour.culturalInfo),
  seasonalVariations: cleanPracticalText(tour.seasonalVariations),
  localCustoms: cleanPracticalList(tour.localCustoms),
  notSuitableFor: cleanPracticalList(tour.notSuitableFor),
  needToKnow: cleanPracticalList(tour.needToKnow),
});

const getDisplayTags = (tags?: string[]) => {
  if (!Array.isArray(tags)) return [];

  return Array.from(
    new Set(
      tags
        .map((tag) => tag?.trim())
        .filter(Boolean)
    )
  ).slice(0, 2);
};

const TOUR_IMAGE_FALLBACK = '/hero2.jpg';
const BROKEN_TOUR_IMAGE_IDS = [
  'stszvuu6u6hbqzw6crh4',
  'puqu1zubrvy6p2zhekyv',
  'srtr88zc2tmghtucmhms',
];

function getSafeTourImage(image?: string | null): string {
  const candidate = typeof image === 'string' && image.trim() ? image.trim() : TOUR_IMAGE_FALLBACK;

  if (BROKEN_TOUR_IMAGE_IDS.some((imageId) => candidate.includes(imageId))) {
    return TOUR_IMAGE_FALLBACK;
  }

  return candidate;
}

// Enhanced Lightbox Component
const Lightbox = ({ images, selectedIndex, onClose }: { images: string[], selectedIndex: number, onClose: () => void }) => {
  const ui = useTranslations('ui');
  const [currentIndex, setCurrentIndex] = useState(selectedIndex);

  const nextImage = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    setCurrentIndex((prevIndex) => (prevIndex + 1) % images.length);
  };

  const prevImage = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    setCurrentIndex((prevIndex) => (prevIndex - 1 + images.length) % images.length);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        setCurrentIndex((prevIndex) => (prevIndex + 1) % images.length);
      }
      if (e.key === 'ArrowLeft') {
        setCurrentIndex((prevIndex) => (prevIndex - 1 + images.length) % images.length);
      }
      if (e.key === 'Escape') onClose();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [images.length, onClose]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4"
    >
      <button
        onClick={onClose}
        className="absolute top-4 end-4 text-white hover:text-red-500 transition-colors z-50"
        aria-label={ui('closeLightbox')}
      >
        <X size={32} />
      </button>

      <div className="relative w-full h-full max-w-5xl max-h-screen flex items-center justify-center">
        <AnimatePresence mode="wait">
          <motion.img
            key={currentIndex}
            src={images[currentIndex]}
            alt={`Tour image ${currentIndex + 1}`}
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-full object-contain rounded-lg"
          />
        </AnimatePresence>
      </div>

      <button
        onClick={prevImage}
        className="absolute start-4 top-1/2 -translate-y-1/2 p-2 bg-white/20 rounded-full text-white hover:bg-white/40 transition-colors"
        aria-label={ui('previousImage')}
      >
        <ChevronLeft size={28} />
      </button>

      <button
        onClick={nextImage}
        className="absolute end-4 top-1/2 -translate-y-1/2 p-2 bg-white/20 rounded-full text-white hover:bg-white/40 transition-colors"
        aria-label={ui('nextImage')}
      >
        <ChevronRight size={28} />
      </button>
       
       <div 
        className="absolute bottom-4 start-1/2 -translate-x-1/2 bg-black/50 text-white text-sm px-3 py-1 rounded-full"
        onClick={(e) => e.stopPropagation()}
       >
        {currentIndex + 1} / {images.length}
      </div>
    </motion.div>
  );
};

// useScrollDirection hook
function useScrollDirection() {
  const [isVisible, setIsVisible] = useState(true);
  const [scrollY, setScrollY] = useState(0);
  useEffect(() => {
    let lastScrollY = typeof window !== 'undefined' ? window.pageYOffset : 0;
    const updateScroll = () => {
      const currentScrollY = window.pageYOffset;
      setIsVisible(lastScrollY > currentScrollY || currentScrollY < 100);
      setScrollY(currentScrollY);
      lastScrollY = currentScrollY;
    };
    window.addEventListener('scroll', updateScroll, { passive: true });
    return () => window.removeEventListener('scroll', updateScroll);
  }, []);
  return { scrollY, isVisible };
}

const TabNavigation = ({ activeTab, tabs, scrollToSection, isHeaderVisible }: TabNavigationProps) => {
  const ui = useTranslations('ui');
  const stickyTop = isHeaderVisible ? 'top-16 md:top-20' : 'top-0';
  const navRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollButtons = () => {
    const container = navRef.current;
    if (!container) return;
    setCanScrollLeft(container.scrollLeft > 8);
    setCanScrollRight(container.scrollLeft + container.clientWidth < container.scrollWidth - 8);
  };

  const scrollBy = (delta: number) => {
    const container = navRef.current;
    if (!container) return;
    container.scrollBy({ left: delta, behavior: 'smooth' });
  };

  useEffect(() => {
    const container = navRef.current;
    if (!container || !activeTab) return;

    const selector = `a[data-tab-id="${activeTab}"]`;
    let activeEl = container.querySelector(selector) as HTMLElement | null;

    if (!activeEl) {
      const fallback = container.querySelector(`a[href="#${activeTab}"]`) as HTMLElement | null;
      if (!fallback) return;
      activeEl = fallback;
    }

    const elRect = activeEl.getBoundingClientRect();
    const contRect = container.getBoundingClientRect();

    const elLeft = elRect.left - contRect.left + container.scrollLeft;
    const elRight = elLeft + elRect.width;
    const visibleLeft = container.scrollLeft;
    const visibleRight = container.scrollLeft + container.clientWidth;

    if (elLeft < visibleLeft + 12) {
      container.scrollTo({ left: Math.max(0, elLeft - 12), behavior: 'smooth' });
    }
    else if (elRight > visibleRight - 12) {
      const delta = elRight - visibleRight + 12;
      container.scrollTo({ left: container.scrollLeft + delta, behavior: 'smooth' });
    }

    setTimeout(updateScrollButtons, 250);
    updateScrollButtons();
  }, [activeTab]);

  useEffect(() => {
    const container = navRef.current;
    if (!container) return;
    updateScrollButtons();
    const onScroll = () => updateScrollButtons();
    container.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', updateScrollButtons);
    return () => {
      container.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', updateScrollButtons);
    };
  }, []);

  return (
    <div
      className={`sticky ${stickyTop} z-20 -mx-4 sm:mx-0 transition-all duration-300
        bg-white/30 backdrop-blur-md border-b border-white/20 shadow-lg rounded-xl`}
    >
      <div className="container mx-auto px-2 sm:px-4">
        <div className="relative">
          <button
            aria-hidden={!canScrollLeft}
            aria-label={ui('scrollLeft')}
            onClick={() => scrollBy(-160)}
            className={`absolute start-0 top-1/2 -translate-y-1/2 z-20 p-1 rounded-full bg-white shadow-sm transition-opacity ${canScrollLeft ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
            type="button"
          >
            <ChevronLeft size={18} />
          </button>

          <div
            ref={navRef}
            className="flex gap-2 overflow-x-auto scrollbar-hide px-8 py-2 scroll-smooth"
            role="tablist"
            aria-label={ui('tourSections')}
          >
            {tabs.map((tab) => (
              <a
                key={tab.id}
                href={`#${tab.id}`}
                data-tab-id={tab.id}
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={(e) => {
                  e.preventDefault();
                  scrollToSection(tab.id);
                }}
                className={`flex items-center gap-2 px-3 sm:px-4 py-2 text-sm font-medium rounded-lg whitespace-nowrap transition-colors ${
                  activeTab === tab.id
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-red-600'
                }`}
              >
                <tab.icon size={18} />
                {tab.label}
              </a>
            ))}
          </div>

          <button
            aria-hidden={!canScrollRight}
            aria-label={ui('scrollRight')}
            onClick={() => scrollBy(160)}
            className={`absolute end-0 top-1/2 -translate-y-1/2 z-20 p-1 rounded-full bg-white shadow-sm transition-opacity ${canScrollRight ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
            type="button"
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
    </div>
  );
};

const ItineraryIcon = ({ iconType, className = "w-5 h-5" }: { iconType?: string, className?: string }) => {
  const icons: { [key: string]: JSX.Element } = {
    location: <MapPin className={className} />,
    transport: <Bus className={className} />,
    monument: <Mountain className={className} />,
    camera: <Camera className={className} />,
    food: <Utensils className={className} />,
    time: <Clock className={className} />,
    info: <Info className={className} />,
    activity: <Users className={className} />,
    shopping: <ShoppingCart className={className} />,
  };
  
  return icons[iconType || 'location'] || icons.location;
};

const ItinerarySection = ({ itinerary, tourLocation, tourTitle, sectionRef }: { itinerary: ItineraryItem[], tourLocation?: string, tourTitle?: string, sectionRef: React.RefObject<HTMLDivElement | null> }) => {
  const locale = useLocale();
  const t = useTranslations('tour');
  // Recomputed only when the itinerary changes, not on every scroll tick.
  const stops = useMemo(() => itineraryMapStops(itinerary), [itinerary]);
  const showMap = useMemo(
    () => itineraryCoordinateAnchors(itinerary).length > 0
      || Boolean(itineraryAutomaticRouteBase(itinerary, tourLocation, tourTitle)),
    [itinerary, tourLocation, tourTitle],
  );
  const openMapsUrl = useMemo(
    () => itineraryStoredDirectionsUrl(itinerary) || itineraryDirectionsUrl(stops, tourLocation),
    [itinerary, stops, tourLocation],
  );
  const [activeItineraryIndex, setActiveItineraryIndex] = useState(0);
  const selectItineraryStage = useCallback((index: number) => {
    setActiveItineraryIndex(index);
  }, []);

  return (
    <div ref={sectionRef} id="itinerary" className="space-y-6 scroll-mt-24">
      <h3 className="text-xl font-bold text-slate-800 mb-4 flex items-center gap-2">
        <Clock size={24} className="text-red-600" />
        {t('detailedItinerary')}
      </h3>

      {/* Split Layout: Itinerary Items + Map */}
      <div className={`grid grid-cols-1 ${showMap ? 'lg:grid-cols-2' : ''} gap-6`}>
        {/* Left: Itinerary Timeline */}
        <div className="relative order-2 lg:order-1">
          {/* Dotted line connector */}
          <div className="absolute start-5 top-5 bottom-5 w-0.5 border-s-2 border-dashed border-slate-300"></div>

          <div className="max-h-[600px] lg:max-h-[700px] overflow-y-auto pe-2 custom-scrollbar">
            {itinerary.map((item, index) => (
              <div key={index} className="relative flex items-start gap-4 pb-6 last:pb-0">
                {/* Timeline connection point */}
                <div className="flex-shrink-0 relative z-10">
                  {/* Outer ring */}
                  <div className={`absolute inset-0 rounded-full ${
                    index === 0 ? 'bg-green-100 animate-pulse' :
                    index === itinerary.length - 1 ? 'bg-red-100' :
                    'bg-blue-100'
                  }`} style={{ transform: 'scale(1.16)' }}></div>

                  {/* Icon circle */}
                  <div className={`relative w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm shadow-lg ${
                    index === 0 ? 'bg-green-600' :
                    index === itinerary.length - 1 ? 'bg-red-600' :
                    'bg-blue-600'
                  } text-white`}>
                    <ItineraryIcon iconType={item.icon} className="w-5 h-5" />
                  </div>

                  {/* Connecting dots */}
                  {index < itinerary.length - 1 && (
                    <div className="absolute top-full start-1/2 -translate-x-1/2 flex flex-col gap-1 py-2">
                      <div className="w-2 h-2 rounded-full bg-slate-300"></div>
                      <div className="w-2 h-2 rounded-full bg-slate-300"></div>
                      <div className="w-2 h-2 rounded-full bg-slate-300"></div>
                    </div>
                  )}
                </div>

                {/* Content card */}
                <div className="flex-1 bg-white p-4 rounded-xl border border-slate-200 shadow-sm hover:shadow-lg hover:border-blue-300 transition-all duration-200">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-3">
                      <span className={`text-sm font-semibold px-3 py-1 rounded-full ${
                        index === 0 ? 'bg-green-50 text-green-700' :
                        index === itinerary.length - 1 ? 'bg-red-50 text-red-700' :
                        'bg-blue-50 text-blue-700'
                      }`}>
                        {item.time}
                      </span>
                      {item.duration && (
                        <span className="text-xs text-slate-500 bg-slate-100 px-2 py-1 rounded-full">
                          {formatDuration(item.duration, locale)}
                        </span>
                      )}
                    </div>
                    {item.location && (
                      <div className="flex items-center gap-1 text-xs text-slate-500 bg-slate-50 px-2 py-1 rounded-full">
                        <MapPin size={12} />
                        <span className="hidden md:inline">{item.location}</span>
                      </div>
                    )}
                  </div>
                  <h4 className="font-bold text-slate-800 mb-2 text-base">{item.title}</h4>
                  <p className="text-slate-600 text-sm leading-relaxed mb-3">{item.description}</p>
                  {item.includes && item.includes.length > 0 && (
                    <div className="border-t border-slate-100 pt-3 mt-3">
                      <p className="text-xs font-semibold text-slate-700 mb-2">{t('itineraryIncludes')}:</p>
                      <div className="flex flex-wrap gap-2">
                        {item.includes.map((include, i) => (
                          <span key={i} className="text-xs bg-emerald-50 text-emerald-700 px-2 py-1 rounded-full flex items-center gap-1">
                            <Check size={12} />
                            {include}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right: lazy, keyless open map. Customer views never geocode. */}
        {showMap ? (
          <div className="relative order-1 lg:order-2 lg:sticky lg:top-24 lg:self-start">
            <InteractiveItineraryMap
              itinerary={itinerary}
              tourLocation={tourLocation}
              tourTitle={tourTitle}
              openMapsUrl={openMapsUrl}
              activeIndex={activeItineraryIndex}
              onSelect={selectItineraryStage}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
};

const PracticalInfoSection = ({ enhancement, sectionRef }: { enhancement: TourEnhancement, sectionRef: React.RefObject<HTMLDivElement | null> }) => {
  const ui = useTranslations('ui');
  const t = useTranslations('tour');
  return (
  <div ref={sectionRef} id="practical" className="space-y-8 scroll-mt-24">
    <h3 className="text-xl font-bold text-slate-800 mb-4 flex items-center gap-2">
      <Backpack size={24} className="text-blue-600" />
      {t('practicalInfo')}
    </h3>
    {(hasList(enhancement.whatToBring) || hasList(enhancement.whatToWear)) && (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-8 md:items-start">
      {hasList(enhancement.whatToBring) && (
      <div className="bg-slate-50 p-6 rounded-xl">
        <h4 className="font-bold text-slate-800 mb-4 flex items-center gap-2">
          <Backpack size={20} className="text-blue-600" />
          {t('whatToBring')}
        </h4>
        <ul className="space-y-2">
          {enhancement.whatToBring?.map((item, index) => (
            <li key={index} className="flex items-start gap-2 text-sm">
              <CheckCircle size={16} className="text-green-600 mt-0.5 flex-shrink-0" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
      )}

      {hasList(enhancement.whatToWear) && (
      <div className="bg-slate-50 p-6 rounded-xl">
        <h4 className="font-bold text-slate-800 mb-4 flex items-center gap-2">
          <Sun size={20} className="text-yellow-600" />
          {t('whatToWear')}
        </h4>
        <ul className="space-y-2">
          {enhancement.whatToWear?.map((item, index) => (
            <li key={index} className="flex items-start gap-2 text-sm">
              <CheckCircle size={16} className="text-green-600 mt-0.5 flex-shrink-0" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
      )}
    </div>
    )}

    {hasText(enhancement.physicalRequirements) && (
      <div className="bg-blue-50 p-6 rounded-xl border border-blue-200">
        <h4 className="font-bold text-blue-900 mb-3 flex items-center gap-2">
          <Mountain size={20} />
          {t('physicalRequirements')}
        </h4>
        <p className="text-blue-800 text-sm leading-relaxed">{enhancement.physicalRequirements}</p>
      </div>
    )}

    {(enhancement.notSuitableFor?.length || enhancement.needToKnow?.length) ? (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:items-start">
        {enhancement.notSuitableFor && enhancement.notSuitableFor.length > 0 && (
          <div className="bg-rose-50 p-6 rounded-xl border border-rose-200">
            <h4 className="font-bold text-rose-900 mb-4">{ui('notSuitableFor')}</h4>
            <ul className="space-y-2">
              {enhancement.notSuitableFor.map((item, index) => (
                <li key={index} className="flex items-start gap-2 text-sm text-rose-800">
                  <X size={16} className="mt-0.5 flex-shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {enhancement.needToKnow && enhancement.needToKnow.length > 0 && (
          <div className="bg-amber-50 p-6 rounded-xl border border-amber-200">
            <h4 className="font-bold text-amber-900 mb-4">{ui('needToKnow')}</h4>
            <ul className="space-y-2">
              {enhancement.needToKnow.map((item, index) => (
                <li key={index} className="flex items-start gap-2 text-sm text-amber-900">
                  <Info size={16} className="mt-0.5 flex-shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    ) : null}

    {hasGroupSize(enhancement.groupSize) && (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="text-center p-4 bg-white border border-slate-200 rounded-lg">
          <Users size={24} className="text-slate-600 mx-auto mb-2" />
          <div className="font-bold text-lg text-slate-800">
            {enhancement.groupSize?.min}-{enhancement.groupSize?.max}
          </div>
          <div className="text-sm text-slate-500">{t('participants')}</div>
        </div>
        <div className="text-center p-4 bg-white border border-slate-200 rounded-lg">
          <Languages size={24} className="text-slate-600 mx-auto mb-2" />
          <div className="font-bold text-lg text-slate-800">{t('multi')}</div>
          <div className="text-sm text-slate-500">{t('languages')}</div>
        </div>
        <div className="text-center p-4 bg-white border border-slate-200 rounded-lg">
          <Shield size={24} className="text-slate-600 mx-auto mb-2" />
          <div className="font-bold text-lg text-slate-800">{t('safe')}</div>
          <div className="text-sm text-slate-500">{t('andSecure')}</div>
        </div>
      </div>
    )}
  </div>
  );
};

const AccessibilitySection = ({ enhancement, sectionRef }: { enhancement: TourEnhancement, sectionRef: React.RefObject<HTMLDivElement | null> }) => {
  const t = useTranslations('tour');
  return (
  <div ref={sectionRef} id="accessibility" className="space-y-6 scroll-mt-24">
    <h3 className="text-xl font-bold text-slate-800 mb-4 flex items-center gap-2">
      <Accessibility size={24} className="text-purple-600" />
      {t('accessibilitySpecialReq')}
    </h3>

    {(hasList(enhancement.accessibilityInfo) || hasList(enhancement.healthSafety)) && (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:items-start">
      {hasList(enhancement.accessibilityInfo) && (
      <div className="bg-purple-50 p-6 rounded-xl">
        <h4 className="font-bold text-purple-900 mb-4">{t('accessibilityInfo')}</h4>
        <ul className="space-y-3">
          {enhancement.accessibilityInfo?.map((item, index) => (
            <li key={index} className="flex items-start gap-3 text-sm text-purple-800">
              <Info size={16} className="text-purple-600 mt-0.5 flex-shrink-0" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
      )}

      {hasList(enhancement.healthSafety) && (
      <div className="bg-green-50 p-6 rounded-xl">
        <h4 className="font-bold text-green-900 mb-4">{t('healthSafetyMeasures')}</h4>
        <ul className="space-y-3">
          {enhancement.healthSafety?.map((item, index) => (
            <li key={index} className="flex items-start gap-3 text-sm text-green-800">
              <Shield size={16} className="text-green-600 mt-0.5 flex-shrink-0" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
      )}
    </div>
    )}

    {hasText(enhancement.transportationDetails) && (
      <div className="bg-slate-50 p-6 rounded-xl">
        <h4 className="font-bold text-slate-800 mb-3 flex items-center gap-2">
          <Bus size={20} className="text-blue-600" />
          {t('transportationDetails')}
        </h4>
        <p className="text-slate-700 text-sm leading-relaxed">{enhancement.transportationDetails}</p>
      </div>
    )}
  </div>
  );
};

const PoliciesSection = ({ enhancement, sectionRef }: { enhancement: TourEnhancement, sectionRef: React.RefObject<HTMLDivElement | null> }) => {
  const t = useTranslations('tour');
  return (
  <div ref={sectionRef} id="policies" className="space-y-6 scroll-mt-24">
    <h3 className="text-xl font-bold text-slate-800 mb-4 flex items-center gap-2">
      <Shield size={24} className="text-red-600" />
      {t('policies')}
    </h3>
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:items-start">
      {hasText(enhancement.weatherPolicy) && (
      <div className="bg-sky-50 p-6 rounded-xl">
        <h4 className="font-bold text-sky-900 mb-3 flex items-center gap-2">
          <Umbrella size={20} className="text-sky-600" />
          {t('weatherPolicy')}
        </h4>
        <p className="text-sky-800 text-sm leading-relaxed">{enhancement.weatherPolicy}</p>
      </div>
      )}

      {hasText(enhancement.photoPolicy) && (
      <div className="bg-pink-50 p-6 rounded-xl">
        <h4 className="font-bold text-pink-900 mb-3 flex items-center gap-2">
          <Camera size={20} className="text-pink-600" />
          {t('photographyPolicy')}
        </h4>
        <p className="text-pink-800 text-sm leading-relaxed">{enhancement.photoPolicy}</p>
      </div>
      )}

      {hasText(enhancement.tipPolicy) && (
      <div className="bg-yellow-50 p-6 rounded-xl">
        <h4 className="font-bold text-yellow-900 mb-3 flex items-center gap-2">
          <CreditCard size={20} className="text-yellow-600" />
          {t('gratuityPolicy')}
        </h4>
        <p className="text-yellow-800 text-sm leading-relaxed">{enhancement.tipPolicy}</p>
      </div>
      )}

      {hasText(enhancement.mealInfo) && (
      <div className="bg-orange-50 p-6 rounded-xl">
        <h4 className="font-bold text-orange-900 mb-3 flex items-center gap-2">
          <Utensils size={20} className="text-orange-600" />
          {t('mealInfo')}
        </h4>
        <p className="text-orange-800 text-sm leading-relaxed">{enhancement.mealInfo}</p>
      </div>
      )}
    </div>
  </div>
  );
};

const CulturalSection = ({ enhancement, sectionRef }: { enhancement: TourEnhancement, sectionRef: React.RefObject<HTMLDivElement | null> }) => {
  const t = useTranslations('tour');
  return (
  <div ref={sectionRef} id="cultural" className="space-y-6 scroll-mt-24">
    <h3 className="text-xl font-bold text-slate-800 mb-4 flex items-center gap-2">
      <Heart size={24} className="text-teal-600" />
      {t('culturalInfo')}
    </h3>
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:items-start">
      {hasList(enhancement.culturalInfo) && (
      <div className="bg-indigo-50 p-6 rounded-xl">
        <h4 className="font-bold text-indigo-900 mb-4 flex items-center gap-2">
          <Eye size={20} className="text-indigo-600" />
          {t('culturalHighlights')}
        </h4>
        <ul className="space-y-2">
          {enhancement.culturalInfo?.map((item, index) => (
            <li key={index} className="flex items-start gap-2 text-sm text-indigo-800">
              <Star size={16} className="text-indigo-600 mt-0.5 flex-shrink-0" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
      )}

      {hasList(enhancement.localCustoms) && (
      <div className="bg-teal-50 p-6 rounded-xl">
        <h4 className="font-bold text-teal-900 mb-4 flex items-center gap-2">
          <Heart size={20} className="text-teal-600" />
          {t('localCustomsEtiquette')}
        </h4>
        <ul className="space-y-2">
          {enhancement.localCustoms?.map((item, index) => (
            <li key={index} className="flex items-start gap-2 text-sm text-teal-800">
              <Info size={16} className="text-teal-600 mt-0.5 flex-shrink-0" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
      )}
    </div>

    {hasText(enhancement.seasonalVariations) && (
      <div className="bg-slate-50 p-6 rounded-xl">
        <h4 className="font-bold text-slate-800 mb-3 flex items-center gap-2">
          <Snowflake size={20} className="text-slate-600" />
          {t('seasonalVariations')}
        </h4>
        <p className="text-slate-700 text-sm leading-relaxed">{enhancement.seasonalVariations}</p>
      </div>
    )}
  </div>
  );
};

const EnhancedFAQ = ({ faqs, sectionRef }: { faqs: FAQ[], sectionRef: React.RefObject<HTMLDivElement | null> }) => {
  const t = useTranslations('tour');
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  const faqsToShow = faqs && faqs.length > 0 ? faqs : [
    {
      question: "What happens if I'm late for the departure?",
      answer: "Please arrive 15 minutes before departure. Late arrivals cannot be accommodated due to strict departure schedules. No refunds are provided for missed departures due to tardiness."
    },
    {
      question: "Can dietary restrictions be accommodated?",
      answer: "Yes! We offer vegetarian options and can accommodate most dietary restrictions with advance notice. Please inform us at least 24 hours before your tour."
    },
    {
      question: "Is this tour suitable for children?",
      answer: "Absolutely! Children 4-13 receive discounted pricing, and children 0-3 travel free. The tour is family-friendly with safety measures in place."
    },
    {
      question: "What if the weather is bad?",
      answer: "Tours operate in most weather conditions. Only severe weather will result in cancellation with full refund."
    },
    {
      question: "Can I bring my own food or drinks?",
      answer: "Outside food and beverages policies vary by tour. Special dietary needs can be accommodated with advance notice."
    },
    {
      question: "Is the tour wheelchair accessible?",
      answer: "Accessibility varies by tour. Please contact us in advance to discuss specific needs and ensure we can accommodate your requirements."
    },
    {
      question: "Can I reschedule my booking?",
      answer: "Yes, bookings can be rescheduled up to 24 hours before departure subject to availability. Changes within 24 hours may incur additional fees."
    },
    {
      question: "Are professional photos available?",
      answer: "Professional photography services can be arranged for an additional fee. Please inquire when booking. Personal photography is encouraged throughout the tour."
    }
  ];

  return (
    <div ref={sectionRef} id="faq" className="space-y-4 scroll-mt-24">
      <h3 className="text-xl font-bold text-slate-800 mb-6 flex items-center gap-2">
        <MessageCircle size={24} className="text-orange-600" />
        {t('faq')}
      </h3>
      {faqsToShow.map((faq, index) => (
        <div key={index} className="border border-slate-200 rounded-lg">
          <button
            onClick={() => setOpenFaq(openFaq === index ? null : index)}
            className="w-full p-4 text-start flex items-center justify-between hover:bg-slate-50 transition-colors"
          >
            <span className="font-semibold text-slate-800 pe-4">{faq.question}</span>
            {openFaq === index ? (
              <ChevronUp size={20} className="text-slate-500 flex-shrink-0" />
            ) : (
              <ChevronDown size={20} className="text-slate-500 flex-shrink-0" />
            )}
          </button>
          {openFaq === index && (
            <div className="px-4 pb-4 border-t border-slate-100">
              <p className="text-slate-600 text-sm leading-relaxed mt-3">{faq.answer}</p>
            </div>
          )}
        </div>
      ))}
    </div>
  );
};

const ReviewsSection = ({ tour, reviews, onReviewSubmitted, sectionRef, onBookNow }: {
  tour: Tour,
  reviews: Review[],
  onReviewSubmitted: (review: Review) => void,
  sectionRef: React.RefObject<HTMLDivElement | null>,
  onBookNow: () => void,
}) => {
  const t = useTranslations('tour');
  const [currentReviews, setCurrentReviews] = useState<Review[]>(reviews);

  const handleReviewUpdated = (updatedReview: Review) => {
    setCurrentReviews(prevReviews => 
      prevReviews.map(review => 
        review._id === updatedReview._id ? updatedReview : review
      )
    );
  };

  const handleReviewDeleted = (reviewId: string) => {
    setCurrentReviews(prevReviews => 
      prevReviews.filter(review => review._id !== reviewId)
    );
  };

  const handleNewReview = (newReview: Review) => {
    setCurrentReviews(prevReviews => [newReview, ...prevReviews]);
    onReviewSubmitted(newReview);
  };

  // Only real reviews produce an average. Falling back to the admin-set
  // tour.rating printed a score above an empty review list.
  const averageRating = currentReviews.length > 0
    ? (currentReviews.reduce((acc, review) => acc + review.rating, 0) / currentReviews.length).toFixed(1)
    : null;

  return (
    <div ref={sectionRef} id="reviews" className="space-y-6 scroll-mt-24">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-slate-800">{t('reviews')}</h2>
        {averageRating && (
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1">
              <Star size={18} className="text-yellow-500 fill-current" />
              <span className="font-bold text-lg">{averageRating}</span>
            </div>
            <span className="text-slate-500">({t('reviewsCount', { count: currentReviews?.length || 0 })})</span>
          </div>
        )}
      </div>

      
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <ReviewList 
          reviews={currentReviews} 
          onReviewUpdated={handleReviewUpdated}
          onReviewDeleted={handleReviewDeleted}
        />
        
        <div className="border-t border-slate-200 p-6">
          <ReviewForm
            tourId={tour._id}
            onReviewSubmitted={handleNewReview}
            onBookNow={onBookNow}
          />
        </div>
        
        <div className="container mx-auto px-4 my-8">
        </div>
      </div>
    </div>
  );
};

const ExperienceDescription = ({ html }: { html: string }) => {
  const ui = useTranslations('ui');
  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <div className="mb-8 w-full">
      <div className="relative">
        <div
          className={`prose prose-slate max-w-none text-[16px] leading-7 text-slate-600 transition-[max-height] duration-300 md:text-[17px] md:leading-8 [&_p]:mb-5 [&_p:last-child]:mb-0 ${isExpanded ? 'max-h-[80rem]' : 'max-h-72 overflow-hidden'}`}
          dangerouslySetInnerHTML={{ __html: html }}
        />
        {!isExpanded && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-white to-transparent" />}
      </div>
      <button
        type="button"
        onClick={() => setIsExpanded((value) => !value)}
        className="mt-3 inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 transition-colors hover:border-slate-400 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[var(--primary-color)] focus:ring-offset-2"
        aria-expanded={isExpanded}
      >
        {isExpanded ? ui('showLess') : ui('readFull')}
      </button>
    </div>
  );
};

/**
 * The editor offers both a repeater ("What's Included") and a one-per-line
 * list ("What's Included (List)") — they are the same customer-facing list,
 * so both are shown here, de-duplicated. "What's Not Included (List)" was
 * stored but never rendered on the network storefront (client report, MT
 * sheet 2026-08-31; EEO parity of 36d72d1).
 */
export const mergeContentLists = (...lists: Array<string[] | undefined>): string[] => {
  const seen = new Set<string>();
  const merged: string[] = [];
  for (const list of lists) {
    for (const raw of list || []) {
      const item = String(raw || '').trim();
      if (!item) continue;
      const key = item.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }
  }
  return merged;
};

const OverviewSection = ({ tour, sectionRef }: { tour: Tour, sectionRef: React.RefObject<HTMLDivElement | null> }) => {
  const t = useTranslations('tour');
  const includedItems = mergeContentLists(tour.includes, tour.whatsIncluded);
  const notIncludedItems = mergeContentLists(tour.whatsNotIncluded);
  return (
  <div ref={sectionRef} id="overview" className="space-y-8 scroll-mt-24">
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:p-8">
      <div className="mb-6">
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--primary-color)]">{t('overview')}</p>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">{t('aboutExperience')}</h2>
      </div>
      <ExperienceDescription html={formatExperienceDescription(sanitizeRichHtml(tour.longDescription || tour.description))} />
      <div className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-7 md:grid-cols-2 md:gap-5">
        {includedItems.length > 0 && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5">
            <h3 className="mb-4 flex items-center gap-2.5 text-lg font-semibold text-slate-900"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50"><CheckCircle size={18} className="text-emerald-600" /></span>{t('includes')}</h3>
            <ul className="space-y-3">
              {includedItems.map((item, index) => (
                <li key={index} className="flex items-start gap-3 text-slate-600">
                  <CheckCircle size={16} className="mt-0.5 flex-shrink-0 text-emerald-600" />
                  <span className="text-sm leading-6">{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {notIncludedItems.length > 0 && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5" data-section="not-included">
            <h3 className="mb-4 flex items-center gap-2.5 text-lg font-semibold text-slate-900"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-50"><X size={18} className="text-rose-600" /></span>{t('notIncluded')}</h3>
            <ul className="space-y-3">
              {notIncludedItems.map((item, index) => (
                <li key={index} className="flex items-start gap-3 text-slate-600">
                  <X size={16} className="mt-0.5 flex-shrink-0 text-rose-600" />
                  <span className="text-sm leading-6">{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {tour.highlights && tour.highlights.length > 0 && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5">
            <h3 className="mb-4 flex items-center gap-2.5 text-lg font-semibold text-slate-900"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50"><Star size={18} className="fill-current text-amber-500" /></span>{t('highlights')}</h3>
            <ul className="space-y-3">
              {tour.highlights.map((highlight, index) => (
                <li key={index} className="flex items-start gap-3 text-slate-600">
                  <Star size={16} className="mt-0.5 flex-shrink-0 fill-current text-amber-500" />
                  <span className="text-sm leading-6">{highlight}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div className="bg-slate-50 p-5 rounded-lg text-center border border-slate-100">
        <Calendar className="w-8 h-8 text-red-600 mx-auto mb-2" />
        <h3 className="font-semibold text-slate-900">{t('freeCancellation')}</h3>
        <p className="text-sm text-slate-600">{t('upTo24Hours')}</p>
      </div>
      <div className="bg-slate-50 p-5 rounded-lg text-center border border-slate-100">
        <Users className="w-8 h-8 text-red-600 mx-auto mb-2" />
        <h3 className="font-semibold text-slate-900">{t('groupFriendly')}</h3>
        <p className="text-sm text-slate-600">{t('perfectForAllGroups')}</p>
      </div>
      <div className="bg-slate-50 p-5 rounded-lg text-center border border-slate-100">
        <Smartphone className="w-8 h-8 text-red-600 mx-auto mb-2" />
        <h3 className="font-semibold text-slate-900">{t('mobileTicket')}</h3>
        <p className="text-sm text-slate-600">{t('showOnSmartphone')}</p>
      </div>
    </div>
  </div>
  );
};

// Main interface
interface TourPageClientProps {
  tour: Tour;
  relatedTours: Tour[];
  initialReviews?: Review[];
  // Server-prefetched stop-sale state keyed by YYYY-MM-DD. Passed through
  // to BookingSidebar so the calendar renders with correct state on first
  // paint instead of making 6 client-side fetches on mount.
  initialStopSaleDates?: Record<string, 'full' | 'partial'>;
}

// Main TourPageClient component
export default function TourPageClient({ tour, relatedTours, initialReviews = [], initialStopSaleDates }: TourPageClientProps) {
  const ui = useTranslations('ui');
  const { formatPrice } = useSettings();
  const { tenant } = useTenant();
  const locale = useLocale();
  const t = useTranslations('tour');
  const tCommon = useTranslations('common');
  const tWishlist = useTranslations('wishlist');
  const breadcrumbs = buildContentBreadcrumbs({ currentTitle: tour.title, breadcrumbLabel: tour.breadcrumbLabel, parentPage: tour.parentPage, rootLabel: t('tours'), rootHref: '/search', homeLabel: ui('home') });
  const tourHeadlinePrice = bookableTripPrice(tour);
  const meetingMapHref = meetingPointMapUrl(tour.meetingPoint);
  const meetingMapEmbed = meetingPointEmbedUrl(tour.meetingPoint);
  const [isBookingSidebarOpen, setBookingSidebarOpen] = useState(false);
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const { addToWishlist, removeFromWishlist, isWishlisted } = useWishlist();
  
  const [reviews, setReviews] = useState<Review[]>(initialReviews);

  // Tenant-specific contact info
  const tContact = useTranslations('contact');
  const contactPhone = tenant?.contact?.phone || '';
  const contactEmail = tenant?.contact?.email || '';

  const tourIsWishlisted = isWishlisted(tour._id);

  const handleReviewSubmitted = (newReview: Review) => {
    setReviews(prevReviews => [newReview, ...prevReviews]);
    toast.success(t('reviewSubmitted'));
  };

  const handleWishlistToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (tourIsWishlisted) {
      removeFromWishlist(tour._id);
      toast.success(tWishlist('removedFromWishlist'));
    } else {
      addToWishlist(tour);
      toast.success(tWishlist('addedToWishlist'));
    }
  };

  const handleShare = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const shareData = {
      title: tour.title,
      text: `Check out this amazing tour: ${tour.title}`,
      url: window.location.href,
    };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
      } catch (err: unknown) {
        console.error('Error sharing:', err);
      }
    } else {
      try {
        await navigator.clipboard.writeText(window.location.href);
        toast.success(t('linkCopied'));
      } catch {
        toast.error(t('couldNotCopyLink'));
      }
    }
  };

  const [activeTab, setActiveTab] = useState('overview');
  
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);

  const { isVisible: isHeaderVisible } = useScrollDirection();

  const overviewRef = useRef<HTMLDivElement | null>(null);
  const itineraryRef = useRef<HTMLDivElement | null>(null);
  const practicalRef = useRef<HTMLDivElement | null>(null);
  const accessibilityRef = useRef<HTMLDivElement | null>(null);
  const policiesRef = useRef<HTMLDivElement | null>(null);
  const culturalRef = useRef<HTMLDivElement | null>(null);
  const reviewsRef = useRef<HTMLDivElement | null>(null);
  const faqRef = useRef<HTMLDivElement | null>(null);

  const inViewOptions = { amount: 0.1 } as const;
  const isOverviewInView = useInView(overviewRef, inViewOptions);
  const isItineraryInView = useInView(itineraryRef, inViewOptions);
  const isPracticalInView = useInView(practicalRef, inViewOptions);
  const isAccessibilityInView = useInView(accessibilityRef, inViewOptions);
  const isPoliciesInView = useInView(policiesRef, inViewOptions);
  const isCulturalInView = useInView(culturalRef, inViewOptions);
  const isReviewsInView = useInView(reviewsRef, inViewOptions);
  const isFaqInView = useInView(faqRef, inViewOptions);

  useEffect(() => {
    if (isFaqInView) setActiveTab('faq');
    else if (isReviewsInView) setActiveTab('reviews');
    else if (isCulturalInView) setActiveTab('cultural');
    else if (isPoliciesInView) setActiveTab('policies');
    else if (isAccessibilityInView) setActiveTab('accessibility');
    else if (isPracticalInView) setActiveTab('practical');
    else if (isItineraryInView) setActiveTab('itinerary');
    else if (isOverviewInView) setActiveTab('overview');
  }, [
    isOverviewInView, isItineraryInView, isPracticalInView, isAccessibilityInView,
    isPoliciesInView, isCulturalInView, isReviewsInView, isFaqInView
  ]);

  const scrollToSection = (id: string) => {
    let ref;
    switch (id) {
      case 'overview': ref = overviewRef; break;
      case 'itinerary': ref = itineraryRef; break;
      case 'practical': ref = practicalRef; break;
      case 'accessibility': ref = accessibilityRef; break;
      case 'policies': ref = policiesRef; break;
      case 'cultural': ref = culturalRef; break;
      case 'reviews': ref = reviewsRef; break;
      case 'faq': ref = faqRef; break;
    }

    if (ref && ref.current) {
      ref.current.scrollIntoView({ behavior: 'smooth' });
    }
  };

  // Derived once per tour. This page re-renders on every scroll (eight
  // useInView section observers drive the sticky tab bar), and
  // extractEnhancementData rebuilds `itinerary` with .map() on each call.
  // An unmemoised call handed the itinerary map a new array identity on
  // every scroll tick, which tore down and re-created the WebGL map.
  const enhancement = useMemo(() => extractEnhancementData(tour), [tour]);

  // A picture that cannot be loaded leaves the row instead of standing there as an empty box.
  const allTourImages = Array.from(
    new Set([tour.image, ...(tour.images || [])].map(getSafeTourImage))
  );
  const [lostImages, setLostImages] = useState<string[]>([]);
  const loadedImages = allTourImages.filter((image) => !lostImages.includes(image));
  const tourImages = loadedImages.length > 0 ? loadedImages : allTourImages.slice(0, 1);
  const loseImage = (image: string) => {
    setLostImages((lost) => (lost.includes(image) ? lost : [...lost, image]));
    setSelectedImageIndex(0);
  };
  const selectedImageSeo = imageMetadataFor(tourImages[selectedImageIndex], tour.imageMetadata, `${tour.title} image ${selectedImageIndex + 1}`);

  // A tab is only offered when its section will actually render.
  const sections = enhancementSections(enhancement);
  const tabs = [
    { id: 'overview', label: t('overview'), icon: Eye, show: true },
    { id: 'itinerary', label: t('itinerary'), icon: Clock, show: Boolean(enhancement.itinerary && enhancement.itinerary.length > 0) },
    { id: 'practical', label: t('whatToKnow'), icon: Backpack, show: sections.practical },
    { id: 'accessibility', label: t('accessibility'), icon: Accessibility, show: sections.accessibility },
    { id: 'policies', label: t('policies'), icon: Shield, show: sections.policies },
    { id: 'cultural', label: t('culturalInfoTab'), icon: Heart, show: sections.cultural },
    { id: 'reviews', label: t('reviews'), icon: Star, show: true },
    { id: 'faq', label: t('faq'), icon: MessageCircle, show: true }
  ].filter((tab) => tab.show);

  const openBookingSidebar = () => {
    setBookingSidebarOpen(true);
  };

  const openLightbox = (index: number) => {
    setSelectedImageIndex(index);
    setIsLightboxOpen(true);
  };

  return (
    <>
      <AnimatePresence>
        {isLightboxOpen && (
          <Lightbox
            images={tourImages}
            selectedIndex={selectedImageIndex}
            onClose={() => setIsLightboxOpen(false)}
          />
        )}
      </AnimatePresence>

<main className="bg-white pt-16 md:pt-20">
        <div className="bg-slate-50/50 py-3 border-b border-slate-200/50">
          <div className="container mx-auto px-4">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0 text-xs"><ContentBreadcrumbs items={breadcrumbs} /></div>
              <Link
                href="/search"
                className="inline-flex items-center gap-1.5 text-red-600 font-semibold text-sm hover:underline transition-colors whitespace-nowrap"
              >
                <ArrowLeft size={16} />
                <span className="hidden sm:inline">{t('backToAllTours')}</span>
                <span className="sm:hidden">{tCommon('back')}</span>
              </Link>
            </div>
          </div>
        </div>

        <div className="container mx-auto px-4 py-4">

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 space-y-8">
              <div className="relative">
                {/* Tags section removed */}

                <div 
                  className="relative rounded-xl overflow-hidden shadow-lg mb-6 group cursor-pointer"
                  onClick={() => openLightbox(selectedImageIndex)}
                >
                  <SafeImage
                    src={tourImages[selectedImageIndex]}
                    fallbackSrc={TOUR_IMAGE_FALLBACK}
                    alt={selectedImageSeo.alt}
                    title={selectedImageSeo.title}
                    width={1200}
                    height={700}
                    className="w-full h-[420px] md:h-[500px] object-cover"
                  />
                  <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <ZoomIn className="text-white w-16 h-16" />
                  </div>
                  <div className="absolute top-4 end-4 flex gap-2">
                    <button
                      onClick={handleWishlistToggle}
                      className={`p-3 rounded-full backdrop-blur-sm transition-colors shadow-sm ${
                        tourIsWishlisted
                          ? 'bg-red-600 text-white'
                          : 'bg-white/80 text-slate-600 hover:bg-white hover:text-red-600'
                      }`}
                      aria-pressed={tourIsWishlisted}
                      aria-label={tourIsWishlisted ? tWishlist('removeFromWishlist') : tWishlist('addToWishlist')}
                    >
                      <Heart size={20} fill={tourIsWishlisted ? 'currentColor' : 'none'} />
                    </button>
                    <button
                      onClick={handleShare}
                      className="p-3 bg-white/80 backdrop-blur-sm rounded-full text-slate-600 hover:bg-white hover:text-slate-800 transition-colors shadow-sm"
                      aria-label={tCommon('share')}
                    >
                      <Share2 size={20} />
                    </button>
                  </div>
                </div>

                {tourImages.length > 1 && (
                  <div className="flex flex-wrap gap-2 mb-6">
                    {tourImages.map((image, index) => {
                      const imageSeo = imageMetadataFor(image, tour.imageMetadata, `${tour.title} image ${index + 1}`);
                      return (
                      <button
                        key={image}
                        onClick={() => setSelectedImageIndex(index)}
                        className={`relative w-20 h-16 rounded-lg overflow-hidden border-2 transition-all transform ${
                            selectedImageIndex === index
                                ? 'border-red-600 scale-105 shadow'
                                : 'border-slate-200 hover:border-slate-300'
                        }`}
                        aria-label={ui('viewImage', { number: index + 1 })}
                      >
                        <SafeImage
                          src={image}
                          onError={() => loseImage(image)}
                          fallbackSrc={TOUR_IMAGE_FALLBACK}
                          alt={imageSeo.alt}
                          title={imageSeo.title}
                          width={80}
                          height={64}
                          className="w-full h-full object-cover"
                        />
                      </button>
                      );
                    })}
                  </div>
                )}

                <div className="flex items-start justify-between mb-6">
                  <div className="flex-1 pe-6">
                    <h1 className="text-3xl md:text-4xl lg:text-5xl font-extrabold text-slate-900 leading-tight mb-3">
                      {tour.title}
                    </h1>
                    <div className="flex flex-wrap items-center gap-4 text-sm text-slate-600 mb-4">
                      {provableRating(tour.rating, reviews) && (
                        <div className="flex items-center gap-2">
                          <div className="flex items-center gap-1">
                            <Star size={16} className="text-yellow-500 fill-current" />
                            <span className="font-semibold text-slate-800">{tour.rating}</span>
                          </div>
                          <span className="text-slate-500">({t('reviewsCount', { count: reviews?.length || 0 })})</span>
                        </div>
                      )}
                      <div className="flex items-center gap-1">
                        <Clock size={16} />
                        <span>{formatDuration(tour.duration, locale)}</span>
                      </div>
                      {(typeof tour.destination === 'string' ? tour.destination : tour.destination?.name) && (
                        <div className="flex items-center gap-1">
                          <MapPin size={16} />
                          <span>{typeof tour.destination === 'string' ? tour.destination : tour.destination?.name}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <TourPriceDisplay
                    tour={tour}
                    formatPrice={formatPrice}
                    perPersonLabel={t('perPerson')}
                    align="right"
                  />
                </div>
                <p data-testid="headline-fee-note" className="mt-2 text-sm text-slate-600 lg:hidden">{bookingTerms(locale).feeNote}</p>
              </div>

              <TabNavigation
                activeTab={activeTab}
                tabs={tabs}
                scrollToSection={scrollToSection}
                isHeaderVisible={isHeaderVisible}
              />

              <OverviewSection tour={tour} sectionRef={overviewRef} />
              
              {enhancement.itinerary && enhancement.itinerary.length > 0 && (
                <ItinerarySection
                  itinerary={enhancement.itinerary}
                  tourLocation={tour.location || (typeof tour.destination === 'string' ? tour.destination : tour.destination?.name)}
                  tourTitle={tour.title}
                  sectionRef={itineraryRef}
                />
              )}
              
              {/* Supplementary sections appear only when the backend has content for them. */}
              {sections.practical && <PracticalInfoSection enhancement={enhancement} sectionRef={practicalRef} />}
              {sections.accessibility && <AccessibilitySection enhancement={enhancement} sectionRef={accessibilityRef} />}
              {sections.policies && <PoliciesSection enhancement={enhancement} sectionRef={policiesRef} />}
              {sections.cultural && <CulturalSection enhancement={enhancement} sectionRef={culturalRef} />}
              
              <ReviewsSection 
                tour={tour} 
                reviews={reviews} 
                onReviewSubmitted={handleReviewSubmitted} 
                sectionRef={reviewsRef} 
                onBookNow={openBookingSidebar}
              />
              
              <EnhancedFAQ faqs={tour.faq || []} sectionRef={faqRef} />

              {tour.meetingPoint && meetingMapHref && meetingMapEmbed && (
                <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
                  <h2 className="text-2xl font-bold text-slate-800 mb-4">{t('meetingPoint')}</h2>
                  <div className="space-y-4">
                    <div className="flex items-start gap-4">
                      <MapPin className="text-red-600 mt-1 flex-shrink-0" size={20} />
                      <div>
                        <p className="font-semibold text-slate-800">{tour.meetingPoint}</p>
                        <p className="text-sm text-slate-600 mt-1">{t('checkIn15Min')}</p>
                        <a
                          href={meetingMapHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-red-600 hover:underline text-sm font-medium mt-2 inline-flex items-center gap-1"
                        >
                          <Navigation size={14} />
                          {t('openInGoogleMaps')}
                        </a>
                      </div>
                    </div>

                    {/* Embedded Map */}
                    <div className="relative w-full h-[300px] rounded-lg overflow-hidden shadow-md border border-slate-200">
                      <iframe
                        width="100%"
                        height="100%"
                        style={{ border: 0 }}
                        loading="lazy"
                        allowFullScreen
                        referrerPolicy="no-referrer-when-downgrade"
                        src={meetingMapEmbed}
                      ></iframe>
                    </div>
                  </div>
                </div>
              )}

              {relatedTours.length > 0 && (
                <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
                  <h2 className="text-2xl font-bold text-slate-800 mb-6">{t('relatedTours')}</h2>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {relatedTours.map((relatedTour) => (
                      <Link key={relatedTour._id} href={`/${relatedTour.slug}`} className="group">
                        <div className="border border-slate-200 rounded-lg overflow-hidden hover:shadow-lg transition-shadow">
                          <div className="relative">
                            <SafeImage
                              src={getSafeTourImage(relatedTour.image)}
                              fallbackSrc={TOUR_IMAGE_FALLBACK}
                              alt={relatedTour.title}
                              width={300}
                              height={200}
                              className="w-full h-32 object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                            {getDisplayTags(relatedTour.tags).length > 0 && (
                              // `end-2` bounds the container on the right so
                              // `flex-wrap` has a width to wrap against. Without
                              // it, the container grew rightward past the card
                              // and got clipped by the `overflow-hidden` on the
                              // outer wrapper, which is why tags showed up as
                              // "sunset hu" / "luxury ing" mid-word.
                              <div className="absolute top-2 start-2 end-2 flex flex-wrap gap-1 pointer-events-none">
                                {getDisplayTags(relatedTour.tags).map((tag, index) => (
                                  <span
                                    key={`${relatedTour._id}-${index}-${tag}`}
                                    className={`px-2 py-1 text-xs font-bold rounded max-w-full whitespace-nowrap overflow-hidden text-ellipsis ${
                                      tag.includes('%') ? 'bg-red-600 text-white' : 'bg-blue-600 text-white'
                                    }`}
                                  >
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                          <div className="p-3">
                            <h3 className="font-bold text-sm text-slate-800 mb-1 line-clamp-2">{relatedTour.title}</h3>
                            <div className="flex items-center gap-1 mb-1 text-xs text-slate-500">
                              <Clock size={12} />
                              <span>{formatDuration(relatedTour.duration, locale)}</span>
                            </div>
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-1">
                                <Star size={12} className="text-yellow-500 fill-current" />
                                <span className="text-xs font-bold">{relatedTour.rating}</span>
                              </div>
                              <span className="font-bold text-red-600"><ListingPrice value={effectiveTourPrice(relatedTour).price} formatPrice={formatPrice} /></span>
                            </div>
                          </div>
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Sticky Sidebar */}
            <div className="lg:col-span-1">
              <div className="sticky top-24">
                <div className="bg-white rounded-xl shadow-lg border border-slate-200 p-6 mb-6">
                  <div className="mb-6 flex justify-center">
                    <TourPriceDisplay
                      tour={tour}
                      formatPrice={formatPrice}
                      perPersonLabel={t('perPerson')}
                      align="center"
                    />
                  </div>

                  <div className="space-y-4 mb-6">
                    <div className="flex items-center gap-3 text-slate-600">
                      <Clock size={20} className="text-red-500" />
                      <span>{t('duration')}: {formatDuration(tour.duration, locale)}</span>
                    </div>
                    {provableRating(tour.rating, reviews) && (
                      <div className="flex items-center gap-3 text-slate-600">
                        <Star size={20} className="text-yellow-500" />
                        <span>{t('rating')}: {tour.rating} ({t('reviewsCount', { count: reviews?.length || 0 })})</span>
                      </div>
                    )}
                    <div className="flex items-center gap-3 text-slate-600">
                      <Users size={20} className="text-blue-500" />
                      <span>{t('availableDaily')}</span>
                    </div>
                    {enhancement.groupSize && (
                      <div className="flex items-center gap-3 text-slate-600">
                        <Users size={20} className="text-green-500" />
                        <span>{t('groupSizeRange', { min: enhancement.groupSize.min, max: enhancement.groupSize.max })}</span>
                      </div>
                    )}
                  </div>

                  <div className="space-y-3">
                    <button
                      data-testid="open-booking-drawer"
                      onClick={openBookingSidebar}
                      className="shimmer-effect w-full bg-red-600 text-white font-bold py-4 px-6 rounded-full hover:bg-red-700 transition-all duration-300 transform hover:scale-105 flex items-center justify-center gap-2 shadow-lg"
                    >
                      <span className="shimmer-line"></span>
                      <Calendar size={20} />
                      <span>{t('selectDateTime')}</span>
                    </button>
                    <p data-testid="trip-fee-note" className="mt-3 text-center text-sm text-slate-600">{bookingTerms(locale).feeNote}</p>

                  </div>

                  <div className="mt-6 pt-6 border-t border-slate-200">
                    <div className="grid grid-cols-2 gap-4 text-sm text-slate-500">
                      <div className="flex items-center gap-2">
                        <CheckCircle size={16} className="flex-shrink-0 text-green-600" />
                        <span>{t('freeCancellationShort')}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Smartphone size={16} className="flex-shrink-0 text-blue-600" />
                        <span>{t('mobileTicketShort')}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Shield size={16} className="flex-shrink-0 text-purple-600" />
                        <span>{t('safeAndSecure')}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Languages size={16} className="flex-shrink-0 text-orange-600" />
                        <span>{t('multiLanguage')}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="bg-slate-50 rounded-xl p-6">
                  <h3 className="font-bold text-slate-800 mb-4 flex items-center gap-2">
                    <Headphones size={20} className="text-blue-600" />
                    {t('needHelp')}
                  </h3>
                  <div className="space-y-3">
                    <button 
                      onClick={(e) => {
                        e.preventDefault();
                        try {
                          if (typeof (window as any).openIntercom === 'function') {
                            (window as any).openIntercom();
                            return;
                          }
                          if (typeof (window as any).Intercom === 'function') {
                            (window as any).Intercom('show');
                            return;
                          }
                          if (typeof window !== 'undefined') {
                            window.dispatchEvent(new CustomEvent('open-chatbot'));
                          }
                        } catch (err) {
                          console.error('Failed to open Intercom:', err);
                          if (typeof window !== 'undefined') {
                            window.dispatchEvent(new CustomEvent('open-chatbot'));
                          }
                        }
                      }}
                      className="flex items-center gap-3 text-slate-600 hover:text-red-600 transition-colors w-full text-start"
                    >
                      <MessageCircle size={18} />
                      <span>{t('chatWithUs')}</span>
                    </button>
                    {contactPhone && (
                      <a href={`tel:${contactPhone.replace(/\s/g, '')}`} className="flex items-center gap-3 text-slate-600 hover:text-red-600 transition-colors">
                        <Phone size={18} />
                        <span>{contactPhone}</span>
                      </a>
                    )}
                    {contactEmail && (
                      <a href={`mailto:${contactEmail}`} className="flex items-center gap-3 text-slate-600 hover:text-red-600 transition-colors">
                        <Mail size={18} />
                        <span>{t('emailSupport')}</span>
                      </a>
                    )}
                    {!(contactPhone && contactEmail) && (
                      <Link href="/contact" data-contact-form-link className="flex items-center gap-3 text-slate-600 hover:text-red-600 transition-colors">
                        <PenLine size={18} />
                        <span>{tContact('form')}</span>
                      </Link>
                    )}
                  </div>
                  <div className="mt-4 text-xs text-slate-500">
                    <p>{answeringTime(locale).full}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>


      <BookingSidebar isOpen={isBookingSidebarOpen} onClose={() => setBookingSidebarOpen(false)} tour={tour} initialStopSaleDates={initialStopSaleDates} />

      <StickyBookButton
        price={tourHeadlinePrice?.price ?? null}
        currency={'$'}
        onClick={openBookingSidebar}
      />

      <style jsx>{`
        .scrollbar-hide::-webkit-scrollbar {
          display: none;
        }
        .shimmer-effect {
          position: relative;
          overflow: hidden;
        }
        .shimmer-effect .shimmer-line {
          position: absolute;
          top: 0;
          left: -150%;
          width: 75%;
          height: 100%;
          background: linear-gradient(
            to right,
            rgba(255, 255, 255, 0) 0%,
            rgba(255, 255, 255, 0.4) 50%,
            rgba(255, 255, 255, 0) 100%
          );
          transform: skewX(-25deg);
          animation: shimmer 2.5s infinite;
        }
        @keyframes shimmer {
          100% {
            left: 150%;
          }
        }
      `}</style>
    </>
  );
}
