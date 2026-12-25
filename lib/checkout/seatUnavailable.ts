/** The seat, date or trip was no longer available. Never retried: trying again cannot make a seat. */
export class SeatUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SeatUnavailableError';
  }
}

/** The payment was taken, but the seat had gone. */
export const PAID_SEAT_UNAVAILABLE = 'PAID_SEAT_UNAVAILABLE';
