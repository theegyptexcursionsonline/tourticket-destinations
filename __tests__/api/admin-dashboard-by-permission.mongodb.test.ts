/** @jest-environment node */
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { NextRequest } from 'next/server';

const mockAuth = jest.fn();
jest.mock('@/lib/auth/adminAuth', () => ({ requireAdminAuth: () => mockAuth(), canAccessTenant: () => true, tenantForbiddenResponse: jest.fn() }));
// Shared by all colleagues of a site for a minute, as on the live site.
const mockKept = new Map<string, Promise<unknown>>();
jest.mock('@/lib/cache', () => ({
  cacheIfAvailable: (read: () => Promise<unknown>, key: string[]) => () => {
    if (!mockKept.has(key.join())) mockKept.set(key.join(), read());
    return mockKept.get(key.join());
  },
}));

import Booking from '@/lib/models/Booking';
import Tour from '@/lib/models/Tour';
import User from '@/lib/models/user';
import { GET } from '@/app/api/admin/dashboard/route';

const SITE = 'dahab-excursions';
let server: MongoMemoryServer;
const env = { ...process.env };
const ID = () => new mongoose.Types.ObjectId();

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  Object.assign(process.env, { MONGODB_URI: server.getUri('front') });
  await mongoose.connect(process.env.MONGODB_URI!);
  const [trip, named, nameless] = [ID(), ID(), ID()];
  await Tour.collection.insertOne({ _id: trip, title: 'Blue Hole Day', slug: 'blue-hole', tenantId: SITE, isPublished: true } as never);
  await User.collection.insertMany([
    { _id: named, email: 'amira@example.test', firstName: 'Amira', lastName: 'Hassan', tenantId: SITE },
    { _id: nameless, email: 'omar@example.test', tenantId: SITE },
  ] as never);
  await Booking.collection.insertMany([
    { _id: ID(), user: named, tour: trip, tenantId: SITE, status: 'Confirmed', totalPrice: 700, bookingReference: 'A', createdAt: new Date(Date.now() - 1000) },
    { _id: ID(), user: nameless, tour: trip, tenantId: SITE, status: 'Confirmed', totalPrice: 200, bookingReference: 'B', createdAt: new Date(Date.now() - 5000) },
  ] as never);
}, 60_000);
afterAll(async () => { await mongoose.disconnect(); await server?.stop(); process.env = env; }, 60_000);

const seenWith = async (permissions: string[], role = 'admin') => {
  mockAuth.mockResolvedValue({ userId: 'x', role, permissions, tenantIds: [SITE] });
  const answer = await GET(new NextRequest(`https://dashboard.example/api/admin/dashboard?tenantId=${SITE}`));
  expect(answer.status).toBe(200);
  return (await answer.json()).data;
};
const lines = (data: { recentActivities: { text: string }[] }) => data.recentActivities.map(({ text }) => text);
const NO_NAMES = ['New booking for "Blue Hole Day"', 'New booking for "Blue Hole Day"'];

it('shows each colleague their own view of the one answer kept for all, whoever asked first', async () => {
  const everything = await seenWith([], 'super_admin');
  expect(lines(everything)).toEqual(['New booking for "Blue Hole Day" by Amira Hassan', 'New booking for "Blue Hole Day"']);
  expect(everything.totalRevenue).toBe(900);

  const frontPageOnly = await seenWith(['manageDashboard']);
  expect(lines(frontPageOnly)).toEqual(NO_NAMES);
  expect(frontPageOnly).toMatchObject({ totalBookings: 2, totalTours: 1 });
  expect(JSON.stringify(frontPageOnly)).not.toMatch(/revenue|900|Amira|example\.test/i);

  const bookings = await seenWith(['manageDashboard', 'manageBookings']);
  expect(lines(bookings)[0]).toMatch(/by Amira Hassan$/);
  expect(JSON.stringify(bookings)).not.toMatch(/revenue/i);

  const reports = await seenWith(['manageDashboard', 'manageReports']);
  expect(lines(reports)).toEqual(NO_NAMES);
  expect(reports.totalRevenue).toBe(900);

  // And back: the narrow views did not change what is kept.
  expect(lines(await seenWith([], 'super_admin'))).toEqual(lines(everything));
  expect(mockKept.size).toBe(1);
});

it('never keeps or sends a mail address, not even for a guest without a name', async () => {
  const kept = await Promise.all(mockKept.values());
  expect(JSON.stringify([kept, await seenWith([], 'super_admin')])).not.toMatch(/example\.test/);
});
