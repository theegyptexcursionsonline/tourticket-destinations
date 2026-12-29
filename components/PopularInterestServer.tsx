// components/PopularInterestServer.tsx
'use client';
import React from 'react';
import { Link } from '@/i18n/navigation';
import Image from 'next/image';
import { ArrowLeft, ArrowRight, Star, Sparkles, TrendingUp } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Swiper, SwiperSlide } from 'swiper/react';
import { Navigation, Autoplay, EffectCoverflow } from 'swiper/modules';
import { isRTL } from '@/i18n/config';

import 'swiper/css';
import 'swiper/css/navigation';
import 'swiper/css/effect-coverflow';

// --- TYPES ---
interface Interest {
  _id: string;
  type: 'category' | 'attraction';
  name: string;
  slug: string;
  // null means the count is unknown — render nothing rather than a guess.
  products: number | null;
  featured?: boolean;
  image?: string;
}

interface CategoryPage {
  _id: string;
  slug: string;
  pageType: 'category';
  isPublished: boolean;
  heroImage?: string;
  categoryId?: {
    name: string;
    slug: string;
  };
}

interface PopularInterestServerProps {
  interests: Interest[];
  categoryPages: CategoryPage[];
}

// Default fallback image for categories without images
const DEFAULT_CATEGORY_IMAGE = '/placeholder-category.jpg';

// --- COMPONENTS ---
const InterestCard = ({
  interest,
  categoryPage,
  rtl
}: {
  interest: Interest;
  categoryPage?: CategoryPage;
  rtl: boolean;
}) => {
  const g = useTranslations('guest');
  const t = useTranslations();
  const linkUrl = categoryPage?.isPublished
    ? `/category/${categoryPage.slug}`
    : interest.type === 'attraction'
      ? `/attraction/${interest.slug}`
      : `/categories/${interest.slug}`;

  // Only use actual database images - no mock images
  const imageUrl = categoryPage?.heroImage || interest.image || DEFAULT_CATEGORY_IMAGE;

  const Arrow = rtl ? ArrowLeft : ArrowRight;

  return (
    <Link
      href={linkUrl}
      className="group relative block overflow-hidden rounded-2xl shadow-xl hover:shadow-2xl transition-all duration-500 transform hover:scale-105"
      style={{ width: '100%', height: 420 }}
    >
      {/* Image */}
      <div className="relative w-full h-full">
        <Image
          src={imageUrl}
          alt={interest.name}
          fill
          className="object-cover transition-transform duration-700 group-hover:scale-110"
          sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 400px"
        />

        {/* Gradient Overlay */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent" />

        {/* Hover Effect */}
        <div className="absolute inset-0 bg-slate-950/15 opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
      </div>

      {/* Featured Badge */}
      {interest.featured && (
        <div className={`absolute top-4 ${rtl ? 'right-4' : 'left-4'} z-20 flex items-center gap-1 rounded-full bg-[var(--primary-color)] px-4 py-1.5 text-xs font-bold text-white shadow-lg`}>
          <Sparkles className="w-3 h-3" />
          {g('featured')}
        </div>
      )}

      {/* Trending Badge */}
      {(interest.products ?? 0) > 50 && (
        <div className={`absolute top-4 ${rtl ? 'left-4' : 'right-4'} z-20 flex items-center gap-1 rounded-full border border-white/50 bg-white/90 px-4 py-1.5 text-xs font-bold text-slate-900 shadow-lg backdrop-blur-sm`}>
          <TrendingUp className="w-3 h-3" />
          {g('trending')}
        </div>
      )}

      {/* Content */}
      <div className="absolute bottom-0 start-0 end-0 p-6 z-10">
        <h3 className="text-2xl font-bold text-white mb-2 transition-colors">
          {interest.name}
        </h3>
        <div className="flex items-center justify-between">
          {typeof interest.products === 'number' ? (
            <p className="text-white/90 font-medium">
              {t('ui.experienceCount', { count: interest.products })}
            </p>
          ) : <span />}
          <div className="w-10 h-10 bg-white/20 backdrop-blur-sm rounded-full flex items-center justify-center group-hover:bg-white/30 transition-all">
            <Arrow className={`w-5 h-5 text-white transition-transform ${rtl ? 'group-hover:-translate-x-1' : 'group-hover:translate-x-1'}`} />
          </div>
        </div>
      </div>
    </Link>
  );
};

const EmptyState = () => {
  const t = useTranslations();
  return (
    <div className="text-center py-12">
      <Star className="w-12 h-12 text-slate-400 mx-auto mb-3" />
      <h3 className="text-xl font-bold text-white mb-2">{t('tour.noTours')}</h3>
      <p className="text-slate-300 mb-4">{t('tour.noToursDescription')}</p>
      <Link
        href="/tours"
        className="inline-flex items-center gap-2 px-6 py-3 bg-white text-slate-900 rounded-lg hover:bg-slate-100 transition-colors font-semibold"
      >
        {t('homepage.viewAllTours')} <ArrowRight className="w-4 h-4" />
      </Link>
    </div>
  );
};

// --- MAIN COMPONENT ---
export default function PopularInterestServer({ interests, categoryPages }: PopularInterestServerProps) {
  const t = useTranslations();
  const locale = useLocale();
  const rtl = isRTL(locale);
  const CtaArrow = rtl ? ArrowLeft : ArrowRight;
  const getCategoryPage = (interest: Interest): CategoryPage | undefined => {
    return categoryPages.find(page => {
      if (!page.isPublished || page.pageType !== 'category') return false;

      if (page.categoryId) {
        const categoryName = page.categoryId.name;
        const categorySlug = page.categoryId.slug;

        return categoryName.toLowerCase() === interest.name.toLowerCase() ||
               categorySlug.toLowerCase() === interest.slug?.toLowerCase();
      }

      return false;
    });
  };

  if (interests.length === 0) return <EmptyState />;

  return (
    <section className="overflow-hidden bg-slate-950 py-12 sm:py-16 md:py-20">
      <div className="container mx-auto px-4 max-w-[1400px]">
        {/* Header */}
        <div className="text-center mb-10 sm:mb-12 md:mb-14">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-white sm:mb-4 sm:px-4 sm:py-2">
            <Sparkles className="w-3 sm:w-4 h-3 sm:h-4" />
            <span className="text-xs sm:text-sm font-bold">{t('homepage.customerFavorites')}</span>
          </div>

          <h2 className="text-3xl sm:text-4xl md:text-5xl font-bold text-white mb-3 sm:mb-4 px-4">
          {t('homepage.topActivities')}
          </h2>
          <p className="text-base sm:text-lg md:text-xl text-slate-300 max-w-2xl mx-auto px-4">
            {t('homepage.discoverExperiences')}
          </p>
        </div>

        {/* Carousel */}
        <Swiper
          modules={[Navigation, Autoplay, EffectCoverflow]}
          spaceBetween={30}
          slidesPerView={1}
          loop={true}
          navigation={true}
          centeredSlides={true}
          autoplay={{
            delay: 4000,
            disableOnInteraction: false,
          }}
          effect="coverflow"
          coverflowEffect={{
            rotate: 10,
            stretch: 0,
            depth: 100,
            modifier: 1.5,
            slideShadows: false,
          }}
          breakpoints={{
            640: { slidesPerView: 1.5, spaceBetween: 20 },
            768: { slidesPerView: 2, spaceBetween: 24 },
            1024: { slidesPerView: 2.5, spaceBetween: 28 },
            1280: { slidesPerView: 3, spaceBetween: 32 },
          }}
          dir={rtl ? 'rtl' : 'ltr'}
          className="popular-interests-swiper !pb-12"
        >
          {interests.map((interest) => {
            const categoryPage = getCategoryPage(interest);
            return (
              <SwiperSlide key={interest._id}>
                <InterestCard interest={interest} categoryPage={categoryPage} rtl={rtl} />
              </SwiperSlide>
            );
          })}
        </Swiper>

        {/* CTA */}
        <div className="text-center mt-8 sm:mt-10 md:mt-12 px-4">
          <Link
            href="/interests"
            className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[var(--primary-color)] px-6 py-3 text-sm font-bold text-white transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/30 sm:px-8 sm:py-4 sm:text-base"
          >
            {t('destinations.exploreAll')}
            <CtaArrow className="w-4 sm:w-5 h-4 sm:h-5" />
          </Link>
        </div>
      </div>

      <style jsx global>{`
        .swiper-button-next,
        .swiper-button-prev {
          color: var(--on-primary, #ffffff);
          background-color: var(--primary-color);
          backdrop-filter: blur(10px);
          border-radius: 50%;
          width: 50px;
          height: 50px;
          transition: all 0.3s ease;
        }

        /* Hide navigation buttons on mobile */
        @media (max-width: 768px) {
          .swiper-button-next,
          .swiper-button-prev {
            display: none;
          }
        }

        .swiper-button-next:hover,
        .swiper-button-prev:hover {
          filter: brightness(0.9);
          transform: scale(1.1);
        }

        .swiper-button-next::after,
        .swiper-button-prev::after {
          font-size: 20px;
        }

        [dir="rtl"] .popular-interests-swiper .swiper-button-next,
        [dir="rtl"] .popular-interests-swiper .swiper-button-prev {
          transform: none !important;
        }
      `}</style>
    </section>
  );
}
