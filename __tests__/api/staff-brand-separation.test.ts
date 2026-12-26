/** @jest-environment node */
// Staff of one brand could list every brand's bookings with guest names and addresses, put a trip on
// sale under a brand they do not work for, raise their own role, and take over an account wider than
// theirs. The address itself has to refuse, whatever the screen shows.
import { NextRequest } from 'next/server';

const mockAuth = jest.fn();
jest.mock('@/lib/auth/adminAuth', () => ({
  requireAdminAuth: (...args: unknown[]) => mockAuth(...args),
  requireAdminTenantAccess: (auth: { role: string; tenantIds: string[] }, id: string) => (
    auth.role === 'super_admin' || auth.tenantIds.includes(id) ? null : jest.requireActual('next/server').NextResponse.json({ success: false }, { status: 403 })
  ),
}));
jest.mock('@/lib/auth/customerSession', () => ({ authenticateCustomerSession: async () => ({ success: true, user: { _id: 'guest-1' } }) }));
jest.mock('@/lib/dbConnect', () => ({ __esModule: true, default: async () => undefined }));
jest.mock('@/lib/admin/adminAudit', () => ({ withAdminAudit: (handler: unknown) => handler }));
jest.mock('@/lib/tenant', () => ({ getTenantFromRequest: async () => 'brand-b', buildStrictTenantQuery: (query: object, tenantId: string) => ({ ...query, tenantId }) }));
const mockRead = jest.fn();
const mockChain = (rows: unknown) => {
  const chain: Record<string, unknown> = {};
  for (const step of ['populate', 'sort', 'skip', 'limit', 'select']) chain[step] = (value: unknown) => { mockRead(step, value); return chain; };
  chain.lean = async () => rows;
  return chain;
};
jest.mock('@/lib/models/Booking', () => ({ __esModule: true, default: {
  find: (query: unknown) => { mockRead('find', query); return mockChain([]); },
  findOne: (query: unknown) => { mockRead('findOne', query); return mockChain(null); },
} }));
jest.mock('@/lib/models/Tour', () => ({ __esModule: true, default: {} }));
jest.mock('@/lib/models/user', () => ({ __esModule: true, default: {} }));
jest.mock('@/lib/models/HeroSettings', () => ({ __esModule: true, default: { findOne: (query: unknown) => { mockRead('hero', query); return mockChain(null); } } }));

import { editableTourBrands } from '@/lib/admin/editableTourBrands';
import { guardTeamGrant } from '@/lib/auth/teamMutationGuards';
import { getDefaultPermissions } from '@/lib/constants/adminPermissions';

const asked = (step: string) => mockRead.mock.calls.find(([name]) => name === step)?.[1];
const get = (path: string) => new NextRequest(`https://brand-b.example${path}`);
const oneBrand = { userId: 's1', role: 'operations', tenantIds: ['brand-a'], permissions: ['manageBookings'] };

beforeEach(() => { mockRead.mockClear(); mockAuth.mockReset(); });

describe('the booking list', () => {
  const list = async (path: string) => (await import('@/app/api/bookings/route')).GET(get(path));

  it('gives staff only the brands they are assigned to', async () => {
    mockAuth.mockResolvedValue(oneBrand);
    await list('/api/bookings?admin=true&status=Confirmed');
    expect(asked('find')).toEqual({ tenantId: { $in: ['brand-a'] }, status: 'Confirmed' });
  });

  it('gives nothing to staff without a brand', async () => {
    mockAuth.mockResolvedValue({ ...oneBrand, tenantIds: [] });
    await list('/api/bookings?admin=true');
    expect(asked('find')).toEqual({ tenantId: { $in: [] } });
  });

  it('keeps the main site out of a super administrator’s list', async () => {
    mockAuth.mockResolvedValue({ ...oneBrand, role: 'super_admin' });
    await list('/api/bookings?admin=true');
    expect(asked('find')).toEqual({ tenantId: { $nin: ['default', null, undefined] } });
  });

  it('gives a guest their own, and never an unlimited page', async () => {
    await list('/api/bookings?limit=100000&page=-4');
    expect(asked('find')).toEqual({ user: 'guest-1', bookedAs: 'signed_in', awaitingAddressProof: { $ne: true } });
    expect([asked('limit'), asked('skip')]).toEqual([100, 0]);
  });
});

it('one guest booking is looked up with its owner, so another guest’s is "not found"', async () => {
  const { GET } = await import('@/app/api/bookings/[id]/route');
  const answer = await GET(get('/api/bookings/507f1f77bcf86cd799439011'), { params: Promise.resolve({ id: '507f1f77bcf86cd799439011' }) });
  expect(asked('findOne')).toEqual({ _id: '507f1f77bcf86cd799439011', user: 'guest-1', bookedAs: 'signed_in', awaitingAddressProof: { $ne: true } });
  expect(answer.status).toBe(404);
});

it('the home page settings are the visited brand’s', async () => {
  await (await import('@/app/api/hero-settings/route')).GET();
  expect(asked('hero')).toEqual({ tenantId: 'brand-b', isActive: true });
});

describe('brands a trip is shown on', () => {
  const staff = { role: 'content', tenantIds: ['brand-a', 'brand-c'] };
  it.each([
    ['cannot add a brand outside the assignment', ['brand-a', 'brand-b'], ['brand-a'], ['brand-a']],
    ['cannot remove one either', ['brand-a'], ['brand-a', 'brand-b'], ['brand-b', 'brand-a']],
    ['may add and remove their own', ['brand-c'], ['brand-a'], ['brand-c']],
    ['nonsense changes nothing outside', 'brand-b', ['brand-b'], ['brand-b']],
  ])('staff %s', (_, requested, current, expected) => {
    expect(editableTourBrands(staff, requested, current as string[])).toEqual(expected);
  });
  it('a super administrator chooses freely', () => {
    expect(editableTourBrands({ role: 'super_admin', tenantIds: [] }, ['brand-b', 'brand-b', 7], ['brand-a'])).toEqual(['brand-b']);
  });
});

describe('giving access to staff', () => {
  const lead = { role: 'operations', permissions: ['manageDashboard', 'manageBookings', 'manageUsers'], tenantIds: ['brand-a'] };
  const admin = { role: 'admin', permissions: getDefaultPermissions('admin'), tenantIds: ['brand-a', 'brand-b'] };
  const helper = { role: 'support', permissions: ['manageBookings'], tenantIds: ['brand-a'] };

  it.each([
    ['raise themself to admin', { actor: lead, current: lead, resulting: { role: 'admin' } }],
    ['raise a colleague to admin', { actor: lead, current: helper, resulting: { role: 'admin' } }],
    ['invite an admin behind a short permission list', { actor: lead, resulting: { role: 'admin', permissions: ['manageDashboard'] } }],
    ['give a permission they do not hold', { actor: lead, current: helper, resulting: { role: 'support', permissions: ['manageReports'] } }],
    ['invite with a role that brings more than they hold', { actor: lead, resulting: { role: 'content', permissions: [] } }],
    ['change or take over an account with more access', { actor: lead, current: admin, resulting: admin }],
    ['take over an account that also works elsewhere', { actor: lead, current: { ...helper, tenantIds: ['brand-a', 'brand-b'] }, resulting: helper }],
    ['touch a super administrator', { actor: admin, current: { role: 'super_admin' }, resulting: { role: 'support' } }],
  ])('staff cannot %s', (_, input) => {
    expect(guardTeamGrant(input as never)).toMatchObject({ ok: false, status: 403 });
  });

  it.each([
    ['a lead edits a helper within their own access', { actor: lead, current: helper, resulting: { role: 'support', permissions: ['manageBookings'] } }],
    ['an admin invites another admin', { actor: admin, resulting: { role: 'admin' } }],
    ['an admin manages a helper', { actor: admin, current: helper, resulting: { role: 'operations' } }],
    ['a super administrator gives any role', { actor: { role: 'super_admin', permissions: [], tenantIds: [] }, resulting: { role: 'admin' } }],
  ])('%s', (_, input) => {
    expect(guardTeamGrant(input as never)).toEqual({ ok: true });
  });
});
