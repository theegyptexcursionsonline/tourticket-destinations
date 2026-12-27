/** @jest-environment node */
// The guest confirms the address of their account with a mailed link. Real sign-in check, real
// database engine, real limiter; the mail sender is a stand-in, so nothing is ever sent.
import mongoose from 'mongoose';
import { NextRequest } from 'next/server';
import { MongoMemoryServer } from 'mongodb-memory-server';

jest.mock('jose', () => (process as unknown as {
  getBuiltinModule: (id: 'module') => typeof import('node:module');
}).getBuiltinModule('module').createRequire(__filename)('jose'));
type Mail = { to: string; subject: string; html: string; fromName?: string };
const mockSent: Mail[] = [];
let mockMailWorks = true;
jest.mock('@/lib/mailgun', () => ({ sendEmail: async (mail: Mail) => { if (!mockMailWorks) throw new Error('down'); mockSent.push(mail); } }));
jest.mock('next-intl/server', () => ({
  getTranslations: async ({ locale, namespace }: { locale: string; namespace: string }) => {
    const words = namespace.split('.').reduce<any>((at, key) => at[key], jest.requireActual(`@/messages/${locale}.json`));
    return (key: string, values: Record<string, unknown> = {}) => String(words[key]).replace(/\{(\w+)\}/g, (_all, name) => String(values[name]));
  },
}));
jest.mock('@/lib/tenant', () => ({
  ...jest.requireActual('@/lib/tenant'),
  getTenantFromRequest: async () => 'makadi-bay',
  getTenantConfig: async () => ({ tenantId: 'makadi-bay', name: 'Makadi <Bay>', domain: 'makadi.example' }),
}));
jest.mock('@/lib/firebase/admin', () => ({ verifyFirebaseToken: async () => ({ success: false }), getFirebaseUser: async () => ({ success: false }) }));

import dbConnect from '@/lib/dbConnect';
import { signToken } from '@/lib/jwt';
import User from '@/lib/models/user';
import Booking from '@/lib/models/Booking';
import { locales, defaultLocale } from '@/i18n/config';
import { POST as requestLink } from '@/app/api/auth/confirm-email/request/route';
import { POST as confirm } from '@/app/api/auth/confirm-email/route';
import { GET as myBookings } from '@/app/api/user/bookings/route';
import { GET as bookingList } from '@/app/api/bookings/route';

jest.setTimeout(60_000);
let server: MongoMemoryServer;
let count = 0;
let consoleOutput: jest.SpyInstance[];
const tourId = new mongoose.Types.ObjectId();
beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri('confirm-email');
  process.env.JWT_SECRET = 'confirm-email-secret-that-is-long-enough-0123456789';
  consoleOutput = (['log', 'error', 'warn'] as const).map((name) => jest.spyOn(console, name).mockImplementation(() => undefined));
  await dbConnect();
  await mongoose.connection.collection('tours').insertOne({ _id: tourId, tenantId: 'makadi-bay', title: 'Boat trip', slug: 'boat-trip', isPublished: true });
}, 120_000);
afterAll(async () => { delete process.env.NEXT_PUBLIC_CUSTOMER_ACCOUNTS_ENABLED; await mongoose.disconnect(); await server.stop(); }, 120_000);
beforeEach(() => { process.env.NEXT_PUBLIC_CUSTOMER_ACCOUNTS_ENABLED = 'true'; mockSent.length = 0; mockMailWorks = true; });

async function account(extra: Record<string, unknown> = {}) {
  const user = await User.create({ firstName: 'Test', lastName: 'Guest', email: `guest-${count += 1}@example.test`, role: 'customer', password: 'somebody-typed-this', ...extra } as never);
  return { id: user._id as mongoose.Types.ObjectId, email: user.email, bearer: await signToken({ sub: String(user._id), scope: 'customer' }) };
}
type Account = Awaited<ReturnType<typeof account>>;
const call = (route: typeof confirm, path: string, bearer: string | null, body?: unknown, agent = `test-${count += 1}`) => route(new NextRequest(`https://other.example${path}`, {
  method: 'POST',
  headers: { ...(bearer ? { authorization: `Bearer ${bearer}` } : {}), 'content-type': 'application/json', 'user-agent': agent },
  body: JSON.stringify(body ?? {}),
}));
const ask = (guest: Account, body?: unknown, agent?: string) => call(requestLink, '/api/auth/confirm-email/request', guest.bearer, body, agent);
const press = (guest: Account, token: unknown) => call(confirm, '/api/auth/confirm-email', guest.bearer, { token });
const tokenIn = (mail: Mail) => mail.html.match(/#token=([a-f0-9]{64})"/)![1];
const isConfirmed = async (guest: Account) => (await User.findById(guest.id).lean())!.emailVerified;
const refusal = async (response: Response) => [response.status, await response.json()];
const INVALID = [400, { success: false, code: 'LINK_INVALID' }];
async function linkFor(guest: Account) {
  expect((await ask(guest)).status).toBe(200);
  return tokenIn(mockSent.at(-1)!);
}

it('from the message to the bookings: unconfirmed, link, confirmed, earlier bookings there', async () => {
  const guest = await account();
  await Booking.collection.insertOne({ user: guest.id, tour: tourId, tenantId: 'makadi-bay', bookingReference: 'QA-EARLIER', status: 'Confirmed', date: new Date('2026-01-02'), time: '09:00', guests: 1, totalPrice: 50, createdAt: new Date() } as never);
  const look = async () => {
    const at = (path: string) => new NextRequest(`https://brand.example${path}`, { headers: { authorization: `Bearer ${guest.bearer}` } });
    const mine = await (await myBookings(at('/api/user/bookings'))).json();
    const list = await (await bookingList(at('/api/bookings'))).json();
    return [mine.addressConfirmed, mine.data.length, list.addressConfirmed, list.data.length];
  };
  // Told only that the address is unconfirmed, never that something waits.
  expect(await look()).toEqual([false, 0, false, 0]);
  const token = await linkFor(guest);
  expect(mockSent[0].to).toBe(guest.email);
  expect(await (await press(guest, token)).json()).toEqual({ success: true });
  expect(await look()).toEqual([true, 1, true, 1]);
});

it('keeps only a fingerprint of the link, and nothing of it in the log', async () => {
  const guest = await account();
  const token = await linkFor(guest);
  expect(JSON.stringify(await User.collection.findOne({ _id: guest.id }))).not.toContain(token);
  expect(JSON.stringify(consoleOutput.map((spy) => spy.mock.calls))).not.toContain(token);
  await press(guest, token);
  expect(await User.collection.findOne({ _id: guest.id })).not.toHaveProperty('emailConfirmTokenHash');
});

it('an expired link does nothing', async () => {
  const guest = await account();
  const token = await linkFor(guest);
  const stored = (await User.collection.findOne({ _id: guest.id }))!.emailConfirmExpires as Date;
  expect(Math.round((stored.getTime() - Date.now()) / 60_000)).toBe(60);
  await User.collection.updateOne({ _id: guest.id }, { $set: { emailConfirmExpires: new Date(Date.now() - 1) } });
  expect(await refusal(await press(guest, token))).toEqual(INVALID);
  expect(await isConfirmed(guest)).toBe(false);
});

it('a used link cannot confirm the address a second time, and pressing it twice is no fault', async () => {
  const guest = await account();
  const token = await linkFor(guest);
  expect((await Promise.all([press(guest, token), press(guest, token)])).map((r) => r.status)).toEqual([200, 200]);
  expect((await press(guest, token)).status).toBe(200);
  // Unconfirmed again by the team: the old link stays dead.
  await User.collection.updateOne({ _id: guest.id }, { $set: { emailVerified: false } });
  expect(await refusal(await press(guest, token))).toEqual(INVALID);
});

it('another person’s link confirms neither account', async () => {
  const [stranger, owner] = [await account(), await account()];
  const token = await linkFor(owner);
  expect(await refusal(await press(stranger, token))).toEqual(INVALID);
  expect([await isConfirmed(stranger), await isConfirmed(owner)]).toEqual([false, false]);
  expect((await press(owner, token)).status).toBe(200);
});

it('the mailbox owner cannot open a stranger’s account by pressing a link they never asked for', async () => {
  const stranger = await account();
  const token = await linkFor(stranger);
  expect(await refusal(await call(confirm, '/api/auth/confirm-email', null, { token }))).toEqual([401, { success: false, code: 'SIGN_IN' }]);
  expect(await isConfirmed(stranger)).toBe(false);
});

it('a newer link ends the older one, and a changed address ends both', async () => {
  const guest = await account();
  const first = await linkFor(guest);
  const second = await linkFor(guest);
  expect(await refusal(await press(guest, first))).toEqual(INVALID);
  await User.collection.updateOne({ _id: guest.id }, { $set: { email: `moved-${guest.email}` } });
  expect(await refusal(await press(guest, second))).toEqual(INVALID);
});

it.each([['nothing', undefined], ['words', 'hello'], ['an object', { $ne: null }], ['an invented one', 'a'.repeat(64)]])('refuses %s with the same answer', async (_name, token) => {
  const guest = await account();
  await linkFor(guest);
  expect(await refusal(await press(guest, token))).toEqual(INVALID);
});

it('an account gets three mails an hour, whoever asks', async () => {
  const guest = await account();
  for (let round = 0; round < 3; round += 1) expect((await ask(guest)).status).toBe(200);
  const refused = await ask(guest);
  expect([refused.status, (await refused.json()).code, Number(refused.headers.get('retry-after')) > 0]).toEqual([429, 'RATE_LIMITED', true]);
  expect(mockSent).toHaveLength(3);
});

it('one visitor cannot send from many accounts', async () => {
  const statuses: number[] = [];
  for (let round = 0; round < 11; round += 1) statuses.push((await ask(await account(), {}, 'one-visitor')).status);
  expect(statuses).toEqual([...Array(10).fill(200), 429]);
});

it('guessing a link is limited', async () => {
  const guest = await account();
  await linkFor(guest);
  const statuses: number[] = [];
  for (let round = 0; round < 11; round += 1) statuses.push((await press(guest, String(round).padStart(64, '0'))).status);
  expect(statuses.at(-1)).toBe(429);
});

it('never says whether an address has an account: no address is read, and a visitor learns nothing', async () => {
  const known = await account();
  const answers = await Promise.all([known.email, 'nobody@example.test'].map(async (email) => refusal(await call(requestLink, '/api/auth/confirm-email/request', null, { email }))));
  expect(answers[0]).toEqual([401, { success: false, code: 'SIGN_IN' }]);
  expect(answers[1]).toEqual(answers[0]);
  // A signed-in guest cannot have it mailed anywhere but to their own address either.
  const guest = await account();
  await ask(guest, { email: known.email, to: known.email });
  expect(mockSent.map((mail) => mail.to)).toEqual([guest.email]);
});

it('says so when the mail could not be sent, and leaves no live link', async () => {
  const guest = await account();
  mockMailWorks = false;
  expect(await refusal(await ask(guest))).toEqual([503, { success: false, code: 'NOT_SENT' }]);
  expect(await User.collection.findOne({ _id: guest.id })).not.toHaveProperty('emailConfirmTokenHash');
});

it('sends nothing to an account that is confirmed already', async () => {
  const guest = await account({ emailVerified: true });
  expect(await (await ask(guest)).json()).toEqual({ success: true, confirmed: true });
  expect(mockSent).toEqual([]);
});

it('staff and switched-off accounts have no way in', async () => {
  for (const extra of [{ role: 'admin' }, { isActive: false }]) {
    const other = await account(extra);
    expect([(await ask(other)).status, (await press(other, 'a'.repeat(64))).status]).toEqual([401, 401]);
  }
  expect(mockSent).toEqual([]);
});

it('while accounts are paused it answers "paused", sends nothing and confirms nothing', async () => {
  const guest = await account();
  const token = await linkFor(guest);
  mockSent.length = 0;
  delete process.env.NEXT_PUBLIC_CUSTOMER_ACCOUNTS_ENABLED;
  for (const response of [await ask(guest), await press(guest, token)]) {
    expect([response.status, (await response.json()).code]).toEqual([503, 'ACCOUNTS_PAUSED']);
  }
  expect([mockSent.length, await isConfirmed(guest)]).toEqual([0, false]);
});

it.each([...locales])('the mail is written in the site’s language (%s) and leads to the brand’s own site', async (locale) => {
  const guest = await account();
  await ask(guest, { locale });
  const mail = mockSent[0];
  const words = jest.requireActual(`@/messages/${locale}.json`).auth.confirmAddress;
  expect(mail.html).toContain(`>${words.button}</a>`);
  expect(mail.subject).toBe(words.mailSubject.replace('{brand}', 'Makadi <Bay>'));
  expect(mail.html).toContain(`<html lang="${locale}" dir="${locale === 'ar' ? 'rtl' : 'ltr'}">`);
  expect(mail.html).toContain(`href="https://makadi.example${locale === defaultLocale ? '' : `/${locale}`}/confirm-email#token=`);
  expect(mail.html).not.toMatch(/Makadi <Bay>|other\.example|\{\w+\}/);
});

it('an unknown language falls back to the site’s own', async () => {
  const guest = await account();
  await ask(guest, { locale: '../../secret' });
  expect(mockSent[0].html).toContain(`<html lang="${defaultLocale}"`);
});
