/** @jest-environment node */
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

// The job runs on whichever server is free: once per release, not once per server.
let server: MongoMemoryServer;
beforeAll(async () => {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri('indexes'), { autoIndex: false, autoCreate: false });
}, 60_000);
afterAll(async () => { await mongoose.disconnect(); await server?.stop(); }, 60_000);

const onANewServer = async (release: string) => {
  let answer: Promise<string[]> = Promise.resolve([]);
  await jest.isolateModulesAsync(async () => {
    jest.doMock('mongoose', () => mongoose);
    const { ensureLiveIndexesOnce } = await import('@/lib/db/liveIndexes');
    answer = ensureLiveIndexesOnce(release);
    await answer;
  });
  return answer;
};
const bookings = () => mongoose.connection.collection('bookings');
const names = async () => (await bookings().indexes()).filter((index) => index.unique).map((index) => index.name);

it('creates the indexes once for a release, whichever server the job runs on', async () => {
  expect(await onANewServer('one')).toEqual([]);
  const unique = await names();
  expect(unique).toEqual(expect.arrayContaining(['tenantId_1_bookingReference_1']));

  await bookings().dropIndex('tenantId_1_bookingReference_1');
  await onANewServer('one');
  expect(await names()).not.toContain('tenantId_1_bookingReference_1');

  await onANewServer('two');
  expect(await names()).toEqual(expect.arrayContaining(unique));
  expect(await mongoose.connection.collection('maintenance_notes').find().toArray()).toEqual([
    expect.objectContaining({ _id: 'live-indexes:tour-sites', release: 'two', refused: [] }),
  ]);
}, 60_000);

it('tries again next time when the database does not answer, and never breaks the job', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  const db = mongoose.connection.db!;
  const real = db.collection.bind(db);
  const away = jest.spyOn(db, 'collection').mockImplementation(((name: string) => (
    name === 'maintenance_notes' ? { findOne: () => Promise.reject(new Error('away')) } : real(name)
  )) as never);
  await expect(onANewServer('three')).resolves.toEqual([]);
  away.mockRestore();
  expect((await mongoose.connection.collection('maintenance_notes').findOne({ _id: 'live-indexes:tour-sites' as never }))?.release).toBe('two');
  warn.mockRestore();
});
