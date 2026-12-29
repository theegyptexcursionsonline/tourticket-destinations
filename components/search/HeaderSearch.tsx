'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { Loader2 } from 'lucide-react';
import { useLocale } from 'next-intl';
import type { TripKind } from '@/components/search/TripKinds';
import { getPathname } from '@/i18n/navigation';

interface HeaderSearchProps {
  isOpen: boolean;
  onClose: () => void;
  kinds?: readonly TripKind[];
}

const loadPanel = () => import('@/components/search/HeaderSearchPanel');

/** The panel cannot be fetched (the line dropped, or a new version went out): use the search page. */
function SearchPageInstead({ isOpen }: HeaderSearchProps) {
  const locale = useLocale();
  useEffect(() => {
    if (isOpen) window.location.assign(getPathname({ href: '/search', locale }));
  }, [isOpen, locale]);
  return null;
}

const HeaderSearchPanel = dynamic<HeaderSearchProps>(
  () => loadPanel().then((m) => m.default).catch(() => SearchPageInstead),
  {
    ssr: false,
    loading: () => (
      <div className="fixed top-16 start-0 end-0 z-50" aria-busy="true">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <div className="flex h-16 items-center justify-center rounded-full border bg-white shadow-lg">
            <Loader2 className="h-5 w-5 animate-spin text-slate-500" />
          </div>
        </div>
      </div>
    ),
  },
);

/** The header's search. Its code comes after the page is ready, or at once when it is opened. */
export default function HeaderSearch({ isOpen, onClose, kinds }: HeaderSearchProps) {
  const [opened, setOpened] = useState(false);
  if (isOpen && !opened) setOpened(true);

  useEffect(() => {
    let timer: number | undefined;
    const fetchSoon = () => {
      timer = window.setTimeout(() => void loadPanel().catch(() => undefined), 1500);
    };
    if (document.readyState === 'complete') fetchSoon();
    else window.addEventListener('load', fetchSoon, { once: true });
    return () => {
      window.removeEventListener('load', fetchSoon);
      window.clearTimeout(timer);
    };
  }, []);

  return opened ? <HeaderSearchPanel isOpen={isOpen} onClose={onClose} kinds={kinds} /> : null;
}
