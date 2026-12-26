/**
 * One guest account serves these sites, the main site and the app. They share
 * `sessionsValidFrom`: the moment before which no sign-in counts any more. Each
 * sets it when a password changes or an account is switched off, and each
 * refuses an older sign-in on its next request.
 */
export function sessionsValidFromNow(now: number = Date.now()): Date {
  // Tokens carry whole seconds. Rounding down keeps the replacement session,
  // issued in the same second as the change, valid.
  return new Date(Math.floor(now / 1000) * 1000);
}

/** `signedInAtSeconds`: when the person signed in, or when the session was issued. */
export function sessionPredatesCutoff(
  signedInAtSeconds: unknown,
  sessionsValidFrom: Date | string | null | undefined,
): boolean {
  if (!sessionsValidFrom) return false;
  const cutoff = new Date(sessionsValidFrom).getTime();
  if (!Number.isFinite(cutoff)) return false;
  return typeof signedInAtSeconds !== 'number' || !Number.isFinite(signedInAtSeconds)
    || signedInAtSeconds * 1000 < cutoff;
}

/** Reset links already sent, by the main site and by the app. A new password ends them. */
export const OPEN_RESET_LINK_FIELDS = ['passwordResetTokenHash', 'passwordResetToken', 'passwordResetExpires'] as const;

export const withoutOpenResetLinks = Object.fromEntries(
  OPEN_RESET_LINK_FIELDS.map((field) => [field, 1 as const]),
);
