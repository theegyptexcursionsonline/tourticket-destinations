import { createHash } from 'node:crypto';
import { signToken } from '@/lib/jwt';
import {
  type AdminPermission,
  type AdminRole,
  getDefaultPermissions,
} from '@/lib/constants/adminPermissions';

export const ADMIN_SESSION_SCOPE = 'admin';
export const ADMIN_ENROLLMENT_SCOPE = 'admin-2fa-enrollment';
export const ADMIN_SESSION_MAX_AGE_SECONDS = 8 * 60 * 60;
export const ADMIN_ENROLLMENT_MAX_AGE_SECONDS = 15 * 60;

interface AdminSessionIdentity {
  userId: string;
  email: string;
  firstName?: string;
  lastName?: string;
  role: string;
  permissions: string[];
  tenantIds?: string[];
  /** The stored password hash the person signed in with. */
  passwordHash: string | undefined;
}

/**
 * Marks which password a session was opened with. It is derived from the
 * stored salted hash, so a change made by any of the platform's apps moves it,
 * and it reveals nothing about the password.
 */
export function staffPasswordMark(passwordHash: unknown): string | null {
  if (typeof passwordHash !== 'string' || !passwordHash) return null;
  return createHash('sha256').update(`staff-session:${passwordHash}`).digest('base64url').slice(0, 22);
}

/** What an account may do now: fixed for administrators, stored for the rest. */
export function effectiveStaffPermissions(
  account: { role: string; permissions?: unknown },
): AdminPermission[] {
  const role = account.role as AdminRole;
  return role !== 'admin' && role !== 'super_admin'
    && Array.isArray(account.permissions) && account.permissions.length > 0
    ? [...account.permissions] as AdminPermission[]
    : [...getDefaultPermissions(role)];
}

/**
 * A session ends as soon as the password changes, the role changes, or the
 * person loses a permission or a brand they held when they signed in. A
 * permission or brand added later does not end it.
 */
export function staffSessionStillStands(
  claims: Record<string, unknown>,
  account: { role: string; password?: unknown },
  held: { permissions: readonly string[]; tenantIds: readonly string[] },
): boolean {
  const mark = staffPasswordMark(account.password);
  if (!mark || claims.pwm !== mark || claims.role !== account.role) return false;
  const stillHeld = (claimed: unknown, now: readonly string[]) =>
    !Array.isArray(claimed) || claimed.every((item) => now.includes(item));
  return stillHeld(claims.permissions, held.permissions)
    && stillHeld(claims.tenantIds, held.tenantIds);
}

export async function signAdminSessionToken(
  identity: AdminSessionIdentity,
  enrollmentOnly = false,
): Promise<string> {
  return signToken(
    {
      sub: identity.userId,
      email: identity.email,
      given_name: identity.firstName,
      family_name: identity.lastName,
      role: identity.role,
      pwm: staffPasswordMark(identity.passwordHash),
      permissions: enrollmentOnly ? [] : identity.permissions,
      ...(identity.tenantIds
        ? { tenantIds: enrollmentOnly ? [] : identity.tenantIds }
        : {}),
      scope: enrollmentOnly ? ADMIN_ENROLLMENT_SCOPE : ADMIN_SESSION_SCOPE,
    },
    { expiresIn: enrollmentOnly ? '15m' : '8h' },
  );
}
