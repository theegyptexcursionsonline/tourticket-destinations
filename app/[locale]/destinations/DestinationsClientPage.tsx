'use client';

import React, { useState, useMemo,  } from 'react';
import { Link } from '@/i18n/navigation';
import { MapPin, Search, X,  } from 'lucide-react';
import { motion,  } from 'framer-motion';
import { IDestination } from '@/lib/models/Destination';
import { useTranslations } from 'next-intl';
import SafeImage from '@/components/shared/SafeImage';
import { contentPath } from '@/lib/content/contentUrl';

interface DestinationWithCount extends IDestination {
    tourCount: number;
}

interface DestinationsClientPageProps {
  destinations: DestinationWithCount[];
}

const BROKEN_DESTINATION_IMAGE_IDS = ['photo-1565108941489-e2d8f69f15d8'];

function getDestinationFallbackImage(destination: DestinationWithCount): string {
  const label = `${destination.slug || ''} ${destination.name || ''}`.toLowerCase();

  if (label.includes('beach') || label.includes('island') || label.includes('bay')) {
    return 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=800&q=80';
  }

  if (label.includes('desert') || label.includes('west-bank') || label.includes('valley')) {
    return 'https://images.unsplash.com/photo-1509316785289-025f5b846b35?w=800&q=80';
  }

  if (label.includes('temple') || label.includes('luxor') || label.includes('cairo') || label.includes('giza')) {
    return 'https://images.unsplash.com/photo-1568322445389-f64ac2515020?w=800&q=80';
  }

  return '/hero2.jpg';
}

function getDestinationImage(destination: DestinationWithCount): string {
  const fallbackImage = getDestinationFallbackImage(destination);
  const image = destination.image || fallbackImage;

  if (BROKEN_DESTINATION_IMAGE_IDS.some((imageId) => image.includes(imageId))) {
    return fallbackImage;
  }

  return image;
}

const DestinationCard = ({ destination }: { destination: DestinationWithCount }) => {
  const t = useTranslations();
  const fallbackImage = getDestinationFallbackImage(destination);
  const image = getDestinationImage(destination);

  return (
    <Link href={contentPath('destination', destination.slug, destination.urlType, null, destination.parentPage?.slug)} className="group block bg-white rounded-lg shadow-md hover:shadow-xl transition-shadow duration-300 overflow-hidden">
      <div className="relative h-48">
        <SafeImage
          src={image}
          fallbackSrc={fallbackImage}
          alt={`Image of ${destination.name}`}
          fill
          className="object-cover transition-transform duration-300 group-hover:scale-105"
        />
         <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-black/10 to-transparent"></div>
      </div>
      <div className="p-4">
        <h3 className="text-xl font-bold text-slate-800 group-hover:text-red-600 transition-colors">{destination.name}</h3>
        <div className="flex items-center text-sm text-slate-500 mt-1">
          <MapPin size={14} className="me-1.5" />
          <span>{t('destinations.toursAvailable', { count: destination.tourCount })}</span>
        </div>
      </div>
    </Link>
  );
};


export default function DestinationsClientPage({ destinations }: DestinationsClientPageProps) {
  const t = useTranslations();
  const [query, setQuery] = useState('');
  // Filter destinations based on search query
  const filteredDestinations = useMemo(() => {
    if (!query.trim()) return destinations;

    const searchText = query.toLowerCase();
    return destinations.filter(dest =>
      dest.name.toLowerCase().includes(searchText) ||
      dest.country?.toLowerCase().includes(searchText) ||
      dest.description?.toLowerCase().includes(searchText)
    );
  }, [destinations, query]);

  const handleSubmit = (e: React.FormEvent) => {
    // The list below is already filtered as the guest types.
    e.preventDefault();
  };

  return (
    <div className="container mx-auto px-4 py-12">
      <div className="text-center mb-12">
        <h1 className="text-4xl sm:text-5xl font-extrabold text-slate-900">{t('destinations.exploreAll')}</h1>
        <p className="mt-4 text-lg text-slate-600 max-w-2xl mx-auto">
          {t('homepage.discoverExperiences')}
        </p>

        {/* Search */}
        <div className="mt-8 max-w-2xl mx-auto">
          <form method="post" onSubmit={handleSubmit}>
            <motion.div
              whileHover={{ y: -2, scale: 1.01 }}
              whileTap={{ scale: 0.99 }}
              transition={{ duration: 0.2, ease: [0.4, 0, 0.2, 1] }}
              className="relative group"
            >
              <div className="relative bg-white/95 backdrop-blur-xl rounded-full shadow-xl hover:shadow-2xl border-2 border-blue-300/30 hover:border-blue-400/50 transition-all duration-300">
                <div className="relative">
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t('ui.searchDestinations')}
                    aria-label={t('ui.searchDestinations')}
                    className="w-full ps-14 md:ps-16 pe-24 md:pe-28 py-4 text-sm md:text-base text-gray-900 placeholder:text-gray-400/70 placeholder:font-normal font-medium bg-transparent outline-none rounded-full relative z-10"
                  />

                {/* Left Icon */}
                <div className="absolute start-4 md:start-5 top-1/2 transform -translate-y-1/2 z-10">
                  <div className="w-7 h-7 md:w-8 md:h-8 rounded-full bg-gradient-to-br from-blue-400 to-purple-400 flex items-center justify-center shadow-md">
                    <Search className="w-4 h-4 text-white" />
                  </div>
                </div>

                {/* Right Side Elements */}
                <div className="absolute end-4 md:end-5 top-1/2 transform -translate-y-1/2 flex items-center gap-2 z-10">
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      className="p-1.5 hover:bg-gray-100 rounded-full transition-colors"
                      aria-label={t('search.clearSearch')}
                    >
                      <X className="w-4 h-4 text-gray-400" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        </form>

          {/* Search Results Count */}
          {query && (
            <motion.p
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-3 text-sm text-slate-600"
            >
              {filteredDestinations.length} {t('search.results')}
            </motion.p>
          )}
        </div>
      </div>

      {filteredDestinations.length > 0 ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.3 }}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-8"
        >
          {filteredDestinations.map((dest, index) => (
            <motion.div
              key={String(dest._id)}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: index * 0.05 }}
            >
              <DestinationCard destination={dest} />
            </motion.div>
          ))}
        </motion.div>
      ) : (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="text-center py-16"
        >
          {query ? (
            <>
              <p className="text-slate-500 mb-4">
                {t('guest.nothingFor', { query })}
              </p>
              <button
                onClick={() => setQuery('')}
                className="px-6 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded-full transition-colors"
              >
                {t('search.clearFilters')}
              </button>
            </>
          ) : (
            <p className="text-slate-500">{t('destinations.noDestinations')}</p>
          )}
        </motion.div>
      )}

    </div>
  );
}
