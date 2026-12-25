/** @jest-environment node */
/**
 * Booking mail for network brands carried a From address on the brand's own
 * domain (noreply@luxorexcursions.com), while it left through, and was signed
 * by, the platform's verified sending domain. Receivers saw an unauthenticated
 * sender, so customers and the operations inbox could find booking mail in
 * spam. The brand keeps its display name; the address is always one the
 * sending domain can vouch for.
 */
const mockCreate = jest.fn();
jest.mock('mailgun.js', () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({
    client: () => ({ messages: { create: mockCreate } }),
  })),
}));

import { alignedSenderEmail, sendContactFormEmail, sendEmail, sendPasswordResetEmail } from '@/lib/mailgun';

const ORIGINAL_ENV = { ...process.env };

beforeEach(() => {
  mockCreate.mockReset();
  mockCreate.mockResolvedValue({ id: '<unit@test>' });
  process.env.MAILGUN_API_KEY = 'key-unit';
  process.env.MAILGUN_DOMAIN = 'booking.egypt-excursionsonline.com';
  process.env.MAILGUN_FROM_EMAIL = 'noreply@booking.egypt-excursionsonline.com';
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  jest.restoreAllMocks();
});

const message = () => mockCreate.mock.calls[0][1] as Record<string, unknown>;

describe('alignedSenderEmail', () => {
  const domain = 'booking.egypt-excursionsonline.com';
  const fallback = 'noreply@booking.egypt-excursionsonline.com';

  it('keeps an address on the sending domain itself', () => {
    expect(alignedSenderEmail('alerts@booking.egypt-excursionsonline.com', domain, fallback))
      .toBe('alerts@booking.egypt-excursionsonline.com');
  });

  it('keeps an address on the parent of the sending domain (relaxed alignment)', () => {
    expect(alignedSenderEmail('info@egypt-excursionsonline.com', domain, fallback)).toBe('info@egypt-excursionsonline.com');
  });

  it('replaces a brand domain the sending domain cannot sign for', () => {
    expect(alignedSenderEmail('noreply@luxorexcursions.com', domain, fallback)).toBe(fallback);
    expect(alignedSenderEmail('noreply@sharmausfluege.de', domain, fallback)).toBe(fallback);
  });

  it('does not treat a look-alike suffix as the same domain', () => {
    expect(alignedSenderEmail('noreply@fake-egypt-excursionsonline.com', domain, fallback)).toBe(fallback);
    expect(alignedSenderEmail('noreply@excursionsonline.com', domain, fallback)).toBe(fallback);
  });

  it('falls back for a missing or malformed address', () => {
    expect(alignedSenderEmail(undefined, domain, fallback)).toBe(fallback);
    expect(alignedSenderEmail('', domain, fallback)).toBe(fallback);
    expect(alignedSenderEmail('no-at-sign', domain, fallback)).toBe(fallback);
    expect(alignedSenderEmail('a@booking.egypt-excursionsonline.com>, x@evil.example', domain, fallback)).toBe(fallback);
  });
});

describe('sendEmail sender', () => {
  it('sends a brand message from the verified address under the brand’s name', async () => {
    await sendEmail({
      to: 'traveller@example.com',
      subject: 'Booking Confirmed',
      html: '<p>ok</p>',
      type: 'booking-confirmation',
      fromName: 'Luxor Excursions',
      fromEmail: 'noreply@luxorexcursions.com',
    });

    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockCreate.mock.calls[0][0]).toBe('booking.egypt-excursionsonline.com');
    expect(message().from).toBe('Luxor Excursions <noreply@booking.egypt-excursionsonline.com>');
  });

  it('uses the configured default when no brand address is given', async () => {
    await sendEmail({ to: 'ops@example.com', subject: 's', html: 'h', type: 'admin-booking-alert', fromName: 'El Gouna Excursions' });
    expect(message().from).toBe('El Gouna Excursions <noreply@booking.egypt-excursionsonline.com>');
  });

  it('keeps an aligned address a caller asks for', async () => {
    await sendEmail({ to: 'ops@example.com', subject: 's', html: 'h', type: 't', fromEmail: 'info@egypt-excursionsonline.com' });
    expect(message().from).toBe('Excursions Online <info@egypt-excursionsonline.com>');
  });

  it('cannot inject a header through the display name', async () => {
    await sendEmail({ to: 'ops@example.com', subject: 's', html: 'h', type: 't', fromName: 'Brand\r\nBcc: x@evil.example' });
    expect(String(message().from)).not.toMatch(/[\r\n]/);
  });

  it('keeps an explicit reply-to', async () => {
    await sendEmail({ to: 'ops@example.com', subject: 's', html: 'h', type: 't', replyTo: 'info@luxorexcursions.com' });
    expect(message()['h:Reply-To']).toBe('info@luxorexcursions.com');
  });

  it('refuses to send without a sending domain', async () => {
    delete process.env.MAILGUN_DOMAIN;
    await expect(sendEmail({ to: 'ops@example.com', subject: 's', html: 'h', type: 't' })).rejects.toThrow('MAILGUN_DOMAIN');
    expect(mockCreate).not.toHaveBeenCalled();
  });
});

describe('where an answer goes', () => {
  const mail = { to: 'guest@example.com', subject: 'Your booking', html: '<p>Hello</p>', type: 'unit' };

  it('is the inbox the contact form is delivered to, for every mail to a guest', async () => {
    process.env.ADMIN_NOTIFICATION_EMAIL = ' ops@example.com ';
    await sendEmail(mail);
    await sendPasswordResetEmail('guest@example.com', 'https://example.com/reset');
    expect(mockCreate.mock.calls.map(([, sent]) => sent['h:Reply-To'])).toEqual(['ops@example.com', 'ops@example.com']);
  });

  it('stays the guest on the team copy of a contact message', async () => {
    process.env.ADMIN_NOTIFICATION_EMAIL = 'ops@example.com';
    await sendContactFormEmail({ name: 'Amira', fromEmail: 'guest@example.com', message: 'Hello' });
    expect(message()['h:Reply-To']).toBe('guest@example.com');
  });

  it.each([undefined, '', 'undefined', 'not-an-address', 'a@b.c, d@e.f'])('never blocks a mail or sends a broken header when the setting is %p', async (value) => {
    if (value === undefined) delete process.env.ADMIN_NOTIFICATION_EMAIL;
    else process.env.ADMIN_NOTIFICATION_EMAIL = value;
    await sendEmail(mail);
    expect(message()).not.toHaveProperty('h:Reply-To');
  });
});
