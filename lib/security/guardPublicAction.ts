import { NextResponse } from 'next/server';
import { enforcePublicActionLimits } from '@/lib/security/distributedAbuseLimit';

/**
 * A ceiling on what one visitor may ask of an address that answers "right" or
 * "wrong": sign-in, promo codes, booking references. Without it they can be
 * guessed at machine speed. Shares the payment guard's rule (guardPaymentEndpoint):
 * a fault inside the limiter is logged and lets the guest through.
 */
export async function guardPublicAction(
  request: Request,
  action: string,
  limits: { perVisitor: number; minutes: number; subject?: string; perSubject?: number },
) {
  let verdict;
  try {
    verdict = await enforcePublicActionLimits({
      request,
      action,
      networkLimit: limits.perVisitor,
      windowMs: limits.minutes * 60 * 1000,
      ...(limits.subject ? { subject: limits.subject, subjectLimit: limits.perSubject ?? limits.perVisitor } : {}),
    });
  } catch (error) {
    console.error(`[abuse-limit] ${action} check failed; allowing the request:`, error instanceof Error ? error.message : 'unknown error');
    return null;
  }
  if (verdict.allowed) return null;
  return NextResponse.json(
    { success: false, code: 'RATE_LIMITED', error: 'Too many attempts. Please wait a moment and try again.' },
    { status: 429, headers: { 'Retry-After': String(verdict.retryAfterSeconds), 'Cache-Control': 'no-store' } },
  );
}
