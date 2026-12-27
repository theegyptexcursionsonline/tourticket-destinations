import { act, fireEvent, render, screen } from '@testing-library/react';
import en from '@/messages/en.json';
import { locales } from '@/i18n/config';

let mockAuth: Record<string, unknown> = {};
jest.mock('next-intl', () => ({
  useLocale: () => 'en',
  useTranslations: () => (key: string, values: Record<string, unknown> = {}) =>
    String(jest.requireActual('@/messages/en.json').auth.confirmAddress[key]).replace('{minutes}', String(values.minutes)),
}));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => mockAuth }));
jest.mock('@/i18n/navigation', () => ({ Link: ({ children, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...rest}>{children}</a> }));
const mockNotFound = jest.fn(() => { throw new Error('NOT_FOUND'); });
jest.mock('next/navigation', () => ({ ...jest.requireActual('next/navigation'), notFound: () => mockNotFound() }));
jest.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }));
jest.mock('@/components/Header', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/Footer', () => ({ __esModule: true, default: () => null }));

import ConfirmAddressNotice from '@/components/user/ConfirmAddressNotice';
import ConfirmEmailClient from '@/app/[locale]/confirm-email/ConfirmEmailClient';
import ConfirmEmailPage, { generateMetadata } from '@/app/[locale]/confirm-email/page';

const words = en.auth.confirmAddress;
const TOKEN = 'ab'.repeat(32);
const answer = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });
const show = (ui: React.ReactElement) => render(ui);
const press = async (name: string) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })); }); };
const sentText = words.sent.replace('{minutes}', '60');
let fetchMock: jest.Mock;
beforeEach(() => {
  mockAuth = { token: 'session', user: { email: 'guest@example.test' }, isLoading: false };
  fetchMock = jest.fn(); global.fetch = fetchMock;
  sessionStorage.clear(); window.history.replaceState(null, '', '/confirm-email');
});
afterEach(() => { delete process.env.NEXT_PUBLIC_CUSTOMER_ACCOUNTS_ENABLED; });

it('the message, its button and what follows', async () => {
  fetchMock.mockResolvedValueOnce(answer(200, { success: true })).mockResolvedValueOnce(answer(429, {})).mockRejectedValueOnce(new Error('offline'));
  show(<ConfirmAddressNotice />);
  expect(screen.getByRole('heading').textContent).toBe('Confirm your email address to see earlier bookings made with it');
  await press(words.button);
  expect(screen.getByText(sentText)).toBeTruthy();
  expect(fetchMock.mock.calls[0]).toEqual(['/api/auth/confirm-email/request', expect.objectContaining({ method: 'POST', body: '{"locale":"en"}', headers: expect.objectContaining({ Authorization: 'Bearer session' }) })]);
  await press(words.again);
  expect(screen.getByText(words.rateLimited)).toBeTruthy();
  await press(words.button);
  expect(screen.getByText(words.notSent)).toBeTruthy();
});

it('takes the link out of the address bar, shows whose address it is and confirms it', async () => {
  window.history.replaceState(null, '', `/confirm-email#token=${TOKEN}`);
  fetchMock.mockResolvedValueOnce(answer(500, {})).mockResolvedValueOnce(answer(200, { success: true }));
  show(<ConfirmEmailClient />);
  expect(window.location.href).not.toContain(TOKEN);
  expect(screen.getByText('guest@example.test')).toBeTruthy();
  expect(fetchMock).not.toHaveBeenCalled();
  await press(words.button);
  expect(screen.getByRole('alert').textContent).toBe(words.failed);
  await press(words.button);
  expect(fetchMock.mock.calls[1][1].body).toBe(JSON.stringify({ token: TOKEN }));
  expect(screen.getByRole('link', { name: words.seeBookings }).getAttribute('href')).toBe('/user/bookings');
  expect(sessionStorage.length).toBe(0);
});

it('keeps the link while the guest signs in', () => {
  window.history.replaceState(null, '', `/confirm-email#token=${TOKEN}`);
  mockAuth = { token: null, user: null, isLoading: false };
  const { unmount } = show(<ConfirmEmailClient />);
  expect(screen.getByRole('link', { name: words.signIn }).getAttribute('href')).toBe('/login?redirect=/confirm-email');
  unmount();
  mockAuth = { token: 'session', user: { email: 'guest@example.test' }, isLoading: false };
  show(<ConfirmEmailClient />);
  expect(screen.getByRole('button', { name: words.button })).toBeTruthy();
});

it('a link that does not work says so without a reason and offers a new one', async () => {
  window.history.replaceState(null, '', `/confirm-email#token=${TOKEN}`);
  fetchMock.mockResolvedValueOnce(answer(400, { code: 'LINK_INVALID' })).mockResolvedValueOnce(answer(200, { success: true }));
  show(<ConfirmEmailClient />);
  await press(words.button);
  expect(screen.getByText(words.invalidBody)).toBeTruthy();
  await press(words.newLink);
  expect(screen.getByText(sentText)).toBeTruthy();
});

it('there is no such page while accounts are paused', async () => {
  expect(() => ConfirmEmailPage()).toThrow('NOT_FOUND');
  expect(await generateMetadata()).toEqual({ title: 'Not Found' });
  process.env.NEXT_PUBLIC_CUSTOMER_ACCOUNTS_ENABLED = 'true';
  expect(() => ConfirmEmailPage()).not.toThrow();
  expect(await generateMetadata()).toMatchObject({ robots: { index: false }, referrer: 'no-referrer' });
});

it('every language has every sentence', () => {
  for (const locale of locales) {
    const own = jest.requireActual(`@/messages/${locale}.json`).auth.confirmAddress as Record<string, string>;
    expect(Object.keys(own)).toEqual(Object.keys(words));
    for (const [key, english] of Object.entries(words)) {
      expect([locale, key, (own[key].match(/\{\w+\}/g) ?? []).sort()]).toEqual([locale, key, (english.match(/\{\w+\}/g) ?? []).sort()]);
      if (locale !== 'en') expect([key, own[key]]).not.toEqual([key, english]);
    }
  }
});
