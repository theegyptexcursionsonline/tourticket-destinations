import { editableTourBrands } from '@/lib/admin/editableTourBrands';
import { bookingCutoffPayloadError, cutoffScheduleError } from '@/lib/bookings/bookingCutoff';
import { unpricedOptionsWarning } from '@/lib/admin/unpricedBookingOptions';
import { withAdminAudit } from '@/lib/admin/adminAudit';
import { NextRequest, NextResponse } from "next/server";
import dbConnect from "@/lib/dbConnect";
import Tour from "@/lib/models/Tour";
import Destination from "@/lib/models/Destination";
import Category from "@/lib/models/Category";
import mongoose from "mongoose";
import { deleteTourFromAlgolia } from "@/lib/algolia";
import { canAccessTenant, requireAdminAuth, tenantForbiddenResponse } from "@/lib/auth/adminAuth";
import { auditStamp } from '@/lib/admin/auditStamp';
import { normalizeTourDifficulty } from '@/lib/admin/tourDifficulty';
import { isMissingMainImage, MAIN_IMAGE_REQUIRED_MESSAGE } from '@/lib/admin/tourMainImage';
import { translateTourInBackground } from '@/lib/translation/translateService';
import { revalidateTourStorefront } from '@/lib/storefront/revalidateTourStorefront';
import { finalizeAddOnAssignments, stripBookingOptionClientKeys } from '@/lib/admin/addOnAssignments';
import { applyBookingOptionCapacityDefaults, bookingOptionCapacityError } from '@/lib/admin/bookingOptionCapacity';
import {
    cleanAvailabilitySlotGuestPrices,
    cleanBookingOptionGuestPrices,
    hasOnlyConfiguredTimeSlots,
    normalizeGuestPriceSet,
} from '@/lib/revenue/guestPrices';
import { preserveBookingOptionPricingKeys } from '@/lib/revenue/pricingKeys';
import { refreshTourPricingSummaries, syncTourPricingSearchIndex } from '@/lib/revenue/pricingSummary';
import { guestPricePayloadError } from '@/lib/admin/guestPricePayload';

function generateOptionId() {
    return globalThis.crypto?.randomUUID?.() || `opt-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

// Helper function to find a tour by ID or Slug with safe population
async function findTour(identifier: string) {
    try {
        let tour;
        
        if (mongoose.Types.ObjectId.isValid(identifier)) {
            tour = await Tour.findById(identifier);
        } else {
            tour = await Tour.findOne({ slug: identifier });
        }

        if (!tour) {
            return null;
        }
        // Manually populate to avoid potential circular reference issues
        if (tour.category) {
            try {
                if (Array.isArray(tour.category)) {
                    const categories = await Category.find({ _id: { $in: tour.category } });
                    tour.category = categories;
                } else {
                    const category = await Category.findById(tour.category);
                    tour.category = category;
                }
            } catch (err) {
                console.warn('Failed to populate category:', err);
            }
        }

        if (tour.destination) {
            try {
                const destination = await Destination.findById(tour.destination);
                tour.destination = destination;
            } catch (err) {
                console.warn('Failed to populate destination:', err);
            }
        }

        // Note: attractions and interests are just arrays of IDs, no need to populate
        // They will be loaded as-is and the form will handle them

        return tour;
    } catch (error) {
        console.error('Error in findTour:', error);
        throw error;
    }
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
            // Ensure difficulty is one of the valid enum values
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

// GET a single tour by ID or Slug
export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const auth = await requireAdminAuth(request, { permissions: ['manageTours'] });
    if (auth instanceof NextResponse) return auth;

    try {
        await dbConnect();
        const { id } = await params;
        
        console.log('Fetching tour with ID:', id);

        const tour = await findTour(id);

        if (!tour) {
            console.log('Tour not found for ID:', id);
            return NextResponse.json({ success: false, message: "Tour not found" }, { status: 404 });
        }
        const targetTenantIds = [String(tour.tenantId || 'default'), ...(tour.tenantIds || []).map(String)];
        if (!targetTenantIds.some((tenantId) => canAccessTenant(auth, tenantId))) return tenantForbiddenResponse();

        console.log('Tour found successfully');
        console.log('Tour attractions:', tour.attractions);
        console.log('Tour interests:', tour.interests);

        return NextResponse.json({ success: true, data: tour });
        
    } catch (error: any) {
        console.error('Error fetching tour:', error);
        return NextResponse.json({ 
            success: false, 
            message: error.message || 'Failed to fetch tour',
            error: process.env.NODE_ENV === 'development' ? error.stack : undefined
        }, { status: 500 });
    }
}

// UPDATE a tour by ID or Slug
async function PUTHandler(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const auth = await requireAdminAuth(request, { permissions: ['manageTours'] });
    if (auth instanceof NextResponse) return auth;

    try {
        await dbConnect();
        const { id } = await params;
        const body = await request.json();
        if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ success: false, error: "A tour update object is required." }, { status: 400 });
        const cutoffOnly = Object.keys(body).length === 1 && Object.prototype.hasOwnProperty.call(body, "bookingCutoffMinutes");
    const cutoffError = bookingCutoffPayloadError(body);
    if (cutoffError) return NextResponse.json({ success: false, error: cutoffError }, { status: 400 });
        const guestPriceError = guestPricePayloadError(body);
        if (guestPriceError) {
            return NextResponse.json({ success: false, error: guestPriceError }, { status: 400 });
        }
        delete body.pricingSummaries;
        delete body.pricingSearchProjections;

        // Archive state is set by the DELETE handler; a request body cannot
        // forge it.
        delete body.archivedAt;
        delete body.archivedBy;
        if (body.isPublished === true) {
            // Publishing is the explicit restore action for an archived tour.
            body.archivedAt = null;
            body.archivedBy = null;
        }
        const isArchiveRestore = body.restoreFromArchive === true;
        if (isArchiveRestore) {
            // Restore without publishing: the tour returns to Draft, which is
            // what an editor wants when reviving something for further work.
            body.archivedAt = null;
            body.archivedBy = null;
            delete body.restoreFromArchive;
        }

        // Tenant guard: if a tenantId scope is passed (from AdminTenantContext),
        // require the target tour to belong to that tenant. Prevents cross-tenant
        // edits when admin is viewing a single brand. Absent param = behave as before.
        const { searchParams } = new URL(request.url);
        const tenantIdParam = searchParams.get('tenantId');
        const effectiveTenantId =
            tenantIdParam && tenantIdParam !== 'all' ? tenantIdParam : undefined;
        const currentTour = await findTour(id);
        if (!currentTour) return NextResponse.json({ success: false, error: 'Tour not found' }, { status: 404 });
        const currentTenantIds = [String(currentTour.tenantId || 'default'), ...(currentTour.tenantIds || []).map(String)];
        if (!currentTenantIds.some((tenantId) => canAccessTenant(auth, tenantId))) return tenantForbiddenResponse();
        if (effectiveTenantId && !canAccessTenant(auth, effectiveTenantId)) return tenantForbiddenResponse();
        if (body.tenantId && body.tenantId !== currentTour.tenantId && auth.role !== 'super_admin') return tenantForbiddenResponse();

        const cutoffScheduleProblem = cutoffScheduleError({
            bookingCutoffMinutes: body.bookingCutoffMinutes ?? currentTour.bookingCutoffMinutes,
            availability: Object.prototype.hasOwnProperty.call(body, "availability") ? body.availability : currentTour.availability,
            bookingOptions: Object.prototype.hasOwnProperty.call(body, "bookingOptions") ? body.bookingOptions : currentTour.bookingOptions,
        });
        if (cutoffScheduleProblem) return NextResponse.json({ success: false, error: cutoffScheduleProblem }, { status: 400 });

        if (cutoffOnly) {
            if (effectiveTenantId && !currentTenantIds.includes(effectiveTenantId)) return tenantForbiddenResponse();
            const scope = effectiveTenantId || currentTenantIds.find(tenantId => canAccessTenant(auth, tenantId));
            const saved = await Tour.findOneAndUpdate({ _id: currentTour._id,
                $or: [{ tenantId: scope }, { tenantIds: scope }] },
                { $set: { bookingCutoffMinutes: body.bookingCutoffMinutes,
                    updatedBy: auditStamp({ id: auth.userId, name: auth.name, email: auth.email }) } },
                { returnDocument: 'after', runValidators: true });
            if (!saved) return NextResponse.json({ success: false, error: 'Tour not found' }, { status: 404 });
            revalidateTourStorefront();
            return NextResponse.json({ success: true, data: saved });
        }

        console.log('Updating tour with ID:', id);
        console.log('Validated tour update request');

        // Record who made this edit (never blanked by a body that omits it).
        const editor = auditStamp({ id: auth.userId, name: auth.name, email: auth.email });
        if (editor) body.updatedBy = editor;
        delete body.createdBy;

        // Map 'faqs' from form to 'faq' in the database model
        if (body.faqs) {
            body.faq = body.faqs;
            delete body.faqs;
        }

        if (body.difficulty !== undefined) {
            body.difficulty = normalizeTourDifficulty(body.difficulty);
        }

        // An update that sets the main image must set a real one; a partial
        // update that leaves the image alone is unaffected.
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
            const keyedOptions = preserveBookingOptionPricingKeys(
                String(currentTour._id),
                (currentTour.bookingOptions || []) as Array<{ id?: string; pricingKey?: string }>,
                cleanedOptions,
            ) || [];
            body.addOns = finalizeAddOnAssignments(body.addOns, keyedOptions);
            body.bookingOptions = stripBookingOptionClientKeys(keyedOptions);
        }

        // Tour-level guest prices for RevenuePilot: adult mirrors the base
        // price; a blank/partial pair unsets the stored set (null, not
        // undefined, so $set actually clears it).
        if ('revenueGuestPrices' in body) {
            body.revenueGuestPrices = normalizeGuestPriceSet(body.discountPrice ?? body.price, body.revenueGuestPrices);
        }

        // Handle category, attractions and interests arrays
        if (body.category && Array.isArray(body.category)) {
            body.category = body.category.filter((id: string) => id && id.trim());
        }
        if (body.attractions && Array.isArray(body.attractions)) {
            body.attractions = body.attractions.filter((id: string) => id && id.trim());
        }
        if (body.interests && Array.isArray(body.interests)) {
            body.interests = body.interests.filter((id: string) => id && id.trim());
        }

        // Multi-brand normalization (Issue #17). A scoped admin can only toggle
        // the current scope on/off; they cannot reassign a tour to another
        // brand they don't own. An unscoped (super-admin) request passes
        // `tenantIds` through untouched after deduping.
        if (Array.isArray(body.tenantIds)) {
            body.tenantIds = Array.from(
                new Set(
                    (body.tenantIds as unknown[]).filter(
                        (tid: unknown): tid is string => typeof tid === 'string' && tid.length > 0
                    )
                )
            );
            if (body.tenantId && !body.tenantIds.includes(body.tenantId)) {
                body.tenantIds.unshift(body.tenantId);
            }
        }
        if (effectiveTenantId && Array.isArray(body.tenantIds)) {
            // Prevent a scoped admin from adding other brands to the visibility
            // list. The scope must be present; everything else is stripped.
            body.tenantIds = body.tenantIds.filter((tid: string) => tid === effectiveTenantId);
            if (body.tenantIds.length === 0) body.tenantIds = [effectiveTenantId];
        }
        if (Array.isArray(body.tenantIds) && auth.role !== 'super_admin') {
            body.tenantIds = editableTourBrands(auth, body.tenantIds, currentTenantIds);
        }

        // Validate required fields only if they're being updated
        // For partial updates (like syncing relationships), we don't need all fields
        const isFullUpdate = body.title || body.description || body.duration || body.discountPrice;

        if (isFullUpdate) {
            // For full updates, ensure all required fields are present
            const hasCategory = Array.isArray(body.category) ? body.category.length > 0 : body.category;
            if (!body.title || !body.description || !body.duration || !body.discountPrice || !body.destination || !hasCategory) {
                return NextResponse.json({
                    success: false,
                    error: 'Missing required fields: title, description, duration, discountPrice, destination, at least one category'
                }, { status: 400 });
            }
        }

        // Validate ObjectIds only if they're provided
        if (body.destination && !mongoose.Types.ObjectId.isValid(body.destination)) {
            return NextResponse.json({
                success: false,
                error: 'Invalid destination ID format'
            }, { status: 400 });
        }

        if (body.category) {
            if (Array.isArray(body.category)) {
                const invalidCategoryIds = body.category.filter((id: string) => !mongoose.Types.ObjectId.isValid(id));
                if (invalidCategoryIds.length > 0) {
                    return NextResponse.json({
                        success: false,
                        error: 'Invalid category ID format'
                    }, { status: 400 });
                }
            } else if (!mongoose.Types.ObjectId.isValid(body.category)) {
                return NextResponse.json({
                    success: false,
                    error: 'Invalid category ID format'
                }, { status: 400 });
            }
        }

        // Ensure availability has proper structure
        if (body.availability) {
            if (!body.availability.type) {
                body.availability.type = 'daily';
            }
            if (!body.availability.slots || body.availability.slots.length === 0) {
                body.availability.slots = [{ time: '10:00', capacity: 10 }];
            }
            if (!body.availability.availableDays) {
                body.availability.availableDays = [0, 1, 2, 3, 4, 5, 6];
            }
            body.availability = cleanAvailabilitySlotGuestPrices(body.availability);
        }
        // No fabrication when the key is absent: ANY partial update (not just
        // restore) must leave the tour's real schedule untouched (issue #229).

        // Booking-option time slots are a strict subset of the tour's
        // universal availability. Enforce this on the API as well as in the
        // form so a direct or stale request cannot revive a removed slot.
        if (Array.isArray(body.bookingOptions)) {
            const availabilitySlots: Array<{ time?: string }> = Array.isArray(body.availability?.slots)
                ? body.availability.slots
                : (currentTour.availability?.slots || []);
            const slotsAreValid = body.bookingOptions.every((option: { timeSlots?: unknown }) =>
                hasOnlyConfiguredTimeSlots(option?.timeSlots, availabilitySlots));
            if (!slotsAreValid) {
                return NextResponse.json({
                    success: false,
                    error: 'Booking option contains a time slot that is not in tour availability',
                }, { status: 400 });
            }
        }

        // Build the update filter, applying tenant guard if scoped.
        // A tour "belongs" to a scoped admin if EITHER its primary tenantId
        // matches OR its multi-brand tenantIds contains the scope — otherwise
        // multi-brand tours become uneditable from a secondary brand's admin.
        const updateFilter: Record<string, unknown> = mongoose.Types.ObjectId.isValid(id)
            ? { _id: id }
            : { slug: id };
        if (effectiveTenantId) {
            updateFilter.$or = [
                { tenantId: effectiveTenantId },
                { tenantIds: effectiveTenantId },
            ];
        }

        const updatedTour = await Tour.findOneAndUpdate(
            updateFilter,
            { $set: body },
            {
                returnDocument: 'after',
                runValidators: true,
                upsert: false,
                strict: false
            }
        );

        if (!updatedTour) {
            return NextResponse.json({ success: false, error: "Tour not found" }, { status: 404 });
        }

        const sellingTenantIds = [...new Set([String(updatedTour.tenantId), ...(updatedTour.tenantIds || []).map(String)])];
        await refreshTourPricingSummaries(String(updatedTour._id), sellingTenantIds);

        revalidateTourStorefront();

        console.log('Tour updated successfully');
        console.log('Updated tour attractions:', updatedTour.attractions);
        console.log('Updated tour interests:', updatedTour.interests);

        // Sync to Algolia if published
        if (updatedTour.isPublished) {
            try {
                await Promise.all(sellingTenantIds.map((tenantId) => syncTourPricingSearchIndex(String(updatedTour._id), tenantId)));
            } catch (algoliaErr) {
                console.warn('Failed to sync updated tour to Algolia:', algoliaErr);
            }
        } else {
            // Remove from Algolia if unpublished
            try {
                await deleteTourFromAlgolia(id);
            } catch (algoliaErr) {
                console.warn('Failed to remove tour from Algolia:', algoliaErr);
            }
        }

        // Auto-translate in background (non-blocking)
        if (process.env.OPENAI_API_KEY) {
            translateTourInBackground(id).catch(err =>
                console.warn('[Translation] Background translation failed:', err)
            );
        }

        // Unpriced options save ("Price on request" is kept on purpose); the
        // editor is told which ones customers cannot book online.
        return NextResponse.json({ success: true, data: updatedTour, warnings: unpricedOptionsWarning(updatedTour.bookingOptions) });

    } catch (error: any) {
        console.error('Tour update error:', error);
        
        if (error.code === 11000) {
            const field = Object.keys(error.keyPattern || {})[0];
            return NextResponse.json({ 
                success: false, 
                error: `A tour with this ${field} already exists` 
            }, { status: 409 });
        }
        
        if (error.name === 'ValidationError') {
            const validationErrors = Object.values(error.errors).map((err: any) => err.message);
            return NextResponse.json({ 
                success: false, 
                error: `Validation failed: ${validationErrors.join(', ')}` 
            }, { status: 400 });
        }

        if (error.name === 'CastError') {
            return NextResponse.json({ 
                success: false, 
                error: `Invalid ${error.path}: ${error.value}` 
            }, { status: 400 });
        }

        return NextResponse.json({ 
            success: false, 
            error: error.message || 'An unexpected error occurred while updating the tour'
        }, { status: 500 });
    }
}

// Archive a tour by ID or Slug. Tour documents are referenced by immutable
// booking receipts, so permanent deletion would corrupt the financial trail.
async function DELETEHandler(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const auth = await requireAdminAuth(request, { permissions: ['manageTours'] });
    if (auth instanceof NextResponse) return auth;

    try {
        await dbConnect();
        const { id } = await params;

        // Tenant guard: same defensive pattern as PUT — require tenant match
        // when a tenantId scope is passed.
        const { searchParams } = new URL(request.url);
        const tenantIdParam = searchParams.get('tenantId');
        const effectiveTenantId =
            tenantIdParam && tenantIdParam !== 'all' ? tenantIdParam : undefined;
        const currentTour = await findTour(id);
        if (!currentTour) return NextResponse.json({ success: false, error: 'Tour not found' }, { status: 404 });
        const currentTenantIds = [String(currentTour.tenantId || 'default'), ...(currentTour.tenantIds || []).map(String)];
        if (!currentTenantIds.some((tenantId) => canAccessTenant(auth, tenantId))) return tenantForbiddenResponse();
        if (effectiveTenantId && !canAccessTenant(auth, effectiveTenantId)) return tenantForbiddenResponse();

        const archiveFilter: Record<string, unknown> = mongoose.Types.ObjectId.isValid(id)
            ? { _id: id }
            : { slug: id };
        if (effectiveTenantId) {
            archiveFilter.$or = [
                { tenantId: effectiveTenantId },
                { tenantIds: effectiveTenantId },
            ];
        }

        // Unpublish and stamp who archived it; the snapshot survives the
        // team member being removed.
        const editor = auditStamp({ id: auth.userId, name: auth.name, email: auth.email });
        const archivePatch: Record<string, unknown> = {
            isPublished: false,
            archivedAt: new Date(),
            archivedBy: auth.userId,
        };
        if (editor) archivePatch.updatedBy = editor;

        const archivedTour = await Tour.findOneAndUpdate(
            archiveFilter,
            { $set: archivePatch },
            { returnDocument: 'after' },
        );

        if (!archivedTour) {
            return NextResponse.json({ success: false, error: "Tour not found" }, { status: 404 });
        }

        revalidateTourStorefront();

        // Remove from Algolia
        try {
            await deleteTourFromAlgolia((archivedTour._id as any).toString());
        } catch (algoliaErr) {
            console.warn('Failed to remove archived tour from Algolia:', algoliaErr);
        }

        return NextResponse.json({
            success: true,
            message: 'Tour archived. Existing bookings and audit records were preserved.',
            data: { id: archivedTour._id, archivedAt: archivedTour.archivedAt },
        });

    } catch (error: any) {
        console.error('Tour archive error:', error);
        return NextResponse.json({
            success: false,
            error: error.message || 'An unexpected error occurred while archiving the tour'
        }, { status: 500 });
    }
}

export const PUT = withAdminAudit(PUTHandler);
export const DELETE = withAdminAudit(DELETEHandler);
