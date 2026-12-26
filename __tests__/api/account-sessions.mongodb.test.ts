/** @jest-environment node */
// One guest account serves these sites, the main site and the app. When its password changes, or it is
// switched off, every older sign-in ends at its next request and links already sent stop working.
// Real sign-in checks, real token library, real database engine; only mail and the outside sign-in
// provider are replaced.
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { NextRequest } from 'next/server';
import { SignJWT } from 'jose';
import { MongoMemoryServer } from 'mongodb-memory-server';

jest.mock('jose', () => (process as unknown as {
  getBuiltinModule: (id: 'module') => typeof import('node:module');
}).getBuiltinModule('module').createRequire(__filename)('jose'));
jest.mock('@/lib/email/emailService', () => ({ EmailService: new Proxy({}, { get: () => jest.fn(async () => undefined) }) }));
jest.mock('@/lib/tenant', () => ({ ...jest.requireActual('@/lib/tenant'), getTenantFromRequest: async () => 'makadi-bay' }));
const mockProvider: { signedInAt?: number; uid?: string; email?: string; changedAt?: string; name?: string; emailVerified?: boolean } = {};
jest.mock('@/lib/firebase/admin', () => ({
  verifyFirebaseToken: async (token: string) => (token === 'provider-token'
    ? { success: true, uid: mockProvider.uid, email: mockProvider.email, emailVerified: mockProvider.emailVerified ?? true, signedInAt: mockProvider.signedInAt, decodedToken: { name: mockProvider.name } }
    : { success: false, error: 'not a provider token' }),
  getFirebaseUser: async () => ({ success: true, user: { tokensValidAfterTime: mockProvider.changedAt } }),
}));

import dbConnect from '@/lib/dbConnect';
import User from '@/lib/models/user';
import { signAdminSessionToken } from '@/lib/auth/adminSession';
import { GET as myBookings } from '@/app/api/user/bookings/route';
import { GET as myAccount } from '@/app/api/auth/me/route';
import { POST as changePassword } from '@/app/api/user/change-password/route';
import { POST as signIn } from '@/app/api/auth/login/route';
import { POST as signUp } from '@/app/api/auth/signup/route';
import { POST as providerSync } from '@/app/api/auth/firebase/sync/route';
import { GET as staffMe } from '@/app/api/admin/auth/me/route';
import { PATCH as editMember, DELETE as removeMember } from '@/app/api/admin/team/[id]/route';
import { POST as acceptInvitation } from '@/app/api/admin/accept-invitation/route';

const SECRET = 'session-test-secret-that-is-long-enough-0123456789';
const OLD = 'old-password-1';
const NEW = 'new-password-2';
const INVITATION = 'a1'.repeat(32);
// The first requests load every model and build its indexes.
jest.setTimeout(60_000);
let server: MongoMemoryServer;
let count = 0;
type Doc = { _id: mongoose.Types.ObjectId; email: string; password?: string };

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri('sessions');
  process.env.JWT_SECRET = SECRET;
  process.env.NEXT_PUBLIC_CUSTOMER_ACCOUNTS_ENABLED = 'true';
  for (const name of ['log', 'error', 'warn'] as const) jest.spyOn(console, name).mockImplementation(() => undefined);
  await dbConnect();
}, 120_000);
afterAll(async () => {
  await mongoose.disconnect();
  await server.stop();
}, 120_000);

const now = () => Math.floor(Date.now() / 1000);
async function person(extra: Record<string, unknown> = {}): Promise<Doc> {
  return await User.create({ firstName: 'Test', lastName: 'Guest', email: `guest-${count += 1}@example.test`, password: await bcrypt.hash(OLD, 4), role: 'customer', ...extra } as never) as unknown as Doc;
}
const token = (claims: Record<string, unknown>, issuedAt: number) => new SignJWT(claims).setProtectedHeader({ alg: 'HS256' })
  .setIssuer('urn:tourticket:issuer').setAudience('urn:tourticket:audience').setIssuedAt(issuedAt).setExpirationTime(issuedAt + 7 * 86400)
  .sign(new TextEncoder().encode(SECRET));
const guestToken = (who: Doc, secondsAgo = 60) => token({ sub: String(who._id), scope: 'customer', role: 'customer' }, now() - secondsAgo);
const ask = (path: string, { bearer, cookie, method = 'GET', body }: { bearer?: string; cookie?: string; method?: string; body?: unknown } = {}) =>
  new NextRequest(`https://brand.example${path}`, {
    method,
    headers: { host: 'brand.example', origin: 'https://brand.example', 'content-type': 'application/json', ...(bearer ? { authorization: `Bearer ${bearer}` } : {}), ...(cookie ? { cookie: `admin-auth-token=${cookie}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const guestStatus = async (bearer: string) => (await myBookings(ask('/api/user/bookings', { bearer }))).status;
const staffStatus = async (cookie: string) => (await staffMe(ask('/api/admin/auth/me', { cookie }))).status;
const change = (bearer: string, currentPassword: unknown = OLD, newPassword: unknown = NEW) =>
  changePassword(ask('/api/user/change-password', { bearer, method: 'POST', body: { currentPassword, newPassword } }));
const signInStatus = async (who: Doc, password: string) => (await signIn(ask('/api/auth/login', { method: 'POST', body: { email: who.email, password } }))).status;
const at = (who: Doc) => ({ params: Promise.resolve({ id: String(who._id) }) });
const RESET_LINKS = { passwordResetTokenHash: 'main-site-link', passwordResetToken: 'app-link', passwordResetExpires: new Date(Date.now() + 900_000) };
// The very questions the main site and the app ask before they accept a link.
const openLinks = async (who: Doc) => {
  const live = { _id: who._id, passwordResetExpires: { $gt: new Date() } };
  return [
    await User.collection.countDocuments({ ...live, passwordResetTokenHash: 'main-site-link' }),
    await User.collection.countDocuments({ ...live, passwordResetToken: 'app-link' }),
  ];
};
async function staffSession(who: Doc, role = 'super_admin') {
  const stored = await User.findById(who._id).select('+password').lean<{ password: string }>();
  return signAdminSessionToken({ userId: String(who._id), email: who.email, role, permissions: [], passwordHash: stored!.password });
}
const superAdmin = () => person({ role: 'super_admin', twoFactorEnabled: true, adminPortalScopes: ['multiTenant'] });

describe('a guest changes the password', () => {
  it('ends every other sign-in, keeps this device going, and ends links already sent', async () => {
    const guest = await person(RESET_LINKS);
    const [thisDevice, otherDevice] = [await guestToken(guest, 60), await guestToken(guest, 86400)];
    expect([await guestStatus(thisDevice), await guestStatus(otherDevice)]).toEqual([200, 200]);
    expect(await openLinks(guest)).toEqual([1, 1]);

    const answer = await change(thisDevice);
    expect(answer.status).toBe(200);
    const { token: next } = await answer.json();

    expect([await guestStatus(thisDevice), await guestStatus(otherDevice)]).toEqual([401, 401]);
    expect(await guestStatus(next)).toBe(200);
    expect(await openLinks(guest)).toEqual([0, 0]);
    expect([await signInStatus(guest, OLD), await signInStatus(guest, NEW)]).toEqual([401, 200]);
    // What the main site and the app read.
    const stored = await User.collection.findOne({ _id: guest._id });
    expect(stored!.sessionsValidFrom).toBeInstanceOf(Date);
    expect(Math.abs(stored!.sessionsValidFrom.getTime() - Date.now())).toBeLessThan(10_000);
  });

  it('leaves everything as it was when the change is refused', async () => {
    const guest = await person(RESET_LINKS);
    const session = await guestToken(guest);
    for (const [current, next] of [['wrong-password', NEW], [OLD, 'short'], [OLD, OLD], [{ $ne: '' }, NEW], [OLD, { length: 9 }]]) {
      expect((await change(session, current, next)).status).toBe(400);
    }
    expect(await guestStatus(session)).toBe(200);
    expect(await openLinks(guest)).toEqual([1, 1]);
  });

  it('lets one of two changes made at the same moment through', async () => {
    const guest = await person();
    const session = await guestToken(guest);
    const statuses = (await Promise.all([change(session, OLD, 'first-choice-1'), change(session, OLD, 'second-choice-2')])).map((answer) => answer.status).sort();
    expect(statuses[0]).toBe(200);
    expect(statuses[1]).toBeGreaterThanOrEqual(400);
    expect([await signInStatus(guest, 'first-choice-1'), await signInStatus(guest, 'second-choice-2')].sort()).toEqual([200, 401]);
  });

  it('does not touch another guest', async () => {
    const [guest, neighbour] = [await person(), await person(RESET_LINKS)];
    const session = await guestToken(neighbour);
    await change(await guestToken(guest));
    expect(await guestStatus(session)).toBe(200);
    expect(await openLinks(neighbour)).toEqual([1, 1]);
  });
});

describe('the password is changed on the main site or in the app', () => {
  it('ends the guest and the staff sign-ins here at the next request', async () => {
    const guest = await person();
    const staff = await superAdmin();
    const [guestSession, staffCookie] = [await guestToken(guest), await staffSession(staff)];
    expect([await guestStatus(guestSession), await staffStatus(staffCookie)]).toEqual([200, 200]);
    await User.collection.updateMany({ _id: { $in: [guest._id, staff._id] } }, { $set: { sessionsValidFrom: new Date(Date.now() + 2000) } });
    expect([await guestStatus(guestSession), await staffStatus(staffCookie)]).toEqual([401, 401]);
  });
});

describe('staff change an account', () => {
  it('a suspended account’s old sessions stay ended after it is restored', async () => {
    const actor = await staffSession(await superAdmin());
    const member = await superAdmin();
    const old = await token({ sub: String(member._id), scope: 'admin', role: 'super_admin', permissions: [], pwm: JSON.parse(Buffer.from((await staffSession(member)).split('.')[1], 'base64url').toString()).pwm }, now() - 60);
    expect(await staffStatus(old)).toBe(200);
    const edit = (body: unknown) => editMember(ask(`/api/admin/team/${member._id}`, { cookie: actor, method: 'PATCH', body }), at(member));
    expect((await edit({ isActive: false })).status).toBe(200);
    expect(await staffStatus(old)).toBe(401);
    expect((await edit({ isActive: true })).status).toBe(200);
    expect(await staffStatus(old)).toBe(401);
    expect(await staffStatus(await staffSession(member))).toBe(200);
  });

  it('a new password set by staff ends sessions and links already sent', async () => {
    const actor = await staffSession(await superAdmin());
    const member = await person({ role: 'support', twoFactorEnabled: true, tenantIds: ['makadi-bay'], adminPortalScopes: ['multiTenant'], ...RESET_LINKS });
    const old = await staffSession(member, 'support');
    expect(await staffStatus(old)).toBe(200);
    expect((await editMember(ask(`/api/admin/team/${member._id}`, { cookie: actor, method: 'PATCH', body: { password: NEW } }), at(member))).status).toBe(200);
    expect(await staffStatus(old)).toBe(401);
    expect(await openLinks(member)).toEqual([0, 0]);
    expect(await User.collection.countDocuments({ _id: member._id, sessionsValidFrom: { $type: 'date' } })).toBe(1);
  });

  it('someone removed from the team and taken back does not get the old session back', async () => {
    const actor = await staffSession(await superAdmin());
    const member = await person({ role: 'support', twoFactorEnabled: true, tenantIds: ['makadi-bay', 'aegypten-ausfluege'].slice(0, 1), adminPortalScopes: ['multiTenant'] });
    const mark = JSON.parse(Buffer.from((await staffSession(member, 'support')).split('.')[1], 'base64url').toString()).pwm;
    const old = await token({ sub: String(member._id), scope: 'admin', role: 'support', permissions: [], pwm: mark }, now() - 60);
    expect(await staffStatus(old)).toBe(200);
    expect((await removeMember(ask(`/api/admin/team/${member._id}`, { cookie: actor, method: 'DELETE' }), at(member))).status).toBe(200);
    await User.updateOne({ _id: member._id }, { $set: { role: 'support', tenantIds: ['makadi-bay'], adminPortalScopes: ['multiTenant'] } });
    expect(await staffStatus(old)).toBe(401);
  });

  it('an invitation accepted with a new password ends the guest sessions and links before it', async () => {
    const guest = await person({ ...RESET_LINKS, invitationToken: INVITATION, invitationExpires: new Date(Date.now() + 900_000), requirePasswordChange: true, pendingAdminRole: 'support', pendingAdminPermissions: ['manageDashboard'], pendingAdminScopes: ['multiTenant'], pendingAdminTenantIds: ['makadi-bay'] });
    const answer = await acceptInvitation(ask('/api/admin/accept-invitation', { method: 'POST', body: { token: INVITATION, password: NEW } }));
    expect(answer.status).toBe(200);
    expect(await openLinks(guest)).toEqual([0, 0]);
    expect(await User.collection.countDocuments({ _id: guest._id, sessionsValidFrom: { $type: 'date' } })).toBe(1);
  });
});

describe('sign-in through the outside provider', () => {
  const calls = async () => [
    (await myBookings(ask('/api/user/bookings', { bearer: 'provider-token' }))).status,
    (await myAccount(ask('/api/auth/me', { bearer: 'provider-token' }))).status,
  ];
  const sync = () => providerSync(ask('/api/auth/firebase/sync', { bearer: 'provider-token', method: 'POST', body: { uid: mockProvider.uid } }));
  async function providerGuest(extra: Record<string, unknown> = {}) {
    const guest = await person({ firebaseUid: `uid-${count + 1}`, authProvider: 'firebase', ...extra });
    Object.assign(mockProvider, { uid: `uid-${count}`, email: guest.email, signedInAt: now() - 3600, changedAt: undefined });
    return guest;
  }

  it('counts from the sign-in, not from the hourly renewal, and ends after a change elsewhere', async () => {
    const guest = await providerGuest();
    expect(await calls()).toEqual([200, 200]);
    await User.collection.updateOne({ _id: guest._id }, { $set: { sessionsValidFrom: new Date(Date.now() - 60_000) } });
    expect(await calls()).toEqual([401, 401]);
    const refused = await sync();
    expect([refused.status, (await refused.json()).code]).toEqual([401, 'SESSION_ENDED']);
    mockProvider.signedInAt = now();
    expect(await calls()).toEqual([200, 200]);
    expect((await sync()).status).toBe(200);
  });

  it('a reset made through the provider’s own link is passed on at the next sign-in, and never moves the mark back', async () => {
    const guest = await providerGuest();
    const elsewhere = await guestToken(guest, 7200);
    expect(await guestStatus(elsewhere)).toBe(200);
    const changed = new Date((now() - 600) * 1000);
    Object.assign(mockProvider, { signedInAt: now(), changedAt: changed.toUTCString() });
    expect((await sync()).status).toBe(200);
    expect((await User.collection.findOne({ _id: guest._id }))!.sessionsValidFrom).toEqual(changed);
    expect(await guestStatus(elsewhere)).toBe(401);
    mockProvider.changedAt = new Date((now() - 86400) * 1000).toUTCString();
    expect((await sync()).status).toBe(200);
    expect((await User.collection.findOne({ _id: guest._id }))!.sessionsValidFrom).toEqual(changed);
  });

  it('a switched-off account cannot sign in again this way', async () => {
    await providerGuest({ isActive: false });
    expect((await sync()).status).toBe(401);
    expect((await calls())[0]).toBe(401);
  });
});

describe('a stranger registers somebody else’s address with a password', () => {
  const typed = () => person({ email: `owner-${count += 1}@example.test`, firstName: 'Typed', lastName: 'Stranger', wishlist: [new mongoose.Types.ObjectId()], ...RESET_LINKS });
  const owner = (guest: Doc, extra: Record<string, unknown> = {}) => Object.assign(mockProvider, { uid: `owner-${count}`, email: guest.email, name: 'Real Owner', signedInAt: now() - 1, changedAt: undefined, emailVerified: true, ...extra });
  const ownerSync = () => providerSync(ask('/api/auth/firebase/sync', { bearer: 'provider-token', method: 'POST', body: { uid: mockProvider.uid } }));
  const booking = (guest: Doc) => mongoose.connection.collection('bookings').insertOne({ user: guest._id, tenantId: 'makadi-bay', bookingReference: `QA-${guest._id}` });

  it('cannot do it here while accounts are paused: sign-up and sign-in answer so, and nothing is read or kept', async () => {
    const guest = await person();
    const before = await User.countDocuments({});
    delete process.env.NEXT_PUBLIC_CUSTOMER_ACCOUNTS_ENABLED;
    try {
      const answers = [
        await signUp(ask('/api/auth/signup', { method: 'POST', body: { firstName: 'A', lastName: 'B', email: 'victim@example.test', password: OLD } })),
        await signIn(ask('/api/auth/login', { method: 'POST', body: { email: guest.email, password: OLD } })),
        await signIn(ask('/api/auth/login', { method: 'POST', body: { email: 'nobody@example.test', password: OLD } })),
      ];
      expect(answers.map((answer) => answer.status)).toEqual([503, 503, 503]);
      const bodies = await Promise.all(answers.map((answer) => answer.json()));
      expect(bodies.every((body) => body.code === 'ACCOUNTS_PAUSED' && !('token' in body))).toBe(true);
      expect(bodies[1]).toEqual(bodies[2]);
    } finally {
      process.env.NEXT_PUBLIC_CUSTOMER_ACCOUNTS_ENABLED = 'true';
    }
    expect(await User.countDocuments({})).toBe(before);
  });

  it('the real owner’s sign-in is never joined to that account, which stays as it was', async () => {
    const guest = await typed();
    owner(guest);
    const before = await User.collection.findOne({ _id: guest._id });
    const answer = await ownerSync();
    expect(answer.status).toBe(500);
    expect(JSON.stringify(await answer.json())).not.toContain('Stranger');
    expect(await User.collection.findOne({ _id: guest._id })).toEqual(before);
    expect(await User.countDocuments({ firebaseUid: mockProvider.uid })).toBe(0);
  });
});
