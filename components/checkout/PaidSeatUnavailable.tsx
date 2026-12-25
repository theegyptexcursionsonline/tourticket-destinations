'use client';

import { useEffect, useRef } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';

export type PaidSeatUnavailableDetails = { paymentId: string; amountPaid: number; currency: string };

/** Reads the checkout answer; null for any other answer. */
export function paidSeatUnavailableFrom(status: number, result: Record<string, unknown> | null | undefined): PaidSeatUnavailableDetails | null {
  if (status !== 409 || result?.code !== 'PAID_SEAT_UNAVAILABLE') return null;
  return { paymentId: String(result.paymentId || ''), amountPaid: Number(result.amountPaid), currency: String(result.currency || 'USD') };
}

/** Replaces the checkout form, so a guest whose seat has gone is never invited to pay a second time. */
export default function PaidSeatUnavailable({ details, contactEmail }: { details: PaidSeatUnavailableDetails; contactEmail?: string }) {
  const t = useTranslations('paidSeat');
  const tContact = useTranslations('contact');
  const locale = useLocale();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo({ top: 0 });
    heading.current?.focus({ preventScroll: true });
  }, []);
  // Kept in one piece, left to right, so an Arabic sentence cannot pull the currency sign away from the figure.
  const figure = new Intl.NumberFormat(locale === 'ar' ? 'en' : locale, { style: 'currency', currency: details.currency }).format(details.amountPaid);
  const amount = `\u2066${figure}\u2069`;

  return (
    <section role="alert" data-testid="paid-seat-unavailable" className="mx-auto max-w-2xl rounded-2xl border border-amber-300 bg-white p-6 shadow-sm sm:p-8">
      <h1 ref={heading} tabIndex={-1} className="text-2xl font-bold text-slate-900 focus:outline-none sm:text-3xl">{t('title')}</h1>
      <p className="mt-4 text-base leading-relaxed text-slate-700">{t('noBooking')}</p>
      <p className="mt-3 text-base font-semibold leading-relaxed text-slate-900">{t('moneyBack', { amount })}</p>
      <p className="mt-3 text-base leading-relaxed text-slate-700">{t('payOnce')}</p>
      <dl className="mt-6 rounded-xl bg-slate-50 p-4 text-sm">
        <dt className="font-medium text-slate-600">{t('reference')}</dt>
        <dd dir="ltr" className="mt-1 break-all text-start font-mono text-slate-900">{details.paymentId}</dd>
        <dt className="mt-3 font-medium text-slate-600">{t('questions')}</dt>
        <dd className="mt-1">
          {contactEmail
            ? <a className="break-all font-semibold underline" href={`mailto:${contactEmail}`}>{contactEmail}</a>
            : <Link className="font-semibold underline" href="/contact">{tContact('form')}</Link>}
        </dd>
      </dl>
      <Link href="/tours" className="mt-6 inline-flex min-h-12 items-center justify-center rounded-full bg-slate-900 px-6 py-3 font-bold text-white hover:bg-slate-800">{t('otherTours')}</Link>
    </section>
  );
}
