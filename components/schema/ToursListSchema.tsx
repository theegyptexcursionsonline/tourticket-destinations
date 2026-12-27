// ItemList schema for tour listing pages — Google Things To Do
import React from 'react';
import { requestBaseUrl } from '@/lib/seo/requestBaseUrl';
import { serializeJsonLd } from '@/lib/security/serializeJsonLd';


interface TourItem {
  title: string;
  slug: string;
  image?: string;
  discountPrice?: number;
  originalPrice?: number;
  duration?: string;
}

interface Props {
  tours: TourItem[];
  listName?: string;
  listDescription?: string;
}

/** No star ratings here: a trip list does not load the reviews a rating would have to rest on. */
export default async function ToursListSchema({
  tours,
  listName = 'Popular Tours & Excursions in Egypt',
  listDescription = 'Browse the best-rated tours, day trips, and activities across Egypt',
}: Props) {
  const BASE_URL = await requestBaseUrl();
  if (!tours || tours.length === 0) return null;

  const ld = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: listName,
    description: listDescription,
    speakable: {
      '@type': 'SpeakableSpecification',
      cssSelector: ['h1', '.tours-list-description'],
    },
    numberOfItems: tours.length,
    itemListElement: tours.map((tour, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      url: `${BASE_URL}/${tour.slug}`,
      name: tour.title,
      image: tour.image,
      item: {
        '@type': 'TouristTrip',
        name: tour.title,
        url: `${BASE_URL}/${tour.slug}`,
        image: tour.image,
        description: tour.title,
        offers: {
          '@type': 'Offer',
          price: (tour.discountPrice || tour.originalPrice || 0).toString(),
          priceCurrency: 'USD',
          availability: 'https://schema.org/InStock',
        },
        provider: { '@id': `${BASE_URL}/#organization` },
      },
    })),
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(ld) }}
    />
  );
}
