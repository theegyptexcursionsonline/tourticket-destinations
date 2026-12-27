import { getTranslations } from 'next-intl/server';
import { CONFIRMATION_MINUTES, CONFIRMATION_PATH } from '@/lib/auth/confirmationRules';
import { sendEmail } from '@/lib/mailgun';
import { defaultLocale, isRTL, type Locale } from '@/i18n/config';
import type { TenantEmailBranding } from './type';

const escape = (value: string) => value
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** The token sits behind `#`: a browser never sends that part to a server, so it reaches no log. */
export function confirmationLink(website: string, locale: Locale, token: string): string {
  // A brand's address may be stored as a bare name; a mail needs the whole of it.
  const { origin } = new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`);
  return `${origin}${locale === defaultLocale ? '' : `/${locale}`}${CONFIRMATION_PATH}#token=${token}`;
}

export async function sendConfirmAddressMail({ to, token, locale, branding }: {
  to: string; token: string; locale: Locale; branding: TenantEmailBranding;
}): Promise<void> {
  const t = await getTranslations({ locale, namespace: 'auth.confirmAddress' });
  const brand = branding.companyName;
  const link = confirmationLink(branding.website!, locale, token);
  const say = (key: string) => escape(t(key, { brand, minutes: CONFIRMATION_MINUTES }));
  await sendEmail({
    to,
    subject: t('mailSubject', { brand }),
    type: 'confirm-address',
    fromName: branding.fromName,
    fromEmail: branding.fromEmail,
    html: `<!DOCTYPE html>
<html lang="${locale}" dir="${isRTL(locale) ? 'rtl' : 'ltr'}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${say('mailSubject')}</title></head>
<body style="margin:0;background:#f6f9fc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;"><tr><td style="padding:32px 24px;">
<p style="margin:0 0 20px;font-size:14px;font-weight:bold;color:#475569;">${escape(brand)}</p>
<h1 style="margin:0 0 12px;font-size:22px;line-height:30px;">${say('mailTitle')}</h1>
<p style="margin:0 0 24px;font-size:16px;line-height:25px;color:#334155;">${say('mailBody')}</p>
<p style="margin:0 0 24px;"><a href="${escape(link)}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;font-size:16px;font-weight:bold;padding:14px 24px;border-radius:8px;">${say('button')}</a></p>
<p style="margin:0 0 12px;font-size:14px;line-height:22px;color:#475569;">${say('mailValid')}</p>
<p style="margin:0;font-size:14px;line-height:22px;color:#475569;">${say('mailIgnore')}</p>
</td></tr></table></td></tr></table></body></html>`,
  });
}
