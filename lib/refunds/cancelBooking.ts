import type { ClientSession } from 'mongoose';
import Booking from '@/lib/models/Booking';
import RefundTask from '@/lib/models/RefundTask';
import { runOrderTransaction } from '@/lib/checkout/orderTransaction';
import { REFUND_STEPS } from '@/lib/policy/bookingTerms';
import { refundDue, type RefundableBooking, type RefundDue } from '@/lib/policy/refundDue';

type CancellableBooking = RefundableBooking & {
  _id: unknown;
  tenantId?: string;
  status?: string;
  bookingReference?: string;
  currency?: string;
  dateString?: string;
};

type Context = {
  cancelledBy: 'guest' | 'staff';
  customerName?: string;
  customerEmail?: string;
  tourTitle?: string;
  now?: Date;
};

async function writeTask(booking: CancellableBooking, due: RefundDue, context: Context & { now: Date }, session?: ClientSession) {
  const bookingId = booking._id as string;
  // A refund already sent for this booking is never asked for a second time.
  const sent = await RefundTask.exists({ bookingId, status: 'done' }).session(session ?? null);
  if (sent) return;
  await RefundTask.updateOne(
    { bookingId },
    {
      $set: {
        tenantId: booking.tenantId || 'default',
        bookingReference: booking.bookingReference,
        paymentId: booking.paymentId,
        currency: String(booking.currency || 'USD').toUpperCase(),
        paidMinor: Math.round(due.paidAmount * 100),
        dueMinor: Math.round(due.amount * 100),
        percentage: due.percentage,
        cancelledBy: context.cancelledBy,
        cancelledAt: context.now,
        customerName: context.customerName?.slice(0, 201),
        customerEmail: context.customerEmail?.slice(0, 254),
        tourTitle: context.tourTitle?.slice(0, 300),
        tourDate: booking.dateString || new Date(booking.date).toISOString().slice(0, 10),
        status: 'open',
      },
    },
    { session, upsert: true },
  );
}

/**
 * Staff set a paid booking to refunded and the provider does not show the money: the refund is listed, so
 * a changed label is never mistaken for a payment that was sent.
 */
export async function listMissingRefund(booking: CancellableBooking, share: 'full' | 'part', context: Omit<Context, 'cancelledBy'>): Promise<boolean> {
  const now = context.now ?? new Date();
  const paid = refundDue(booking, now);
  if (!paid.paid) return false;
  const percentage = share === 'full' ? 100 : REFUND_STEPS.halfPercent;
  await writeTask(booking, { ...paid, percentage, amount: Math.round(paid.paidAmount * percentage) / 100 }, { ...context, cancelledBy: 'staff', now });
  return true;
}

/**
 * Cancels a booking and, when money was taken, puts the refund on the staff list: both or neither.
 * Returns null when the booking was cancelled by someone else in the meantime.
 *
 * A cancellation by staff is listed even when the rule gives nothing back, because the terms promise the
 * full amount when we cancel the trip: only a person knows which it was.
 */
export async function cancelBookingWithRefundTask(booking: CancellableBooking, context: Context): Promise<RefundDue | null> {
  const now = context.now ?? new Date();
  const due = refundDue(booking, now);

  return runOrderTransaction(async (session) => {
    const changed = await Booking.updateOne(
      { _id: booking._id as string, status: { $nin: ['Cancelled', 'cancelled'] } },
      { $set: { status: 'Cancelled' } },
      { session },
    );
    if (changed.matchedCount !== 1) return null;

    if (due.paid && (due.amount > 0 || context.cancelledBy === 'staff')) await writeTask(booking, due, { ...context, now }, session);
    return due;
  });
}

/** The booking is active again: an unsent refund is no longer owed. A sent one stays on record. */
export async function withdrawRefundTask(bookingId: unknown): Promise<void> {
  await RefundTask.updateOne({ bookingId: bookingId as string, status: 'open' }, { $set: { status: 'withdrawn' } });
}
