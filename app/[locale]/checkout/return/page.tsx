'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { AlertCircle, CheckCircle2, Clock3, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import { useCart } from '@/hooks/useCart';
import { clearCheckoutAttemptId } from '@/lib/checkout/checkoutAttempt';

type CheckoutStatus = 'loading' | 'confirmed' | 'processing' | 'open' | 'expired' | 'refunded' | 'error';

function HostedCheckoutReturnContent() {
  const searchParams = useSearchParams();
  const t = useTranslations('checkoutReturn');
  const sessionId = searchParams.get('session_id') || '';
  const locale = useLocale();
  const [status, setStatus] = useState<CheckoutStatus>('loading');
  const [references, setReferences] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [attempt, setAttempt] = useState(0);
  const { clearCart } = useCart();

  const checkStatus = useCallback(async (signal?: AbortSignal) => {
    if (!sessionId) {
      setStatus('error');
      setMessage(t('invalidLink'));
      return;
    }
    try {
      const response = await fetch(`/api/checkout/session-status?session_id=${encodeURIComponent(sessionId)}`, {
        cache: 'no-store',
        signal,
      });
      const payload = await response.json() as {
        success?: boolean;
        status?: CheckoutStatus;
        bookingReferences?: string[];
        message?: string;
      };
      if (!response.ok || payload.success !== true || !payload.status) {
        throw new Error(locale === 'en' && payload.message ? payload.message : t('loadFailed'));
      }
      setStatus(payload.status);
      setReferences(Array.isArray(payload.bookingReferences) ? payload.bookingReferences : []);
      setMessage('');
    } catch (error) {
      if (signal?.aborted) return;
      setStatus('error');
      setMessage(error instanceof Error && !(error instanceof TypeError) && !(error instanceof SyntaxError) ? error.message : t('loadFailed'));
    }
  }, [sessionId, locale, t]);

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => void checkStatus(controller.signal));
    return () => controller.abort();
  }, [attempt, checkStatus]);

  useEffect(() => {
    if (status !== 'processing' && status !== 'open') return;
    const delay = attempt < 12 ? 2_500 : attempt < 36 ? 5_000 : 20_000;
    const timeout = window.setTimeout(() => setAttempt((value) => value + 1), delay);
    return () => window.clearTimeout(timeout);
  }, [status, attempt]);

  useEffect(() => {
    if (status !== 'confirmed') return;
    clearCheckoutAttemptId();
    clearCart();
  }, [status, clearCart]);

  const content = status === 'confirmed'
    ? {
        icon: <CheckCircle2 className="h-12 w-12 text-emerald-600" />,
        eyebrow: t('confirmedEyebrow'),
        title: t('confirmedTitle'),
        body: t('confirmedBody'),
      }
    : status === 'expired'
      ? {
          icon: <Clock3 className="h-12 w-12 text-amber-600" />,
          eyebrow: t('expiredEyebrow'),
          title: t('expiredTitle'),
          body: t('expiredBody'),
        }
      : status === 'refunded'
        ? {
            icon: <AlertCircle className="h-12 w-12 text-amber-600" />,
            eyebrow: t('refundedEyebrow'),
            title: t('refundedTitle'),
            body: t('refundedBody'),
          }
        : status === 'error'
          ? {
              icon: <AlertCircle className="h-12 w-12 text-red-600" />,
              eyebrow: t('errorEyebrow'),
              title: t('errorTitle'),
              body: message || t('errorBody'),
            }
          : {
              icon: <Loader2 className="h-12 w-12 animate-spin text-red-600" />,
              eyebrow: t('processingEyebrow'),
              title: t('processingTitle'),
              body: t('processingBody'),
            };

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-12 sm:py-20">
      <section className="mx-auto max-w-2xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl">
        <div className="bg-slate-950 px-6 py-7 text-white sm:px-9">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-emerald-300">
            <ShieldCheck size={16} /> {t('stripeCheckout')}
          </div>
          <p className="mt-3 text-sm text-slate-300">{t('verified')}</p>
        </div>
        <div className="px-6 py-9 text-center sm:px-10 sm:py-12">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-slate-50">{content.icon}</div>
          <p className="mt-6 text-xs font-extrabold uppercase tracking-[0.18em] text-red-600">{content.eyebrow}</p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-slate-950">{content.title}</h1>
          <p className="mx-auto mt-4 max-w-lg text-sm leading-6 text-slate-600 sm:text-base">{content.body}</p>

          {references.length > 0 && (
            <div className="mt-7 rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-700">{t('reference', { count: references.length })}</p>
              <p className="mt-2 text-lg font-black text-emerald-950">{references.join(' · ')}</p>
            </div>
          )}

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
            {status === 'error' && (
              <button
                type="button"
                onClick={() => { setStatus('loading'); setAttempt((value) => value + 1); }}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-red-600 px-5 py-3 text-sm font-extrabold text-white"
              >
                <RefreshCw size={17} /> {t('checkAgain')}
              </button>
            )}
            {(['confirmed', 'expired', 'refunded'] as CheckoutStatus[]).includes(status) && (
              <Link
                href="/"
                className="inline-flex min-h-12 items-center justify-center rounded-xl bg-slate-950 px-5 py-3 text-sm font-extrabold text-white"
              >
                {t('returnHome')}
              </Link>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}

export default function HostedCheckoutReturnPage() {
  return (
    <Suspense fallback={<main className="flex min-h-screen items-center justify-center bg-slate-50"><Loader2 className="h-10 w-10 animate-spin text-red-600" /></main>}>
      <HostedCheckoutReturnContent />
    </Suspense>
  );
}
