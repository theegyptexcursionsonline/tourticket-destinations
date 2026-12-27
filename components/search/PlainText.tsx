import type { ReactNode } from 'react';

/** What an answer looks like when its formatting code cannot be fetched: the words, as written. */
export function PlainText({ children }: { children?: ReactNode }) {
  return <p className="whitespace-pre-wrap">{children}</p>;
}
