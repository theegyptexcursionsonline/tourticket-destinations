/**
 * Every tour price in the catalogue is stored in US dollars, for every brand. The
 * storefront converts it to the visitor's chosen currency for reading only, so the
 * card must be charged in dollars too. Charging the dollar figure in another
 * currency (the brand's own setting, for example EUR) takes a different amount
 * than the one the customer was shown.
 */
export const CATALOGUE_CURRENCY = 'USD';
export const CATALOGUE_CURRENCY_SYMBOL = '$';

/** The exact amount the card is charged, written for the page's language. */
export function formatChargedAmount(amount: number, locale: string): string {
  return new Intl.NumberFormat(`${locale}-u-nu-latn`, { style: 'currency', currency: CATALOGUE_CURRENCY }).format(amount);
}

/** Symbol for the currency a payment was really taken in (older payments may be in the brand's own). */
export function paidCurrencySymbol(currency: string | null | undefined): string {
  const code = String(currency || CATALOGUE_CURRENCY).toUpperCase();
  return ({ USD: '$', EUR: '€', GBP: '£' } as Record<string, string>)[code] ?? `${code} `;
}
