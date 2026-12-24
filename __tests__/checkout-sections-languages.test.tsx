import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { flattenMessages, messagesFor, SITE_LOCALES, strictTranslator } from '@/test-support/realIntl';

// The pickup, payment and return parts of checkout, and its counts and notices, printed
// English in every other language. These tests read the parts the way a visitor does.
let mockLocale = 'en';
let mockCurrency = 'USD';
jest.mock('next-intl', () => jest.requireActual('@/test-support/realIntl').realIntl(() => mockLocale));
jest.mock('@stripe/stripe-js', () => ({ loadStripe: jest.fn(() => null) }));
jest.mock('@stripe/react-stripe-js', () => ({
  Elements: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  PaymentElement: () => null, useStripe: () => null, useElements: () => null,
}));
jest.mock('@/contexts/StorefrontThemeContext', () => ({ useStorefrontTheme: () => ({ resolvedTheme: 'light' }) }));
jest.mock('@/hooks/useSettings', () => ({
  useSettings: () => ({ formatPrice: (price: number) => `~${price.toFixed(2)}`, selectedCurrency: { code: mockCurrency } }),
}));
jest.mock('@/hooks/useCart', () => ({ useCart: () => ({ clearCart: jest.fn() }) }));
jest.mock('@/i18n/navigation', () => ({ Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));
jest.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams('') }));
jest.mock('@/lib/checkout/checkoutAttempt', () => ({ clearCheckoutAttemptId: jest.fn(), getOrCreateCheckoutAttemptId: () => '123e4567-e89b-42d3-a456-426614174000' }));

import HotelPickupMap from '@/components/HotelPickupMap';
import StripePaymentForm from '@/components/StripePaymentForm';
import HostedCheckoutReturnPage from '@/app/[locale]/checkout/return/page';
import { checkoutErrorMessage } from '@/lib/checkout/visitorErrors';

const NAMESPACES = ['checkoutPickup', 'checkoutPayment', 'checkoutReturn', 'checkoutPage'];
const OTHERS = SITE_LOCALES.filter((locale) => locale !== 'en');
const wordsOf = (locale: string) => Object.assign({}, ...NAMESPACES.map((name) => flattenMessages(messagesFor(locale)[name], name))) as Record<string, string>;
const english = wordsOf('en');
// Names, and words that are the same in both languages.
const SAME = /areas\.(zamalek|maadi|nasrCity|heliopolis)|checkoutPage\.flexible/;
const customer = { email: 'guest@example.test', firstName: 'Guest', lastName: 'Customer', phone: '+201000000000' };
const payment = (extra: Record<string, unknown> = {}) => (
  <StripePaymentForm amount={129.6} currency="USD" customer={{ ...customer, firstName: '' }} cart={[{ id: '507f1f77bcf86cd799439011' }]}
    pricing={{ total: 129.6 }} onSuccess={jest.fn()} onError={jest.fn()} onPriceChanged={jest.fn()} {...extra} />
);

function expectNoEnglish(locale: string) {
  const shown = document.body.textContent || '';
  const mine = Object.values(wordsOf(locale));
  for (const [key, text] of Object.entries(english)) {
    if (text.includes('{') || text.length < 5 || mine.some((word) => word.includes(text))) continue;
    expect({ locale, key, leaked: shown.includes(text) }).toEqual({ locale, key, leaked: false });
  }
}

afterEach(() => { mockLocale = 'en'; mockCurrency = 'USD'; });

describe('checkout words', () => {
  it.each(OTHERS)('%s has every word, translated and well formed', (locale) => {
    const mine = wordsOf(locale);
    expect(Object.keys(mine).sort()).toEqual(Object.keys(english).sort());
    const placeholders = (text: string) => [...new Set([...text.matchAll(/\{(name|amount|currency|date|time|total|count|email)\b/g)].map((match) => match[1]))].sort();
    for (const [key, text] of Object.entries(mine)) {
      if (key === 'checkoutPayment.quoteWhen') continue; // only a date, a time and a currency
      expect({ key, placeholders: placeholders(text) }).toEqual({ key, placeholders: placeholders(english[key]) });
      if (!SAME.test(key)) expect({ key, same: text === english[key] }).toEqual({ key, same: false });
      if (locale === 'ar') expect({ key, arabic: /[؀-ۿ]/.test(text) }).toEqual({ key, arabic: true });
      if (locale === 'ru') expect({ key, russian: /[а-яё]/i.test(text) }).toEqual({ key, russian: true });
    }
    const page = strictTranslator(locale, 'checkoutPage');
    for (const count of [1, 2, 3, 11, 100]) for (const key of ['adults', 'children', 'infants', 'toursBooked']) expect(page(key, { count })).not.toMatch(/[{}]/);
  });

  it.each(OTHERS)('%s pickup, payment and return parts show no English', async (locale) => {
    mockLocale = locale;
    const pickup = render(<HotelPickupMap onLocationSelect={jest.fn()} tourLocation="Cairo day" />);
    expectNoEnglish(locale);
    fireEvent.click(screen.getByText(wordsOf(locale)['checkoutPickup.enterTitle']));
    expectNoEnglish(locale);
    pickup.unmount();
    for (const experience of ['inline', 'modal', 'hosted'] as const) {
      const part = render(payment({ experience }));
      await act(async () => {});
      expectNoEnglish(locale);
      part.unmount();
    }
    render(<HostedCheckoutReturnPage />);
    expect(await screen.findByText(wordsOf(locale)['checkoutReturn.invalidLink'])).toBeInTheDocument();
    expectNoEnglish(locale);
  });
});

describe('the amount the card is charged', () => {
  it('is named in dollars when prices are read in another currency', async () => {
    mockLocale = 'de'; mockCurrency = 'EUR';
    render(payment({ experience: 'hosted' }));
    const notice = screen.getByTestId('charge-currency-notice');
    expect(notice.textContent).toContain('129,60');
    expect(notice.textContent).toContain('$');
    // The total itself reads like every other price on the page, never "€129.60".
    expect(screen.getAllByText('~129.60').length).toBeGreaterThan(0);
  });

  it.each(SITE_LOCALES)('%s: every payment route shows it beside the converted total', async (locale) => {
    mockLocale = locale; mockCurrency = 'EUR';
    for (const experience of ['inline', 'modal', 'hosted'] as const) {
      const part = render(payment({ experience, customer: experience === 'modal' ? customer : { ...customer, firstName: '' } }));
      await act(async () => {});
      expect(screen.getAllByTestId('card-charge')[0].textContent).toMatch(/129[.,]60/);
      expect(screen.getAllByTestId('card-charge')[0].textContent).toContain('$');
      if (experience === 'modal') fireEvent.click(screen.getByRole('button', { name: wordsOf(locale)['checkoutPayment.continue'] }));
      expect(screen.getByTestId('charge-currency-notice').textContent).toMatch(/129[.,]60/);
      if (experience === 'hosted') expect(screen.getByRole('button').textContent).toMatch(/129[.,]60/);
      part.unmount();
    }
  });

  it('needs no notice when prices are already read in dollars', () => {
    render(payment({ experience: 'hosted' }));
    expect(screen.queryByTestId('charge-currency-notice')).not.toBeInTheDocument();
  });
});

describe('pickup address', () => {
  it('keeps what the guest typed when no suggestion can be picked', () => {
    const typed = jest.fn();
    render(<HotelPickupMap onLocationSelect={jest.fn()} onAddressTyped={typed} tourLocation="Orange Bay" />);
    fireEvent.click(screen.getByText('Enter pickup location'));
    fireEvent.change(screen.getByPlaceholderText('Search hotel name or address...'), { target: { value: ' Sunrise Resort ' } });
    expect(typed).toHaveBeenLastCalledWith('Sunrise Resort');
  });

  it('offers Cairo areas only on a trip from Cairo', () => {
    const { unmount } = render(<HotelPickupMap onLocationSelect={jest.fn()} tourLocation="Orange Bay Hurghada Speedboat" />);
    fireEvent.click(screen.getByText('Enter pickup location'));
    expect(screen.queryByText('Zamalek')).not.toBeInTheDocument();
    unmount();
    render(<HotelPickupMap onLocationSelect={jest.fn()} tourLocation="Cairo food tour" />);
    fireEvent.click(screen.getByText('Enter pickup location'));
    expect(screen.getByText('Zamalek')).toBeInTheDocument();
  });
});

describe('checkout answers', () => {
  const t = (key: string) => `word:${key}`;
  it('never shows an English server message in another language', () => {
    const answer = { payload: { code: 'DEPARTURE_UNAVAILABLE', message: 'Full' }, t, fallback: 'later' };
    expect(checkoutErrorMessage({ ...answer, locale: 'en' })).toBe('Full');
    expect(checkoutErrorMessage({ ...answer, locale: 'de' })).toBe('word:errors.departureUnavailable');
    expect(checkoutErrorMessage({ ...answer, payload: { message: 'Odd' }, locale: 'ru' })).toBe('later');
    expect(checkoutErrorMessage({ ...answer, payload: null, status: 429, locale: 'ar' })).toBe('word:errors.busy');
  });
});
