import PaidOrderCase, { type IPaidOrderCase } from '@/lib/models/PaidOrderCase';

type NewCase = Pick<IPaidOrderCase, 'tenantId' | 'paymentId' | 'amountMinor' | 'currency' | 'reason'>
  & Partial<Pick<IPaidOrderCase, 'customerName' | 'customerEmail' | 'customerPhone' | 'items'>>;

const cut = (value: string | undefined, length: number) => value?.trim().slice(0, length) || undefined;

/** Saves the case once per payment. A repeat only counts itself and never reopens a settled case. */
export async function savePaidOrderCase(input: NewCase): Promise<void> {
  const { tenantId, paymentId } = input;
  const write = () => PaidOrderCase.updateOne(
    { tenantId, paymentId },
    {
      $setOnInsert: {
        amountMinor: input.amountMinor,
        currency: input.currency.toUpperCase(),
        reason: input.reason.slice(0, 200),
        status: 'open',
        customerName: cut(input.customerName, 201),
        customerEmail: cut(input.customerEmail, 254),
        customerPhone: cut(input.customerPhone, 50),
        items: (input.items ?? []).slice(0, 20),
      },
      $inc: { timesSeen: 1 },
    },
    { upsert: true },
  );
  try {
    await write();
  } catch (error) {
    // Two requests for one payment opened the case together; the second one now finds it.
    if ((error as { code?: number }).code !== 11000) throw error;
    await write();
  }
}

/** A payment with a case is never booked later by this site: its money may already be on its way back. */
export async function findPaidOrderCase(tenantId: string, paymentId: string) {
  return PaidOrderCase.findOne({ tenantId, paymentId }).select('amountMinor currency status').lean();
}
