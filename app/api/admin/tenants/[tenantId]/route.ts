import { registerAdminAuditDetail, withAdminAudit } from '@/lib/admin/adminAudit';
// app/api/admin/tenants/[tenantId]/route.ts
// Admin API for single tenant operations - Get, Update, Delete

import { NextRequest, NextResponse } from 'next/server';
import { revalidateStorefrontContent } from '@/lib/storefront/revalidateTourStorefront';
import dbConnect from '@/lib/dbConnect';
import { canAccessTenant, requireAdminAuth, tenantForbiddenResponse } from '@/lib/auth/adminAuth';
import Tenant from '@/lib/models/Tenant';
import { clearTenantCache } from '@/lib/tenant';
import {
  resolveExecutablePaymentMethods,
  validatePaymentMethodUpdate,
} from '@/lib/payments/paymentProviderPolicy';
import {
  paymentExperienceOrDefault,
  validatePaymentExperienceUpdate,
} from '@/lib/checkout/paymentExperience';

export const dynamic = 'force-dynamic';

interface RouteParams {
  params: Promise<{
    tenantId: string;
  }>;
}

/**
 * GET /api/admin/tenants/[tenantId]
 * Get a single tenant by tenantId
 */
export async function GET(
  request: NextRequest,
  { params }: RouteParams
) {
  // The whole record (contacts, payment set-up, mail settings) belongs to the brand settings page.
  const auth = await requireAdminAuth(request, { permissions: ['manageTenants'] });
  if (auth instanceof NextResponse) return auth;
  try {
    await dbConnect();
    
    const { tenantId } = await params;
    if (!canAccessTenant(auth, tenantId)) return tenantForbiddenResponse();
    
    const tenant = await Tenant.findOne({ tenantId })
      .select('-integrations.stripeAccountId -integrations.sentryDsn')
      .populate('heroSettings')
      .populate('primaryDestination')
      .populate('allowedDestinations')
      .populate('allowedCategories')
      .lean();
    
    if (!tenant) {
      return NextResponse.json(
        { success: false, error: 'Tenant not found' },
        { status: 404 }
      );
    }
    
    const paymentMethods = resolveExecutablePaymentMethods(
      tenant.payments?.supportedPaymentMethods ?? ['card'],
    );
    const paymentExperience = paymentExperienceOrDefault(tenant.payments?.paymentExperience);

    return NextResponse.json({
      success: true,
      data: {
        ...tenant,
        payments: { ...tenant.payments, supportedPaymentMethods: paymentMethods, paymentExperience },
      },
    });
    
  } catch (error) {
    console.error('Error fetching tenant:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch tenant' },
      { status: 500 }
    );
  }
}

/**
 * PUT /api/admin/tenants/[tenantId]
 * Update a tenant
 */
async function PUTHandler(
  request: NextRequest,
  { params }: RouteParams
) {
  const auth = await requireAdminAuth(request, { permissions: ['manageTenants'] });
  if (auth instanceof NextResponse) return auth;
  try {
    await dbConnect();
    
    const { tenantId } = await params;
    if (!canAccessTenant(auth, tenantId)) return tenantForbiddenResponse();
    const body = await request.json();

    if (body?.payments && typeof body.payments === 'object') {
      const paymentValidation = validatePaymentMethodUpdate(body.payments);
      if (!paymentValidation.ok) {
        return NextResponse.json(
          { success: false, code: paymentValidation.code, error: paymentValidation.error },
          { status: paymentValidation.status },
        );
      }
      if (paymentValidation.methods) {
        body.payments.supportedPaymentMethods = paymentValidation.methods;
      }
      const experienceValidation = validatePaymentExperienceUpdate(body.payments);
      if (!experienceValidation.ok) {
        return NextResponse.json(
          { success: false, code: experienceValidation.code, error: experienceValidation.error },
          { status: experienceValidation.status },
        );
      }
      if (experienceValidation.experience) {
        body.payments.paymentExperience = experienceValidation.experience;
      }
    }
    
    // Find existing tenant
    const existingTenant = await Tenant.findOne({ tenantId });
    
    if (!existingTenant) {
      return NextResponse.json(
        { success: false, error: 'Tenant not found' },
        { status: 404 }
      );
    }
    
    // Prevent changing tenantId
    if (body.tenantId && body.tenantId !== tenantId) {
      return NextResponse.json(
        { success: false, error: 'Cannot change tenantId' },
        { status: 400 }
      );
    }
    
    // Check if new domain conflicts with existing tenants
    if (body.domain && body.domain !== existingTenant.domain) {
      const domainConflict = await Tenant.findOne({
        _id: { $ne: existingTenant._id },
        $or: [
          { domain: body.domain.toLowerCase() },
          { domains: body.domain.toLowerCase() },
        ],
      });
      
      if (domainConflict) {
        return NextResponse.json(
          { success: false, error: 'A tenant with this domain already exists' },
          { status: 400 }
        );
      }
    }
    
    // Update tenant
    const updatedTenant = await Tenant.findOneAndUpdate(
      { tenantId },
      { 
        $set: {
          ...body,
          tenantId, // Ensure tenantId doesn't change
        },
      },
      { 
        returnDocument: 'after',
        runValidators: true,
      }
    ).populate('heroSettings').lean();

    const previousExperience = paymentExperienceOrDefault(existingTenant.payments?.paymentExperience);
    const nextExperience = paymentExperienceOrDefault(updatedTenant?.payments?.paymentExperience);
    registerAdminAuditDetail({
      resourceType: 'tenant',
      resourceId: tenantId,
      resourceLabel: existingTenant.name,
      tenantIds: [tenantId],
      summary: 'Updated tenant checkout settings',
      changedFields: previousExperience === nextExperience ? [] : ['payments.paymentExperience'],
      changes: previousExperience === nextExperience ? [] : [{
        field: 'payments.paymentExperience',
        before: previousExperience,
        after: nextExperience,
      }],
    });
    
    // Clear cache
    clearTenantCache(tenantId);
    revalidateStorefrontContent();
    
    return NextResponse.json({
      success: true,
      data: updatedTenant,
    });
    
  } catch (error: unknown) {
    console.error('Error updating tenant:', error);
    
    // Handle validation errors
    if (error && typeof error === 'object' && 'name' in error && error.name === 'ValidationError' && 'errors' in error) {
      const validationError = error as { errors: Record<string, { message: string }> };
      const messages = Object.values(validationError.errors).map(e => e.message);
      return NextResponse.json(
        { success: false, error: messages.join(', ') },
        { status: 400 }
      );
    }
    
    return NextResponse.json(
      { success: false, error: 'Failed to update tenant' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/admin/tenants/[tenantId]
 * Delete a tenant (soft delete by setting isActive to false)
 */
async function DELETEHandler(
  request: NextRequest,
  { params }: RouteParams
) {
  const auth = await requireAdminAuth(request, { permissions: ['manageTenants'] });
  if (auth instanceof NextResponse) return auth;
  try {
    await dbConnect();
    
    const { tenantId } = await params;
    if (!canAccessTenant(auth, tenantId)) return tenantForbiddenResponse();
    
    // Get query param to determine hard or soft delete
    const { searchParams } = new URL(request.url);
    const hardDelete = searchParams.get('hard') === 'true';
    
    const tenant = await Tenant.findOne({ tenantId });
    
    if (!tenant) {
      return NextResponse.json(
        { success: false, error: 'Tenant not found' },
        { status: 404 }
      );
    }
    
    // Prevent deleting default tenant
    if (tenant.isDefault) {
      return NextResponse.json(
        { success: false, error: 'Cannot delete the default tenant' },
        { status: 400 }
      );
    }
    
    if (hardDelete) {
      // Hard delete - permanently remove tenant
      // Note: This should also clean up all related data (tours, bookings, etc.)
      // For now, we just delete the tenant document
      await Tenant.deleteOne({ tenantId });
      
      // Clear cache
      clearTenantCache(tenantId);
      revalidateStorefrontContent();
      
      return NextResponse.json({
        success: true,
        message: 'Tenant permanently deleted',
        hardDelete: true,
      });
    } else {
      // Soft delete - just mark as inactive
      await Tenant.updateOne(
        { tenantId },
        { $set: { isActive: false } }
      );
      
      // Clear cache
      clearTenantCache(tenantId);
      revalidateStorefrontContent();
      
      return NextResponse.json({
        success: true,
        message: 'Tenant deactivated',
        hardDelete: false,
      });
    }
    
  } catch (error) {
    console.error('Error deleting tenant:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to delete tenant' },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/admin/tenants/[tenantId]
 * Partial update of tenant (e.g., toggle active status)
 */
async function PATCHHandler(
  request: NextRequest,
  { params }: RouteParams
) {
  const auth = await requireAdminAuth(request, { permissions: ['manageTenants'] });
  if (auth instanceof NextResponse) return auth;
  try {
    await dbConnect();
    
    const { tenantId } = await params;
    if (!canAccessTenant(auth, tenantId)) return tenantForbiddenResponse();
    const body = await request.json();
    
    const tenant = await Tenant.findOne({ tenantId });
    
    if (!tenant) {
      return NextResponse.json(
        { success: false, error: 'Tenant not found' },
        { status: 404 }
      );
    }
    
    // Handle specific actions
    const { action } = body;
    
    switch (action) {
      case 'activate':
        await Tenant.updateOne({ tenantId }, { $set: { isActive: true } });
        break;
        
      case 'deactivate':
        if (tenant.isDefault) {
          return NextResponse.json(
            { success: false, error: 'Cannot deactivate the default tenant' },
            { status: 400 }
          );
        }
        await Tenant.updateOne({ tenantId }, { $set: { isActive: false } });
        break;
        
      case 'setDefault':
        // Remove default from other tenants
        await Tenant.updateMany({ isDefault: true }, { $set: { isDefault: false } });
        // Set this tenant as default
        await Tenant.updateOne({ tenantId }, { $set: { isDefault: true, isActive: true } });
        break;
        
      default:
        // Regular partial update
        const updateData: Record<string, unknown> = {};
        
        // Only allow certain fields to be patched
        const allowedFields = [
          'name',
          'isActive',
          'features',
          'promoBar',
        ];
        
        for (const field of allowedFields) {
          if (body[field] !== undefined) {
            updateData[field] = body[field];
          }
        }
        
        if (Object.keys(updateData).length > 0) {
          await Tenant.updateOne({ tenantId }, { $set: updateData });
        }
    }
    
    // Clear cache
    clearTenantCache(tenantId);
    clearTenantCache(); // Clear all cache if setting default
    
    // Get updated tenant
    const updatedTenant = await Tenant.findOne({ tenantId }).lean();
    revalidateStorefrontContent();
    
    return NextResponse.json({
      success: true,
      data: updatedTenant,
    });
    
  } catch (error) {
    console.error('Error patching tenant:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to update tenant' },
      { status: 500 }
    );
  }
}

export const PUT = withAdminAudit(PUTHandler);
export const DELETE = withAdminAudit(DELETEHandler);
export const PATCH = withAdminAudit(PATCHHandler);
