/** @jest-environment node */
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

const create = jest.fn();
jest.mock('mailgun.js', () => jest.fn().mockImplementation(() => ({ client: () => ({ messages: { create } }) })));

import Booking from '@/lib/models/Booking';
import Tenant from '@/lib/models/Tenant';
import Tour from '@/lib/models/Tour';
import TripMailOptOut from '@/lib/models/TripMailOptOut';
import User from '@/lib/models/user';
import { EmailService } from '@/lib/email/emailService';
import { hashGuestAddress, readUnsubscribeToken } from '@/lib/email/tripMailOptOut';
import { TRIP_MAIL_SITES } from '@/lib/email/tripMailSites';
import { sendTripCompletionEmails, sendTripReminders } from '@/lib/jobs/emailJobs';

let server: MongoMemoryServer;
const env = { ...process.env };
const ID = () => new mongoose.Types.ObjectId();
const [amira, omar, trip] = [ID(), ID(), ID()];
const day = (offset: number) => { const date = new Date(); date.setDate(date.getDate() + offset); date.setHours(12, 0, 0, 0); return date; };
const booked = (tenantId: string | undefined, user: unknown, offset: number, more = {}) => ({
  _id: ID(), ...(tenantId ? { tenantId } : {}), user, tour: trip, date: day(offset), time: '09:00', status: 'Confirmed', bookingReference: `R-${ID()}`, ...more,
});
const add = async (...rows: ReturnType<typeof booked>[]) => { await Booking.collection.insertMany(rows as never); return rows; };
type Mail = Record<string, string> & { to: string[] };
const mails = () => create.mock.calls.map(([, mail]) => mail as Mail);

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  Object.assign(process.env, {
    MONGODB_URI: server.getUri('tripmails'), JWT_SECRET: 'unit-test-only-secret-of-enough-length',
    MAILGUN_API_KEY: 'unit-test', MAILGUN_DOMAIN: 'mail.example.test',
  });
  await mongoose.connect(process.env.MONGODB_URI!);
  await User.collection.insertMany([{ _id: amira, email: 'amira@example.test', firstName: 'Amira' }, { _id: omar, email: 'omar@example.test', firstName: 'Omar' }] as never);
  await Tour.collection.insertOne({ _id: trip, title: 'Blue Hole Day', slug: 'blue-hole-day', tenantId: 'dahab-excursions' } as never);
  await Tenant.collection.insertMany([
    { tenantId: 'dahab-excursions', slug: 'dahab', name: 'Dahab Excursions', domain: 'dahabexcursions.com', branding: { primaryColor: '#9ABBDE' } },
    { tenantId: 'cairo-excursions-online', slug: 'cairo', name: 'Cairo Excursions', domain: 'cairoexcursionsonline.com', branding: { primaryColor: '#0F73BA' } },
  ] as never);
}, 60_000);
afterAll(async () => { await mongoose.disconnect(); await server?.stop(); process.env = env; }, 60_000);
beforeEach(async () => {
  for (const model of [Booking, TripMailOptOut]) await model.collection.deleteMany({});
  create.mockReset().mockResolvedValue({ id: 'x' });
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

it('covers the ten English sites and no other', () => {
  expect(TRIP_MAIL_SITES).toHaveLength(10);
  expect(TRIP_MAIL_SITES.join()).not.toMatch(/ausfluege|default/);
});

it('gives the reminder a way to stop it, on the brand’s own site, in the mail and for the mail program', async () => {
  const [row] = await add(booked('dahab-excursions', amira, 1));
  expect(await sendTripReminders()).toMatchObject({ success: true, matched: 1, sent: 1 });
  const [mail] = mails();
  const [, link, token] = /<(https:\/\/dahabexcursions\.com\/api\/unsubscribe\/(\w[\w-]+))>/.exec(mail['h:List-Unsubscribe'])!;
  expect(mail['h:List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
  expect(readUnsubscribeToken(token)).toBe(String(row._id));
  expect(mail.html).toContain(link.replace('/api/', '/'));
  expect(mail.html).toContain(`https://dahabexcursions.com/booking/verify/${row.bookingReference}`);
  expect(mail.html).not.toMatch(/28°C|undefined|href="\/|href=""/);
});

it('and the after-trip mail too, with nothing made up in it', async () => {
  await add(booked('cairo-excursions-online', omar, -1));
  expect(await sendTripCompletionEmails()).toMatchObject({ sent: 1 });
  const [mail] = mails();
  expect(mail['h:List-Unsubscribe']).toMatch(/^<https:\/\/cairoexcursionsonline\.com\/api\/unsubscribe\//);
  expect(mail.html).toMatch(/href="https:\/\/cairoexcursionsonline\.com\/blue-hole-day\?review(=|&#x3D;)true"/);
  expect(mail.html).not.toMatch(/\$75|\$120|share-photos|undefined|href="\/|href=""/);
});

it('does not write to a guest who stopped them on that site, and still does on another', async () => {
  await TripMailOptOut.collection.insertOne({ tenantId: 'dahab-excursions', emailHash: hashGuestAddress('amira@example.test') } as never);
  await add(booked('dahab-excursions', amira, 1), booked('dahab-excursions', omar, 1), booked('cairo-excursions-online', amira, 1));
  expect(await sendTripReminders()).toMatchObject({ matched: 3, sent: 2, optedOut: 1, failed: 0 });
  expect(mails().map((mail) => [mail.to[0], mail.from.split(' <')[0]]).sort()).toEqual([
    ['amira@example.test', 'Cairo Excursions'], ['omar@example.test', 'Dahab Excursions'],
  ]);
});

it('writes nothing when it cannot tell whether the guest stopped them, and tries again next time', async () => {
  await add(booked('dahab-excursions', amira, 1));
  const read = jest.spyOn(TripMailOptOut, 'exists').mockImplementation((() => Promise.reject(new Error('away'))) as never);
  expect(await sendTripReminders()).toMatchObject({ success: false, sent: 0, failed: 1 });
  expect(create).not.toHaveBeenCalled();
  read.mockRestore();
  expect(await sendTripReminders()).toMatchObject({ sent: 1 });
});

it('leaves the main site’s and the German sites’ guests, other days and unconfirmed bookings alone', async () => {
  await add(
    booked(undefined, amira, 1), booked('default', amira, 1), booked('hurghada-ausfluege', amira, 1),
    booked('dahab-excursions', amira, 2), booked('dahab-excursions', amira, 1, { status: 'Cancelled' }),
  );
  expect(await sendTripReminders()).toMatchObject({ matched: 0, sent: 0 });
  expect(create).not.toHaveBeenCalled();
});

it('writes once however often it runs, and again only when the mail did not go', async () => {
  await add(booked('dahab-excursions', amira, 1));
  create.mockRejectedValueOnce(new Error('provider away'));
  expect(await sendTripReminders()).toMatchObject({ success: false, failed: 1 });
  const both = await Promise.all([sendTripReminders(), sendTripReminders()]);
  expect(both.reduce((sum, result) => sum + result.sent, 0)).toBe(1);
  expect(await sendTripReminders()).toMatchObject({ matched: 0 });
  expect(create).toHaveBeenCalledTimes(2);
});

it('never puts the link in a booking confirmation, change or cancellation', async () => {
  const data = { customerName: 'A', customerEmail: 'amira@example.test', tourTitle: 'T', bookingDate: 'D', bookingId: 'R-1' } as never;
  await EmailService.sendCancellationConfirmation(data);
  await EmailService.sendBookingStatusUpdate(data);
  await EmailService.sendPaymentConfirmation(data);
  await EmailService.sendBookingConfirmation(data);
  expect(mails()).toHaveLength(4);
  for (const mail of mails()) expect(JSON.stringify([Object.keys(mail), mail.html])).not.toMatch(/unsubscribe/i);
}, 30_000);
