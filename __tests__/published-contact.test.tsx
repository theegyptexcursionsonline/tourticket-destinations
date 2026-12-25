/** @jest-environment node */
// Every brand record was filled in with a sample phone number, and two with an
// address on a domain that does not exist. Guests saw them on pages, links,
// structured data and mails. These exact values stay out of all of that, and a
// real number or address appears as soon as it is entered.
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const mockFindOne = jest.fn();
const mockSend = jest.fn();
let mockTenant: Record<string, unknown> | null = null;
let mockLocale = 'en';
jest.mock('@/lib/dbConnect', () => ({ __esModule: true, default: jest.fn(async () => undefined) }));
jest.mock('@/lib/models/Tenant', () => ({ __esModule: true, default: { findOne: (...args: unknown[]) => mockFindOne(...args) } }));
jest.mock('@/lib/mailgun', () => ({ sendEmail: (...args: unknown[]) => mockSend(...args) }));
jest.mock('next/headers', () => ({ headers: async () => new Map([['x-tenant-id', 'brand'], ['host', 'brand.example']]), cookies: async () => ({ get: () => undefined }) }));
jest.mock('@/lib/seo/requestBaseUrl', () => ({ requestBaseUrl: async () => 'https://brand.example' }));
jest.mock('@/contexts/TenantContext', () => ({ useTenant: () => ({ tenant: mockTenant, getLogo: () => '/l.png', getSiteName: () => 'Brand', isFeatureEnabled: () => true }) }));
jest.mock('next-intl', () => ({
  useLocale: () => mockLocale,
  useTranslations: (space?: string) => {
    const all = JSON.parse(jest.requireActual('node:fs').readFileSync(`${process.cwd()}/messages/${mockLocale}.json`, 'utf8'));
    const t = (key: string) => String((space ? `${space}.${key}` : key).split('.').reduce((at, part) => at?.[part], all) ?? key);
    return Object.assign(t, { rich: t, raw: t, has: () => true });
  },
}));
jest.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => <a href={String(href)} className={className}>{children}</a>,
  useRouter: () => ({ push: jest.fn() }), usePathname: () => '/',
}));
jest.mock('@/components/shared/CurrencyLanguageSwitcher', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/Header', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/navigation/InternalLinkBlock', () => ({ __esModule: true, default: () => null }));

import { contactFormUrl, publishedAddress, publishedContact, publishedNumber } from '@/lib/contact/publishedContact';
import { whatsAppLink } from '@/lib/contact/whatsAppLink';
import { clearTenantCache, getTenantEmailBranding, getTenantPublicConfig } from '@/lib/tenant';
import { EmailService } from '@/lib/email/emailService';
import OrganizationSchema from '@/components/schema/OrganizationSchema';
import Footer from '@/components/Footer';
import ContactClientPage from '@/app/[locale]/contact/ContactClientPage';

const SAMPLES = ['+20 100 000 0001', '+20 100 000 0002', '+20 100 000 0003', '+20 100 000 0004', '+20 100 000 0005', '+20 100 000 0006', '+20 100 000 0007', '+20 100 000 0008', '+20 100 000 0009', '+20 100 123 4567', '+201001234567', '00201001234567', '+20 000 000 0000'];
const UNREACHABLE = ['info@cairoausfluege.de', 'support@cairoausfluege.de', 'info@marsaalamexcursions.com', 'Support@MarsaAlamExcursions.com'];
const REAL = { email: 'info@luxorexcursions.com', supportEmail: 'support@luxorexcursions.com', phone: '+20 100 000 0010', whatsapp: '+20 122 345 6789' };
const SAMPLE = { email: 'info@cairoausfluege.de', supportEmail: 'support@cairoausfluege.de', phone: '+20 100 000 0002', whatsapp: '+20 100 000 0002' };
const MADE_UP = /100 ?000 ?000\d|1001234567|@cairoausfluege|marsaalamexcursions\.com|000 000 0000|tours\.com|42255624|excursions\.online/;

const record = (contact: Record<string, string>, domain = 'cairoausfluege.de') => ({ tenantId: 'brand', name: 'Brand', domain, contact, branding: {}, seo: {} });
const found = (value: unknown) => {
  const chain: Record<string, unknown> = {};
  chain.populate = () => chain;
  chain.lean = async () => value;
  mockFindOne.mockImplementation(() => chain);
};

beforeEach(() => {
  jest.clearAllMocks();
  clearTenantCache();
  mockLocale = 'en';
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
});

describe('which details may be shown', () => {
  it.each(SAMPLES)('holds back %s', (value) => {
    expect(publishedNumber(value)).toBe('');
    expect(whatsAppLink(value)).toBeNull();
  });
  it.each(UNREACHABLE)('holds back %s', (value) => expect(publishedAddress(value)).toBe(''));

  it('shows anything else exactly as entered, however close it is', () => {
    for (const value of ['+20 100 000 0010', '+20 100 123 4568', '+20 11 42255624', '0100 000 0001 ext 2']) expect(publishedNumber(value)).toBe(value);
    for (const value of ['info@kairoausfluege.de', 'info@marsaalamexcursions.online', 'info@cairoexcursionsonline.com']) expect(publishedAddress(value)).toBe(value);
    expect(publishedContact(REAL)).toEqual(REAL);
  });

  it('invents nothing when a detail is missing', () => {
    expect(publishedContact(undefined)).toEqual({ email: '', supportEmail: '', phone: '', whatsapp: '' });
    expect(publishedContact({ email: 'info@luxorexcursions.com', supportEmail: '' }).supportEmail).toBe('info@luxorexcursions.com');
  });

  it('points a mail at a contact form on a site that exists', () => {
    expect(contactFormUrl('cairoausfluege.de')).toBe('https://kairoausfluege.de/contact');
    expect(contactFormUrl('https://luxorexcursions.com/')).toBe('https://luxorexcursions.com/contact');
    expect(contactFormUrl('')).toBeUndefined();
  });
});

describe('what a page receives', () => {
  it('drops sample details from the brand settings sent to the browser, and keeps real ones', async () => {
    found(record(SAMPLE));
    expect((await getTenantPublicConfig('brand'))?.contact).toEqual({ email: '', phone: '', whatsapp: '' });
    clearTenantCache();
    found(record(REAL));
    expect((await getTenantPublicConfig('brand'))?.contact).toEqual({ email: REAL.email, phone: REAL.phone, whatsapp: REAL.whatsapp });
  });

  it('leaves them out of the structured data instead of writing a stand-in', async () => {
    found(record(SAMPLE));
    const without = renderToStaticMarkup(await OrganizationSchema());
    expect(without).not.toMatch(/telephone|"email"/);
    expect(without).not.toMatch(MADE_UP);
    clearTenantCache();
    found(record(REAL));
    const withReal = renderToStaticMarkup(await OrganizationSchema());
    expect(withReal).toContain(`"telephone":"${REAL.phone}"`);
    expect(withReal).toContain(`"email":"${REAL.email}"`);
  });

  it.each([
    ['en', 'Contact form'], ['de', 'Kontaktformular'], ['fr', 'Formulaire de contact'],
    ['es', 'Formulario de contacto'], ['ru', 'Форма обратной связи'], ['ar', 'نموذج التواصل'],
  ])('offers the contact form in the footer in %s', (locale, label) => {
    mockLocale = locale;
    mockTenant = { tenantId: 'brand', contact: { email: '', phone: '', whatsapp: '' } };
    const html = renderToStaticMarkup(<Footer />);
    expect(html).toContain(label);
    expect(html).not.toMatch(/href="(tel|mailto):/);
    expect(html).not.toMatch(MADE_UP);
  });

  it('shows a real number and address in the footer, without the extra link', () => {
    mockTenant = { tenantId: 'brand', contact: REAL };
    const html = renderToStaticMarkup(<Footer />);
    expect(html).toContain('href="tel:+201000000010"');
    expect(html).toContain(`href="mailto:${REAL.email}"`);
    expect(html).not.toContain('Contact form');
  });

  it('keeps the form on the contact page and drops only the empty cards', () => {
    mockTenant = { tenantId: 'brand', contact: REAL };
    expect(renderToStaticMarkup(<ContactClientPage />)).toContain('via phone');
    mockTenant = { tenantId: 'brand', contact: { email: REAL.email, phone: '', whatsapp: '' } };
    const html = renderToStaticMarkup(<ContactClientPage />);
    expect(html).toContain('<form');
    expect(html).toContain(`mailto:${REAL.email}`);
    expect(html).not.toMatch(/href="tel:/);
    mockTenant = { tenantId: 'brand', contact: { email: '', phone: '', whatsapp: '' } };
    const neither = renderToStaticMarkup(<ContactClientPage />);
    expect(neither).toContain('<form');
    expect(neither).not.toContain('via phone');
    expect(neither).not.toMatch(/href="(tel|mailto):/);
  });
});

describe('what a mail says', () => {
  const guest = { customerName: 'Guest', customerEmail: 'guest@example.com', tourTitle: 'Day trip', bookingDate: 'Monday', bookingTime: '08:00', bookingId: 'B-1', totalPrice: '$10.00' };
  const mails = async (contact: Record<string, string>) => {
    mockSend.mockClear();
    const brand = record(contact);
    const tenantBranding = getTenantEmailBranding(brand as never, 'https://brand.example');
    const contactNumber = publishedContact(contact).phone || undefined;
    const data = { ...guest, tenantBranding, contactNumber } as never;
    await EmailService.sendPaymentConfirmation(data);
    await EmailService.sendBankTransferInstructions(data);
    await EmailService.sendTripReminder(data);
    await EmailService.sendTripCompletion(data);
    await EmailService.sendCancellationConfirmation(data);
    await EmailService.sendBookingStatusUpdate(data);
    await EmailService.sendWelcomeEmail(data);
    await EmailService.sendBookingConfirmation(data);
    expect(mockSend).toHaveBeenCalledTimes(8);
    return mockSend.mock.calls.map(([mail]) => mail.html as string);
  };

  it('offers the contact form in every guest mail when the brand has only sample details', async () => {
    for (const html of await mails(SAMPLE)) {
      expect(html).toContain('href="https://kairoausfluege.de/contact"');
      expect(html).not.toMatch(MADE_UP);
      expect(html).not.toMatch(/mailto:"|wa\.me\/"|wa\.me\/\+?20100/);
    }
  });

  it('carries a real address and number, and no form link', async () => {
    const all = await mails(REAL);
    for (const html of all) {
      expect(html).toMatch(/mailto:(info|support)@luxorexcursions\.com/);
      expect(html).not.toContain('our contact form');
    }
    expect(all.join('')).toContain(REAL.phone);
  });
});

it('has no other place that falls back to somebody else’s number or address', () => {
  const files: string[] = [];
  const walk = (dir: string) => fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const at = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(at);
    else if (/\.tsx?$/.test(entry.name)) files.push(at);
  });
  ['app', 'components', 'lib', 'contexts'].forEach((dir) => walk(path.join(process.cwd(), dir)));
  const outside = files.filter((file) => !/app\/admin\/|publishedContact\.ts$/.test(file));
  const offenders = outside.filter((file) => /contact\?*\.(?:phone|email|whatsapp|supportEmail)[^\n]*\|\|\s*(?:'[^']+'|"[^"]+")/.test(fs.readFileSync(file, 'utf8')));
  expect(offenders).toEqual([]);
});
