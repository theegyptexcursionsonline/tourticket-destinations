// components/FeaturedToursServer.tsx
'use client';

import React, { useState } from 'react';
import { formatDuration } from '@/lib/i18n/displayValues';
import { ArrowLeft, ArrowRight, Star, ShoppingCart, Clock, Users, ImageIcon } from 'lucide-react';
import Image from 'next/image';
import { Tour } from '@/types';
import { useSettings } from '@/hooks/useSettings';
import { useTenant } from '@/contexts/TenantContext';
import BookingSidebar from '@/components/BookingSidebar';
import { Link } from '@/i18n/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { provableRating } from '@/lib/tours/ratingDisplay';
import { isRTL } from '@/i18n/config';
import ListingPrice from '@/components/pricing/ListingPrice';
import { firstRealPrice } from '@/lib/pricing/effectivePrice';

interface FeaturedToursServerProps {
  tours: Tour[];
}

// Safe Image Component
const SafeImage = ({
  src,
  alt,
  width,
  height,
  className
}: {
  src: string | null | undefined;
  alt: string;
  width: number;
  height: number;
  className?: string;
}) => {
  const g = useTranslations('guest');
  const [imageError, setImageError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  if (!src || src.trim() === '' || imageError) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-gray-100 to-gray-200 ${className}`}
        style={{ width, height }}
        role="img"
        aria-label={g('noPicture')}
      >
        <ImageIcon size={48} className="text-gray-400 mb-3" />
        <span className="text-gray-500 text-sm font-medium">{g('noPicture')}</span>
      </div>
    );
  }

  return (
    <div className="relative" style={{ width, height }}>
      {isLoading && (
        <div
          className="absolute inset-0 bg-gradient-to-r from-gray-200 via-gray-100 to-gray-200 animate-pulse rounded-t-2xl"
          style={{ width, height }}
          aria-hidden
        />
      )}
      <Image
        src={src}
        alt={alt}
        width={width}
        height={height}
        className={className}
        onLoad={() => setIsLoading(false)}
        onError={() => {
          setImageError(true);
          setIsLoading(false);
        }}
        priority={false}
      />
    </div>
  );
};

// Helper functions
const formatBookings = (num?: number) => {
  if (!num) return '0';
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}m`;
  if (num >= 1000) return `${Math.floor(num / 1000)}k`;
  return num.toString();
};

const getTagColor = (tag: string) => {
  if (tag.includes('%')) return 'bg-[var(--primary-color)] text-white';
  if (tag === 'Staff favourite') return 'bg-slate-950 text-white';
  if (tag === 'Online only deal') return 'bg-[var(--primary-color)] text-white';
  if (tag === 'New') return 'bg-[var(--primary-color)] text-white';
  if (tag === 'Best for Kids') return 'bg-white text-slate-900';
  return 'bg-white/95 text-gray-800';
};

// Tour Card Component - NO SHADOWS
const TourCard = ({ tour, onAddToCartClick }: { tour: Tour; onAddToCartClick: (tour: Tour) => void }) => {
  const g = useTranslations('guest');
  const { formatPrice } = useSettings();
  const { getSiteName } = useTenant();
  const t = useTranslations();
  const tPages = useTranslations('sitePages');
  const locale = useLocale();
  const rtl = isRTL(locale);
  const rating = provableRating(tour.rating, tour.reviewCount ?? tour.reviews);
  const ViewArrow = rtl ? ArrowLeft : ArrowRight;

  return (
    <Link
      href={`/${tour.slug || '#'}`}
      className="block w-[260px] sm:w-[280px] md:w-[320px] lg:w-[340px] bg-white rounded-2xl overflow-hidden border border-gray-200 transform transition-all duration-300 hover:-translate-y-1 group focus:outline-none"
      style={{ boxShadow: 'none' }}
      aria-label={g('openTrip', { name: tour.title || '' })}
    >
      <div className="relative">
        <SafeImage
          src={tour.image}
          alt={tour.title || ''}
          width={400}
          height={240}
          className="w-full h-40 sm:h-48 md:h-56 object-cover transition-transform duration-500 group-hover:scale-105"
        />

        <div className="absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-transparent" />

        {/* Provider Badge */}
        <div className="absolute top-4 start-4 z-20">
          <span className="px-3 py-1.5 text-xs font-bold text-white bg-slate-900/80 backdrop-blur-sm rounded-full" style={{ boxShadow: 'none' }}>
            {getSiteName()}
          </span>
        </div>

        {/* Tags */}
        {tour.tags && tour.tags.length > 0 && (
          <div className="absolute top-14 start-4 flex flex-wrap gap-2 z-20">
            {tour.tags.slice(0, 2).map((tag, i) => (
              <span
                key={i}
                className={`px-3 py-1.5 text-xs font-bold uppercase tracking-wide rounded-full backdrop-blur-sm ${getTagColor(tag)}`}
                style={{ boxShadow: 'none' }}
              >
                {tag}
              </span>
            ))}
          </div>
        )}

        {/* No score from real reviews, no badge: "0.0" looked like a bad mark. */}
        {rating && (
          <div className="absolute top-4 end-4 z-20">
            <div className="bg-white/95 backdrop-blur-sm px-3 py-2 rounded-full flex items-center gap-2 border border-white/20" style={{ boxShadow: 'none' }}>
              <Star size={16} className="fill-[var(--primary-color)] text-[var(--primary-color)]" />
              <span className="text-sm font-bold text-gray-800">{rating.rating.toFixed(1)}</span>
            </div>
          </div>
        )}

        {/* Price Badge */}
        <div className="absolute start-4 bottom-4 z-20">
          <div className="rounded-full border-2 border-white/20 bg-[var(--primary-color)] px-3 py-2 text-sm font-black text-white sm:text-base" style={{ boxShadow: 'none' }}>
            <ListingPrice value={firstRealPrice(tour.discountPrice, tour.originalPrice)} formatPrice={formatPrice} />
            {tour.originalPrice && tour.discountPrice && tour.originalPrice > tour.discountPrice && (
              <span className="ms-2 text-xs font-medium line-through text-red-100">
                {formatPrice(tour.originalPrice)}
              </span>
            )}
          </div>
        </div>

        {/* Add to Cart Button */}
        <button
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onAddToCartClick(tour);
          }}
          className="absolute bottom-4 end-4 z-30 bg-white text-red-600 p-3 rounded-full border-2 border-red-100 transition-all duration-300 transform hover:scale-110 hover:bg-red-600 hover:text-white hover:border-red-600 focus:outline-none"
          style={{ boxShadow: 'none' }}
          aria-label={g('addTrip', { name: tour.title || '' })}
          title={g('addToCart')}
        >
          <ShoppingCart size={18} className="transition-transform duration-300 group-hover:scale-110" />
        </button>
      </div>

      {/* Card Content */}
      <div className="p-4 sm:p-5 md:p-6 bg-white">
        <div className="mb-3">
          <h3 className="text-base sm:text-lg md:text-xl font-bold text-gray-900 leading-tight mb-2 line-clamp-2 group-hover:text-red-600 transition-colors duration-300">
            {tour.title}
          </h3>

          <p className="text-xs sm:text-sm text-gray-600 leading-relaxed line-clamp-2">
            {tour.description}
          </p>
        </div>

        <div className="flex items-center gap-3 sm:gap-4 mb-3 text-xs sm:text-sm text-gray-500">
          <div className="flex items-center gap-1.5">
            <Clock size={14} className="text-gray-400" />
            <span className="font-medium">{tour.duration ? formatDuration(tour.duration, locale) : tPages('durationUnknown')}</span>
          </div>
          {Number(tour.bookings) > 0 && (
            <div className="flex items-center gap-1.5">
              <Users size={14} className="text-gray-400" />
              <span className="font-medium">{g('timesBooked', { number: formatBookings(tour.bookings) })}</span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between pt-3 border-t border-gray-100">
          <div className="text-start">
            <div className="text-xs text-gray-500 mb-0.5">{t('tourCard.startingFrom')}</div>
            <div className="flex items-baseline gap-2">
              <span className="text-lg sm:text-xl md:text-2xl font-black text-gray-900">
                <ListingPrice value={firstRealPrice(tour.discountPrice, tour.originalPrice)} formatPrice={formatPrice} />
              </span>
              {tour.originalPrice && tour.discountPrice && tour.originalPrice > tour.discountPrice && (
                <span className="text-xs text-gray-400 line-through">
                  {formatPrice(tour.originalPrice)}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
            <span className="text-xs text-gray-500 hidden sm:inline">{t('tourCard.viewDetails')}</span>
            <ViewArrow size={14} className={`text-red-600 transition-transform duration-300 ${rtl ? 'group-hover:-translate-x-1' : 'group-hover:translate-x-1'}`} />
          </div>
        </div>
      </div>
    </Link>
  );
};

export default function FeaturedToursServer({ tours }: FeaturedToursServerProps) {
  const g = useTranslations('guest');
  const [isBookingSidebarOpen, setBookingSidebarOpen] = useState(false);
  const [selectedTour, setSelectedTour] = useState<Tour | null>(null);
  const { getSiteName } = useTenant();
  const t = useTranslations();
  const locale = useLocale();
  const rtl = isRTL(locale);
  const SeeAllArrow = rtl ? ArrowLeft : ArrowRight;

  const handleAddToCartClick = (tour: Tour) => {
    setSelectedTour(tour);
    setBookingSidebarOpen(true);
  };

  const closeSidebar = () => {
    setBookingSidebarOpen(false);
    setTimeout(() => setSelectedTour(null), 300);
  };

  // Validate and prepare tours
  const validatedTours = tours.map((tour: Tour) => ({
    ...tour,
    image: tour.image && tour.image.trim() !== '' ? tour.image : '',
    title: tour.title || 'Untitled Tour',
    slug: tour.slug || '',
    originalPrice: typeof tour.originalPrice === 'number' ? tour.originalPrice : undefined,
    discountPrice: typeof tour.discountPrice === 'number' ? tour.discountPrice : tour.originalPrice || 0,
    rating: typeof tour.rating === 'number' ? tour.rating : 0,
    bookings: typeof tour.bookings === 'number' ? tour.bookings : 0,
    duration: tour.duration || 'Duration not specified',
    tags: Array.isArray(tour.tags) ? tour.tags : [],
  }));

  // Duplicate tours for seamless scrolling
  const duplicatedTours = validatedTours.length > 0 ? [...validatedTours, ...validatedTours] : [];

  if (tours.length === 0) {
    return null;
  }

  return (
    <>
      <section className="featured-tours-section bg-slate-50 py-8 sm:py-12 md:py-16 lg:py-20">
        {/* Header with container */}
        <div className="container mx-auto px-4 md:px-8 mb-8 sm:mb-10 md:mb-12">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 sm:gap-6">
            <div className="max-w-2xl">
              <h2 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-black text-gray-900 tracking-tight leading-tight">
                {t('homepage.featuredTours')}
              </h2>
              <p className="mt-2 sm:mt-3 text-sm sm:text-base md:text-lg text-gray-600 leading-relaxed">
                {g('featuredText', { brand: getSiteName() })}
              </p>
            </div>

            <div className="flex items-center gap-4 w-full md:w-auto">
              <Link
                href="/tours"
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--primary-color)] px-5 py-2.5 text-sm font-bold text-white transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-slate-300 sm:px-6 sm:py-3 sm:text-base md:w-auto md:px-8 md:py-4"
                style={{ boxShadow: 'none' }}
              >
                <span>{t('homepage.viewAllTours')}</span>
                <SeeAllArrow size={18} className={`transition-transform duration-300 flex-shrink-0 ${rtl ? 'group-hover:-translate-x-1' : 'group-hover:translate-x-1'}`} />
              </Link>
            </div>
          </div>
        </div>

        {/* Full-width carousel */}
        <div className="w-full">
          {/* Auto-scrolling carousel with 1 row - Manual scroll enabled */}
          <div className="relative w-full overflow-x-auto group py-4 sm:py-6 scrollbar-hide">
            {/* Very subtle gradient masks - minimal on mobile */}
            <div className="absolute top-0 start-0 w-4 sm:w-8 md:w-12 lg:w-16 h-full bg-gradient-to-r from-gray-50 via-gray-50/20 sm:via-gray-50/30 md:via-gray-50/40 to-transparent z-10 pointer-events-none" />
            <div className="absolute top-0 end-0 w-4 sm:w-8 md:w-12 lg:w-16 h-full bg-gradient-to-l from-gray-50 via-gray-50/20 sm:via-gray-50/30 md:via-gray-50/40 to-transparent z-10 pointer-events-none" />

            {/* Single row - scrolls left */}
            <div className="flex gap-3 sm:gap-4 md:gap-6 animate-marquee group-hover:[animation-play-state:paused]" style={{ width: 'max-content', animationName: rtl ? 'marquee-rtl' : 'marquee-ltr' }}>
              {duplicatedTours.map((tour, idx) => (
                <div key={`${(tour as any)._id || tour.slug}-${idx}`} className="flex-shrink-0 px-1 sm:px-2">
                  <TourCard tour={tour} onAddToCartClick={handleAddToCartClick} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Booking Sidebar */}
      {selectedTour && (
        <BookingSidebar
          isOpen={isBookingSidebarOpen}
          onClose={closeSidebar}
          tour={selectedTour as any}
        />
      )}

      {/* Styles - NO SHADOWS */}
      <style jsx global>{`
        .line-clamp-2 {
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }

        @keyframes marquee-ltr {
          from { transform: translateX(0); }
          to { transform: translateX(-50%); }
        }

        @keyframes marquee-rtl {
          from { transform: translateX(-50%); }
          to { transform: translateX(0); }
        }

        .animate-marquee {
          animation-duration: 40s;
          animation-timing-function: linear;
          animation-iteration-count: infinite;
          will-change: transform;
          backface-visibility: hidden;
          perspective: 1000px;
        }

        @media (max-width: 640px) {
          .animate-marquee { animation-duration: 32s; }
        }

        /* NO SHADOWS - Remove all shadows from featured tours section */
        .featured-tours-section,
        .featured-tours-section *,
        .featured-tours-section *::before,
        .featured-tours-section *::after {
          box-shadow: none !important;
        }

        .featured-tours-section a,
        .featured-tours-section button,
        .featured-tours-section div,
        .featured-tours-section span {
          box-shadow: none !important;
        }

        /* Hide scrollbar but allow scrolling */
        .scrollbar-hide {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }
        .scrollbar-hide::-webkit-scrollbar {
          display: none;
        }

        /* Smooth scrolling */
        .featured-tours-section [class*="overflow"] {
          scroll-behavior: smooth;
        }
      `}</style>
    </>
  );
}
