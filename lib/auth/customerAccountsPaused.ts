import { NextResponse } from 'next/server';
import { customerAccountsEnabled } from '@/lib/auth/customerAccounts';

/**
 * The answer of the password sign-in and sign-up addresses while accounts are
 * paused. Hiding the forms is not enough: a stranger who registers somebody
 * else's address here would later see what that person books as a guest, since
 * a guest booking is kept with the account of its address.
 */
export function customerAccountsPausedResponse(): NextResponse | null {
  if (customerAccountsEnabled()) return null;
  return NextResponse.json(
    { success: false, code: 'ACCOUNTS_PAUSED', error: 'Sign-in is temporarily unavailable. You can book as a guest.' },
    { status: 503 },
  );
}
