/** @jest-environment node */
/**
 * Seven trips on sale still pointed at "Test: Pyramids", a place staff had taken offline: its name
 * stood on the trip and its link ended on "not found" (#3324). A guest never sees a withdrawn place.
 */
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { publicPlace } from '@/lib/content/publicContentFilter';
import Tour from '@/lib/models/Tour';
import Destination from '@/lib/models/Destination';

let mongo: MongoMemoryServer;
beforeAll(async () => { mongo = await MongoMemoryServer.create(); await mongoose.connect(mongo.getUri()); }, 60000);
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

it('keeps a place on sale and drops one that is hidden, binned or gone', async () => {
  const id = () => new mongoose.Types.ObjectId();
  const [open, hidden, binned, gone] = [id(), id(), id(), id()];
  await Destination.collection.insertMany([
    { _id: open, name: 'Giza', slug: 'giza', isPublished: true },
    { _id: hidden, name: 'Hidden', slug: 'hidden', isPublished: false },
    { _id: binned, name: 'Test: Pyramids', slug: 'test-pyramids', isPublished: true, archivedAt: new Date() },
  ] as never[]);
  await Tour.collection.insertMany([open, hidden, binned, gone].map((destination, i) => ({ title: `T${i}`, slug: `t${i}`, destination })) as never[]);
  const trips = await Tour.find({}).sort({ slug: 1 }).select('slug destination').populate(publicPlace('name slug')).lean();
  expect(trips.map((trip) => (trip.destination as unknown as { slug: string } | null)?.slug ?? null)).toEqual(['giza', null, null, null]);
});

it('every list and page a guest reads asks for the place this way', () => {
  const sources = (folder: string): string[] => fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) return ['admin', '__tests__', 'revenue'].includes(entry.name) ? [] : sources(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
  // The model names its own place for a new record; the address resolver only reads the city part of an address.
  const allowed = ['lib/models/Tour.ts', 'lib/content/resolveContentBySlug.ts'];
  expect([...sources('app'), ...sources('lib')]
    .filter((file) => /populate\(['"]destination['"]/.test(fs.readFileSync(file, 'utf8')) && !allowed.includes(file))).toEqual([]);
});
