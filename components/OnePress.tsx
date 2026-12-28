'use client';

import { useEffect } from 'react';
import { watchPresses, watchRequests } from '@/lib/one-press';

/** Puts the rule "one press, one request" (lib/one-press.ts) on every button of the page. */
export default function OnePress() {
  useEffect(() => {
    const offPresses = watchPresses();
    const offRequests = watchRequests();
    return () => { offRequests(); offPresses(); };
  }, []);
  return null;
}
