'use client';

import { AlertCircle, RefreshCw } from 'lucide-react';

/**
 * A read that failed is not an empty list (28 Dec 2026, #3343): say so, and offer another go.
 * `line` is the small form for inside a form or a menu; otherwise it takes the place of the list.
 */
export default function CouldNotLoad({ what, note, onRetry, line = false }: {
  /** Starts the sentence: "Special offers", "The trip list". */
  what: string;
  note?: string;
  onRetry?: () => void;
  line?: boolean;
}) {
  const again = onRetry && (
    <button
      type="button"
      onClick={onRetry}
      className={`inline-flex items-center gap-2 rounded-lg border border-red-300 bg-white font-semibold text-red-700 hover:bg-red-100 ${line ? 'px-3 py-1.5 text-xs' : 'mt-4 px-5 py-2.5 text-sm'}`}
    >
      <RefreshCw className="h-4 w-4" aria-hidden="true" />
      Try again
    </button>
  );
  if (line) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
        <span>{what} could not be loaded.{note ? ` ${note}` : ''}</span>
        {again}
      </div>
    );
  }
  return (
    <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-6 py-12 text-center">
      <AlertCircle className="mx-auto mb-3 h-9 w-9 text-red-500" aria-hidden="true" />
      <h3 className="text-lg font-semibold text-red-900">{what} could not be loaded</h3>
      <p className="mt-1 text-sm text-red-800">{note ?? 'Nothing has been changed. Check your connection and try again.'}</p>
      {again}
    </div>
  );
}
