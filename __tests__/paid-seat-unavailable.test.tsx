import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

const mockSessions: Array<Record<string, jest.Mock>> = [];
const mockStart = jest.fn();
jest.mock('mongoose', () => ({ __esModule: true, default: { startSession: (...args: unknown[]) => mockStart(...args) } }));
const mockUpdateOne = jest.fn();
jest.mock('@/lib/models/PaidOrderCase', () => ({ __esModule: true, default: { updateOne: (...args: unknown[]) => mockUpdateOne(...args) } }));
let mockLocale = 'en';
jest.mock('next-intl', () => ({
  useLocale: () => mockLocale,
  useTranslations: (space: string) => (key: string, values: Record<string, string> = {}) => {
    const words = JSON.parse(jest.requireActual('node:fs').readFileSync(`${process.cwd()}/messages/${mockLocale}.json`, 'utf8'))[space];
    if (!words?.[key]) throw new Error(`missing ${mockLocale} ${space}.${key}`);
    return words[key].replace(/\{(\w+)\}/g, (_: string, name: string) => values[name]);
  },
}));
jest.mock('@/i18n/navigation', () => ({ Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import { isRetryableOrderError, OrderBusyError, runOrderTransaction } from '@/lib/checkout/orderTransaction';
import { savePaidOrderCase } from '@/lib/checkout/paidOrderCase';
import { SeatUnavailableError } from '@/lib/checkout/seatUnavailable';
import PaidSeatUnavailable, { paidSeatUnavailableFrom } from '@/components/checkout/PaidSeatUnavailable';
import PaidWithoutBooking from '@/components/admin/PaidWithoutBooking';

const labelled = (label: string) => Object.assign(new Error(label), { hasErrorLabel: (asked: string) => asked === label });
const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

beforeEach(() => {
  jest.clearAllMocks();
  mockSessions.length = 0;
  mockLocale = 'en';
  window.scrollTo = jest.fn();
  mockStart.mockImplementation(async () => {
    const session = { startTransaction: jest.fn(), commitTransaction: jest.fn(), abortTransaction: jest.fn(), endSession: jest.fn() };
    mockSessions.push(session);
    return session;
  });
});

describe('writing a paid order', () => {
  it('tries a clash again from the start and closes every session', async () => {
    const work = jest.fn().mockRejectedValueOnce(labelled('TransientTransactionError')).mockRejectedValueOnce(Object.assign(new Error('conflict'), { code: 112 })).mockResolvedValue('written');
    await expect(runOrderTransaction(work)).resolves.toBe('written');
    expect(work).toHaveBeenCalledTimes(3);
    expect(mockSessions.map((session) => [session.commitTransaction.mock.calls.length, session.abortTransaction.mock.calls.length, session.endSession.mock.calls.length])).toEqual([[0, 1, 1], [0, 1, 1], [1, 0, 1]]);
  });

  it('never retries a full departure or an unknown fault', async () => {
    for (const error of [new SeatUnavailableError('full'), new Error('other')]) {
      const work = jest.fn().mockRejectedValue(error);
      await expect(runOrderTransaction(work)).rejects.toBe(error);
      expect(work).toHaveBeenCalledTimes(1);
      expect(isRetryableOrderError(error)).toBe(false);
    }
  });

  it('gives up in time to answer the guest', async () => {
    await expect(runOrderTransaction(async () => { throw labelled('TransientTransactionError'); }, { deadlineMs: 60 })).rejects.toBeInstanceOf(OrderBusyError);
  });

  it('repeats only the commit when its result is unknown', async () => {
    mockStart.mockImplementationOnce(async () => {
      const session = { startTransaction: jest.fn(), commitTransaction: jest.fn().mockRejectedValueOnce(labelled('UnknownTransactionCommitResult')), abortTransaction: jest.fn(), endSession: jest.fn() };
      mockSessions.push(session);
      return session;
    });
    const work = jest.fn().mockResolvedValue('written');
    await expect(runOrderTransaction(work)).resolves.toBe('written');
    expect(work).toHaveBeenCalledTimes(1);
    expect(mockSessions[0].commitTransaction).toHaveBeenCalledTimes(2);
  });
});

describe('the saved case', () => {
  const input = { tenantId: 'one', paymentId: 'pi_1', amountMinor: 10692, currency: 'usd', reason: 'full', customerName: 'A Guest', customerEmail: 'a@example.test' };

  it('is written once per payment and a repeat never reopens it', async () => {
    await savePaidOrderCase(input);
    const [filter, update, options] = mockUpdateOne.mock.calls[0];
    expect(filter).toEqual({ tenantId: 'one', paymentId: 'pi_1' });
    expect(options).toEqual({ upsert: true });
    expect(Object.keys(update).sort()).toEqual(['$inc', '$setOnInsert']);
    expect(update.$setOnInsert).toMatchObject({ amountMinor: 10692, currency: 'USD', status: 'open' });
  });

  it('survives two requests opening it together, and reports a database that is down', async () => {
    mockUpdateOne.mockRejectedValueOnce(Object.assign(new Error('duplicate'), { code: 11000 })).mockResolvedValueOnce({});
    await expect(savePaidOrderCase(input)).resolves.toBeUndefined();
    mockUpdateOne.mockRejectedValueOnce(new Error('down'));
    await expect(savePaidOrderCase(input)).rejects.toThrow('down');
  });

  it('is saved by the browser route and the message route, and neither adds a refund', () => {
    for (const file of ['app/api/checkout/route.ts', 'app/api/webhooks/stripe/route.ts']) {
      const code = read(file);
      expect(code).toContain('savePaidOrderCase({');
      expect(code).toContain('findPaidOrderCase(tenantId');
      expect(code).toMatch(/Booking\.exists\(\{ tenantId, paymentId/);
    }
    expect(read('app/api/checkout/route.ts')).not.toContain('refunds.create');
    expect(read('app/api/webhooks/stripe/route.ts').match(/refunds\.create/g)).toHaveLength(1); // the hosted page's own step
    expect(read('app/api/admin/paid-orders/route.ts')).not.toMatch(/refunds|export async function (POST|PUT|PATCH|DELETE)/);
  });
});

describe('what the guest sees', () => {
  const details = { paymentId: 'pi_123', amountPaid: 106.92, currency: 'USD' };

  it('recognises only the paid answer', () => {
    expect(paidSeatUnavailableFrom(409, { code: 'PAID_SEAT_UNAVAILABLE', ...details })).toEqual(details);
    expect(paidSeatUnavailableFrom(409, { code: 'PRICE_CHANGED' })).toBeNull();
    expect(paidSeatUnavailableFrom(500, { code: 'PAID_SEAT_UNAVAILABLE' })).toBeNull();
  });

  it.each(['en', 'de', 'es', 'fr', 'ru', 'ar'])('%s: says it in the page language with amount and reference', (locale) => {
    mockLocale = locale;
    render(<PaidSeatUnavailable details={details} contactEmail="team@example.test" />);
    const notice = screen.getByTestId('paid-seat-unavailable');
    expect(notice).toHaveTextContent('pi_123');
    expect(notice.textContent).toContain(new Intl.NumberFormat(locale === 'ar' ? 'en' : locale, { style: 'currency', currency: 'USD' }).format(106.92));
    if (locale === 'ar') expect(screen.getByRole('heading').textContent).toMatch(/[\u0600-\u06ff]/);
    if (locale === 'ru') expect(screen.getByRole('heading').textContent).toMatch(/[а-я]/i);
    expect(notice.textContent).not.toMatch(/error|fehler|\{amount\}/i);
  });
});

describe('what staff see', () => {
  const entry = { id: '1', tenantId: 'one', paymentId: 'pi_1', amount: 106.92, currency: 'USD', status: 'open', customerName: 'A Guest', items: [{ title: 'Giza', date: '2027-01-02', time: '10:00', guests: 2 }], createdAt: '2026-12-25T10:00:00Z' };
  const answer = (ok: boolean, body: unknown) => ({ ok, json: async () => body }) as Response;

  it('shows amount, reference, trip and state, and loads the next page', async () => {
    const request = jest.fn()
      .mockResolvedValueOnce(answer(true, { success: true, cases: [entry], next: 'abc' }))
      .mockResolvedValueOnce(answer(true, { success: true, cases: [{ ...entry, id: '2', paymentId: 'pi_2', status: 'returned' }], next: null }));
    global.fetch = request as unknown as typeof fetch;
    render(<PaidWithoutBooking tenantId="one" />);
    expect(await screen.findByText('Money not returned yet')).toBeInTheDocument();
    expect(screen.getByText('$106.92')).toBeInTheDocument();
    expect(screen.getByText(/Giza · 2027-01-02 10:00 · 2 guests/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('Money returned')).toBeInTheDocument();
    expect(request.mock.calls[1][0]).toBe('/api/admin/paid-orders?tenantId=one&before=abc');
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument();
  });

  it('is hidden when there are none, and says so when the list cannot be loaded', async () => {
    global.fetch = jest.fn().mockResolvedValue(answer(true, { success: true, cases: [], next: null })) as unknown as typeof fetch;
    const { container, unmount } = render(<PaidWithoutBooking tenantId="all" />);
    await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/admin/paid-orders?', expect.anything()));
    expect(container).toBeEmptyDOMElement();
    unmount();
    global.fetch = jest.fn().mockResolvedValue(answer(false, { success: false })) as unknown as typeof fetch;
    render(<PaidWithoutBooking />);
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded');
  });
});
