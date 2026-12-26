/** @jest-environment node */
// Sign-in, promo codes and booking references answer "right" or "wrong". They had no ceiling, and the
// German sign-in put whatever it was sent into the database question: a pattern instead of an address
// would have tried one password on many accounts.
import { NextRequest } from 'next/server';

const mockLimits = jest.fn();
jest.mock('@/lib/security/distributedAbuseLimit', () => ({ enforcePublicActionLimits: (...args: unknown[]) => mockLimits(...args) }));
jest.mock('@/lib/dbConnect', () => ({ __esModule: true, default: async () => undefined }));
jest.mock('@/lib/tenant', () => ({ getTenantFromRequest: async () => 'brand', getTenantEmailBranding: async () => ({}), buildStrictTenantQuery: (query: object, tenantId: string) => ({ ...query, tenantId }) }));
jest.mock('@/lib/jwt', () => ({ signToken: async () => 'token' }));
jest.mock('@/lib/email/emailService', () => ({ EmailService: {} }));
const mockAsked = jest.fn();
const mockNone = () => { const chain: Record<string, unknown> = {}; for (const step of ['select', 'populate']) chain[step] = () => chain; chain.lean = async () => null; chain.then = (done: (row: null) => unknown) => Promise.resolve(null).then(done); return chain; };
const mockModel = () => ({ __esModule: true, default: { findOne: (query: unknown) => { mockAsked(query); return mockNone(); } } });
jest.mock('@/lib/models/user', () => mockModel());
jest.mock('@/lib/models/Discount', () => mockModel());
jest.mock('@/lib/models/Booking', () => mockModel());
jest.mock('@/lib/models/Tour', () => mockModel());
jest.mock('@/lib/models/Tenant', () => mockModel());

const post = (path: string, body: unknown) => new NextRequest(`https://brand.example${path}`, { method: 'POST', body: JSON.stringify(body) });
const calls: Record<string, () => Promise<Response>> = {
  'sign-in': async () => (await import('@/app/api/auth/login/route')).POST(post('/api/auth/login', { email: 'Guest@Example.com', password: 'wrong-password' })),
  'sign-up': async () => (await import('@/app/api/auth/signup/route')).POST(post('/api/auth/signup', { firstName: 'A', lastName: 'B', email: 'a@example.com', password: 'long-enough' })),
  'promo code': async () => (await import('@/app/api/discounts/verify/route')).POST(post('/api/discounts/verify', { code: 'SAVE' })),
  'booking reference': async () => (await import('@/app/api/booking/verify/[reference]/route')).GET(new NextRequest('https://brand.example/api/booking/verify/X-1'), { params: Promise.resolve({ reference: 'X-1' }) }),
};
// The password addresses answer only while accounts are switched on.
beforeAll(() => { process.env.NEXT_PUBLIC_CUSTOMER_ACCOUNTS_ENABLED = 'true'; });
beforeEach(() => { mockAsked.mockClear(); mockLimits.mockReset(); mockLimits.mockResolvedValue({ allowed: true }); jest.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { jest.restoreAllMocks(); });

it.each(Object.keys(calls))('%s stops at the limit, before the database is asked', async (name) => {
  mockLimits.mockResolvedValue({ allowed: false, retryAfterSeconds: 90 });
  const answer = await calls[name]();
  expect(answer.status).toBe(429);
  expect(answer.headers.get('Retry-After')).toBe('90');
  expect(mockAsked).not.toHaveBeenCalled();
});

it('a fault in the limiter never locks a guest out', async () => {
  mockLimits.mockRejectedValue(new Error('down'));
  expect((await calls['promo code']()).status).toBe(404);
});

it('sign-in looks for one plain address, counted per address', async () => {
  expect((await calls['sign-in']()).status).toBe(401);
  expect(mockAsked).toHaveBeenCalledWith({ email: 'guest@example.com' });
  expect(mockLimits.mock.calls[0][0]).toMatchObject({ subject: 'guest@example.com', subjectLimit: 10 });
});

it.each([[{ $gt: '' }, 'x'], [{ $regex: '^a' }, 'x'], ['a@example.com', { $gt: '' }], [['a@example.com'], 'x']])('sign-in refuses a query in place of text (%j)', async (email, password) => {
  const { POST } = await import('@/app/api/auth/login/route');
  expect((await POST(post('/api/auth/login', { email, password }))).status).toBe(401);
  expect(mockAsked).not.toHaveBeenCalled();
});

it('a promo code must be text', async () => {
  const { POST } = await import('@/app/api/discounts/verify/route');
  expect((await POST(post('/api/discounts/verify', { code: { $ne: null } }))).status).toBe(400);
  expect(mockAsked).not.toHaveBeenCalled();
});

it('sign-up refuses a query in place of an address', async () => {
  const { POST } = await import('@/app/api/auth/signup/route');
  await POST(post('/api/auth/signup', { firstName: 'A', lastName: 'B', email: { $gt: '' }, password: 'long-enough' }));
  expect(mockAsked.mock.calls.flat().filter((query) => typeof query.email === 'object')).toEqual([]);
});
