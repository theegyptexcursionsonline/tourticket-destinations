import Stripe from 'stripe';

/**
 * How much of a payment the provider has returned, in minor units. Null means it could not be read (no
 * provider payment, or the provider did not answer) and is never shown as "nothing returned".
 */
export async function returnedAtProvider(paymentId: string | undefined, stripe: Stripe | null): Promise<number | null> {
  if (!stripe || !/^pi_/.test(paymentId ?? '')) return null;
  try {
    const payment = await stripe.paymentIntents.retrieve(paymentId!, { expand: ['latest_charge'] });
    const charge = payment.latest_charge;
    return charge && typeof charge !== 'string' ? charge.amount_refunded : null;
  } catch (error) {
    console.error('[Refunds] Payment could not be read:', error);
    return null;
  }
}

export function providerReader(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  return key ? new Stripe(key, { timeout: 8000, maxNetworkRetries: 1 }) : null;
}
