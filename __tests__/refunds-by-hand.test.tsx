import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

jest.mock('next/link', () => ({ __esModule: true, default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import RefundsToSend, { REFUNDS_CHANGED } from '@/components/admin/RefundsToSend';
import { amountPaidFor, refundDue } from '@/lib/policy/refundDue';

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const now = new Date('2027-01-01T09:00:00Z');
const booking = (date: string, over = {}) => ({ date, totalPrice: 100, paymentId: 'pi_1', ...over });

describe('what is owed after a cancellation', () => {
  it.each([['2027-01-08', 100], ['2027-01-07', 50], ['2027-01-04', 50], ['2027-01-03', 0], ['2026-12-30', 0]])('tour on %s: %i%%', (date, percentage) => {
    expect(refundDue(booking(date), now)).toEqual({ paid: true, paidAmount: 100, percentage, amount: percentage });
  });

  it('counts money only when there is evidence of it', () => {
    expect(amountPaidFor({ date: now, totalPrice: 100, paymentStatus: 'paid' })).toBe(0); // the field's default
    expect(amountPaidFor({ date: now, totalPrice: 100, paymentStatus: 'paid', source: 'manual' })).toBe(100);
    expect(amountPaidFor({ date: now, totalPrice: 100, paymentStatus: 'pending', paymentId: 'pi_1' })).toBe(0);
    expect(amountPaidFor({ date: now, totalPrice: 100, amountPaid: 30 })).toBe(30);
    expect(amountPaidFor({ date: now, totalPrice: 100, amountPaid: 300 })).toBe(100);
  });

  it('every way to cancel goes through the same step, and none of them sends money', () => {
    for (const file of ['app/api/bookings/[id]/cancel/route.ts', 'app/api/admin/bookings/[id]/cancel/route.ts', 'app/api/admin/bookings/[id]/route.ts']) {
      expect(read(file)).toContain('cancelBookingWithRefundTask(');
    }
    for (const file of ['lib/refunds/cancelBooking.ts', 'lib/refunds/providerRefund.ts', 'app/api/admin/refund-tasks/route.ts', 'app/api/admin/refund-tasks/[id]/route.ts']) {
      expect(read(file)).not.toMatch(/refunds\.create/);
    }
  });

  it('the guest is not told that money is on its way', () => {
    const mail = read('lib/email/templates/booking-cancellation.html');
    expect(mail).toContain('Our team will return');
    expect(mail).not.toMatch(/on its way|business days|no action needed/i);
    for (const locale of ['en', 'de', 'es', 'fr', 'ru', 'ar']) {
      const { user } = JSON.parse(read(`messages/${locale}.json`));
      expect(user.cancelledRefundByTeam).toContain('{amount}');
      expect(user.cancelledNoRefund && user.cancelledDone).toBeTruthy();
    }
  });

  it('the team mail names amount and reference, and the menu shows how many wait', () => {
    expect(read('lib/email/emailService.ts')).toContain('Refund to send by hand: ${esc(data.refundToSend)}');
    expect(read('components/admin/Sidebar.tsx')).toContain('/api/admin/refund-tasks?count=1');
  });
});

describe('the staff list', () => {
  const task = { id: 't1', tenantId: 'one', bookingId: 'b1', bookingReference: 'QA-1', paymentId: 'pi_1', currency: 'USD', paid: 100, due: 50, percentage: 50, cancelledBy: 'staff', cancelledAt: '2027-01-01T09:00:00Z', customerName: 'A Guest', customerEmail: 'a@example.test', tourTitle: 'Giza', tourDate: '2027-01-05', returnedAtProvider: 0 };
  const answer = (ok: boolean, body: unknown) => ({ ok, json: async () => body }) as Response;

  it('shows amount and reference, asks for a reason when the provider shows nothing, then reports the change', async () => {
    const request = jest.fn()
      .mockResolvedValueOnce(answer(true, { success: true, tasks: [task], total: 1, next: null }))
      .mockResolvedValueOnce(answer(false, { success: false, code: 'NOT_SEEN_AT_PROVIDER', error: 'The payment provider does not show this refund.' }))
      .mockResolvedValueOnce(answer(true, { success: true }))
      .mockResolvedValue(answer(true, { success: true, tasks: [], total: 0, next: null }));
    global.fetch = request as unknown as typeof fetch;
    const changed = jest.fn();
    window.addEventListener(REFUNDS_CHANGED, changed);
    const { container } = render(<RefundsToSend tenantId="one" />);
    expect(await screen.findByText('Send $50.00')).toBeInTheDocument();
    expect(screen.getByText('pi_1')).toBeInTheDocument();
    expect(screen.getByText('Provider shows $0.00 returned')).toBeInTheDocument();
    expect(screen.getByText(/the terms promise the full \$100\.00/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mark as done' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('does not show this refund');
    expect(screen.getByRole('button', { name: 'Mark as done' })).toBeDisabled();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Paid back in cash' } });
    fireEvent.click(screen.getByRole('button', { name: 'Mark as done' }));
    await waitFor(() => expect(container).toBeEmptyDOMElement());
    expect(changed).toHaveBeenCalledTimes(1);
    expect(JSON.parse(request.mock.calls[2][1].body)).toEqual({ note: 'Paid back in cash' });
  });

  it('says so when the list cannot be loaded, instead of looking empty', async () => {
    global.fetch = jest.fn().mockResolvedValue(answer(false, { success: false })) as unknown as typeof fetch;
    render(<RefundsToSend />);
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded');
  });
});
