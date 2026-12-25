import mongoose, { type ClientSession } from 'mongoose';

/** The order could not be written in time because others were booking the same departure. Safe to repeat. */
export class OrderBusyError extends Error {
  constructor() {
    super('The order could not be written yet.');
    this.name = 'OrderBusyError';
  }
}

// Shorter than the 26 second function limit, so the guest always gets an answer.
const DEADLINE_MS = 12_000;

/** Two guests wrote to the same departure, or the database moved: the whole order may be tried again. */
export function isRetryableOrderError(error: unknown): boolean {
  const candidate = error as { hasErrorLabel?: (label: string) => boolean; code?: number } | null;
  return Boolean(candidate?.hasErrorLabel?.('TransientTransactionError')) || candidate?.code === 112;
}

async function commit(session: ClientSession): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await session.commitTransaction();
      return;
    } catch (error) {
      const unknown = (error as { hasErrorLabel?: (label: string) => boolean }).hasErrorLabel?.('UnknownTransactionCommitResult');
      if (!unknown || attempt >= 2) throw error;
    }
  }
}

/**
 * Writes an order completely or not at all. A clash over the same departure is tried again, so a free seat
 * is sold and a full departure is reported as full. `work` must start from nothing on every call.
 */
export async function runOrderTransaction<T>(
  work: (session: ClientSession) => Promise<T>,
  { deadlineMs = DEADLINE_MS }: { deadlineMs?: number } = {},
): Promise<T> {
  const stopAt = Date.now() + deadlineMs;
  for (let attempt = 0; ; attempt += 1) {
    const session = await mongoose.startSession();
    try {
      session.startTransaction();
      const result = await work(session);
      await commit(session);
      return result;
    } catch (error) {
      try {
        await session.abortTransaction();
      } catch {
        // Already ended by the database; the first error is the one that matters.
      }
      if (!isRetryableOrderError(error)) throw error;
      const pause = Math.min(20 * 2 ** attempt, 400) * (0.5 + Math.random());
      if (Date.now() + pause >= stopAt) throw new OrderBusyError();
      await new Promise((resolve) => setTimeout(resolve, pause));
    } finally {
      await session.endSession();
    }
  }
}
