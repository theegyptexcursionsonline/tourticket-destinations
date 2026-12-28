'use client';

import { useState } from 'react';
import { BellOff, CheckCircle, Loader2, Mail } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';

type State = 'on' | 'off' | null;

export default function UnsubscribeClient({ token, initialState }: { token: string; initialState: State }) {
  const t = useTranslations('unsubscribePage');
  const [state, setState] = useState<State>(initialState);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [restarted, setRestarted] = useState(false);

  const change = async (again: boolean) => {
    setBusy(true);
    setFailed(false);
    try {
      const response = await fetch(`/api/unsubscribe/${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ again }),
      });
      if (!response.ok) throw new Error('not saved');
      setState(again ? 'on' : 'off');
      setRestarted(again);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const view = !state ? 'invalid' : state === 'off' ? 'stopped' : restarted ? 'restarted' : 'ask';
  const Icon = view === 'invalid' ? Mail : view === 'ask' ? BellOff : CheckCircle;

  return (
    <section className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-10">
        <div className="mx-auto w-14 h-14 bg-slate-100 rounded-full flex items-center justify-center">
          <Icon size={28} className="text-slate-700" aria-hidden="true" />
        </div>
        <div aria-live="polite">
          <h1 className="mt-5 text-2xl font-bold text-slate-900">{t(`${view}.title`)}</h1>
          <p className="mt-3 text-base leading-relaxed text-slate-600">{t(`${view}.text`)}</p>
          {failed ? <p role="alert" className="mt-4 text-sm font-semibold text-red-700">{t('failed')}</p> : null}
        </div>
        <div className="mt-7 space-y-3">
          {view === 'invalid' ? null : (
            <button
              type="button"
              disabled={busy}
              onClick={() => change(view === 'stopped')}
              className={`w-full min-h-12 rounded-lg px-4 font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 ${view === 'ask'
                ? 'bg-red-600 text-white hover:bg-red-700'
                : 'bg-slate-100 text-slate-800 hover:bg-slate-200'}`}
            >
              {busy ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : null}
              {t(view === 'stopped' ? 'again' : 'stop')}
            </button>
          )}
          <Link href="/" className="w-full min-h-12 inline-flex items-center justify-center font-semibold text-slate-700 underline underline-offset-4">
            {t('home')}
          </Link>
        </div>
    </section>
  );
}
