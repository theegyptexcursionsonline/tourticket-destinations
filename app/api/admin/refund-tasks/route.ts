import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import dbConnect from '@/lib/dbConnect';
import PaidOrderCase from '@/lib/models/PaidOrderCase';
import RefundTask from '@/lib/models/RefundTask';
import { canAccessTenant, requireAdminAuth, tenantForbiddenResponse } from '@/lib/auth/adminAuth';
import { providerReader, returnedAtProvider } from '@/lib/refunds/providerRefund';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 20;

/** Refunds that a person has to send, oldest first. `?count=1` answers only how much is waiting. */
export async function GET(request: NextRequest) {
  const auth = await requireAdminAuth(request, { permissions: ['manageBookings'] });
  if (auth instanceof NextResponse) return auth;

  const { searchParams } = new URL(request.url);
  const tenantId = searchParams.get('tenantId');
  const oneBrand = tenantId && tenantId !== 'all' ? tenantId : null;
  if (oneBrand && !canAccessTenant(auth, oneBrand)) return tenantForbiddenResponse();
  if (auth.tenantIds.length === 0) return tenantForbiddenResponse();
  const after = searchParams.get('after');
  if (after && !mongoose.isValidObjectId(after)) {
    return NextResponse.json({ success: false, error: 'Invalid page.' }, { status: 400 });
  }
  const scope = { status: 'open' as const, tenantId: oneBrand || { $in: auth.tenantIds } };

  try {
    await dbConnect();
    if (searchParams.get('count') === '1') {
      const [refunds, paidWithoutBooking] = await Promise.all([RefundTask.countDocuments(scope), PaidOrderCase.countDocuments(scope)]);
      return NextResponse.json({ success: true, waiting: refunds + paidWithoutBooking }, { headers: { 'Cache-Control': 'no-store' } });
    }

    const [rows, total] = await Promise.all([
      RefundTask.find({ ...scope, ...(after ? { _id: { $gt: new mongoose.Types.ObjectId(after) } } : {}) }).sort({ _id: 1 }).limit(PAGE_SIZE + 1).lean(),
      RefundTask.countDocuments(scope),
    ]);
    const page = rows.slice(0, PAGE_SIZE);
    const stripe = providerReader();
    const tasks = await Promise.all(page.map(async (row) => {
      const returned = await returnedAtProvider(row.paymentId, stripe);
      return {
        id: String(row._id),
        tenantId: row.tenantId,
        bookingId: String(row.bookingId),
        bookingReference: row.bookingReference,
        paymentId: row.paymentId,
        currency: row.currency,
        paid: row.paidMinor / 100,
        due: row.dueMinor / 100,
        percentage: row.percentage,
        cancelledBy: row.cancelledBy,
        cancelledAt: row.cancelledAt,
        customerName: row.customerName,
        customerEmail: row.customerEmail,
        tourTitle: row.tourTitle,
        tourDate: row.tourDate,
        returnedAtProvider: returned === null ? null : returned / 100,
      };
    }));
    return NextResponse.json({
      success: true, tasks, total, next: rows.length > PAGE_SIZE ? String(page[page.length - 1]._id) : null,
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[Refunds] List failed:', error);
    return NextResponse.json({ success: false, error: 'Refunds could not be loaded.' }, { status: 500 });
  }
}
