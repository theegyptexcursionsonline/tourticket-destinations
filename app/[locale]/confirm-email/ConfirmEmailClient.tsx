'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { CircleAlert, CircleCheck, MailCheck } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { CONFIRMATION_MINUTES, CONFIRMATION_PATH } from '@/lib/auth/confirmationRules';
import { useConfirmationLink } from '@/components/user/useConfirmationLink';

const KEPT = 'confirm-email-token';
const PRIMARY = 'mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-blue-600 px-6 font-semibold text-white transition-colors hover:bg-blue-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-500 disabled:cursor-wait disabled:opacity-70';

type Step = 'loading' | 'ready' | 'confirming' | 'done' | 'invalid' | 'failed';

/** The tab keeps the link's token while the guest signs in. A tab without storage still works when signed in. */
const kept = {
  read: () => { try { return sessionStorage.getItem(KEPT) || ''; } catch { return ''; } },
  write: (token: string) => { try { sessionStorage.setItem(KEPT, token); } catch { /* storage is off */ } },
  clear: () => { try { sessionStorage.removeItem(KEPT); } catch { /* storage is off */ } },
};

export default function ConfirmEmailClient() {
  const t = useTranslations('auth.confirmAddress');
  const { user, token: session, isLoading } = useAuth();
  const { state: link, request } = useConfirmationLink();
  const [token, setToken] = useState('');
  const [step, setStep] = useState<Step>('loading');

  useEffect(() => {
    const fromLink = new URLSearchParams(window.location.hash.slice(1)).get('token') || '';
    if (fromLink) {
      kept.write(fromLink);
      // Out of the address bar, the history and anything that records the address.
      window.history.replaceState(window.history.state, '', window.location.pathname);
    }
    const found = fromLink || kept.read();
    setToken(found);
    setStep(found ? 'ready' : 'invalid');
  }, []);

  const confirm = async () => {
    setStep('confirming');
    try {
      const response = await fetch('/api/auth/confirm-email', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const body = await response.json().catch(() => ({}));
      if (response.ok && body.success) { kept.clear(); setStep('done'); }
      else if (response.status === 400) { kept.clear(); setStep('invalid'); }
      else setStep('failed');
    } catch {
      setStep('failed');
    }
  };

  const card = (Icon: typeof MailCheck, tone: string, title: string, children: React.ReactNode) => (
    <section className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <span className={`flex h-12 w-12 items-center justify-center rounded-full ${tone}`}><Icon className="h-6 w-6" aria-hidden="true" /></span>
      <h1 className="mt-5 text-2xl font-bold leading-tight text-slate-900">{title}</h1>
      {children}
    </section>
  );
  const text = 'mt-3 leading-relaxed text-slate-700';

  if (step === 'loading' || isLoading) {
    return (
      <div aria-hidden="true" className="mx-auto max-w-lg animate-pulse rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="h-12 w-12 rounded-full bg-slate-200" /><div className="mt-5 h-7 w-3/4 rounded bg-slate-200" />
        <div className="mt-4 h-4 rounded bg-slate-200" /><div className="mt-6 h-12 rounded-xl bg-slate-200" />
      </div>
    );
  }

  if (step === 'done' || link === 'confirmed') {
    return card(CircleCheck, 'bg-emerald-50 text-emerald-700', t('doneTitle'), <>
      <p role="status" className={text}>{t('doneBody')}</p>
      <Link href="/user/bookings" className={PRIMARY}>{t('seeBookings')}</Link>
    </>);
  }

  if (!session || !user) {
    return card(MailCheck, 'bg-slate-100 text-slate-700', t('pageTitle'), <>
      <p className={text}>{t('signInBody')}</p>
      <Link href={`/login?redirect=${CONFIRMATION_PATH}`} className={PRIMARY}>{t('signIn')}</Link>
    </>);
  }

  if (step === 'invalid') {
    return card(CircleAlert, 'bg-amber-50 text-amber-700', t('invalidTitle'), link === 'sent' ? (
      <div role="status"><p className={`${text} font-medium`}>{t('sent', { minutes: CONFIRMATION_MINUTES })}</p><p className="mt-2 text-sm text-slate-600">{t('sentHelp')}</p></div>
    ) : <>
      <p className={text}>{t('invalidBody')}</p>
      {(link === 'rateLimited' || link === 'notSent') && <p role="alert" className="mt-3 font-medium text-red-700">{t(link)}</p>}
      <button type="button" onClick={request} disabled={link === 'sending'} className={PRIMARY}>{t(link === 'sending' ? 'sending' : 'newLink')}</button>
    </>);
  }

  return card(MailCheck, 'bg-slate-100 text-slate-700', t('pageTitle'), <>
    <p className={text}>{t('pageBody')}</p>
    <p dir="ltr" className="mt-4 break-all rounded-xl bg-slate-100 px-4 py-3 text-start font-semibold text-slate-900 rtl:text-end">{user.email}</p>
    {step === 'failed' && <p role="alert" className="mt-4 font-medium text-red-700">{t('failed')}</p>}
    <button type="button" onClick={confirm} disabled={step === 'confirming'} className={PRIMARY}>{t(step === 'confirming' ? 'confirming' : 'button')}</button>
  </>);
}
