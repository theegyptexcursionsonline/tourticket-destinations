/** @jest-environment node */
// A guest booking whose account's address was never proven: the account must not see it, because a
// stranger may have opened that account. Once the address is proven it is there. Real sign-in check,
// real database engine.
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { NextRequest } from 'next/server';
import { MongoMemoryServer } from 'mongodb-memory-server';

jest.mock('jose', () => (process as unknown as {
  getBuiltinModule: (id: 'module') => typeof import('node:module');
}).getBuiltinModule('module').createRequire(__filename)('jose'));
const mockMail = jest.fn(async () => undefined);
jest.mock('@/lib/email/emailService', () => ({ EmailService: new Proxy({}, { get: () => mockMail }) }));
jest.mock('@/lib/tenant', () => ({ ...jest.requireActual('@/lib/tenant'), getTenantFromRequest: async () => 'makadi-bay' }));
jest.mock('@/lib/firebase/admin', () => ({ verifyFirebaseToken: async () => ({ success: false }), getFirebaseUser: async () => ({ success: false }) }));

import dbConnect from '@/lib/dbConnect';
import { signToken } from '@/lib/jwt';
import User from '@/lib/models/user';
import Booking from '@/lib/models/Booking';
import { addressMarks, bookingGuestName, bookingGuestPhone, bookingsOfAccount, SIGN_IN_FIELDS } from '@/lib/bookings/accountBookings';
import { GET as myBookings } from '@/app/api/user/bookings/route';
import { GET as bookingList } from '@/app/api/bookings/route';
import { GET as oneBooking } from '@/app/api/bookings/[id]/route';
import { POST as cancel } from '@/app/api/bookings/[id]/cancel/route';
import { POST as review } from '@/app/api/tours/[tourId]/reviews/route';

jest.setTimeout(60_000);
let server: MongoMemoryServer;
let count = 0;
const tourId = new mongoose.Types.ObjectId();
beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri('account-bookings');
  process.env.JWT_SECRET = 'account-bookings-secret-that-is-long-enough-0123456789';
  for (const name of ['log', 'error', 'warn'] as const) jest.spyOn(console, name).mockImplementation(() => undefined);
  await dbConnect();
  await mongoose.connection.collection('tours').insertOne({ _id: tourId, tenantId: 'makadi-bay', title: 'Boat trip', slug: 'boat-trip', isPublished: true });
}, 120_000);
afterAll(async () => { await mongoose.disconnect(); await server.stop(); }, 120_000);

const GUEST = { name: 'Real Guest', by: 'guest' } as const;
async function account(emailVerified?: boolean) {
  const user = await User.create({ firstName: 'Test', lastName: 'Guest', email: `guest-${count += 1}@example.test`, role: 'customer', password: 'somebody-typed-this', emailVerified } as never);
  return { user, id: user._id as mongoose.Types.ObjectId, bearer: await signToken({ sub: String(user._id), scope: 'customer' }) };
}
async function booking(user: mongoose.Types.ObjectId, extra: Record<string, unknown> = {}) {
  const { insertedId } = await Booking.collection.insertOne({ user, tour: tourId, tenantId: 'makadi-bay', bookingReference: `QA-${count += 1}`, status: 'Confirmed', date: new Date('2026-01-02'), time: '09:00', guests: 1, totalPrice: 50, createdAt: new Date(), ...extra } as never);
  return insertedId as unknown as mongoose.Types.ObjectId;
}
const ask = (route: string, bearer: string, method = 'GET', body?: unknown) => new NextRequest(`https://brand.example${route}`, { method, headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
const seen = async (bearer: string) => {
  const mine = await (await myBookings(ask('/api/user/bookings', bearer))).json();
  const list = await (await bookingList(ask('/api/bookings', bearer))).json();
  const ids = (rows: Array<{ _id: string }>) => rows.map((row) => String(row._id)).sort();
  expect(ids(list.data ?? list.bookings)).toEqual(ids(mine.data));
  return ids(mine.data);
};
const open = async (id: mongoose.Types.ObjectId, bearer: string) => (await oneBooking(ask(`/api/bookings/${id}`, bearer), { params: Promise.resolve({ id: String(id) }) })).status;
const cancelStatus = async (id: mongoose.Types.ObjectId, bearer: string) => (await cancel(ask(`/api/bookings/${id}/cancel`, bearer, 'POST', {}), { params: Promise.resolve({ id: String(id) }) })).status;
const reviewStatus = async (bearer: string) => (await review(ask(`/api/tours/${tourId}/reviews`, bearer, 'POST', { rating: 5, title: 'Lovely day', comment: 'A lovely day on the water.' }), { params: Promise.resolve({ tourId: String(tourId) }) })).status;

it('an account whose address nobody proved does not see, open, cancel or review a guest booking', async () => {
  const { id, bearer } = await account();
  const marked = await booking(id, addressMarks({ _id: id, password: 'set' }, GUEST));
  const before = await Booking.collection.findOne({ _id: marked });
  expect(await seen(bearer)).toEqual([]);
  expect([await open(marked, bearer), await cancelStatus(marked, bearer), await reviewStatus(bearer)]).toEqual([404, 404, 403]);
  expect(await Booking.collection.findOne({ _id: marked })).toEqual(before);
  expect(mockMail).not.toHaveBeenCalled();
});

it('sees it as soon as the address is proven, with nothing done to the booking', async () => {
  const { id, bearer } = await account();
  const marked = await booking(id, addressMarks({ _id: id, password: 'set' }, GUEST));
  await User.updateOne({ _id: id }, { $set: { emailVerified: true } });
  expect(await seen(bearer)).toEqual([String(marked)]);
  expect(await open(marked, bearer)).toBe(200);
});

// One table, the same on the main site and in the app's service: name, record, then what is seen
// with the address unconfirmed, unconfirmed with the undo switch on, and confirmed.
const TABLE: Array<[string, Record<string, unknown>, boolean, boolean, boolean]> = [
  ['no record (older)', {}, false, true, true],
  ['made as a guest', { bookedAs: 'guest' }, false, true, true],
  ['made by staff', { bookedAs: 'staff' }, false, true, true],
  ['made while signed in', { bookedAs: 'signed_in' }, true, true, true],
  ['guest, waiting', { bookedAs: 'guest', awaitingAddressProof: true }, false, false, true],
  ['signed in, waiting', { bookedAs: 'signed_in', awaitingAddressProof: true }, false, false, true],
];
afterEach(() => { delete process.env.SHOW_UNRECORDED_BOOKINGS; });
it.each([
  ['unconfirmed', undefined, undefined, 2],
  ['recorded as unconfirmed', false, undefined, 2],
  ['unconfirmed, switch on', undefined, 'true', 3],
  ['unconfirmed, switch set to something else', undefined, '1', 2],
  ['confirmed', true, undefined, 4],
] as const)('%s: exactly the right bookings are listed, opened and cancelled', async (_name, emailVerified, undo, column) => {
  if (undo) process.env.SHOW_UNRECORDED_BOOKINGS = undo;
  const { id, bearer } = await account(emailVerified);
  const other = await account(true);
  const rows: Array<{ name: string; one: mongoose.Types.ObjectId; shown: boolean }> = [];
  for (const row of TABLE) rows.push({ name: row[0], one: await booking(id, row[1]), shown: row[column] as boolean });
  const foreign = await booking(other.id, { bookedAs: 'signed_in' });
  const before = await Booking.collection.find({}).toArray();
  expect(await seen(bearer)).toEqual(rows.filter((row) => row.shown).map((row) => String(row.one)).sort());
  expect([await open(foreign, bearer), await cancelStatus(foreign, bearer)]).toEqual([404, 403]);
  for (const { name, one, shown } of rows) {
    expect([name, await open(one, bearer)]).toEqual([name, shown ? 200 : 404]);
    if (!shown) expect([name, await cancelStatus(one, bearer)]).toEqual([name, 404]);
  }
  expect(await Booking.collection.find({}).toArray()).toEqual(before);
  expect(mockMail).not.toHaveBeenCalled();
});

it('the undo switch reaches the live functions', () => {
  expect(fs.readFileSync('netlify.toml', 'utf8')).toContain('"SHOW_UNRECORDED_BOOKINGS"');
});

it('marks a booking only when somebody else could have opened the account', () => {
  const opened = { _id: 'a1', role: 'customer', password: 'set' };
  const waits = { bookedAs: 'guest', awaitingAddressProof: true, bookedForName: 'Real Guest' };
  expect(addressMarks(opened, GUEST)).toEqual(waits);
  expect(addressMarks({ ...opened, emailVerified: false }, { ...GUEST, signedInAccountId: 'b2' })).toEqual(waits);
  expect(addressMarks({ _id: 'a1', firebaseUid: 'uid' }, GUEST)).toEqual(waits);
  expect(addressMarks(opened, { name: ' Real Guest ', by: 'staff' })).toEqual({ ...waits, bookedAs: 'staff' });
  expect(addressMarks(opened, { ...GUEST, signedInAccountId: 'a1' })).toEqual({ bookedAs: 'signed_in' });
  expect(addressMarks({ ...opened, emailVerified: true }, GUEST)).toEqual({ bookedAs: 'guest' });
  // Nobody can sign in to these, or they are staff, exactly as on the main site.
  expect(addressMarks({ _id: 'a1', role: 'customer' }, GUEST)).toEqual({ bookedAs: 'guest' });
  expect(addressMarks({ ...opened, role: 'admin' }, GUEST)).toEqual({ bookedAs: 'guest' });
});

it('the account is read with the fields the mark needs', async () => {
  const { id } = await account();
  const read = await User.findById(id).select(SIGN_IN_FIELDS);
  expect(addressMarks(read as never, GUEST).awaitingAddressProof).toBe(true);
});

it('a stranger’s name and phone do not stand in for the guest’s', () => {
  const stranger = { firstName: 'Mallory', lastName: 'Stranger', phone: '+1000' };
  const marked = addressMarks({ _id: 'a1', password: 'set' }, GUEST);
  expect([bookingGuestName(marked, stranger), bookingGuestPhone(marked, stranger)]).toEqual(['Real Guest', undefined]);
  expect([bookingGuestName({}, stranger), bookingGuestPhone({}, stranger)]).toEqual(['Mallory Stranger', '+1000']);
  expect(bookingGuestPhone({ ...marked, customerPhone: '+2000' }, stranger)).toBe('+2000');
});

// The main site and the app read these very names from the same database (lib/bookings/addressOwner.ts
// and src/utils/ownBookings.ts there). A new name here would switch the rule off there, silently.
it('the shared field names and values stay exactly as the main site and the app know them', async () => {
  const { id } = await account();
  const marks = { ...addressMarks({ _id: id, password: 'set' }, GUEST), finishedByPaymentEvent: true };
  expect(marks).toStrictEqual({ awaitingAddressProof: true, bookedForName: 'Real Guest', bookedAs: 'guest', finishedByPaymentEvent: true });
  expect(bookingsOfAccount({ _id: 'a1' })).toStrictEqual({ user: 'a1', bookedAs: 'signed_in', awaitingAddressProof: { $ne: true } });
  expect(bookingsOfAccount({ _id: 'a1', emailVerified: true })).toStrictEqual({ user: 'a1' });
  // The model keeps them: a field it does not know is dropped without a word.
  const saved = new Booking({ user: id, tour: tourId, ...marks });
  await Booking.collection.insertOne(saved.toObject() as never);
  expect(await Booking.collection.findOne({ _id: saved._id as never })).toMatchObject(marks);
  expect((Booking.schema.path('bookedAs') as unknown as { enumValues: string[] }).enumValues).toEqual(['signed_in', 'guest', 'staff']);
});

it('every place that writes a booking for an address uses the mark', () => {
  const walk = (folder: string): string[] => fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => (entry.name === '__tests__' ? [] : entry.isDirectory() ? walk(path.join(folder, entry.name)) : /\.ts$/.test(entry.name) ? [path.join(folder, entry.name)] : []));
  const writers = [...walk('app/api'), ...walk('lib')].filter((file) => /\bBooking\.(create|insertMany)\(\s*[[{]|new Booking\(/.test(fs.readFileSync(file, 'utf8')));
  expect(writers.length).toBeGreaterThanOrEqual(3);
  // The sample booking belongs to the staff member who asks for it.
  const missing = writers.filter((file) => file !== 'app/api/create-sample-booking/route.ts' && !/user: (user|\(user as any\))\._id,\s*\.\.\.addressMarks\(/.test(fs.readFileSync(file, 'utf8')));
  expect(missing).toEqual([]);
  // Without the sign-in fields every account looks like one nobody can open.
  for (const file of writers.filter((name) => name !== 'app/api/create-sample-booking/route.ts')) {
    const lookups = fs.readFileSync(file, 'utf8').match(/User\.findOne\(\{ email[^;]*;/g) ?? [];
    expect([file, lookups.length > 0, lookups.every((lookup) => lookup.includes('.select(SIGN_IN_FIELDS)'))]).toEqual([file, true, true]);
  }
});
