// app/api/interests/[slug]/route.ts
import { atSellingPrice } from '@/lib/pricing/displayPrice';
import { NextRequest, NextResponse } from 'next/server';
import type { Types } from 'mongoose';
import dbConnect from '@/lib/dbConnect';
import Category from '@/lib/models/Category';
import Tour from '@/lib/models/Tour';
import Destination from '@/lib/models/Destination';
import Review from '@/lib/models/Review';
import User from '@/lib/models/user';
import { buildStrictTenantQuery, getTenantFromRequest } from '@/lib/tenant';
import { PUBLIC_CONTENT_FILTER } from '@/lib/content/publicContentFilter';
import { bookingTerms } from '@/lib/policy/bookingTerms';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const tenantId = await getTenantFromRequest();
    await dbConnect(tenantId);

    const resolvedParams = await params;
    const slug = resolvedParams.slug;
    
    // Convert slug back to name (adventure-tour -> Adventure Tour)
    const interestName = slug
      .split('-')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');


    // Find the category by name or slug
    const categoryVisibility = buildStrictTenantQuery(
      { ...PUBLIC_CONTENT_FILTER },
      tenantId,
    );
    const category = await Category.findOne({
      // Category slugs are only unique inside a tenant. Keep the identity
      // alternatives separate from buildStrictTenantQuery's tenant $or so
      // neither clause can overwrite the other.
      $and: [
        categoryVisibility,
        {
          $or: [
            { slug },
            { name: { $regex: new RegExp(`^${escapeRegex(interestName)}$`, 'i') } },
          ],
        },
      ],
    }).lean();


    let tours: any[] = [];
    let totalTours = 0;
    const tourVisibility = buildStrictTenantQuery(
      { ...PUBLIC_CONTENT_FILTER },
      tenantId,
    );
    const destinationVisibility = buildStrictTenantQuery({ isPublished: true }, tenantId);

    if (category) {
      // Find tours in this category
      tours = await Tour.find({
        $and: [
          tourVisibility,
          { category: { $in: [(category as any)._id] } },
        ],
      })
      .populate({
        path: 'destination',
        model: Destination,
        select: 'name slug country image description',
        match: destinationVisibility,
      })
      .populate({
        path: 'category',
        model: Category,
        select: 'name slug',
        match: categoryVisibility,
      })
      .sort({ isFeatured: -1, rating: -1, bookings: -1 })
      .lean();

      totalTours = await Tour.countDocuments({
        $and: [
          tourVisibility,
          { category: { $in: [(category as any)._id] } },
        ],
      });
    } else {
      // If no exact category match, search by keywords in tours
      const searchTerms = interestName.split(' ').filter(term => term.length > 2);
      
      if (searchTerms.length > 0) {
        const searchQueries = [];
        
        // Search in title
        searchTerms.forEach(term => {
          searchQueries.push({ 
            title: { $regex: escapeRegex(term), $options: 'i' }
          });
        });
        
        // Search in tags
        searchQueries.push({ 
          tags: { 
            $in: searchTerms.map(term => new RegExp(escapeRegex(term), 'i'))
          } 
        });

        tours = await Tour.find({
          $and: [
            tourVisibility,
            { $or: searchQueries },
          ],
        })
        .populate({
          path: 'destination',
          model: Destination,
          select: 'name slug country image description',
          match: destinationVisibility,
        })
        .populate({
          path: 'category',
          model: Category,
          select: 'name slug',
          match: categoryVisibility,
        })
        .sort({ isFeatured: -1, rating: -1, bookings: -1 })
        .limit(50)
        .lean();

        totalTours = tours.length;
      }
    }


    // Fetch reviews for these tours (optimized with limit)
    const tourIds = tours.slice(0, 20).map(tour => tour._id); // Limit to first 20 tours for reviews
    let reviews: any[] = [];
    let reviewStats: any[] = [];

    if (tourIds.length > 0) {
      // Run review queries in parallel
      [reviews, reviewStats] = await Promise.all([
        Review.find({
          tenantId,
          tour: { $in: tourIds },
        })
        .populate({
          path: 'user',
          model: User,
          select: 'firstName lastName picture'
        })
        .sort({ createdAt: -1 })
        .limit(20) // Reduced limit
        .lean(),

        Review.aggregate([
          { $match: { tenantId, tour: { $in: tourIds } } },
          {
            $group: {
              _id: '$tour',
              count: { $sum: 1 },
              avgRating: { $avg: '$rating' }
            }
          }
        ])
      ]);
    }

    const reviewStatsMap = reviewStats.reduce((acc, item) => {
      acc[item._id.toString()] = {
        count: item.count,
        avgRating: Math.round(item.avgRating * 10) / 10
      };
      return acc;
    }, {});

    // Update tours with review data
    tours = (tours as any[]).map(tour => ({
      ...atSellingPrice(tour),
      reviewCount: reviewStatsMap[tour._id.toString()]?.count || 0,
      // Guests' own scores only; the number in the trip's record is nobody's review.
      rating: reviewStatsMap[tour._id.toString()]?.avgRating,
    }));

    // Get related categories (fetch in parallel if possible, but skip during build)
    let relatedCategories: any[] = [];
    if (process.env.NODE_ENV !== 'production' || !process.env.VERCEL) {
      relatedCategories = await Category.find(
        buildStrictTenantQuery(
          {
            ...PUBLIC_CONTENT_FILTER,
            ...((category as any)?._id ? { _id: { $ne: (category as any)._id } } : {}),
          },
          tenantId,
        ),
      ).limit(6).lean();
    }

    // Transform reviews
    const transformedReviews = (reviews as any[]).map(review => ({
      ...review,
      userName: review.user
        ? `${review.user.firstName} ${review.user.lastName}`.trim()
        : review.userName || 'Anonymous',
      userAvatar: review.user?.picture || null
    }));

    const interestData = {
      name: interestName,
      slug: slug,
      description: (category as any)?.description || `Discover amazing ${interestName.toLowerCase()} experiences in Egypt`,
      longDescription: `Explore our curated collection of ${interestName.toLowerCase()} tours and experiences. From budget-friendly options to luxury adventures, find the perfect way to experience Egypt's incredible ${interestName.toLowerCase()}.`,
      category: category,
      tours: tours,
      totalTours: totalTours,
      reviews: transformedReviews.slice(0, 20),
      relatedCategories: relatedCategories as any[],
      heroImage: tours.length > 0 ? tours[0].image : '/images/default-hero.jpg',
      highlights: [
        `Expert-guided ${interestName.toLowerCase()} experiences`,
        'Small group sizes for personalized attention',
        bookingTerms('en').badge,
        'Best price guarantee'
      ],
      features: [
        `Professional ${interestName.toLowerCase()} guides with local expertise`,
        'Premium equipment and safety measures included',
        'Customizable itineraries to match your preferences',
        'Comprehensive insurance coverage for peace of mind'
      ],
      stats: {
        totalTours: totalTours,
        totalReviews: transformedReviews.length,
        averageRating: ((rated) => (rated.length > 0
          ? (rated.reduce((acc: number, tour: any) => acc + tour.rating, 0) / rated.length).toFixed(1)
          : null))((tours as any[]).filter((tour) => tour.rating))
      }
    };

    return NextResponse.json({
      success: true,
      data: interestData
    });
  } catch (error) {
    console.error('Error fetching interest data:', error);
    return NextResponse.json({
      success: false,
      error: 'Failed to fetch interest data',
    }, { status: 500 });
  }
}
