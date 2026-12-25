'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Banknote } from 'lucide-react';

type Task = {
  id: string; tenantId: string; bookingId: string; bookingReference?: string; paymentId?: string; currency: string;
  paid: number; due: number; percentage: number; cancelledBy: 'guest' | 'staff'; cancelledAt: string;
  customerName?: string; customerEmail?: string; tourTitle?: string; tourDate?: string; returnedAtProvider: number | null;
};

/** The sidebar listens for this, so its number follows the list. */
export const REFUNDS_CHANGED = 'admin:refunds-changed';

const money = (value: number, currency: string) => new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(value);

function TaskRow({ task, onDone }: { task: Task; onDone: () => void }) {
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  const markDone = async () => {
    setSaving(true);
    setMessage('');
    try {
      const response = await fetch(`/api/admin/refund-tasks/${task.id}`, {
        method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ note }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok || data.code === 'NOT_OPEN') {
        onDone();
        return;
      }
      if (data.code === 'NOT_SEEN_AT_PROVIDER') setAsking(true);
      setMessage(data.error || 'The refund could not be marked. Please try again.');
    } catch {
      setMessage('The refund could not be marked. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <li className="grid gap-3 py-4 text-sm md:grid-cols-3">
      <div>
        <p className="text-lg font-bold text-slate-900">{task.due > 0 ? `Send ${money(task.due, task.currency)}` : 'Check what is owed'}</p>
        <p className="text-slate-600">{task.percentage}% of {money(task.paid, task.currency)} paid</p>
        <p className="mt-1 break-all font-mono text-xs text-slate-600">{task.paymentId || 'No provider payment: paid another way'}</p>
        <p className="mt-1 text-xs font-semibold text-slate-700">
          {task.returnedAtProvider === null ? 'Provider could not be checked' : `Provider shows ${money(task.returnedAtProvider, task.currency)} returned`}
        </p>
      </div>
      <div className="text-slate-700">
        <Link href={`/admin/bookings/${task.bookingId}`} className="font-semibold text-blue-700 underline">{task.bookingReference || 'Open booking'}</Link>
        <p>{task.customerName}</p>
        <p className="break-all">{task.customerEmail}</p>
        <p>{task.tourTitle} · {task.tourDate}</p>
        <p className="text-xs text-slate-500">Cancelled by {task.cancelledBy === 'guest' ? 'the guest' : 'staff'}, {new Date(task.cancelledAt).toLocaleString('en-GB')} · {task.tenantId}</p>
        {task.cancelledBy === 'staff' && task.due < task.paid && (
          <p className="mt-1 font-semibold text-amber-800">If we cancelled the trip, the terms promise the full {money(task.paid, task.currency)}.</p>
        )}
      </div>
      <div className="space-y-2">
        {asking && (
          <label className="block text-slate-700">
            <span className="font-medium">How was it returned, or why is nothing owed?</span>
            <textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} rows={2} className="mt-1 w-full rounded-lg border border-slate-300 p-2" />
          </label>
        )}
        {message && <p role="alert" className="text-red-700">{message}</p>}
        <button type="button" onClick={() => void markDone()} disabled={saving || (asking && note.trim().length < 5)} className="min-h-11 rounded-full bg-slate-900 px-5 py-2 font-semibold text-white hover:bg-slate-800 disabled:opacity-60">
          {saving ? 'Checking…' : 'Mark as done'}
        </button>
      </div>
    </li>
  );
}

/** Refunds a person has to send by hand after a paid booking was cancelled. Hidden while there are none. */
export default function RefundsToSend({ tenantId }: { tenantId?: string | null }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [total, setTotal] = useState(0);
  const [next, setNext] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (after?: string, signal?: AbortSignal) => {
    const params = new URLSearchParams();
    if (tenantId && tenantId !== 'all') params.set('tenantId', tenantId);
    if (after) params.set('after', after);
    setLoading(true);
    try {
      const response = await fetch(`/api/admin/refund-tasks?${params}`, { credentials: 'include', cache: 'no-store', signal });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error('unavailable');
      setTasks((current) => (after ? [...current, ...data.tasks] : data.tasks));
      setTotal(data.total);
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
    const reload = () => void load(undefined, controller.signal);
    setTasks([]);
    reload();
    window.addEventListener(REFUNDS_CHANGED, reload);
    return () => {
      window.removeEventListener(REFUNDS_CHANGED, reload);
      controller.abort();
    };
  }, [load]);

  if (failed) {
    return (
      <div role="alert" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
        <span>Refunds to send could not be loaded. Some guests may be waiting for their money.</span>
        <button type="button" onClick={() => void load()} disabled={loading} className="rounded-full border border-amber-400 px-4 py-2 font-semibold disabled:opacity-60">Try again</button>
      </div>
    );
  }
  if (tasks.length === 0) return null;

  return (
    <section aria-labelledby="refunds-to-send" className="mb-6 rounded-2xl border-2 border-red-400 bg-white p-5 shadow-sm">
      <h2 id="refunds-to-send" className="flex items-center gap-2 text-lg font-bold text-slate-900">
        <Banknote size={20} className="text-red-600" aria-hidden="true" />
        Refunds to send by hand ({total})
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        These paid bookings were cancelled. This system does not send the money. Return it at the payment provider with the reference shown, then mark it as done.
      </p>
      <ul className="mt-3 divide-y divide-slate-200">
        {tasks.map((task) => <TaskRow key={task.id} task={task} onDone={() => window.dispatchEvent(new Event(REFUNDS_CHANGED))} />)}
      </ul>
      {next && (
        <button type="button" onClick={() => void load(next)} disabled={loading} className="mt-3 rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-60">
          {loading ? 'Loading…' : 'Show more'}
        </button>
      )}
    </section>
  );
}
