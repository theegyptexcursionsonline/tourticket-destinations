import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import mongoose from 'mongoose';
import dbConnect from '@/lib/dbConnect';
import Booking from '@/lib/models/Booking';
import PaidOrderCase, { type PaidOrderCaseStatus } from '@/lib/models/PaidOrderCase';
import { canAccessTenant, requireAdminAuth, tenantForbiddenResponse } from '@/lib/auth/adminAuth';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 20;

type OpenCase = { _id: unknown; tenantId: string; paymentId: string; amountMinor: number };

/**
 * What became of a paid order since it was saved: booked after all, paid back, or still waiting.
 * Null means the provider could not be asked, which is never shown as "not returned".
 */
async function currentStatus(entry: OpenCase, stripe: Stripe | null): Promise<PaidOrderCaseStatus | null> {
  const booked = await Booking.exists({
    tenantId: entry.tenantId, paymentId: entry.paymentId, status: { $in: ['Confirmed', 'Pending', 'Completed'] },
  });
  if (booked) return 'booked';
  if (!stripe) return null;
  try {
    const payment = await stripe.paymentIntents.retrieve(entry.paymentId, { expand: ['latest_charge'] });
    const charge = payment.latest_charge;
    if (!charge || typeof charge === 'string') return null;
    return charge.amount_refunded >= entry.amountMinor ? 'returned' : 'open';
  } catch (error) {
    console.error('[Paid orders] Payment could not be read:', error);
    return null;
  }
}

/** Paid orders that have no booking, newest first. Reading only: nothing here can move money. */
export async function GET(request: NextRequest) {
  const auth = await requireAdminAuth(request, { permissions: ['manageBookings'] });
  if (auth instanceof NextResponse) return auth;

  const { searchParams } = new URL(request.url);
  const tenantId = searchParams.get('tenantId');
  const oneBrand = tenantId && tenantId !== 'all' ? tenantId : null;
  if (oneBrand && !canAccessTenant(auth, oneBrand)) return tenantForbiddenResponse();
  if (auth.tenantIds.length === 0) return tenantForbiddenResponse();
  const before = searchParams.get('before');
  if (before && !mongoose.isValidObjectId(before)) {
    return NextResponse.json({ success: false, error: 'Invalid page.' }, { status: 400 });
  }

  try {
    await dbConnect();
    const rows = await PaidOrderCase.find({
      status: 'open',
      tenantId: oneBrand || { $in: auth.tenantIds },
      ...(before ? { _id: { $lt: new mongoose.Types.ObjectId(before) } } : {}),
    }).sort({ _id: -1 }).limit(PAGE_SIZE + 1).lean();
    const page = rows.slice(0, PAGE_SIZE);
    const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY, { timeout: 8000, maxNetworkRetries: 1 }) : null;

    const cases = await Promise.all(page.map(async (row) => {
      const status = await currentStatus(row, stripe);
      if (status && status !== 'open') {
        await PaidOrderCase.updateOne({ _id: row._id, status: 'open' }, { $set: { status, resolvedAt: new Date() } });
      }
      return {
        id: String(row._id),
        tenantId: row.tenantId,
        paymentId: row.paymentId,
        amount: row.amountMinor / 100,
        currency: row.currency,
        status: status ?? 'unknown',
        customerName: row.customerName,
        customerEmail: row.customerEmail,
        customerPhone: row.customerPhone,
        items: row.items,
        createdAt: row.createdAt,
      };
    }));
    return NextResponse.json({
      success: true,
      cases,
      next: rows.length > PAGE_SIZE ? String(page[page.length - 1]._id) : null,
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[Paid orders] List failed:', error);
    return NextResponse.json({ success: false, error: 'Paid orders could not be loaded.' }, { status: 500 });
  }
}
