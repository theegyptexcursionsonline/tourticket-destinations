import { editableTourBrands } from '@/lib/admin/editableTourBrands';
import { bookingCutoffPayloadError, cutoffScheduleError } from '@/lib/bookings/bookingCutoff';
import { unpricedOptionsWarning } from '@/lib/admin/unpricedBookingOptions';
import { withAdminAudit } from '@/lib/admin/adminAudit';
// app/api/admin/tours/route.ts
import dbConnect from '@/lib/dbConnect';
import Tour from '@/lib/models/Tour';
import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { canAccessTenant, requireAdminAuth, tenantForbiddenResponse } from '@/lib/auth/adminAuth';
import { translateTourInBackground } from '@/lib/translation/translateService';
import { revalidateTourStorefront } from '@/lib/storefront/revalidateTourStorefront';
import { collectTourOptionIds } from '@/lib/admin/tourOptionIdentifiers';
import { auditStamp } from '@/lib/admin/auditStamp';
import { normalizeTourDifficulty } from '@/lib/admin/tourDifficulty';
import { isMissingMainImage, MAIN_IMAGE_REQUIRED_MESSAGE } from '@/lib/admin/tourMainImage';
import { finalizeAddOnAssignments, stripBookingOptionClientKeys } from '@/lib/admin/addOnAssignments';
import { applyBookingOptionCapacityDefaults, bookingOptionCapacityError } from '@/lib/admin/bookingOptionCapacity';
import {
  cleanAvailabilitySlotGuestPrices,
  cleanBookingOptionGuestPrices,
  hasOnlyConfiguredTimeSlots,
  normalizeGuestPriceSet,
} from '@/lib/revenue/guestPrices';
import { assignNewBookingOptionPricingKeys } from '@/lib/revenue/pricingKeys';
import { refreshTourPricingSummaries, syncTourPricingSearchIndex } from '@/lib/revenue/pricingSummary';
import { guestPricePayloadError } from '@/lib/admin/guestPricePayload';

const ADMIN_TOUR_LIST_PROJECTION = [
  'title',
  'name',
  'slug',
  'price',
  'originalPrice',
  'discountPrice',
  'isPublished',
  'isFeatured',
  'image',
  'thumbnail',
  'category',
  'destination',
  'duration',
  'rating',
  'reviews',
  'bookingOptions._id',
  'bookingOptions.id',
  'bookingOptions.pricingKey',
  'tenantId',
  'tenantIds',
  'createdAt',
  'updatedAt',
  'archivedAt',
  'createdBy',
  'updatedBy',
].join(' ');

function addReviewCounts(tours: unknown[]) {
  return tours.map((tour) => {
    if (!tour || typeof tour !== 'object') return tour;
    const { reviews, bookingOptions, ...listFields } = tour as Record<string, unknown>;
    return {
      ...listFields,
      reviewCount: Array.isArray(reviews) ? reviews.length : 0,
      optionIds: collectTourOptionIds(bookingOptions),
    };
  });
}

function generateOptionId() {
  return globalThis.crypto?.randomUUID?.() || `opt-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

// Helper function to clean booking options
function cleanBookingOptions(bookingOptions: any[]): any[] {
  if (!Array.isArray(bookingOptions)) return [];
  
  return bookingOptions.map(option => {
    const cleanedOption = { ...option };

    // Ensure stable option id exists (required for option-level stop-sale)
    if (!cleanedOption.id) {
      cleanedOption.id = generateOptionId();
    }
    
    // Remove empty or invalid difficulty values
    if (!cleanedOption.difficulty || cleanedOption.difficulty.trim() === '') {
      delete cleanedOption.difficulty;
    } else {
      const validDifficulties = ['Easy', 'Moderate', 'Challenging', 'Difficult'];
      if (!validDifficulties.includes(cleanedOption.difficulty)) {
        delete cleanedOption.difficulty;
      }
    }
    
    // Clean other optional fields
    if (!cleanedOption.badge || cleanedOption.badge.trim() === '') {
      delete cleanedOption.badge;
    }
    
    if (!cleanedOption.description || cleanedOption.description.trim() === '') {
      delete cleanedOption.description;
    }
    
    if (!cleanedOption.duration || cleanedOption.duration.trim() === '') {
      delete cleanedOption.duration;
    }
    
    if (!cleanedOption.groupSize || cleanedOption.groupSize.trim() === '') {
      delete cleanedOption.groupSize;
    }
    
    // Ensure arrays are properly handled
    if (!Array.isArray(cleanedOption.languages)) {
      cleanedOption.languages = [];
    }
    
    if (!Array.isArray(cleanedOption.highlights)) {
      cleanedOption.highlights = [];
    }
    
    // Ensure numeric fields are properly typed
    if (cleanedOption.price) {
      cleanedOption.price = Number(cleanedOption.price);
    }
    
    if (cleanedOption.originalPrice) {
      cleanedOption.originalPrice = Number(cleanedOption.originalPrice);
    }
    
    if (cleanedOption.discount) {
      cleanedOption.discount = Number(cleanedOption.discount);
    }

    // Child/infant prices: the option set must be complete (or is unset);
    // per-slot overrides are cleaned independently.
    return cleanBookingOptionGuestPrices(cleanedOption);
  });
}

async function fetchToursWithPopulate(filter: Record<string, unknown> = {}) {
  try {
    const tours = await Tour.find(filter)
      .select(ADMIN_TOUR_LIST_PROJECTION)
      .populate({ path: 'category', select: 'name title slug' })
      .populate({ path: 'destination', select: 'name title slug' })
      .sort({ createdAt: -1 })
      .lean();
    return addReviewCounts(tours);
  } catch (err) {
    console.warn('Populate failed, retrying with strictPopulate:false', err);
    const tours = await Tour.find(filter)
      .select(ADMIN_TOUR_LIST_PROJECTION)
      .populate({ path: 'category', select: 'name title slug', strictPopulate: false })
      .populate({ path: 'destination', select: 'name title slug', strictPopulate: false })
      .sort({ createdAt: -1 })
      .lean();
    return addReviewCounts(tours);
  }
}

// GET all tours (with optional tenant filter)
export async function GET(request: NextRequest) {
  const auth = await requireAdminAuth(request, { permissions: ['manageTours'] });
  if (auth instanceof NextResponse) return auth;
  const { searchParams } = new URL(request.url);
  const tenantId = searchParams.get('tenantId');
  const effectiveTenantId = tenantId && tenantId !== 'all' ? tenantId : undefined;
  if (effectiveTenantId && !canAccessTenant(auth, effectiveTenantId)) return tenantForbiddenResponse();
  if (!effectiveTenantId && auth.tenantIds.length === 0) return tenantForbiddenResponse();
  await dbConnect(effectiveTenantId || undefined);

  try {
    const published = searchParams.get('published');
    const featured = searchParams.get('featured');
    
    // Build filter object
    const filter: Record<string, unknown> = {};

    // Filter by tenant if specified (and not 'all'). Match on either the
    // primary `tenantId` or the multi-brand `tenantIds` list (Issue #17) so
    // the admin tour list for a secondary brand still surfaces multi-brand
    // tours owned by another brand.
    if (tenantId && tenantId !== 'all') {
      filter.$or = [
        { tenantId: tenantId },
        { tenantIds: tenantId },
      ];
    } else {
      // All Brands must include tours shared with an accessible brand even
      // when another tenant owns the canonical document.
      filter.$or = [
        { tenantId: { $in: auth.tenantIds } },
        { tenantIds: { $in: auth.tenantIds } },
      ];
    }

    // Filter by published status if specified
    if (published === 'true') {
      filter.isPublished = true;
    } else if (published === 'false') {
      filter.isPublished = false;
    }
    
    // Filter by featured status if specified
    if (featured === 'true') {
      filter.isFeatured = true;
    }

    // Trashed (archived) tours are returned by default because the Manage
    // Tours list renders them under its Trash tab. Pickers that link tours to
    // other content (destinations, pages) opt out with includeArchived=false
    // so a trashed tour can never be selected for a live listing.
    if (searchParams.get('includeArchived') === 'false') {
      filter.archivedAt = null;
    }

    const tours = await fetchToursWithPopulate(filter);

    return NextResponse.json({ 
      success: true, 
      data: tours,
      meta: {
        total: tours.length,
        tenantId: tenantId || 'all',
      }
    }, { status: 200 });
  } catch (error) {
    console.error('Error fetching tours:', error);
    const message = error instanceof Error ? error.message : 'Unknown server error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

// POST a new tour
async function POSTHandler(request: NextRequest) {
  const auth = await requireAdminAuth(request, { permissions: ['manageTours'] });
  if (auth instanceof NextResponse) return auth;

  await dbConnect();

  try {
    const body = await request.json();
        if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ success: false, error: "A tour update object is required." }, { status: 400 });
    const cutoffError = bookingCutoffPayloadError(body);
    if (cutoffError) return NextResponse.json({ success: false, error: cutoffError }, { status: 400 });
    const guestPriceError = guestPricePayloadError(body);
    if (guestPriceError) {
      return NextResponse.json({ success: false, error: guestPriceError }, { status: 400 });
    }
    const cutoffScheduleProblem = cutoffScheduleError(body);
    if (cutoffScheduleProblem) return NextResponse.json({ success: false, error: cutoffScheduleProblem }, { status: 400 });
    const tourId = new mongoose.Types.ObjectId();
    body._id = tourId;
    delete body.pricingSummaries;
    delete body.pricingSearchProjections;

    // Tenant guard: if a tenantId scope is passed (from AdminTenantContext),
    // require body.tenantId to match. Prevents an admin viewing tenant A from
    // accidentally creating a tour under tenant B by tampering with body.
    // Absent param = behave as before.
    const tenantIdParam = new URL(request.url).searchParams.get('tenantId');
    const effectiveTenantId =
      tenantIdParam && tenantIdParam !== 'all' ? tenantIdParam : undefined;
    const targetTenantId = effectiveTenantId || (typeof body.tenantId === 'string' ? body.tenantId : undefined);
    if (!targetTenantId || !canAccessTenant(auth, targetTenantId)) return tenantForbiddenResponse();
    body.tenantId = targetTenantId;
    if (effectiveTenantId) {
      if (body.tenantId && body.tenantId !== effectiveTenantId) {
        return NextResponse.json(
          { success: false, error: 'Cannot create tour for a different tenant' },
          { status: 403 }
        );
      }
      // Force the tenant from the scope so the create is locked to it
      body.tenantId = effectiveTenantId;
      // For the multi-brand selector (Issue #17): a scoped admin can only
      // assign the tour to brands THEY are scoped to. Strip any extra tenant
      // IDs they tried to slip in, and ensure the scope itself is always in
      // the visibility list.
      if (Array.isArray(body.tenantIds)) {
        body.tenantIds = Array.from(
          new Set(
            [effectiveTenantId, ...body.tenantIds].filter(
              (id: unknown) => typeof id === 'string' && id === effectiveTenantId
            )
          )
        );
      } else {
        body.tenantIds = [effectiveTenantId];
      }
    }

    if ('tenantIds' in body) body.tenantIds = editableTourBrands(auth, body.tenantIds);

    // Normalize tenantIds on the server as a defense-in-depth layer: the
    // pre-save hook on the model does the same thing, but doing it here gives
    // us a chance to reject obviously invalid payloads before hitting Mongoose.
    if (Array.isArray(body.tenantIds)) {
      body.tenantIds = Array.from(
        new Set(body.tenantIds.filter((id: unknown) => typeof id === 'string' && id.length > 0))
      );
      if (body.tenantId && !body.tenantIds.includes(body.tenantId)) {
        body.tenantIds.unshift(body.tenantId);
      }
    } else if (body.tenantId) {
      body.tenantIds = [body.tenantId];
    }

    // Map 'faqs' from form to 'faq' in the database model
    if (body.faqs) {
      body.faq = body.faqs;
      delete body.faqs;
    }

    if (body.difficulty !== undefined) {
      body.difficulty = normalizeTourDifficulty(body.difficulty);
    }

    // A main image that is blank or the never-existing placeholder is refused;
    // the schema already requires one, so there is no fallback to save.
    if (body.image !== undefined && isMissingMainImage(body.image)) {
      return NextResponse.json({ success: false, error: MAIN_IMAGE_REQUIRED_MESSAGE }, { status: 400 });
    }

    // Clean booking options to remove invalid enum values
    if (body.bookingOptions && Array.isArray(body.bookingOptions)) {
      const cleanedOptions = applyBookingOptionCapacityDefaults(cleanBookingOptions(body.bookingOptions));
      const capacityError = bookingOptionCapacityError(cleanedOptions);
      if (capacityError) {
        return NextResponse.json({ error: capacityError }, { status: 400 });
      }
      const keyedOptions = assignNewBookingOptionPricingKeys(String(tourId), cleanedOptions) || [];
      body.addOns = finalizeAddOnAssignments(body.addOns, keyedOptions);
      body.bookingOptions = stripBookingOptionClientKeys(keyedOptions);
    }

    // Tour-level guest prices for RevenuePilot: adult mirrors the base price;
    // a blank/partial pair stores nothing.
    if ('revenueGuestPrices' in body) {
      body.revenueGuestPrices = normalizeGuestPriceSet(body.discountPrice ?? body.price, body.revenueGuestPrices) ?? undefined;
    }
    if (body.availability && typeof body.availability === 'object') {
      body.availability = cleanAvailabilitySlotGuestPrices(body.availability);
    }
    // Booking-option time slots are a strict subset of the tour's universal
    // availability — a hand-built request cannot sell a departure that does
    // not exist.
    if (Array.isArray(body.bookingOptions)) {
      const availabilitySlots: Array<{ time?: string }> = Array.isArray(body.availability?.slots) ? body.availability.slots : [];
      const slotsAreValid = body.bookingOptions.every((option: { timeSlots?: unknown }) =>
        hasOnlyConfiguredTimeSlots(option?.timeSlots, availabilitySlots));
      if (!slotsAreValid) {
        return NextResponse.json({
          success: false,
          error: 'Booking option contains a time slot that is not in tour availability',
        }, { status: 400 });
      }
    }

    // Handle category, attractions and interests arrays
    if (body.category && Array.isArray(body.category)) {
      body.category = body.category.filter((id: any) => id && id.trim());
    }
    if (body.attractions && Array.isArray(body.attractions)) {
      body.attractions = body.attractions.filter((id: any) => id && id.trim());
    }
    if (body.interests && Array.isArray(body.interests)) {
      body.interests = body.interests.filter((id: any) => id && id.trim());
    }

    const author = auditStamp({ id: auth.userId, name: auth.name, email: auth.email });
    if (author) {
      body.createdBy = author;
      body.updatedBy = author;
    }

    const tour = await Tour.create(body);
    const sellingTenantIds = [...new Set([String(tour.tenantId), ...(tour.tenantIds || []).map(String)])];
    await refreshTourPricingSummaries(String(tour._id), sellingTenantIds);
    revalidateTourStorefront();
    
    let populated: any = tour;
    try {
      populated = await Tour.findById(tour._id)
        .populate('category')
        .populate('destination')
        .populate('reviews')
        .populate('attractions')
        .populate('interests')
        .lean();
    } catch (popErr) {
      console.warn('Populate after create failed, returning raw tour', popErr);
    }

    // Sync to Algolia if published
    if (body.isPublished) {
      try {
        await Promise.all(sellingTenantIds.map((tenantId) => syncTourPricingSearchIndex(String(tour._id), tenantId)));
      } catch (algoliaErr) {
        console.warn('Failed to sync tour to Algolia:', algoliaErr);
        // Don't fail the request if Algolia sync fails
      }
    }

    // Auto-translate in background (non-blocking)
    if (process.env.OPENAI_API_KEY) {
      translateTourInBackground((tour as any)._id.toString()).catch(err =>
        console.warn('[Translation] Background translation failed:', err)
      );
    }

    return NextResponse.json({ success: true, data: populated ?? tour, warnings: unpricedOptionsWarning(tour.bookingOptions) }, { status: 201 });
  } catch (error) {
    console.error('Error creating tour:', error);
    const message = error instanceof Error ? error.message : 'Unknown server error';
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}

export const POST = withAdminAudit(POSTHandler);
