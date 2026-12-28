/** @jest-environment node */
// A brand without stored hero settings: the first visit of a colleague stores a starting set. It
// lacked a required word, so the page of a new brand never opened (28 Dec 2026).
import { NextRequest } from 'next/server';
import HeroSettings from '@/lib/models/HeroSettings';
import { GET } from '@/app/api/admin/hero-settings/route';

jest.mock('@/lib/dbConnect', () => ({ __esModule: true, default: jest.fn(async () => undefined) }));
jest.mock('@/lib/auth/adminAuth', () => ({ requireAdminAuth: async () => ({ role: 'super_admin' }), canAccessTenant: () => true, requireAdminTenantAccess: () => null, tenantForbiddenResponse: () => new Response(null, { status: 403 }) }));

test('the starting set is complete and belongs to the brand', async () => {
  jest.spyOn(HeroSettings, 'findOne').mockResolvedValue(null as never);
  jest.spyOn(HeroSettings.prototype, 'save').mockImplementation(async function (this: InstanceType<typeof HeroSettings>) { await this.validate(); return this; } as never);
  const response = await GET(new NextRequest('http://localhost/api/admin/hero-settings?tenantId=new-brand'));
  expect(response.status).toBe(200);
  expect((await response.json()).data).toMatchObject({ tenantId: 'new-brand', title: { highlight: 'Incredible' } });
});
