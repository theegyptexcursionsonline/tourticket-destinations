import fs from 'node:fs';
import path from 'node:path';

const source = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

describe('per-tenant checkout presentation contract', () => {
  it('persists and publicly exposes one validated tenant setting', () => {
    const model = source('lib/models/Tenant.ts');
    const publicTenant = source('lib/tenant.ts');
    const adminRoute = source('app/api/admin/tenants/[tenantId]/route.ts');

    expect(model).toContain("enum: ['inline', 'modal', 'hosted']");
    expect(publicTenant).toContain('paymentExperience: paymentExperienceOrDefault');
    expect(adminRoute).toContain('validatePaymentExperienceUpdate');
    expect(adminRoute).toContain('canAccessTenant(auth, tenantId)');
    expect(adminRoute).toContain("field: 'payments.paymentExperience'");
  });

  it('renders all three admin choices and all three customer experiences', () => {
    const admin = source('app/admin/tenants/[tenantId]/page.tsx');
    const form = source('components/StripePaymentForm.tsx');

    for (const label of ['Inline payment', 'Secure modal', 'Stripe-hosted']) expect(admin).toContain(label);
    expect(form).toContain('data-testid="inline-payment-experience"');
    expect(form).toContain('data-testid="modal-payment-experience"');
    expect(form).toContain('data-testid="hosted-payment-experience"');
    // An already-paid cart sends the guest to their confirmation, and the page it
    // builds comes from the checked helper rather than the raw response.
    expect(form).toContain('alreadyPaidReturnPath');
    expect(form).not.toContain('<span>Apple Pay</span>');
  });

  it('keeps endpoint selection server-owned and hosted recovery tenant-scoped', () => {
    const preparation = source('lib/checkout/prepareStripeCheckout.ts');
    const sessionStatus = source('app/api/checkout/session-status/route.ts');
    const webhook = source('app/api/webhooks/stripe/route.ts');
    const checkout = source('app/api/checkout/route.ts');
    const model = source('lib/models/Booking.ts');

    expect(preparation).toContain("'PAYMENT_EXPERIENCE_MISMATCH'");
    expect(preparation).toContain("endpoint === 'hosted'");
    // Tenant-scoped, and matching the earlier pages of the same attempt too, so a
    // guest who paid on a page we replaced still reaches their confirmation.
    expect(sessionStatus).toContain('$or: [{ checkoutSessionId: sessionId }, { supersededSessionIds: sessionId }]');
    expect(sessionStatus).toContain('tenantId,');
    expect(webhook).toContain('checkoutItemKey: `${bookingTenantId}:${paymentId}:${cartIndex}`');
    expect(webhook).toContain('paymentItemIndex: cartIndex');
    expect(checkout).toContain('paymentItemIndex: i');
    expect(model).toContain('paymentItemIndex: {');
    expect(model).toContain('checkoutItemKey: {');
    expect(model).toContain('immutable: true');
    expect(webhook).toContain('await runOrderTransaction(async (bookingSession) => {');
    expect(source('lib/checkout/orderTransaction.ts')).toContain('await session.commitTransaction()');
    expect(webhook).toContain("await refundHostedPayment('hosted_booking_creation_failed')");
  });
});
