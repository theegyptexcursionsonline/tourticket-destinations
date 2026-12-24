import { withAdminAudit } from '@/lib/admin/adminAudit';
// app/api/admin/destinations/[id]/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { revalidateStorefrontContent } from '@/lib/storefront/revalidateTourStorefront';
import dbConnect from '@/lib/dbConnect';
import { canAccessTenant, requireAdminAuth, tenantForbiddenResponse } from '@/lib/auth/adminAuth';
import Destination from '@/lib/models/Destination';
import Tenant from '@/lib/models/Tenant';
import Tour from '@/lib/models/Tour';
import mongoose from 'mongoose';
import { auditStamp } from '@/lib/admin/auditStamp';

// Defensive helper: when an admin is scoped to a single tenant via the
// AdminTenantContext, every write must include `?tenantId=xxx`. We use that
// to require the target document to belong to that tenant. Absent param =
// behave as before (no enforcement).
function getTenantScope(request: NextRequest): string | undefined {
  const tenantIdParam = new URL(request.url).searchParams.get('tenantId');
  return tenantIdParam && tenantIdParam !== 'all' ? tenantIdParam : undefined;
}

async function destinationTenantForbiddenResponse(targetTenantId: string): Promise<NextResponse> {
  if (targetTenantId === 'default') {
    return tenantForbiddenResponse({
      resourceName: 'destination',
      tenantName: 'Egypt Excursions Online',
      separateAdmin: true,
    });
  }

  try {
    const tenant = await Tenant.findOne({ tenantId: targetTenantId }).select('name').lean();
    const tenantName = typeof tenant?.name === 'string'
      ? tenant.name.replace(/\s+/g, ' ').trim().slice(0, 80)
      : '';

    if (tenantName) {
      return tenantForbiddenResponse({ resourceName: 'destination', tenantName });
    }
  } catch {
    // The authorization decision was already made. A best-effort public brand
    // name lookup must never turn a fail-closed denial into an error or permit.
  }

  return tenantForbiddenResponse();
}

async function PUTHandler(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminAuth(request, { permissions: ['manageContent'] });
  if (auth instanceof NextResponse) return auth;
  try {
    await dbConnect();
    
    const data = await request.json();
    delete data.createdBy;
    delete data.updatedBy;
    // Archive state is owned by the server: only the explicit restore flag
    // below may change it, never a field posted by the client.
    const restoreFromTrash = data.restoreFromTrash === true;
    delete data.restoreFromTrash;
    delete data.archivedAt;
    delete data.archivedBy;
    const { id } = await params;
    
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ 
        success: false, 
        error: 'Invalid destination ID' 
      }, { status: 400 });
    }
    
    // Find the existing destination first (tenant-scoped if a scope is passed)
    const tenantId = getTenantScope(request);
    const findFilter: Record<string, unknown> = { _id: id };
    if (tenantId) findFilter.tenantId = tenantId;

    const existingDestination = await Destination.findOne(findFilter);
    if (!existingDestination) {
      return NextResponse.json({
        success: false,
        error: 'Destination not found'
      }, { status: 404 });
    }
    const targetTenantId = String(existingDestination.tenantId || 'default');
    if (!canAccessTenant(auth, targetTenantId)) return destinationTenantForbiddenResponse(targetTenantId);
    if (tenantId && tenantId !== targetTenantId) return destinationTenantForbiddenResponse(targetTenantId);
    
    // Validate required fields - only name and description are required
    // Restore from Trash: bring it back as a draft so an editor re-publishes
    // deliberately, and short-circuit the normal field validation.
    if (restoreFromTrash) {
      const restored = await Destination.findOneAndUpdate(
        { _id: id, tenantId: targetTenantId },
        { $set: { archivedAt: null, archivedBy: null, isPublished: false } },
        { returnDocument: 'after' },
      );
      if (!restored) {
        return NextResponse.json({ success: false, error: 'Destination not found' }, { status: 404 });
      }
      revalidateStorefrontContent();
      return NextResponse.json({
        success: true,
        message: 'Destination restored from Trash as a draft.',
        data: restored,
      });
    }

    const requiredFields = ['name', 'description'];
    const missingFields = requiredFields.filter(field => {
      if (data[field] !== undefined) {
        return !data[field]?.trim?.();
      }
      return !existingDestination[field]?.trim?.();
    });
   
    if (missingFields.length > 0) {
      return NextResponse.json({
        success: false,
        error: `Missing required fields: ${missingFields.join(', ')}`
      }, { status: 400 });
    }
    
    // Prepare update data - only update fields that are provided
    const updateData: any = {};
    
    // Basic fields
    if (data.name !== undefined) updateData.name = data.name;
    if (data.slug !== undefined) updateData.slug = data.slug;
    if (data.country !== undefined) updateData.country = data.country;
    if (data.description !== undefined) updateData.description = data.description;
    if (data.longDescription !== undefined) updateData.longDescription = data.longDescription;
    
    // Media
    if (data.image !== undefined) updateData.image = data.image;
    if (data.images !== undefined) updateData.images = data.images;
    if (data.imageMetadata !== undefined) updateData.imageMetadata = data.imageMetadata;
    
    // Location data
    if (data.coordinates !== undefined) {
      if (data.coordinates && typeof data.coordinates === 'object') {
        const coords: any = {};
        if (data.coordinates.lat !== undefined && data.coordinates.lat !== '') {
          coords.lat = parseFloat(data.coordinates.lat);
        }
        if (data.coordinates.lng !== undefined && data.coordinates.lng !== '') {
          coords.lng = parseFloat(data.coordinates.lng);
        }
        if (coords.lat !== undefined || coords.lng !== undefined) {
          updateData.coordinates = coords;
        } else {
          updateData.coordinates = undefined;
        }
      } else {
        updateData.coordinates = data.coordinates;
      }
    }
    
    // Practical information
    if (data.currency !== undefined) updateData.currency = data.currency;
    if (data.timezone !== undefined) updateData.timezone = data.timezone;
    if (data.bestTimeToVisit !== undefined) updateData.bestTimeToVisit = data.bestTimeToVisit;
    
    // Content arrays
    const arrayFields = ['highlights', 'thingsToDo', 'localCustoms', 'languagesSpoken', 'weatherWarnings', 'tags'];
    arrayFields.forEach(field => {
      if (data[field] !== undefined) {
        if (Array.isArray(data[field])) {
          updateData[field] = data[field].filter((item: string) => item && item.trim());
        } else {
          updateData[field] = data[field];
        }
      }
    });
    
    // Travel information
    if (data.visaRequirements !== undefined) updateData.visaRequirements = data.visaRequirements;
    if (data.emergencyNumber !== undefined) updateData.emergencyNumber = data.emergencyNumber;
    
    // Climate & weather
    if (data.averageTemperature !== undefined) updateData.averageTemperature = data.averageTemperature;
    if (data.climate !== undefined) updateData.climate = data.climate;
    if (data.faqs !== undefined) updateData.faqs = Array.isArray(data.faqs) ? data.faqs : [];
    if (data.travelTips !== undefined) updateData.travelTips = Array.isArray(data.travelTips) ? data.travelTips : [];
    if (data.bestDealTourIds !== undefined) {
      updateData.bestDealTourIds = Array.isArray(data.bestDealTourIds)
        ? data.bestDealTourIds.filter((tourId: unknown) => typeof tourId === 'string' && mongoose.Types.ObjectId.isValid(tourId))
        : [];
    }
    if (data.topTourIds !== undefined) {
      const bestDealIds = new Set((updateData.bestDealTourIds || existingDestination.bestDealTourIds || []).map(String));
      updateData.topTourIds = Array.isArray(data.topTourIds)
        ? data.topTourIds.filter((tourId: unknown) => typeof tourId === 'string' && mongoose.Types.ObjectId.isValid(tourId) && !bestDealIds.has(tourId))
        : [];
    }
    
    // Status & meta - THIS IS THE KEY PART FOR FEATURED
    if (data.featured !== undefined) updateData.featured = data.featured;
    if (data.isPublished !== undefined) updateData.isPublished = data.isPublished;
    if (data.tourCount !== undefined) updateData.tourCount = data.tourCount;
    
    // SEO & meta
    if (data.metaTitle !== undefined) updateData.metaTitle = data.metaTitle;
    if (data.metaDescription !== undefined) updateData.metaDescription = data.metaDescription;
    if (data.translations !== undefined) updateData.translations = data.translations;
    
    // Auto-generate slug if name is updated but slug is not provided
    if (data.name && !data.slug) {
      updateData.slug = data.name
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, '')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .trim();
    }

    const editor = auditStamp({ id: auth.userId, name: auth.name, email: auth.email });
    if (editor) updateData.updatedBy = editor;
    
    const destination = await Destination.findOneAndUpdate(
      findFilter,
      updateData,
      {
        returnDocument: 'after',
        runValidators: true,
        context: 'query'
      }
    );
    
    if (!destination) {
      return NextResponse.json({
        success: false,
        error: 'Destination not found after update'
      }, { status: 404 });
    }

    revalidateStorefrontContent();

    return NextResponse.json({
      success: true,
      data: destination,
      message: 'Destination updated successfully'
    });
    
  } catch (error: any) {
    console.error('Error updating destination:', error);
    
    if (error.code === 11000) {
      const field = Object.keys(error.keyValue || {})[0];
      return NextResponse.json({ 
        success: false, 
        error: `${field} already exists` 
      }, { status: 400 });
    }
    
    if (error.name === 'ValidationError') {
      const messages = Object.values(error.errors).map((e: any) => e.message);
      return NextResponse.json({ 
        success: false, 
        error: messages.join(', ') 
      }, { status: 400 });
    }
    
    return NextResponse.json({ 
      success: false, 
      error: error.message || 'Failed to update destination' 
    }, { status: 500 });
  }
}

async function DELETEHandler(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminAuth(request, { permissions: ['manageContent'] });
  if (auth instanceof NextResponse) return auth;
  try {
    await dbConnect();

    const { id } = await params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({
        success: false,
        error: 'Invalid destination ID'
      }, { status: 400 });
    }

    // Tenant guard for delete
    const existingDestination = await Destination.findById(id).select('tenantId').lean();
    if (!existingDestination) return NextResponse.json({ success: false, error: 'Destination not found' }, { status: 404 });
    const targetTenantId = String((existingDestination as any).tenantId || 'default');
    if (!canAccessTenant(auth, targetTenantId)) return destinationTenantForbiddenResponse(targetTenantId);
    const tenantId = getTenantScope(request);
    if (tenantId && tenantId !== targetTenantId) return destinationTenantForbiddenResponse(targetTenantId);
    const deleteFilter: Record<string, unknown> = { _id: id, tenantId: targetTenantId };

    // Trash, not destroy: archive the destination and leave every linked tour
    // in place. The old handler refused with a 400 whenever tours were linked,
    // which is why destinations could not be deleted at all from the admin.
    const destination = await Destination.findOneAndUpdate(
      deleteFilter,
      { $set: { isPublished: false, archivedAt: new Date(), archivedBy: auth.userId ?? null } },
      { returnDocument: 'after' },
    );

    if (!destination) {
      return NextResponse.json({
        success: false,
        error: 'Destination not found'
      }, { status: 404 });
    }

    revalidateStorefrontContent();

    return NextResponse.json({
      success: true,
      message: 'Destination moved to Trash. Linked tours were preserved.',
      data: { id: destination._id, archivedAt: destination.archivedAt },
    });

  } catch (error) {
    console.error('Error deleting destination:', error);
    return NextResponse.json({
      success: false,
      error: 'Failed to delete destination'
    }, { status: 500 });
  }
}

export const PUT = withAdminAudit(PUTHandler);
export const DELETE = withAdminAudit(DELETEHandler);
