import { withAdminAudit } from '@/lib/admin/adminAudit';
// app/api/admin/destinations/route.ts
import dbConnect from '@/lib/dbConnect';
import Destination from '@/lib/models/Destination';
import Tour from '@/lib/models/Tour';
import { NextRequest, NextResponse } from 'next/server';
import { revalidateStorefrontContent } from '@/lib/storefront/revalidateTourStorefront';
import { MongoError } from 'mongodb';
import { canAccessTenant, requireAdminAuth, tenantForbiddenResponse } from '@/lib/auth/adminAuth';
import { canViewAllBrands, listTenantClause } from '@/lib/admin/tenantListScope';
import { auditStamp } from '@/lib/admin/auditStamp';

export async function GET(request: NextRequest) {
  const auth = await requireAdminAuth(request, { permissions: ['manageContent'] });
  if (auth instanceof NextResponse) return auth;
  await dbConnect();
  try {
    const { searchParams } = new URL(request.url);
    const tenantId = searchParams.get('tenantId');
    if (tenantId && tenantId !== 'all' && !canAccessTenant(auth, tenantId)) return tenantForbiddenResponse();
    if ((!tenantId || tenantId === 'all') && !canViewAllBrands(auth)) return tenantForbiddenResponse();
    const filter: Record<string, unknown> = {};
    const tenantClause = listTenantClause(auth, tenantId);
    if (tenantClause !== null) {
      filter.tenantId = tenantClause;
    }
    const destinations = await Destination.find(filter).select('+createdBy +updatedBy').sort({ name: 1 }).lean();
    // Tour counts are computed inside the same tenant clause. The admin page
    // used to gather these itself with an unscoped Tour.find({}), which showed
    // every brand's destinations and counts to any manageContent admin.
    const tourFilter: Record<string, unknown> = {};
    if (tenantClause !== null) {
      tourFilter.$or = [{ tenantId: tenantClause }, { tenantIds: tenantClause }];
    }
    const counts = await Tour.aggregate([
      { $match: { ...tourFilter, destination: { $ne: null } } },
      { $group: { _id: '$destination', count: { $sum: 1 } } },
    ]);
    const countByDestination = new Map(counts.map((row) => [String(row._id), row.count as number]));
    const data = destinations.map((destination) => ({
      ...destination,
      tourCount: countByDestination.get(String((destination as { _id: unknown })._id)) || 0,
    }));
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return NextResponse.json({ success: false, error: (error as Error).message }, { status: 500 });
  }
}

async function POSTHandler(request: NextRequest) {
  const auth = await requireAdminAuth(request, { permissions: ['manageContent'] });
  if (auth instanceof NextResponse) return auth;
  await dbConnect();
  try {
    const body = await request.json();
    delete body.createdBy;
    delete body.updatedBy;

    // Tenant guard: if a tenantId scope is passed (from AdminTenantContext),
    // require body.tenantId to match — or set it from the scope if missing.
    // Absent param = behave as before.
    const tenantIdParam = new URL(request.url).searchParams.get('tenantId');
    const effectiveTenantId =
      tenantIdParam && tenantIdParam !== 'all' ? tenantIdParam : undefined;
    const targetTenantId = effectiveTenantId || body.tenantId;
    if (!targetTenantId || !canAccessTenant(auth, targetTenantId)) return tenantForbiddenResponse();
    body.tenantId = targetTenantId;
    if (effectiveTenantId) {
      if (body.tenantId && body.tenantId !== effectiveTenantId) {
        return NextResponse.json(
          { success: false, error: 'Cannot create destination for a different tenant' },
          { status: 403 }
        );
      }
      body.tenantId = effectiveTenantId;
    }

    // For POST (creation), we still need required fields
    const requiredFields = ['name', 'country', 'description', 'image'];
    const missingFields = requiredFields.filter(field => !body[field]?.trim?.());

    if (missingFields.length > 0) {
      return NextResponse.json({
        success: false,
        error: `Missing required fields: ${missingFields.join(', ')}`
      }, { status: 400 });
    }
    
    // Auto-generate slug if not provided
    if (!body.slug && body.name) {
      body.slug = body.name
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, '')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .trim();
    }
    
    // Set default values for required fields if not provided
    if (!body.currency) body.currency = 'USD';
    if (!body.timezone) body.timezone = 'UTC';
    if (!body.bestTimeToVisit) body.bestTimeToVisit = 'Year-round';
    if (!body.coordinates) {
      body.coordinates = { lat: 0, lng: 0 }; // Default coordinates
    }

    const author = auditStamp({ id: auth.userId, name: auth.name, email: auth.email });
    if (author) {
      body.createdBy = author;
      body.updatedBy = author;
    }
    
    const destination = await Destination.create(body);
    revalidateStorefrontContent();

    return NextResponse.json({ success: true, data: destination }, { status: 201 });
    
  } catch (error) {
    if ((error as MongoError).code === 11000) {
      const field = Object.keys((error as any).keyValue)[0];
      return NextResponse.json({ success: false, error: `Destination with this ${field} already exists.` }, { status: 409 });
    }
    return NextResponse.json({ success: false, error: (error as Error).message }, { status: 400 });
  }
}

export const POST = withAdminAudit(POSTHandler);
