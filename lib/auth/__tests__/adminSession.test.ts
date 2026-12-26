jest.mock('@/lib/jwt', () => ({
  signToken: jest.fn().mockResolvedValue('signed-token'),
}));

import { signToken } from '@/lib/jwt';
import {
  ADMIN_ENROLLMENT_SCOPE,
  ADMIN_SESSION_SCOPE,
  effectiveStaffPermissions,
  signAdminSessionToken,
  staffPasswordMark,
  staffSessionStillStands,
} from '@/lib/auth/adminSession';

const identity = {
  userId: '507f1f77bcf86cd799439011',
  email: 'admin@example.com',
  firstName: 'Admin',
  lastName: 'User',
  role: 'admin',
  permissions: ['manageDashboard'],
  tenantIds: ['brand-a'],
  passwordHash: 'stored-hash',
};

describe('admin session scopes', () => {
  beforeEach(() => jest.clearAllMocks());
  it('issues a short, permissionless enrollment session', async () => {
    await signAdminSessionToken(identity, true);
    expect(signToken).toHaveBeenCalledWith(
      expect.objectContaining({ scope: ADMIN_ENROLLMENT_SCOPE, permissions: [], tenantIds: [] }),
      { expiresIn: '15m' },
    );
  });
  it('issues the full session only with current permissions', async () => {
    await signAdminSessionToken(identity);
    expect(signToken).toHaveBeenCalledWith(
      expect.objectContaining({ pwm: staffPasswordMark('stored-hash'), scope: ADMIN_SESSION_SCOPE, permissions: ['manageDashboard'], tenantIds: ['brand-a'] }),
      { expiresIn: '8h' },
    );
  });
});

describe('when an open staff session ends', () => {
  const claims = { pwm: staffPasswordMark('hash-one'), role: 'content', permissions: ['manageTours', 'manageContent'], tenantIds: ['brand-a', 'brand-b'] };
  const account = { role: 'content', password: 'hash-one' };
  const held = { permissions: ['manageTours', 'manageContent'], tenantIds: ['brand-a', 'brand-b'] };

  it('stands while nothing was taken away', () => {
    expect(staffSessionStillStands(claims, account, held)).toBe(true);
  });
  it('stands when a permission or a brand is added', () => {
    expect(staffSessionStillStands(claims, account, { permissions: [...held.permissions, 'manageReports'], tenantIds: [...held.tenantIds, 'brand-c'] })).toBe(true);
  });
  it.each([
    ['the password changed', claims, { ...account, password: 'hash-two' }, held],
    ['the password was removed', claims, { ...account, password: undefined }, held],
    ['the role changed', claims, { ...account, role: 'support' }, held],
    ['a permission was taken away', claims, account, { ...held, permissions: ['manageTours'] }],
    ['a brand was taken away', claims, account, { ...held, tenantIds: ['brand-a'] }],
    ['the session is from before this rule', { ...claims, pwm: undefined }, account, held],
    ['neither side has a password', { ...claims, pwm: null }, { role: 'content' }, held],
  ])('ends when %s', (_, session, person, now) => {
    expect(staffSessionStillStands(session, person, now)).toBe(false);
  });
  it('carries a mark that does not contain the stored hash', () => {
    expect(staffPasswordMark('hash-one')).toMatch(/^[\w-]{22}$/);
    expect(staffPasswordMark('hash-one')).not.toContain('hash-one');
  });
  it('gives administrators what the role holds, whatever their record says', () => {
    expect(effectiveStaffPermissions({ role: 'admin', permissions: ['manageTenants'] })).not.toContain('manageTenants');
    expect(effectiveStaffPermissions({ role: 'super_admin', permissions: [] })).toContain('manageTenants');
    expect(effectiveStaffPermissions({ role: 'support', permissions: ['manageReports'] })).toEqual(['manageReports']);
  });
});
