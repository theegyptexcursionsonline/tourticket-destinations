/**
 * Checkout answers carry a stable code beside an English message. The English
 * site keeps the server's exact wording; every other language gets the wording
 * for that code, or the caller's translated fallback for a code it does not
 * know. A customer never reads an English server message on a translated page.
 */
const ERROR_WORDS: Record<string, string> = {
  DEPARTURE_NOT_FUTURE: 'departureClosed',
  INVALID_DEPARTURE: 'invalidDeparture',
  INVALID_INVENTORY_TARGET: 'invalidDeparture',
  DEPARTURE_UNAVAILABLE: 'departureUnavailable',
  DEPARTURE_CAPACITY_CHANGED: 'departureUnavailable',
  INVENTORY_UNAVAILABLE: 'departureUnavailable',
  TOUR_UNAVAILABLE: 'tourUnavailable',
  PRICING_OPTION_UNAVAILABLE: 'tourUnavailable',
  INVALID_GUEST_COUNT: 'guestCount',
  INVENTORY_BUSY: 'busy',
  RATE_LIMITED: 'busy',
  ACCOUNT_AUTH_REQUIRED: 'accountExists',
  INCOMPLETE_CUSTOMER: 'incompleteCustomer',
  INVALID_CHECKOUT_ATTEMPT: 'restart',
  CART_LIMIT_EXCEEDED: 'cartLimit',
  CART_TOO_LARGE: 'cartLimit',
  INVALID_DISCOUNT_CODE: 'coupon',
  CHECKOUT_ALREADY_PAID: 'alreadyPaid',
  INVENTORY_REFUNDED: 'refunded',
  INVENTORY_REFUND_REQUIRES_SUPPORT: 'needsSupport',
};

export function checkoutErrorMessage({ payload, status, locale, t, fallback }: {
  payload: unknown;
  status?: number;
  locale: string;
  /** Translator for the `checkoutPayment` words. */
  t: (key: never) => string;
  fallback: string;
}): string {
  const answer = (payload && typeof payload === 'object' ? payload : {}) as { code?: unknown; message?: unknown };
  if (locale === 'en') {
    return typeof answer.message === 'string' && answer.message ? answer.message : fallback;
  }
  const word = typeof answer.code === 'string' && Object.hasOwn(ERROR_WORDS, answer.code)
    ? ERROR_WORDS[answer.code]
    : status === 429 ? 'busy' : null;
  return word ? t(`errors.${word}` as never) : fallback;
}
