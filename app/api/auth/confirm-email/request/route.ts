import { NextRequest, NextResponse } from 'next/server';
import { authenticateCustomerSession } from '@/lib/auth/customerSession';
import { customerAccountsPausedResponse } from '@/lib/auth/customerAccountsPaused';
import { newConfirmation, WITHOUT_CONFIRMATION } from '@/lib/auth/emailConfirmation';
import { sendConfirmAddressMail } from '@/lib/email/confirmAddressMail';
import User from '@/lib/models/user';
import { enforcePublicActionLimits } from '@/lib/security/distributedAbuseLimit';
import { getTenantConfig, getTenantEmailBranding, getTenantFromRequest } from '@/lib/tenant';
import { defaultLocale, locales, type Locale } from '@/i18n/config';

const answer = (body: Record<string, unknown>, status = 200, headers: Record<string, string> = {}) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

/**
 * Mails the signed-in guest a link that confirms their address. The address is
 * the account's own: none is accepted from the request, so nobody can use this
 * to mail somebody else or to learn which addresses have an account.
 */
export async function POST(request: NextRequest) {
  const paused = customerAccountsPausedResponse();
  if (paused) return paused;

  const authentication = await authenticateCustomerSession(request);
  if (!authentication.success) return answer({ success: false, code: 'SIGN_IN' }, 401);
  const { user } = authentication;
  if (user.emailVerified === true) return answer({ success: true, confirmed: true });

  // It sends mail, so a limiter that cannot count refuses instead of letting it through.
  try {
    const verdict = await enforcePublicActionLimits({
      request, action: 'confirm-email-send', subject: String(user._id), networkLimit: 10, subjectLimit: 3, windowMs: 60 * 60_000,
    });
    if (!verdict.allowed) {
      return answer({ success: false, code: 'RATE_LIMITED' }, 429, { 'Retry-After': String(verdict.retryAfterSeconds) });
    }
  } catch (error) {
    console.error('[confirm-email] limit check failed:', error instanceof Error ? error.name : 'unknown error');
    return answer({ success: false, code: 'NOT_SENT' }, 503);
  }

  const body = await request.json().catch(() => null) as { locale?: unknown } | null;
  const locale = locales.includes(body?.locale as Locale) ? body!.locale as Locale : defaultLocale;

  const { token, fields } = newConfirmation(user.email);
  try {
    const branding = getTenantEmailBranding(await getTenantConfig(await getTenantFromRequest()));
    // The link's site is the brand's own address, never a header the visitor wrote.
    if (!branding?.website) throw new Error('brand has no website');
    // A newer link replaces the older one.
    await User.updateOne({ _id: user._id }, { $set: fields });
    await sendConfirmAddressMail({ to: user.email, token, locale, branding });
  } catch (error) {
    console.error('[confirm-email] not sent:', error instanceof Error ? error.name : 'unknown error');
    await User.updateOne(
      { _id: user._id, emailConfirmTokenHash: fields.emailConfirmTokenHash },
      { $unset: WITHOUT_CONFIRMATION },
    ).catch(() => undefined);
    return answer({ success: false, code: 'NOT_SENT' }, 503);
  }
  return answer({ success: true });
}
