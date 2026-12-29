// app/api/tours/public/route.ts (PUBLIC API)
import { withProvenScore } from '@/lib/tours/ratingDisplay';
import { atSellingPrice, OPTION_PRICE_FIELDS } from '@/lib/pricing/displayPrice';
import dbConnect from '@/lib/dbConnect';
import Tour from '@/lib/models/Tour';
import { NextRequest, NextResponse } from 'next/server';
import { buildStrictTenantQuery, getTenantFromRequest } from '@/lib/tenant';
import { NOT_ARCHIVED_FILTER, publicPlace } from '@/lib/content/publicContentFilter';

export async function GET(_request: NextRequest) {
  try {
    // Per-brand isolation (Issue #8): always filter by tenant, including
    // `default`. See the list route for the full rationale — the short
    // version is that the old "skip filtering for default" shortcut caused
    // the main EEO English site to surface every brand's content.
    let query: Record<string, unknown> = {
      isPublished: true,
      ...NOT_ARCHIVED_FILTER,
      $and: [
        {
          $or: [
            { isActive: true },
            { isActive: { $exists: false } },
          ],
        },
      ],
    };

    // Public callers cannot choose `all` or another tenant. Tenant identity is
    // derived from the trusted host/middleware only.
    const tenantId = await getTenantFromRequest();
    await dbConnect(tenantId);
    query = buildStrictTenantQuery(query, tenantId);
    
    // Return public tour data with fields needed by DayTrips component
    const tours = await Tour.find(query)
      .select(`title slug image description discountPrice originalPrice ${OPTION_PRICE_FIELDS} price duration rating reviewCount bookings tags specialOffer tenantId tenantIds isFeatured destination translations`)
      .populate(publicPlace('name slug'))
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    
    const response = NextResponse.json({
      success: true,
      data: tours.map((tour: any) => withProvenScore(atSellingPrice(tour)))
    });

    // NO CACHING - Real-time data from admin panel
    response.headers.set(
      'Cache-Control',
      'no-store, no-cache, must-revalidate, max-age=0'
    );

    return response;
  } catch (_error) {
    return NextResponse.json(
      { success: false, error: 'Failed to fetch tours' }, 
      { status: 500 }
    );
  }
}
