import { getDefaultPermissions, type AdminRole } from '@/lib/constants/adminPermissions';

// Pure RBAC guards for team-member mutations (deactivate / demote / delete).
// Kept side-effect-free so the rules are unit-testable without a database; the
// route supplies the live super-admin count.

export type TeamMutationAction = 'delete' | 'deactivate' | 'demote';

export type TeamMutationGuardResult =
  | { ok: true }
  | { ok: false; status: number; error: string };

export interface TeamMutationGuardInput {
  actorUserId: string;
  targetUserId: string;
  targetRole: string;
  targetIsActive: boolean;
  action: TeamMutationAction;
  /** Count of OTHER active super_admins (excluding the target). */
  otherActiveSuperAdmins: number;
}

/**
 * Blocks two classes of invalid team-mutation:
 *  1. Self-lockout — an admin deleting or deactivating their own account.
 *  2. Removing the last active super administrator (by delete, deactivate, or
 *     demotion), which would strip everyone of super-admin-only powers
 *     (granting manageTenants, all-brands user access, team cleanup).
 */
export function guardTeamMutation(input: TeamMutationGuardInput): TeamMutationGuardResult {
  const isSelf = input.actorUserId === input.targetUserId;

  if (isSelf && input.action === 'delete') {
    return { ok: false, status: 409, error: 'You cannot delete your own account.' };
  }
  if (isSelf && input.action === 'deactivate') {
    return { ok: false, status: 409, error: 'You cannot deactivate your own account.' };
  }

  const removesActiveSuperAdmin =
    input.targetRole === 'super_admin' && input.targetIsActive;
  if (removesActiveSuperAdmin && input.otherActiveSuperAdmins === 0) {
    return {
      ok: false,
      status: 409,
      error: 'Cannot remove the last active super administrator.',
    };
  }

  return { ok: true };
}

export interface TeamGrantInput {
  actor: { role: string; permissions: readonly string[]; tenantIds: readonly string[] };
  /** Absent when somebody new is invited. */
  current?: { role: string; permissions?: readonly string[]; tenantIds?: readonly string[] };
  resulting: { role: string; permissions?: readonly string[] };
}

/** What an account can really do: the two full roles ignore their stored list. */
export function effectiveTeamPermissions(member: { role: string; permissions?: readonly string[] }): string[] {
  const stored = member.permissions ?? [];
  return member.role === 'admin' || member.role === 'super_admin' || stored.length === 0
    ? getDefaultPermissions(member.role as AdminRole)
    : [...stored];
}

/**
 * Nobody hands out, or takes over, more than they hold. Covers inviting,
 * changing a role or permission list, and setting another member's password
 * (which is a way to become them).
 */
export function guardTeamGrant({ actor, current, resulting }: TeamGrantInput): TeamMutationGuardResult {
  if (actor.role === 'super_admin') return { ok: true };
  const refused = (error: string) => ({ ok: false as const, status: 403, error });
  if (resulting.role === 'super_admin' || current?.role === 'super_admin') {
    return refused('Only super administrators can manage super administrator access.');
  }
  // The admin role carries its full set, whatever shorter list is sent with it.
  if (resulting.role === 'admin' && current?.role !== 'admin' && actor.role !== 'admin') {
    return refused('Only administrators can give the admin role.');
  }
  const held = new Set(effectiveTeamPermissions(actor));
  if (current) {
    if (effectiveTeamPermissions(current).some((permission) => !held.has(permission))) {
      return refused('This account has more access than yours.');
    }
    if ((current.tenantIds ?? []).some((id) => !actor.tenantIds.includes(id))) {
      return refused('This account also works for brands you are not assigned to.');
    }
  }
  if (effectiveTeamPermissions(resulting).some((permission) => !held.has(permission))) {
    return refused('You can only give permissions you hold yourself.');
  }
  return { ok: true };
}
