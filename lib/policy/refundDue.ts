import { REFUND_STEPS } from '@/lib/policy/bookingTerms';

export type RefundableBooking = {
  date: Date | string;
  totalPrice?: number;
  amountPaid?: number;
  paymentStatus?: string;
  paymentId?: string;
  source?: string;
};

export type RefundDue = { paid: boolean; paidAmount: number; percentage: number; amount: number };

const cents = (value: number) => Math.round(value * 100) / 100;

/**
 * What a guest actually paid. "paid" alone proves nothing: it is the field's default, so old pay-later
 * bookings carry it too. A provider payment, a recorded amount, or a booking staff entered as paid does.
 */
export function amountPaidFor(booking: RefundableBooking): number {
  if (booking.paymentStatus === 'pending' || booking.paymentStatus === 'pay_on_arrival') return 0;
  const total = Math.max(0, Number(booking.totalPrice) || 0);
  const recorded = Number(booking.amountPaid);
  if (Number.isFinite(recorded) && recorded > 0) return cents(Math.min(recorded, total));
  if (/^pi_/.test(booking.paymentId ?? '')) return cents(total);
  return booking.source === 'manual' && booking.paymentStatus === 'paid' ? cents(total) : 0;
}

/** The cancellation rule, applied to what was paid. */
export function refundDue(booking: RefundableBooking, now: Date = new Date()): RefundDue {
  const daysUntilTour = Math.ceil((new Date(booking.date).getTime() - now.getTime()) / 86_400_000);
  const percentage = daysUntilTour >= REFUND_STEPS.fullFromDays
    ? 100
    : daysUntilTour >= REFUND_STEPS.halfFromDays ? REFUND_STEPS.halfPercent : 0;
  const paidAmount = amountPaidFor(booking);
  return { paid: paidAmount > 0, paidAmount, percentage, amount: cents((paidAmount * percentage) / 100) };
}
