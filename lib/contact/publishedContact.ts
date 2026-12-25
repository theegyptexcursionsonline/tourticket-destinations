/**
 * Contact details that were filled in as samples and never belonged to anybody.
 *
 * Every brand record was set up with one, and guests were shown numbers nobody
 * answers and addresses on domains that do not exist (checked 25 Dec 2026: no
 * such domain). The records stay as they are; these exact values are simply
 * never shown, linked, put in structured data or mailed. Entering a real number
 * or address in the brand's settings makes it appear at once, because only
 * these values are held back.
 */
const SAMPLE_NUMBERS = new Set([
  '201000000001',
  '201000000002',
  '201000000003',
  '201000000004',
  '201000000005',
  '201000000006',
  '201000000007',
  '201000000008',
  '201000000009',
  '201001234567',
  // The storefront's own stand-ins for a brand without a number.
  '201000000000',
  '200000000000',
]);

const UNREACHABLE_ADDRESSES = new Set([
  'info@cairoausfluege.de',
  'support@cairoausfluege.de',
  'info@marsaalamexcursions.com',
  'support@marsaalamexcursions.com',
]);

/** The number as entered, or '' when there is none to give a guest. */
export function publishedNumber(value: string | null | undefined): string {
  const digits = (value ?? '').replace(/\D/g, '').replace(/^00/, '');
  return !digits || SAMPLE_NUMBERS.has(digits) ? '' : (value ?? '');
}

/** The address as entered, or '' when mail to it cannot arrive. */
export function publishedAddress(value: string | null | undefined): string {
  return UNREACHABLE_ADDRESSES.has((value ?? '').trim().toLowerCase()) ? '' : (value ?? '');
}

/**
 * The brand's own contact form, for a mail. The German Cairo record names a
 * domain that does not exist; its site is served at the other spelling.
 */
export function contactFormUrl(domain: string | null | undefined): string | undefined {
  const host = (domain ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!host) return undefined;
  return `https://${host === 'cairoausfluege.de' ? 'kairoausfluege.de' : host}/contact`;
}

type ContactRecord = { email?: string | null; supportEmail?: string | null; phone?: string | null; whatsapp?: string | null };

/** What a page or a mail may say about how to reach a brand. Empty means: offer the contact form. */
export function publishedContact(contact: ContactRecord | null | undefined) {
  const email = publishedAddress(contact?.email);
  return {
    email,
    supportEmail: publishedAddress(contact?.supportEmail) || email,
    phone: publishedNumber(contact?.phone),
    whatsapp: publishedNumber(contact?.whatsapp),
  };
}
