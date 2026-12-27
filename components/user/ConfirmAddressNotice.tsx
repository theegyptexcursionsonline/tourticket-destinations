'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { MailCheck } from 'lucide-react';
import { CONFIRMATION_MINUTES } from '@/lib/auth/confirmationRules';
import { useConfirmationLink } from './useConfirmationLink';

/**
 * Shown to a signed-in guest whose address is unconfirmed, whether or not any
 * booking waits: it must never hint that there is one.
 */
export default function ConfirmAddressNotice() {
  const t = useTranslations('auth.confirmAddress');
  const { state, request } = useConfirmationLink();
  // Confirmed in another tab: the list on this page is out of date.
  useEffect(() => { if (state === 'confirmed') window.location.reload(); }, [state]);
  const sent = state === 'sent';

  return (
    <section aria-labelledby="confirm-address" className="mb-6 rounded-2xl border border-amber-300 bg-amber-50 p-4 sm:mb-8 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex flex-1 items-start gap-3">
          <MailCheck className="mt-0.5 h-6 w-6 flex-shrink-0 text-amber-700" aria-hidden="true" />
          <div>
            <h2 id="confirm-address" className="font-semibold leading-snug text-slate-900">{t('notice')}</h2>
            <div role="status" className="mt-1 text-sm leading-relaxed text-slate-700">
              {sent ? <><p className="font-medium">{t('sent', { minutes: CONFIRMATION_MINUTES })}</p><p className="mt-1">{t('sentHelp')}</p></>
                : state === 'rateLimited' || state === 'notSent' ? <p className="font-medium text-red-700">{t(state)}</p>
                  : <p>{t('noticeHelp')}</p>}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={request}
          disabled={state === 'sending'}
          className={`min-h-12 flex-shrink-0 rounded-xl px-5 font-semibold transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-500 disabled:cursor-wait disabled:opacity-70 ${sent ? 'border border-slate-300 bg-white text-slate-900 hover:bg-slate-100' : 'bg-blue-600 text-white hover:bg-blue-700'}`}
        >
          {t(state === 'sending' ? 'sending' : sent ? 'again' : 'button')}
        </button>
      </div>
    </section>
  );
}
