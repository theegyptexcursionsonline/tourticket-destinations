/** @jest-environment node */
// Every staff address, asked by every kind of person, through the real sign-in check. The table below
// is written down by hand: it says who may use what, and is not read from the code. A refused person
// must be refused before any record is read or written. A new staff address without a line here fails.
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { NextRequest } from 'next/server';
import { ADMIN_SESSION_SCOPE, staffPasswordMark } from '@/lib/auth/adminSession';

type Person = { role: string; password?: string; permissions?: string[]; isActive?: boolean; twoFactorEnabled?: boolean; adminPortalScopes?: string[]; tenantIds?: string[] };
let mockPayload: Record<string, unknown> | null = null;
let mockPerson: Person | null = null;
const mockTouched: string[] = [];
jest.mock('@/lib/jwt', () => ({ verifyToken: async () => mockPayload, signToken: async () => 'token' }));
jest.mock('@/lib/dbConnect', () => ({ __esModule: true, default: async () => undefined }));
jest.mock('@/lib/admin/adminAudit', () => ({ withAdminAudit: (handler: unknown) => handler, registerAdminAuditActor: () => undefined, registerAdminAuditDetail: () => undefined }));
jest.mock('@/lib/cache', () => ({ cacheIfAvailable: (work: () => unknown) => work }));
jest.mock('next/headers', () => ({ headers: async () => new Headers({ 'x-tenant-id': 'makadi-bay' }), cookies: async () => ({ get: () => undefined }) }));

class Touched extends Error {}
const PERSON = '64b000000000000000000001';
const exec = (name: string) => function record(this: { model?: { modelName: string }; getFilter?: () => Record<string, unknown> }) {
  // The sign-in check reads the staff member's own record; that is the one read a refusal may do.
  if (this.model?.modelName === 'User' && String(this.getFilter?.()._id) === PERSON) {
    const onlyActive = this.getFilter?.().isActive === true;
    return Promise.resolve(mockPerson && !(onlyActive && mockPerson.isActive === false) ? { _id: PERSON, email: 'p@example.com', isActive: true, twoFactorEnabled: true, tenantIds: ['makadi-bay', 'aegypten-ausfluege'], adminPortalScopes: ['multiTenant'], permissions: [], password: 'stored-hash', ...mockPerson } : null);
  }
  mockTouched.push(`${name} ${this.model?.modelName}`);
  return Promise.reject(new Touched('records'));
};
beforeAll(() => {
  jest.spyOn(mongoose.Query.prototype, 'exec').mockImplementation(exec('query') as never);
  jest.spyOn(mongoose.Aggregate.prototype, 'exec').mockImplementation(exec('aggregate') as never);
  jest.spyOn(mongoose.Model.prototype, 'save').mockImplementation(exec('save') as never);
  for (const name of ['log', 'error', 'warn'] as const) jest.spyOn(console, name).mockImplementation(() => {});
});

const API = path.join(process.cwd(), 'app/api');
const walk = (folder: string): string[] => fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(path.join(folder, entry.name)) : entry.name === 'route.ts' ? [path.join(folder, entry.name)] : []));
const files = walk(API).filter((file) => /requireAdminAuth/.test(fs.readFileSync(file, 'utf8')));
const name = (file: string) => path.dirname(path.relative(API, file));

/** First match wins. `any` = every signed-in staff member. */
const NEEDS: Array<[RegExp, string | string[]]> = [
  [/^admin\/(2fa|auth\/me|logout)$/, 'any'],
  [/^admin\/audit$/, 'manageAudit'],
  [/^admin\/dashboard$/, 'manageDashboard'],
  [/^admin\/reports$/, 'manageReports'],
  [/^admin\/discounts/, 'manageDiscounts'],
  [/^admin\/special-offers$/, 'managePricing'],
  [/^admin\/(team|users)(\/|$)/, 'manageUsers'],
  [/^admin\/tours\/options$/, ['manageTours', 'manageBookings']],
  [/^admin\/translate/, ['manageTours', 'manageContent']],
  // Only between brands the person is assigned to.
  [/^admin\/tours\/assign-tenant$/, 'manageTours'],
  [/^admin\/(tenants(\/|$)|tours\/(clean-images|assign-tenant)$)/, 'platform'],
  [/^(admin\/(bookings|manifests|paid-orders|refund-tasks)|bookings|create-sample-booking)(\/|$)/, 'manageBookings'],
  [/^(admin\/(tours|availability|stop-sale-logs)|availability\/stop-sale|tours\/\[tourId\]\/booking-options)(\/|$)/, 'manageTours'],
  [/^(admin\/(attraction-pages|blog|categories|destinations|hero-settings|internal-link-block|pages|reviews|trash)|categories|uploadhero|upload)(\/|$)/, 'manageContent'],
];
// The brand menu needs every brand's name and colours; nothing else is in that list.
const needOf = (route: string, method = '') => (`${route} ${method}` === 'admin/tenants GET' ? 'any' : NEEDS.find(([pattern]) => pattern.test(route))?.[1]);
const HOLDS: Record<string, string[]> = {
  operations: ['manageDashboard', 'manageBookings', 'manageReports'],
  content: ['manageDashboard', 'manageTours', 'managePricing', 'manageContent'],
  support: ['manageDashboard', 'manageBookings'],
  // Everything except the platform's own brand records.
  admin: ['manageDashboard', 'manageBookings', 'manageTours', 'managePricing', 'manageContent', 'manageDiscounts', 'manageUsers', 'manageReports', 'manageAudit'],
};
// Signed-in guests use these addresses too, without the staff cookie.
const ALSO_FOR_GUESTS = new Set(['bookings GET', 'categories GET', 'categories/[id] GET']);

type Case = { route: string; method: string; file: string };
const cases: Case[] = files.flatMap((file) => {
  const code = fs.readFileSync(file, 'utf8');
  return ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].filter((method) => new RegExp(`export (async function|const) ${method}\\b`).test(code)).map((method) => ({ route: name(file), method, file }));
});
async function ask({ route, method, file }: Case) {
  mockTouched.length = 0;
  const handler = (await import(file))[method];
  const url = `https://staff.example/api/${route.replace(/\[\w+\]/g, '507f1f77bcf86cd799439011')}${route === 'bookings' ? '?admin=true' : ''}`;
  const request = new NextRequest(url, { method, headers: { cookie: 'admin-auth-token=t' }, ...(method === 'GET' ? {} : { body: '{}' }) });
  const ids = new Proxy({}, { get: (_, key) => (key === 'then' ? undefined : key === 'tenantId' ? 'makadi-bay' : '507f1f77bcf86cd799439011') });
  const answer: Response | null = await handler(request, { params: Promise.resolve({ ...ids, id: '507f1f77bcf86cd799439011', tourId: '507f1f77bcf86cd799439011', tenantId: 'makadi-bay', imageIndex: '0' }) }).catch((error: unknown) => { if (error instanceof Touched) return null; throw error; });
  return { status: answer?.status ?? 'reached the records', touched: [...mockTouched], text: answer ? await answer.clone().text().catch(() => '') : '' };
}
// Answered before the sign-in check, to everybody: the same-origin rule and a retired address.
const EARLY = new Set(['admin/2fa POST 403', 'bookings POST 410', 'bookings POST 405']);
const ROLE_WORDS = /do not have permission/i;
const refused = (result: { status: number | string; touched: string[] }, status: number) => result.status === status && result.touched.length === 0;
const sessionFor = (role: string) => ({ sub: PERSON, scope: ADMIN_SESSION_SCOPE, role, pwm: staffPasswordMark('stored-hash') });
const session = sessionFor('admin');
const staffCases = cases.filter(({ route, method }) => !ALSO_FOR_GUESTS.has(`${route} ${method}`) || route === 'bookings');

it('every staff address has a line in the table', () => {
  expect(files.length).toBeGreaterThan(70);
  expect(files.map(name).filter((route) => !needOf(route))).toEqual([]);
});

describe('nobody without a valid staff session gets in, or learns anything', () => {
  it.each<[string, Record<string, unknown> | null, Person | null]>([
    ['no valid session', null, null],
    ['a guest’s session', { sub: PERSON, scope: 'customer' }, { role: 'customer' }],
    ['a removed staff member', session, null],
    ['a suspended staff member', session, { role: 'admin', isActive: false }],
    ['a staff member turned back into a guest', session, { role: 'customer' }],
    ['a staff member whose password was changed since', session, { role: 'admin', password: 'new-hash' }],
    ['a staff member whose role was lowered since', session, { role: 'support' }],
    ['a staff member who lost a permission since', { ...sessionFor('support'), permissions: ['manageBookings', 'manageUsers'] }, { role: 'support', permissions: ['manageBookings'] }],
    ['a staff member who lost a brand since', { ...session, tenantIds: ['makadi-bay', 'dahab-excursions'] }, { role: 'admin' }],
  ])('%s', async (_, payload, person) => {
    const wrong: string[] = [];
    for (const item of staffCases) {
      mockPayload = payload; mockPerson = person;
      const result = await ask(item);
      if (!refused(result, 401) && !EARLY.has(`${item.route} ${item.method} ${result.status}`) && item.route !== 'admin/logout') wrong.push(`${item.method} ${item.route} → ${result.status} ${result.touched}`);
    }
    expect(wrong).toEqual([]);
  });
  it('a staff member who has not set up the second step', async () => {
    const wrong: string[] = [];
    for (const item of staffCases.filter(({ route, method }) => needOf(route, method) !== 'any')) {
      mockPayload = session; mockPerson = { role: 'admin', twoFactorEnabled: false };
      const result = await ask(item);
      if (!refused(result, 403) && !EARLY.has(`${item.route} ${item.method} ${result.status}`)) wrong.push(`${item.method} ${item.route} → ${result.status} ${result.touched}`);
    }
    expect(wrong).toEqual([]);
  });
});

describe.each(Object.keys(HOLDS))('%s', (role) => {
  it('is refused everything outside the role, and let through to everything inside it', async () => {
    const wrong: string[] = [];
    for (const item of staffCases) {
      const need = needOf(item.route, item.method)!;
      const allowed = need === 'any' || [need].flat().some((permission) => HOLDS[role].includes(permission));
      mockPayload = sessionFor(role); mockPerson = { role };
      const result = await ask(item);
      if (EARLY.has(`${item.route} ${item.method} ${result.status}`)) continue;
      // Let through means past the role check: a later 400, 404 or a read of the records.
      const roleRefusal = refused(result, 403) && ROLE_WORDS.test(result.text);
      if (allowed ? roleRefusal || result.status === 401 : !refused(result, 403)) wrong.push(`${item.method} ${item.route} needs ${need}: ${result.status} ${result.touched}`);
    }
    expect(wrong).toEqual([]);
  });
});
