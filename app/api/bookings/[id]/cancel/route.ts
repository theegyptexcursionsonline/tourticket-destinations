// app/api/bookings/[id]/cancel/route.ts
// User-facing booking cancellation endpoint with ownership verification
import { bookingGuestName, bookingsOfAccount } from '@/lib/bookings/accountBookings';
import { paidCurrencySymbol } from '@/lib/checkout/catalogueCurrency';
import { NextRequest, NextResponse } from 'next/server';
import dbConnect from '@/lib/dbConnect';
import Booking from '@/lib/models/Booking';
import Tour from '@/lib/models/Tour';
import User from '@/lib/models/user';
import { authenticateCustomerSession } from '@/lib/auth/customerSession';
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

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await dbConnect();

    // Only a customer session for an active customer account may cancel
    const authentication = await authenticateCustomerSession(request);
    if (!authentication.success) {
      return NextResponse.json({ error: authentication.error }, { status: authentication.statusCode });
    }
    const authenticatedUserId = String(authentication.user._id);

    const { id: bookingId } = await params;

    // Find the booking
    const booking = await Booking.findById(bookingId).populate([
      { path: 'tour', model: Tour },
      { path: 'user', model: User }
    ]);

    if (!booking) {
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
    }

    const bookingUser = booking.user as any;
    const tour = booking.tour as any;

    // Verify ownership - user can only cancel their own bookings
    if (!bookingUser || bookingUser._id.toString() !== authenticatedUserId) {
      return NextResponse.json({ error: 'You can only cancel your own bookings' }, { status: 403 });
    }
    if (!(await Booking.exists({ _id: booking._id, ...bookingsOfAccount(authentication.user) }))) {
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
    }

    // Check if already cancelled
    if (booking.status === 'Cancelled') {
      return NextResponse.json({ error: 'Booking is already cancelled' }, { status: 400 });
    }

    // Get cancellation reason from request body
    let reason = '';
    try {
      const body = await request.json();
      reason = body.reason || '';
    } catch {
      // Body may be empty - that's fine
    }

    const customerName = bookingGuestName(booking, bookingUser) || 'Valued Customer';
    const due = await cancelBookingWithRefundTask(booking, {
      cancelledBy: 'guest', customerName, customerEmail: bookingUser.email, tourTitle: tour?.title,
    });
    if (!due) return NextResponse.json({ error: 'Booking is already cancelled' }, { status: 400 });
    const { amount: refundAmount, percentage: refundPercentage } = due;
    const previousStatus = booking.status;

    // Load tenant branding for email
    const bookingTenantId = booking.tenantId || tour?.tenantId;
    const tenantConfig = bookingTenantId
      ? await Tenant.findOne({ tenantId: bookingTenantId }).lean()
      : null;
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || '';
    const tenantBranding = getTenantEmailBranding(tenantConfig as any, baseUrl);

    // Send Cancellation Confirmation Email
    if (bookingUser && tour) {
      try {
        await EmailService.sendCancellationConfirmation({
          customerName,
          customerEmail: bookingUser.email,
          tourTitle: tour.title,
          bookingDate: formatBookingDate(booking.date),
          bookingId: (booking._id as any).toString(),
          refundAmount: refundAmount > 0 ? `${paidCurrencySymbol(booking.currency)}${refundAmount.toFixed(2)}` : undefined,
          cancellationReason: reason || 'Cancelled by customer',
          baseUrl,
          tenantBranding,
        });
      } catch (emailError) {
        console.error('Failed to send cancellation email:', emailError);
        // Don't fail the cancellation if email fails
      }
      // The team hears about it too: nobody else will send the money.
      try {
        await EmailService.sendAdminBookingStatusUpdate({
          bookingId: booking.bookingReference || String(booking._id),
          tourTitle: tour.title,
          customerName,
          customerEmail: bookingUser.email,
          bookingDate: formatBookingDate(booking.date),
          bookingTime: booking.time,
          oldStatus: String(previousStatus),
          newStatus: 'Cancelled',
          changedBy: 'The guest',
          changedAt: new Date().toISOString(),
          totalPrice: `${paidCurrencySymbol(booking.currency)}${Number(booking.totalPrice || 0).toFixed(2)}`,
          paymentMethod: booking.paymentMethod,
          refundToSend: refundAmount > 0 ? `${paidCurrencySymbol(booking.currency)}${refundAmount.toFixed(2)}` : undefined,
          paymentReference: booking.paymentId,
          adminDashboardLink: baseUrl ? `${baseUrl.replace(/\/$/, '')}/admin/bookings` : undefined,
          baseUrl,
          adminCcEmail: tenantBranding?.contactEmail,
          tenantBranding,
        });
      } catch (emailError) {
        console.error('Failed to tell the team about a cancellation:', emailError);
      }
    }

    return NextResponse.json({
      success: true,
      message: 'Booking cancelled successfully',
      refundAmount,
      refundPercentage,
      paid: due.paid,
    });

  } catch (error: any) {
    console.error('User cancellation error:', error);
    return NextResponse.json(
      { error: 'Failed to cancel booking' },
      { status: 500 }
    );
  }
}
