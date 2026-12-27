'use client';

import { useEffect } from 'react';

/** Marks the page as ready once its code runs; until then the far sections wait (globals.css). */
export default function PageReady() {
  useEffect(() => {
    document.documentElement.setAttribute('data-page-ready', '');
  }, []);
  return null;
}
