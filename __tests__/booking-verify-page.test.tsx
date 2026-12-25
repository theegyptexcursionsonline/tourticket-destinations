// The page behind the booking code said "Booking Verified, your booking details are confirmed" with a
// green tick for every booking, a cancelled one included; a fault on our side read "Booking Not Found";
// and it was English in every language.
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { flattenMessages, messagesFor, SITE_LOCALES } from '@/test-support/realIntl';

let mockLocale = 'en';
jest.mock('next-intl', () => jest.requireActual('@/test-support/realIntl').realIntl(() => mockLocale));
jest.mock('next/navigation', () => ({ useParams: () => ({ reference: 'LX-1' }) }));
jest.mock('@/i18n/navigation', () => ({ Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
jest.mock('@/contexts/TenantContext', () => ({ useTenant: () => ({ tenant: { contact: {} } }) }));
jest.mock('next/image', () => ({ __esModule: true, default: () => null }));

import BookingVerificationPage from '@/app/[locale]/booking/verify/[reference]/page';

const mockFetch = jest.fn();
const booking = (status: string) => ({ ok: true, status: 200, json: async () => ({ booking: { bookingReference: 'LX-1', tour: { title: 'Karnak' }, date: '2027-01-05T00:00:00.000Z', time: '09:00', guests: 2, status } }) });
beforeEach(() => { mockLocale = 'en'; mockFetch.mockReset(); global.fetch = mockFetch as unknown as typeof fetch; });

it.each([
  ['Confirmed', 'Booking verified', 'Your booking is confirmed.', true],
  ['Completed', 'Booking verified', 'Your booking is confirmed.', true],
  ['Pending', 'Booking not confirmed yet', 'We have your booking, and it still has to be confirmed.', true],
  ['Cancelled', 'This booking is cancelled', 'It is no longer valid for the trip.', false],
  ['Refunded', 'This booking is cancelled', 'It is no longer valid for the trip.', false],
  ['Partial Refunded', 'Booking found', 'See the status below.', true],
])('a %s booking says so', async (status, title, text, advice) => {
  mockFetch.mockResolvedValue(booking(status));
  render(<BookingVerificationPage />);
  expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(title);
  expect(screen.getByText(text)).toBeInTheDocument();
  expect(Boolean(screen.queryByText(/arrive 15 minutes/))).toBe(advice);
});

it('an unknown reference and a fault on our side are two different answers, and the fault can be retried', async () => {
  mockFetch.mockResolvedValueOnce({ ok: false, status: 500 }).mockResolvedValueOnce({ ok: false, status: 404 });
  render(<BookingVerificationPage />);
  expect(await screen.findByText('The booking could not be loaded')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('Booking not found')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
});

it.each(SITE_LOCALES.filter((locale) => locale !== 'en'))('%s: every word is translated and shown', async (locale) => {
  mockLocale = locale;
  const words = flattenMessages(messagesFor(locale).verifyPage);
  const english = flattenMessages(messagesFor('en').verifyPage);
  expect(Object.keys(words).sort()).toEqual(Object.keys(english).sort());
  expect(Object.entries(words).filter(([key, text]) => text === english[key])).toEqual([]);
  mockFetch.mockResolvedValue(booking('Cancelled'));
  render(<BookingVerificationPage />);
  expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(words.cancelledTitle);
  expect(screen.getByText(words['status.cancelled'])).toBeInTheDocument();
});
