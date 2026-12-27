import { createHash, randomBytes } from 'crypto';
import { CONFIRMATION_MINUTES } from './confirmationRules';

/**
 * Proving that an account's address belongs to the person using the account.
 *
 * Anybody can register somebody else's address, so a mailed link alone is not
 * proof of the right thing: its real owner might press it in good faith and
 * open the account to the stranger. The link therefore counts only together
 * with a session of the very account it was sent for. Whoever finishes has
 * both the account and the mailbox.
 */

export const CONFIRMATION_TOKEN = /^[a-f0-9]{64}$/;

/** Only this is stored. The address is part of it: a changed address ends the link. */
export function confirmationHash(token: string, email: string): string {
  return createHash('sha256').update(`${token}\n${email.trim().toLowerCase()}`, 'utf8').digest('hex');
}

export function newConfirmation(email: string, now: number = Date.now()) {
  const token = randomBytes(32).toString('hex');
  return {
    token,
    fields: {
      emailConfirmTokenHash: confirmationHash(token, email),
      emailConfirmExpires: new Date(now + CONFIRMATION_MINUTES * 60_000),
    },
  };
}

export const WITHOUT_CONFIRMATION = { emailConfirmTokenHash: 1, emailConfirmExpires: 1 } as const;
