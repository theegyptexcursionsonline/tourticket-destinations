import dbConnect from '@/lib/dbConnect';
import Tour from '@/lib/models/Tour';
import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { buildStrictTenantQuery, getTenantFromRequest } from '@/lib/tenant';
import { normalizeSearchText, rankLiveSearchResults } from '@/lib/search/liveSearchRanking';
import { withProvenScore } from '@/lib/tours/ratingDisplay';
import { atSellingPrice, OPTION_PRICE_FIELDS } from '@/lib/pricing/displayPrice';
import { getLocalizedField } from '@/lib/translation/getLocalizedField';
import { locales } from '@/i18n/config';
import { PUBLIC_CONTENT_FILTER, publicPlace } from '@/lib/content/publicContentFilter';

// A hit shows the price a guest can book; the options it was worked out from stay here.
function atHitPrice(tour: any) {
    const { bookingOptions: _options, discountPercent: _percent, originalPrice: _original, ...hit } = withProvenScore(atSellingPrice(tour));
    return hit;
}

// Helper function for flexible live search
function createLiveSearchConditions(searchQuery: string, locale: string | null) {
    if (!searchQuery) return null;
    
    const keywords = normalizeSearchText(searchQuery)
        .split(' ')
        .filter(word => word.length > 1); // More lenient for live search
    
    if (keywords.length === 0) return null;
    
    // For live search, we want broader matches
    const conditions = keywords.map(keyword => ({
        $or: [
            { title: { $regex: keyword, $options: 'i' } },
            // The title the guest reads, when the trip is translated into the page's language.
            ...(locale ? [`translations.${locale}.fields.title`, `translations.${locale}.title`].map((path) => ({ [path]: { $regex: keyword, $options: 'i' } })) : []),
            { location: { $regex: keyword, $options: 'i' } },
            { tags: { $regex: keyword, $options: 'i' } }
        ]
    }));
    
    return { $or: conditions };
}

export async function GET(req: NextRequest) {
    // Tenant identity is supplied by the host-aware proxy. Query parameters and
    // caller-provided headers are filters, not authority, and must never be
    // allowed to switch a public request into another brand's catalogue.
    const tenantId = await getTenantFromRequest();
    await dbConnect(tenantId);

    try {
        const { searchParams } = new URL(req.url);
        const searchQuery = searchParams.get('q');
        // Only a known language may become part of a field name.
        const locale = locales.find((known) => known === searchParams.get('locale')) ?? null;
        const tenantFilter = buildStrictTenantQuery({ ...PUBLIC_CONTENT_FILTER }, tenantId);

        if (!searchQuery) {
            // Return tours based on filters when no search query
            const query: any = { ...tenantFilter };

            const categories = searchParams.get('categories');
            if (categories) {
                try {
                    query.category = { $in: categories.split(',').map(id => new mongoose.Types.ObjectId(id)) };
                } catch (error) {
                    console.warn("Invalid category ID format", error);
                }
            }

            const destinations = searchParams.get('destinations');
            if (destinations) {
                try {
                    query.destination = { $in: destinations.split(',').map(id => new mongoose.Types.ObjectId(id)) };
                } catch (error) {
                    console.warn("Invalid destination ID format", error);
                }
            }

            const minPrice = searchParams.get('minPrice');
            const maxPrice = searchParams.get('maxPrice');
            if (minPrice || maxPrice) {
                query.discountPrice = {};
                if (minPrice) query.discountPrice.$gte = Number(minPrice);
                if (maxPrice) query.discountPrice.$lte = Number(maxPrice);
            }

            const ratings = searchParams.get('ratings');
            if (ratings) {
                const ratingValues = ratings.split(',').map(Number).filter(n => !isNaN(n) && n > 0);
                if (ratingValues.length > 0) {
                    query.rating = { $gte: Math.min(...ratingValues) };
                }
            }
            
            let sortOption: any = { bookings: -1, rating: -1 };
            const sortBy = searchParams.get('sortBy');
            if (sortBy === 'price-asc') {
                sortOption = { discountPrice: 1 };
            } else if (sortBy === 'price-desc') {
                sortOption = { discountPrice: -1 };
            } else if (sortBy === 'rating') {
                sortOption = { rating: -1 };
            }

            const tours = await Tour.find(query)
                .populate('category', 'name')
                .populate(publicPlace('name'))
                .sort(sortOption)
                .limit(50)
                .lean();

            return NextResponse.json({ success: true, data: tours });
        }

        // Enhanced live search with flexible matching
        const searchConditions = createLiveSearchConditions(searchQuery, locale);
        
        if (!searchConditions) {
            return NextResponse.json({ success: true, data: [] });
        }

        const tours = await Tour.find({
            $and: [
              tenantFilter,
              searchConditions,
            ]
        })
            .select('title slug image rating reviews reviewCount destination location tags duration price discountPrice originalPrice ' + OPTION_PRICE_FIELDS + ' tenantId' + (locale ? ` translations.${locale}` : ''))
            .populate(publicPlace('name'))
            .sort({ rating: -1, bookings: -1 }) // Prioritize high-rated popular tours
            .limit(30)
            .lean();

        const read = tours.map(({ translations, ...tour }) => (
            locale ? { ...tour, title: getLocalizedField({ title: tour.title, translations } as never, 'title', locale) } : tour
        ));

        return NextResponse.json({ success: true, data: rankLiveSearchResults(read, searchQuery).slice(0, 10).map(atHitPrice) });

    } catch (error) {
        console.error(error);
        return NextResponse.json({ success: false, message: 'Server Error' }, { status: 500 });
    }
}
