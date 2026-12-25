import { paidCurrencySymbol } from '@/lib/checkout/catalogueCurrency';
import { withAdminAudit } from '@/lib/admin/adminAudit';
// app/api/admin/bookings/[id]/route.ts (Fixed - with correct EmailService)
import { NextRequest, NextResponse } from 'next/server';
import { cancelBookingWithRefundTask, listMissingRefund, withdrawRefundTask } from '@/lib/refunds/cancelBooking';
import { providerReader, returnedAtProvider } from '@/lib/refunds/providerRefund';
import type { RefundDue } from '@/lib/policy/refundDue';
import dbConnect from '@/lib/dbConnect';
import Booking from '@/lib/models/Booking';
import Tour from '@/lib/models/Tour';
import User from '@/lib/models/user';
import { EmailService } from '@/lib/email/emailService';
import { BOOKING_STATUSES_DB, toBookingStatusCode, toBookingStatusDb } from '@/lib/constants/bookingStatus';
import Tenant from '@/lib/models/Tenant';
import { getTenantEmailBranding } from '@/lib/tenant';
import { canAccessTenant, requireAdminAuth, tenantForbiddenResponse, type AdminAuthContext } from '@/lib/auth/adminAuth';

// Helper to format dates consistently and avoid timezone issues
function formatBookingDate(dateString: string | Date | undefined): string {
  if (!dateString) return '';
  const dateStr = dateString instanceof Date ? dateString.toISOString() : String(dateString);

  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const [, year, month, day] = match;
    const localDate = new Date(parseInt(year), parseInt(month) - 1, parseInt(day));
    return localDate.toLocaleDateString('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  }

  const date = new Date(dateString);
  if (isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

// True when this admin is allowed to act on the "All Brands" view — i.e. a
// super_admin, or any admin who has at least one accessible tenant. Mirrors
// the list route (app/api/admin/bookings/route.ts), which a network admin
// uses successfully; the single-booking routes previously required
// super_admin here, which 403'd network admins on status changes.
function canActOnAllBrands(auth: AdminAuthContext): boolean {
  return auth.role === 'super_admin' || auth.tenantIds.length > 0;
}

// Mongo filter for a single-booking lookup, scoped to what this admin may
// touch: a specific brand, everything (super_admin), or the admin's own
// tenant set (network admin on the All Brands view).
function bookingTenantFilter(auth: AdminAuthContext, id: string, effectiveTenantId?: string): Record<string, unknown> {
  if (effectiveTenantId) return { _id: id, tenantId: effectiveTenantId };
  if (auth.role === 'super_admin') return { _id: id };
  return { _id: id, tenantId: { $in: auth.tenantIds } };
}

function bookingMatchesTenantScope(booking: any, auth: AdminAuthContext, effectiveTenantId?: string): boolean {
  if (!effectiveTenantId) {
    // All Brands view: super_admin sees everything; a network admin may only
    // act on bookings whose brand is in their accessible set.
    if (auth.role === 'super_admin') return true;
    return auth.tenantIds.includes(booking?.tenantId);
  }

  if (booking?.tenantId !== effectiveTenantId) {
    return false;
  }

  const tourTenantId = booking?.tour?.tenantId;
  const tourTenantIds = Array.isArray(booking?.tour?.tenantIds) ? booking.tour.tenantIds : [];

  return tourTenantId === effectiveTenantId || tourTenantIds.includes(effectiveTenantId);
}

// GET - Fetch a single booking by ID
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminAuth(request, { permissions: ['manageBookings'] });
  if (auth instanceof NextResponse) return auth;

  const { searchParams } = new URL(request.url);
  const tenantId =
    searchParams.get('tenantId') ||
    searchParams.get('brandId') ||
    searchParams.get('brand_id');
  const effectiveTenantId = tenantId && tenantId !== 'all' ? tenantId : undefined;
  if (effectiveTenantId && !canAccessTenant(auth, effectiveTenantId)) return tenantForbiddenResponse();
  if (!effectiveTenantId && !canActOnAllBrands(auth)) return tenantForbiddenResponse();

  await dbConnect(effectiveTenantId || undefined);

  try {
    const { id } = await params;

    const bookingQuery = bookingTenantFilter(auth, id, effectiveTenantId);

    const booking = await Booking.findOne(bookingQuery)
      .populate({
        path: 'tour',
        model: Tour,
        select: 'title slug image images duration rating discountPrice destination tenantId tenantIds',
        populate: {
          path: 'destination',
          model: 'Destination',
          select: 'name slug',
        },
      })
      .populate({
        path: 'user',
        model: User,
        select: 'firstName lastName email name',
      })
      .lean();

    if (!booking) {
      return NextResponse.json(
        { success: false, message: 'Booking not found' },
        { status: 404 }
      );
    }

    if (!bookingMatchesTenantScope(booking, auth, effectiveTenantId)) {
      return NextResponse.json(
        { success: false, message: 'Booking not found' },
        { status: 404 }
      );
    }

    // Transform the booking data
    const tour = booking.tour as any;
    const user = booking.user as any;
    const transformedBooking = {
      ...booking,
      id: booking._id,
      bookingDate: booking.date,
      bookingTime: booking.time,
      participants: booking.guests,
      tour: tour ? {
        ...tour,
        id: tour._id,
      } : null,
      user: user ? {
        ...user,
        id: user._id,
        name: user.name || `${user.firstName || ''} ${user.lastName || ''}`.trim(),
      } : null,
    };

    return NextResponse.json(transformedBooking);

  } catch (error: any) {
    console.error('Failed to fetch booking:', error);
    return NextResponse.json(
      { 
        success: false, 
        message: 'Failed to fetch booking',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined,
      },
      { status: 500 }
    );
  }
}

// PATCH - Update booking status (with email notifications)
async function PATCHHandler(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminAuth(request, { permissions: ['manageBookings'] });
  if (auth instanceof NextResponse) return auth;

  const { searchParams } = new URL(request.url);
  const tenantId =
    searchParams.get('tenantId') ||
    searchParams.get('brandId') ||
    searchParams.get('brand_id');
  const effectiveTenantId = tenantId && tenantId !== 'all' ? tenantId : undefined;
  if (effectiveTenantId && !canAccessTenant(auth, effectiveTenantId)) return tenantForbiddenResponse();
  if (!effectiveTenantId && !canActOnAllBrands(auth)) return tenantForbiddenResponse();

  await dbConnect(effectiveTenantId || undefined);

  try {
    const { id } = await params;
    const body = await request.json();
    const { status } = body;

    // Validate status
    const normalizedStatus = typeof status === 'string' ? (toBookingStatusDb(status) || status) : '';
    if (!normalizedStatus || !BOOKING_STATUSES_DB.includes(normalizedStatus as any)) {
      return NextResponse.json(
        { success: false, message: 'Invalid status value' },
        { status: 400 }
      );
    }

    // Get the current booking with populated fields before updating
    const bookingQuery = bookingTenantFilter(auth, id, effectiveTenantId);

    const currentBooking = await Booking.findOne(bookingQuery)
      .populate({
        path: 'tour',
        model: Tour,
        select: 'title slug image duration rating discountPrice destination tenantId tenantIds',
        populate: {
          path: 'destination',
          model: 'Destination',
          select: 'name slug',
        },
      })
      .populate({
        path: 'user',
        model: User,
        select: 'firstName lastName email name phone',
      });

    if (!currentBooking) {
      return NextResponse.json(
        { success: false, message: 'Booking not found' },
        { status: 404 }
      );
    }

    if (!bookingMatchesTenantScope(currentBooking, auth, effectiveTenantId)) {
      return NextResponse.json(
        { success: false, message: 'Booking not found' },
        { status: 404 }
      );
    }

    const oldStatus = currentBooking.status;
    const statusChanged = toBookingStatusCode(String(oldStatus)) !== toBookingStatusCode(String(normalizedStatus));

    const staffContext = {
      customerName: `${(currentBooking.user as any)?.firstName || ''} ${(currentBooking.user as any)?.lastName || ''}`.trim() || undefined,
      customerEmail: (currentBooking.user as any)?.email,
      tourTitle: (currentBooking.tour as any)?.title,
    };
    let cancellation: RefundDue | null = null;
    let refundListed = false;
    if (statusChanged && normalizedStatus === 'Cancelled') {
      cancellation = await cancelBookingWithRefundTask(currentBooking, { cancelledBy: 'staff', ...staffContext });
      if (!cancellation) return NextResponse.json({ success: false, message: 'This booking was already cancelled.' }, { status: 409 });
      refundListed = cancellation.paid;
    } else {
      currentBooking.status = normalizedStatus as any;
      await currentBooking.save();
      if (statusChanged && (normalizedStatus === 'Refunded' || normalizedStatus === 'Partial Refunded')) {
        // The label alone sends nothing. Unless the provider shows the money going back, it is listed.
        if (!(await returnedAtProvider(currentBooking.paymentId, providerReader()))) {
          refundListed = await listMissingRefund(currentBooking, normalizedStatus === 'Refunded' ? 'full' : 'part', staffContext);
        }
      } else if (statusChanged) {
        await withdrawRefundTask(currentBooking._id);
      }
    }

    // Reload with lean for response
    const updatedBooking = await Booking.findOne(bookingQuery)
      .populate({
        path: 'tour',
        model: Tour,
        select: 'title slug image duration rating discountPrice destination tenantId tenantIds',
        populate: {
          path: 'destination',
          model: 'Destination',
          select: 'name slug',
        },
      })
      .populate({
        path: 'user',
        model: User,
        select: 'firstName lastName email name phone',
      })
      .lean();

    if (!updatedBooking) {
      return NextResponse.json(
        { success: false, message: 'Failed to update booking' },
        { status: 500 }
      );
    }

    // Send email notifications based on status change
    const updatedUser = updatedBooking.user as any;
    const updatedTour = updatedBooking.tour as any;

    // Load tenant branding for email
    const bookingTenantId = updatedBooking.tenantId || updatedTour?.tenantId;
    const tenantConfig = bookingTenantId
      ? await Tenant.findOne({ tenantId: bookingTenantId }).lean()
      : null;
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || '';
    const tenantBranding = getTenantEmailBranding(tenantConfig as any, baseUrl);

    // "Nothing silent": track email outcomes so the admin UI can show when a
    // notification failed instead of the failure disappearing into the logs.
    const notifications: { customer: 'sent' | 'failed' | 'skipped'; operator: 'sent' | 'failed' | 'skipped' } = {
      customer: 'skipped',
      operator: 'skipped',
    };
    if (statusChanged && updatedUser && updatedTour) {
      const customerName = updatedUser.name ||
        `${updatedUser.firstName || ''} ${updatedUser.lastName || ''}`.trim() ||
        'Valued Customer';
      const customerEmail = updatedUser.email || '';
      const customerPhone = updatedBooking.customerPhone || updatedUser.phone;
      const tourTitle = updatedTour.title || 'Tour';
      const bookingDate = formatBookingDate(updatedBooking.dateString || updatedBooking.date);
      const bookingTime = updatedBooking.time;
      const bookingId = updatedBooking.bookingReference || updatedBooking._id.toString();
      const adminDashboardLink = baseUrl
        ? `${baseUrl.replace(/\/$/, '')}/admin/bookings/${updatedBooking._id.toString()}`
        : undefined;

      try {
        if (normalizedStatus === 'Cancelled') {
          const refundAmount = cancellation?.amount ?? 0;

          // Send cancellation confirmation email
          await EmailService.sendCancellationConfirmation({
            customerName,
            customerEmail,
            tourTitle,
            bookingDate,
            bookingId,
            refundAmount: refundAmount > 0 ? `${paidCurrencySymbol(updatedBooking.currency)}${refundAmount.toFixed(2)}` : undefined,
            cancellationReason: 'Status changed to cancelled by administrator',
            baseUrl: process.env.NEXT_PUBLIC_BASE_URL || '',
            tenantBranding,
          });

          console.log('✅ Cancellation email sent');
        } else {
          // Send status update email for other status changes
          const statusMessages = {
            'Confirmed': '✓ Your booking has been confirmed! Get ready for an amazing experience.',
            'Pending': '⏳ Your booking is currently pending. We\'ll update you soon.',
            'Completed': '🌟 Thanks for joining us! Your booking has been marked as completed.',
            'Refunded': refundListed
              ? '💳 Our team is returning your payment. If you have any questions, reply to this email.'
              : '💳 Your booking has been refunded. If you have any questions, reply to this email.',
            'Partial Refunded': refundListed
              ? '💳 Our team is returning part of your payment. If you have questions, reply to this email.'
              : '💳 A partial refund has been processed for your booking. If you have questions, reply to this email.',
          };

          await EmailService.sendBookingStatusUpdate({
            customerName,
            customerEmail,
            tourTitle,
            bookingDate,
            bookingTime,
            bookingId,
            newStatus: normalizedStatus,
            statusMessage: statusMessages[normalizedStatus as keyof typeof statusMessages] || 'Your booking status has been updated.',
            additionalInfo: normalizedStatus === 'Confirmed'
              ? 'Please make sure to arrive at the meeting point 15 minutes before the scheduled time.'
              : undefined,
            baseUrl: process.env.NEXT_PUBLIC_BASE_URL || '',
            tenantBranding,
          });

          console.log(`✅ Status update email sent - Status: ${normalizedStatus}`);
        }
        notifications.customer = 'sent';
      } catch (emailError) {
        notifications.customer = 'failed';
        console.error('❌ Failed to send customer email notification:', emailError);
        // Don't fail the request if email fails, just log it
        // This allows the status update to succeed even if email fails
      }

      try {
        await EmailService.sendAdminBookingStatusUpdate({
          bookingId,
          tourTitle,
          customerName,
          customerEmail,
          customerPhone,
          bookingDate,
          bookingTime,
          oldStatus,
          newStatus: normalizedStatus,
          changedBy: auth.email || 'Admin',
          changedAt: new Date().toISOString(),
          totalPrice: `${paidCurrencySymbol(updatedBooking.currency)}${Number(updatedBooking.totalPrice || 0).toFixed(2)}`,
          paymentMethod: updatedBooking.paymentMethod,
          refundToSend: cancellation?.paid ? `${paidCurrencySymbol(updatedBooking.currency)}${cancellation.amount.toFixed(2)}` : undefined,
          paymentReference: updatedBooking.paymentId,
          adminDashboardLink,
          baseUrl,
          adminCcEmail: tenantBranding?.contactEmail,
          tenantBranding,
        });
        console.log(`✅ Admin/operator status notification sent for ${bookingId}: ${oldStatus} → ${normalizedStatus}`);
        notifications.operator = 'sent';
      } catch (emailError) {
        notifications.operator = 'failed';
        console.error('❌ Failed to send admin/operator status notification:', emailError);
      }
    }

    // Transform the booking data
    const finalTour = updatedBooking.tour as any;
    const finalUser = updatedBooking.user as any;
    const transformedBooking = {
      ...updatedBooking,
      id: updatedBooking._id,
      bookingDate: updatedBooking.date,
      bookingTime: updatedBooking.time,
      participants: updatedBooking.guests,
      tour: finalTour ? {
        ...finalTour,
        id: finalTour._id,
      } : null,
      user: finalUser ? {
        ...finalUser,
        id: finalUser._id,
        name: finalUser.name || `${finalUser.firstName || ''} ${finalUser.lastName || ''}`.trim(),
      } : null,
      notifications,
      refundListed,
    };

    return NextResponse.json(transformedBooking);

  } catch (error: any) {
    console.error('Failed to update booking:', error);
    return NextResponse.json(
      { 
        success: false, 
        message: 'Failed to update booking',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined,
      },
      { status: 500 }
    );
  }
}

// DELETE - Delete a booking
async function DELETEHandler(
  request: NextRequest,
) {
  const auth = await requireAdminAuth(request, { permissions: ['manageBookings'] });
  if (auth instanceof NextResponse) return auth;

  // Aligned with the main EEO platform: bookings are never hard-deleted so
  // the financial audit trail survives. Use the cancellation workflow.
  return NextResponse.json(
    {
      success: false,
      code: 'BOOKING_DELETION_DISABLED',
      message: 'Bookings cannot be permanently deleted. Use the cancellation workflow to preserve the financial audit trail.',
    },
    { status: 409 },
  );
}

export const PATCH = withAdminAudit(PATCHHandler);
export const DELETE = withAdminAudit(DELETEHandler);
