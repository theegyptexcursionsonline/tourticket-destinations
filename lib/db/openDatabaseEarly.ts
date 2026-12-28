import dbConnect, { isDatabaseAvailable } from '@/lib/dbConnect';

/**
 * Starts the database connection while the server is still loading the page's code, so the first
 * visitor waits for the longer of the two and not for both. Nothing waits for it and nothing
 * depends on it: a failure here is met again, and reported, by the page's own dbConnect().
 */
export function openDatabaseEarly(): void {
  if (process.env.NODE_ENV !== 'production' || process.env.NEXT_PHASE === 'phase-production-build') return;
  if (!isDatabaseAvailable()) return;
  void dbConnect().catch(() => undefined);
}
