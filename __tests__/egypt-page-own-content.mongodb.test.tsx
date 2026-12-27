/** @jest-environment node */
/**
 * /egypt listed the main site's trips, categories and pages on every tour site: 29 of its 30 links
 * ended on "not found" (#3324). It shows what the site itself has, and says so when that is little.
 */
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { renderToStaticMarkup } from 'react-dom/server';

let site = 'own-site';
let down = false;
jest.mock('@/lib/dbConnect', () => ({ __esModule: true, default: jest.fn(async () => { if (down) throw new Error('no database'); }) }));
jest.mock('@/lib/tenant', () => ({
  buildStrictTenantQuery: (query: object, tenantId: string) => ({ ...query, $or: [{ tenantId }, { tenantIds: tenantId }] }),
  getTenantFromRequest: async () => site,
}));
jest.mock('@/components/Header', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/Footer', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/BookingSidebar', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/pricing/ListingPrice', () => ({ __esModule: true, default: ({ value }: { value: number }) => value }));
jest.mock('@/hooks/useSettings', () => ({ useSettings: () => ({ formatPrice: String }) }));
jest.mock('@/contexts/TenantContext', () => ({ useTenant: () => ({ getSiteName: () => 'Own Site' }) }));
jest.mock('@/i18n/navigation', () => ({ Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
jest.mock('next/image', () => ({ __esModule: true, default: () => null }));

import EgyptPage from '@/app/[locale]/egypt/page';

let mongo: MongoMemoryServer;
const links = async () => {
  const html = renderToStaticMarkup(await EgyptPage());
  return { html, hrefs: [...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]) };
};

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const db = mongoose.connection.db!;
  const live = { isPublished: true, archivedAt: null };
  const id = () => new mongoose.Types.ObjectId();
  for (const tenantId of ['own-site', 'default', 'other-site', null]) {
    const name = tenantId ?? 'main';
    const owner = tenantId ? { tenantId, tenantIds: [tenantId] } : {};
    const [category, place, empty] = [id(), id(), id()];
    await db.collection('categories').insertMany([
      { _id: category, name: `${name} category`, slug: `${name}-category`, heroImage: '/a.jpg', ...owner, ...live },
      { _id: empty, name: `${name} empty`, slug: `${name}-empty`, heroImage: '/a.jpg', ...owner, ...live },
    ] as never[]);
    await db.collection('destinations').insertMany([
      { _id: place, name: `${name} place`, slug: `${name}-place`, image: '/a.jpg', ...owner, ...live },
      { _id: id(), name: `${name} quiet place`, slug: `${name}-quiet-place`, image: '/a.jpg', ...owner, ...live },
    ] as never[]);
    await db.collection('attractionpages').insertOne({ title: `${name} sight`, slug: `${name}-sight`, pageType: 'attraction', heroImage: '/a.jpg', ...owner, ...live } as never);
    await db.collection('tours').insertMany([
      { title: `${name} trip`, slug: `${name}-trip`, category: [category], destination: place, discountPrice: 40, ...owner, ...live },
      { title: `${name} draft`, slug: `${name}-draft`, category: [empty], destination: place, ...owner, isPublished: false, archivedAt: null },
      { title: `${name} binned`, slug: `${name}-binned`, category: [empty], destination: place, ...owner, isPublished: true, archivedAt: new Date() },
    ] as never[]);
  }
  await db.collection('tours').insertOne({ title: 'Shared', slug: 'shared-trip', tenantId: 'other-site', tenantIds: ['other-site', 'own-site'], ...live } as never);
}, 60000);
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });
beforeEach(() => { site = 'own-site'; down = false; });

it('links only to the trips, categories and places of the site itself', async () => {
  const { hrefs } = await links();
  expect([...new Set(hrefs)].sort()).toEqual([
    '/attraction/own-site-sight', '/categories/own-site-category', '/destinations', '/destinations/own-site-place',
    '/own-site-trip', '/shared-trip', '/tours',
  ]);
});

it('a site with nothing yet gets an invitation, not empty headings or dead links', async () => {
  site = 'brand-new-site';
  const { html, hrefs } = await links();
  expect([...new Set(hrefs)].sort()).toEqual(['/contact', '/destinations', '/tours']);
  expect(html.match(/<h3/g)).toHaveLength(1);
  expect(html).not.toContain('role="alert"');
});

it('trips that could not be read are not shown as a site without trips', async () => {
  down = true;
  const quiet = jest.spyOn(console, 'error').mockImplementation(() => {});
  const { html } = await links();
  quiet.mockRestore();
  expect(html).toContain('role="alert"');
  expect(html).toMatch(/<button type="button"/);
});

it('no page a guest can open borrows records from the main site', () => {
  const sources = (folder: string): string[] => fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => (
    entry.isDirectory() ? sources(path.join(folder, entry.name)) : /\.tsx?$/.test(entry.name) ? [path.join(folder, entry.name)] : []));
  expect(sources('app/[locale]').filter((file) => /\bbuildTenantQuery\b|egypt-video/.test(fs.readFileSync(file, 'utf8')))).toEqual([]);
});
