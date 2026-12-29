import { isRecordId } from '@/lib/utils/recordId';
import { withProvenScore } from '@/lib/tours/ratingDisplay';
import { atSellingPrice } from '@/lib/pricing/displayPrice';
import { NextResponse } from 'next/server';
import dbConnect from '@/lib/dbConnect';
import Tour from '@/lib/models/Tour';
import mongoose from 'mongoose';
import Fuse from 'fuse.js';
import { defaultLocale, locales } from '@/i18n/config';
import { buildStrictTenantQuery, getTenantFromRequest } from '@/lib/tenant';
import { durationValuesMatchingBuckets, parseDurationBuckets } from '@/lib/tours/durationFilter';
import { PUBLIC_CONTENT_FILTER, publicPlace } from '@/lib/content/publicContentFilter';

// Bounds one answer; the largest brand lists fewer than 200 tours today.
const MAX_RESULTS = 500;

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// What a result card shows, plus what its price needs. Whole tour records, every
// translation included, were most of the wait, and staff fields on them were
// never meant to be public.
const CARD_FIELDS = [
    'title', 'slug', 'urlType', 'parentPage', 'image', 'location', 'duration', 'tags', 'featured',
    'rating', 'reviewCount', 'bookings', 'price', 'discountPrice', 'originalPrice', 'discountPercent',
    'pricingSummaries', 'bookingOptions.price', 'bookingOptions.type', 'bookingOptions.originalPrice', 'bookingOptions.applyTourDiscount',
    'bookingOptions.timeSlots.price', 'category', 'destination',
];
const TRANSLATED_CARD_FIELDS = ['title', 'location', 'duration'];

function cardFields(locale: string): string {
    return [
        ...CARD_FIELDS,
        ...TRANSLATED_CARD_FIELDS.map((field) => `translations.${locale}.${field}`),
    ].join(' ');
}

/** The card in the visitor's language, without the translations it was read from. */
function toCard<T extends object>(tour: T, locale: string): Omit<T, 'translations' | 'description'> {
    const { translations, description: _matchedOnly, ...card } = tour as T & {
        translations?: Record<string, Record<string, unknown>>;
        description?: string;
    };
    const words = translations?.[locale] ?? {};
    for (const field of TRANSLATED_CARD_FIELDS) {
        const value = words[field];
        if (typeof value === 'string' && value.trim()) (card as Record<string, unknown>)[field] = value;
    }
    return card;
}

/** Record ids only: one malformed id used to drop the whole filter and list everything. */
function recordIds(list: string) {
    return list.split(',').filter(isRecordId).map((id) => new mongoose.Types.ObjectId(id));
}

// Fuse.js configuration for fuzzy search fallback
const fuseOptions = {
    keys: [
        { name: 'title', weight: 0.4 },
        { name: 'location', weight: 0.3 },
        { name: 'tags', weight: 0.2 },
        { name: 'description', weight: 0.1 }
    ],
    threshold: 0.4, // Lower = more strict, Higher = more fuzzy
    includeScore: true,
    minMatchCharLength: 2,
    ignoreLocation: true
};

async function performTextSearch(searchQuery: string, additionalFilters: any = {}, locale = 'en') {
    try {
        // Try MongoDB text search first
        const textSearchResults = await Tour.find({
            $text: { $search: searchQuery },
            ...additionalFilters
        })
        .select(cardFields(locale))
        .select({ score: { $meta: "textScore" } })
        // `_id` settles equal scores, so the same search lists tours in the same order.
        .sort({ score: { $meta: "textScore" }, rating: -1, _id: 1 })
        .populate('category', 'name')
        .populate(publicPlace('name'))
        .limit(MAX_RESULTS)
        .lean();

        if (textSearchResults.length > 0) {
            return textSearchResults;
        }

        // Fallback to regex search if text search returns no results
        
        const words = searchQuery.toLowerCase().split(/\s+/);
        // A single letter still searches; an empty list would be a refused query.
        const longWords = words.filter(word => word.length > 1);
        const keywords = longWords.length > 0 ? longWords : words;
        const regexConditions = keywords.map(keyword => ({
            $or: [
                { title: { $regex: escapeRegex(keyword), $options: 'i' } },
                { description: { $regex: escapeRegex(keyword), $options: 'i' } },
                { location: { $regex: escapeRegex(keyword), $options: 'i' } },
                { tags: { $regex: escapeRegex(keyword), $options: 'i' } }
            ]
        }));

        const regexResults = await Tour.find({
            $and: [
                { $or: regexConditions },
                additionalFilters
            ]
        })
        .select(cardFields(locale))
        .populate('category', 'name')
        .populate(publicPlace('name'))
        .sort({ rating: -1, bookings: -1, _id: 1 })
        .limit(MAX_RESULTS)
        .lean();

        if (regexResults.length > 0) {
            return regexResults;
        }

        // Last resort: fuzzy search with Fuse.js
        
        const allTours = await Tour.find(additionalFilters)
            .select(`${cardFields(locale)} description`)
            .populate('category', 'name')
            .populate(publicPlace('name'))
            .lean();

        if (allTours.length === 0) {
            return [];
        }

        const fuse = new Fuse(allTours, fuseOptions);
        const fuzzyResults = fuse.search(searchQuery);
        
        return fuzzyResults.map(result => result.item).slice(0, 20);

    } catch (error) {
        console.error('Search error:', error);
        throw error;
    }
}

export async function GET(request: Request) {
    try {
        // The proxy derives this value from the serving host (or an explicitly
        // enabled preview). A public query/header must not select another
        // tenant, even when older clients still send `tenantId`.
        const tenantId = await getTenantFromRequest();

        await dbConnect(tenantId);
        const { searchParams } = new URL(request.url);
        const requestedLocale = searchParams.get('locale') || defaultLocale;
        const locale = (locales as readonly string[]).includes(requestedLocale) ? requestedLocale : defaultLocale;

        // Build additional filters - ALWAYS filter for published tours only
        let additionalFilters: any = buildStrictTenantQuery({
            ...PUBLIC_CONTENT_FILTER,
        }, tenantId);

        // Categories Filter
        const categories = searchParams.get('categories');
        if (categories) {
            additionalFilters.category = { $in: recordIds(categories) };
        }

        // Destinations Filter
        const destinations = searchParams.get('destinations');
        if (destinations) {
            additionalFilters.destination = { $in: recordIds(destinations) };
        }

        // Price Filter
        const minPrice = searchParams.get('minPrice');
        const maxPrice = searchParams.get('maxPrice');
        if (minPrice || maxPrice) {
            const priceQuery: any = {};
            if (minPrice) priceQuery.$gte = Number(minPrice);
            if (maxPrice) priceQuery.$lte = Number(maxPrice);
            if (Object.values(priceQuery).some((value) => !Number.isFinite(value))) {
                return NextResponse.json({ success: false, message: 'Enter valid prices.', data: [], tours: [] }, { status: 400 });
            }
            // buildStrictTenantQuery itself owns a top-level $or. Keep the
            // price alternatives in a separate $and clause so a price filter
            // can never overwrite and remove tenant isolation.
            additionalFilters = {
                $and: [
                    additionalFilters,
                    {
                        $or: [
                            { discountPrice: priceQuery },
                            { price: priceQuery },
                        ],
                    },
                ],
            };
        }

        // Duration Filter
        //
        // `duration` is free text ("4 hours", "2 - 5 hours", "2 days"), so it
        // cannot be range-matched in the query — and `{ duration: { $or } }`
        // is not even valid at field level (mongoose answered every duration
        // filter with a 500). The tenant's distinct values are read once,
        // parsed into hours, and the ones the chosen buckets cover are
        // matched exactly. A value carrying no figure ("Variable") matches no
        // bucket rather than being guessed into one.
        const durations = searchParams.get('durations');
        if (durations) {
            const buckets = parseDurationBuckets(durations);
            if (buckets.length > 0) {
                const knownDurations = await Tour.distinct(
                    'duration',
                    buildStrictTenantQuery({ ...PUBLIC_CONTENT_FILTER }, tenantId),
                );
                const matching = durationValuesMatchingBuckets(knownDurations, buckets);
                // No stored duration fits the request — say so with an empty
                // result rather than dropping the filter and answering a
                // different question than the customer asked.
                additionalFilters.duration = { $in: matching };
            }
        }

        // Ratings Filter
        const ratings = searchParams.get('ratings');
        if (ratings) {
            const ratingValues = ratings.split(',').map(Number).filter(n => !isNaN(n) && n > 0);
            if (ratingValues.length > 0) {
                additionalFilters.rating = { $gte: Math.min(...ratingValues) };
            }
        }

        // Get search query
        const searchQuery = searchParams.get('q');
        let tours = [];

        if (searchQuery && searchQuery.trim()) {
            // Perform text search
            tours = await performTextSearch(searchQuery.trim(), additionalFilters, locale);
        } else {
            // No search query, just apply filters and show all published tours
            let sortOption: any = { featured: -1, bookings: -1, rating: -1 }; // Featured first, then popular
            const sortBy = searchParams.get('sortBy');
            
            if (sortBy === 'price-asc') {
                sortOption = { discountPrice: 1, price: 1 };
            } else if (sortBy === 'price-desc') {
                sortOption = { discountPrice: -1, price: -1 };
            } else if (sortBy === 'rating') {
                sortOption = { rating: -1, bookings: -1 };
            }

            tours = await Tour.find(additionalFilters)
                .select(cardFields(locale))
                .populate('category', 'name')
                .populate(publicPlace('name'))
                .sort({ ...sortOption, _id: 1 })
                .limit(MAX_RESULTS)
                .lean();
        }

        // Apply sorting if specified and we have search results
        const sortBy = searchParams.get('sortBy');
        if (tours.length > 0 && sortBy && searchQuery) {
            tours = tours.map((tour: any) => withProvenScore(atSellingPrice(tour)));
            if (sortBy === 'price-asc') {
                tours.sort((a, b) => (a.discountPrice || a.price || 0) - (b.discountPrice || b.price || 0));
            } else if (sortBy === 'price-desc') {
                tours.sort((a, b) => (b.discountPrice || b.price || 0) - (a.discountPrice || a.price || 0));
            } else if (sortBy === 'rating') {
                tours.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
            }
        }

        const cards = tours.map((tour) => toCard(tour, locale));
        return NextResponse.json({ success: true, data: cards, tours: cards });

    } catch (error) {
        console.error('Error fetching tours:', error);
        return NextResponse.json({ 
            success: false,
            message: 'Internal Server Error', 
            data: [],
            tours: [] // Return empty array as fallback
        }, { status: 500 });
    }
}
