import { useEffect, useRef } from 'react';
import { takeEarlyTap } from '@/lib/earlyTaps';

/**
 * Answers a tap on `data-early-tap={name}` that came before this code did. A tap on the ready
 * page is answered by the button itself; it is taken off the list here so it never opens twice.
 */
export function useEarlyTap(name: string, open: () => void): void {
  const latest = useRef(open);
  useEffect(() => {
    latest.current = open;
  }, [open]);

  useEffect(() => {
    if (takeEarlyTap(name)) latest.current();
    const settle = () => void takeEarlyTap(name);
    document.addEventListener('click', settle);
    return () => document.removeEventListener('click', settle);
  }, [name]);
}
