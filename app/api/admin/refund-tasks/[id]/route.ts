import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { withAdminAudit } from '@/lib/admin/adminAudit';
import dbConnect from '@/lib/dbConnect';
import RefundTask from '@/lib/models/RefundTask';
import { canAccessTenant, requireAdminAuth, tenantForbiddenResponse } from '@/lib/auth/adminAuth';
import { providerReader, returnedAtProvider } from '@/lib/refunds/providerRefund';

/**
 * Marks a refund as sent. The provider is asked first: when it does not show the money going back, the
 * request is refused until the person writes down how it was returned. This never sends money.
 */
async function PATCHHandler(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminAuth(request, { permissions: ['manageBookings'] });
  if (auth instanceof NextResponse) return auth;

  const { id } = await params;
  if (!mongoose.isValidObjectId(id)) return NextResponse.json({ success: false, error: 'Refund not found.' }, { status: 404 });
  const body = await request.json().catch(() => null) as { note?: unknown } | null;
  const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 500) : '';

  try {
    await dbConnect();
    const task = await RefundTask.findById(id).lean();
    if (!task) return NextResponse.json({ success: false, error: 'Refund not found.' }, { status: 404 });
    if (!canAccessTenant(auth, task.tenantId)) return tenantForbiddenResponse();
    if (task.status !== 'open') return NextResponse.json({ success: false, code: 'NOT_OPEN', error: 'This refund is no longer waiting.' }, { status: 409 });

    const returned = await returnedAtProvider(task.paymentId, providerReader());
    // Several bookings can share one payment: money already counted for another one does not count again.
    const settled = task.paymentId
      ? (await RefundTask.find({ paymentId: task.paymentId, status: 'done', note: { $in: [null, ''] } }).select('dueMinor').lean()).reduce((sum, other) => sum + other.dueMinor, 0)
      : 0;
    const seen = returned !== null && task.dueMinor > 0 && returned - settled >= task.dueMinor;
    if (!seen && note.length < 5) {
      return NextResponse.json({
        success: false,
        code: 'NOT_SEEN_AT_PROVIDER',
        error: 'The payment provider does not show this refund. Send it first, or write down how the money was returned or why nothing is owed.',
        returnedAtProvider: returned === null ? null : returned / 100,
      }, { status: 409 });
    }

    const done = await RefundTask.updateOne(
      { _id: task._id, status: 'open' },
      { $set: { status: 'done', doneAt: new Date(), doneBy: String(auth.email || auth.userId).slice(0, 254), ...(note ? { note } : {}) } },
    );
    if (done.modifiedCount !== 1) return NextResponse.json({ success: false, code: 'NOT_OPEN', error: 'This refund is no longer waiting.' }, { status: 409 });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[Refunds] Could not be marked:', error);
    return NextResponse.json({ success: false, error: 'The refund could not be marked. Please try again.' }, { status: 500 });
  }
}

export const PATCH = withAdminAudit(PATCHHandler);
