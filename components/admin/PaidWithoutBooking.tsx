'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';

type PaidCase = {
  id: string;
  tenantId: string;
  paymentId: string;
  amount: number;
  currency: string;
  status: 'open' | 'returned' | 'booked' | 'unknown';
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  items?: Array<{ title?: string; date?: string; time?: string; guests?: number }>;
  createdAt: string;
};

const STATUS: Record<PaidCase['status'], { label: string; tone: string }> = {
  open: { label: 'Money not returned yet', tone: 'bg-red-100 text-red-800' },
  returned: { label: 'Money returned', tone: 'bg-green-100 text-green-800' },
  booked: { label: 'Booked after all', tone: 'bg-green-100 text-green-800' },
  unknown: { label: 'Payment could not be checked', tone: 'bg-amber-100 text-amber-900' },
};

/** Guests who paid and got no booking because the departure was full. Hidden while there are none. */
export default function PaidWithoutBooking({ tenantId }: { tenantId?: string | null }) {
  const [cases, setCases] = useState<PaidCase[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (before?: string, signal?: AbortSignal) => {
    const params = new URLSearchParams();
    if (tenantId && tenantId !== 'all') params.set('tenantId', tenantId);
    if (before) params.set('before', before);
    setLoading(true);
    try {
      const response = await fetch(`/api/admin/paid-orders?${params}`, { credentials: 'include', cache: 'no-store', signal });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error('unavailable');
      setCases((current) => (before ? [...current, ...data.cases] : data.cases));
      setNext(data.next);
      setFailed(false);
    } catch {
      if (!signal?.aborted) setFailed(true);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    const controller = new AbortController();
    setCases([]);
    void load(undefined, controller.signal);
    return () => controller.abort();
  }, [load]);

  if (failed) {
    return (
      <div role="alert" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
        <span>Payments without a booking could not be loaded.</span>
        <button type="button" onClick={() => void load()} disabled={loading} className="rounded-full border border-amber-400 px-4 py-2 font-semibold disabled:opacity-60">Try again</button>
      </div>
    );
  }
  if (cases.length === 0) return null;

  return (
    <section aria-labelledby="paid-without-booking" className="mb-6 rounded-2xl border border-red-300 bg-white p-5 shadow-sm">
      <h2 id="paid-without-booking" className="flex items-center gap-2 text-lg font-bold text-slate-900">
        <AlertTriangle size={20} className="text-red-600" aria-hidden="true" />
        Paid, but no booking
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        The departure was full when these guests paid. They were told that their payment will be returned in full. The main site normally does this by itself within minutes. If a payment is still red after an hour, return it by hand at the payment provider.
      </p>
      <ul className="mt-4 divide-y divide-slate-200">
        {cases.map((entry) => (
          <li key={entry.id} className="grid gap-2 py-4 text-sm sm:grid-cols-3">
            <div>
              <p className="font-semibold text-slate-900">{new Intl.NumberFormat('en-US', { style: 'currency', currency: entry.currency }).format(entry.amount)}</p>
              <p className="break-all font-mono text-xs text-slate-600">{entry.paymentId}</p>
              <span className={`mt-1 inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS[entry.status].tone}`}>{STATUS[entry.status].label}</span>
            </div>
            <div className="text-slate-700">
              <p className="font-medium">{entry.customerName}</p>
              <p className="break-all">{entry.customerEmail}</p>
              {entry.customerPhone && <p>{entry.customerPhone}</p>}
            </div>
            <div className="text-slate-700">
              {entry.items?.map((item, index) => (
                <p key={index}>{item.title} · {item.date} {item.time} · {item.guests} guest{item.guests === 1 ? '' : 's'}</p>
              ))}
              <p className="text-xs text-slate-500">{entry.tenantId} · paid {new Date(entry.createdAt).toLocaleString('en-GB')}</p>
            </div>
          </li>
        ))}
      </ul>
      {next && (
        <button type="button" onClick={() => void load(next)} disabled={loading} className="mt-3 rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-60">
          {loading ? 'Loading…' : 'Show more'}
        </button>
      )}
    </section>
  );
}
