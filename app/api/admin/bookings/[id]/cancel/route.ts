import { bookingGuestName, bookingGuestPhone } from '@/lib/bookings/accountBookings';
import { paidCurrencySymbol } from '@/lib/checkout/catalogueCurrency';
import { withAdminAudit } from '@/lib/admin/adminAudit';
// app/api/admin/bookings/[id]/cancel/route.ts
import { NextRequest, NextResponse } from 'next/server';
import dbConnect from '@/lib/dbConnect';
import Booking from '@/lib/models/Booking';
import Tour from '@/lib/models/Tour';
import User from '@/lib/models/user';
import { canAccessTenant, requireAdminAuth, tenantForbiddenResponse } from '@/lib/auth/adminAuth';
import { EmailService } from '@/lib/email/emailService';
import Tenant from '@/lib/models/Tenant';
import { getTenantEmailBranding } from '@/lib/tenant';
import { cancelBookingWithRefundTask } from '@/lib/refunds/cancelBooking';

// Helper to format dates consistently and avoid timezone issues
function formatBookingDate(dateValue: Date | string | undefined): string {
  if (!dateValue) return '';
  const dateStr = dateValue instanceof Date ? dateValue.toISOString() : String(dateValue);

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

  const date = new Date(dateValue);
  if (isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

async function POSTHandler(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // Require admin auth with manageBookings permission
  const auth = await requireAdminAuth(request, { permissions: ['manageBookings'] });
  if (auth instanceof NextResponse) return auth;

  try {
    await dbConnect();

    const { id: bookingId } = await params;

    // Find the booking
    const booking = await Booking.findById(bookingId).populate([
      { path: 'tour', model: Tour },
      { path: 'user', model: User }
    ]);

    if (!booking) {
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
    }
    if (!canAccessTenant(auth, String(booking.tenantId || 'default'))) return tenantForbiddenResponse();

    // Check if already cancelled
    if (booking.status === 'Cancelled') {
      return NextResponse.json({ error: 'Booking already cancelled' }, { status: 400 });
    }

    // Get cancellation reason from request body
    const { reason } = await request.json();

    const user = booking.user as any;
    const tour = booking.tour as any;

    const previousStatus = booking.status;
    const due = await cancelBookingWithRefundTask(booking, {
      cancelledBy: 'staff',
      customerName: bookingGuestName(booking, user) || undefined,
      customerEmail: user?.email,
      tourTitle: tour?.title,
    });
    if (!due) return NextResponse.json({ error: 'Booking already cancelled' }, { status: 400 });
    const { amount: refundAmount, percentage: refundPercentage } = due;

    // Load tenant branding for email
    const bookingTenantId = booking.tenantId || tour?.tenantId;
    const tenantConfig = bookingTenantId
      ? await Tenant.findOne({ tenantId: bookingTenantId }).lean()
      : null;
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || '';
    const tenantBranding = getTenantEmailBranding(tenantConfig as any, baseUrl);

    // Send Cancellation Confirmation Email
    // "Nothing silent": report whether the customer notification went out.
    let notificationSent: boolean | undefined;
    if (user && tour) {
      try {
        await EmailService.sendCancellationConfirmation({
          customerName: bookingGuestName(booking, user) || 'Valued Customer',
          customerEmail: user.email,
          tourTitle: tour.title,
          bookingDate: formatBookingDate(booking.date),
          bookingId: (booking._id as any).toString(),
          refundAmount: refundAmount > 0 ? `${paidCurrencySymbol(booking.currency)}${refundAmount.toFixed(2)}` : undefined,
          cancellationReason: reason || 'Cancelled by administrator',
          baseUrl,
          tenantBranding,
        });
        notificationSent = true;
      } catch (emailError) {
        notificationSent = false;
        console.error('Failed to send cancellation email:', emailError);
        // Don't fail the cancellation if email fails
      }
    }

    // "Nothing silent": the operator/admin team must also hear about every
    // cancellation, not only the customer.
    let operatorNotificationSent: boolean | undefined;
    try {
      await EmailService.sendAdminBookingStatusUpdate({
        bookingId: (booking._id as any).toString(),
        tourTitle: tour?.title || 'Tour',
        customerName: bookingGuestName(booking, user) || 'Customer',
        customerEmail: user?.email || '',
        customerPhone: bookingGuestPhone(booking, user),
        bookingDate: formatBookingDate(booking.date),
        bookingTime: booking.time,
        oldStatus: previousStatus,
        newStatus: 'Cancelled',
        changedBy: auth.email || 'Admin',
        changedAt: new Date().toISOString(),
        totalPrice: `${paidCurrencySymbol(booking.currency)}${Number(booking.totalPrice || 0).toFixed(2)}`,
        paymentMethod: booking.paymentMethod,
        refundToSend: due.paid ? `${paidCurrencySymbol(booking.currency)}${refundAmount.toFixed(2)}` : undefined,
        paymentReference: booking.paymentId,
        baseUrl,
        adminCcEmail: tenantBranding?.contactEmail,
        tenantBranding,
      });
      operatorNotificationSent = true;
    } catch (emailError) {
      operatorNotificationSent = false;
      console.error('Failed to send operator cancellation notification:', emailError);
    }

    return NextResponse.json({
      success: true,
      message: 'Booking cancelled successfully by admin',
      notificationSent,
      operatorNotificationSent,
      refundAmount,
      refundPercentage,
      cancelledBy: auth.email || auth.userId,
    });

  } catch (error: any) {
    console.error('Admin cancellation error:', error);
    return NextResponse.json(
      { error: 'Failed to cancel booking' },
      { status: 500 }
    );
  }
}

export const POST = withAdminAudit(POSTHandler);
