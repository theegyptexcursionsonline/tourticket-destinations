import { useEffect, useRef } from 'react';

// A staff list keeps its view (filters, order, page) in its own address, so the browser's Back
// finds it again. The menu links have no such part and open the list as new.

/** What the address says; empty while the page is drawn on the server. */
export const readListAddress = () =>
  new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);

/** Writes the view without a new history step. Values that are the default are left out. */
export function writeListAddress(view: Record<string, string | number>, defaults: Record<string, string | number>) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(view)) {
    if (value !== '' && value !== defaults[name]) params.set(name, String(value));
  }
  const query = params.toString();
  window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
}

export const pageFrom = (params: URLSearchParams) => {
  const page = Number(params.get('page'));
  return Number.isInteger(page) && page > 0 ? page : 1;
};

/**
 * What a colleague typed to find a guest is a name or a mail address: it never goes into the
 * address, where it would reach the server's log. It stays in this browser tab, and the address
 * only says that there is one.
 */
export const privateSearch = {
  key: (list: string) => `admin-search:${list}`,
  read(list: string, params: URLSearchParams): string {
    if (params.get('search') !== 'kept') return '';
    try { return window.sessionStorage.getItem(this.key(list)) ?? ''; } catch { return ''; }
  },
  write(list: string, term: string): string {
    try {
      if (term) window.sessionStorage.setItem(this.key(list), term);
      else window.sessionStorage.removeItem(this.key(list));
      return term ? 'kept' : '';
    } catch { return ''; }
  },
};

/**
 * Back to the first page when a filter changes, but not when the list opens on the page it was
 * left on. `ready` is false while the brand chosen last time is still being read.
 */
export function useFirstPageOnChange(filters: string, toFirstPage: () => void, ready = true) {
  const shown = useRef<string | null>(null);
  const reset = useRef(toFirstPage);
  useEffect(() => { reset.current = toFirstPage; });
  useEffect(() => {
    if (!ready) return;
    if (shown.current !== null && shown.current !== filters) reset.current();
    shown.current = filters;
  }, [filters, ready]);
}
