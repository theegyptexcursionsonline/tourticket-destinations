/**
 * A guest booking is kept with the account of its address, but the address alone
 * does not show who opened that account: a stranger may have registered it first.
 * Such a booking waits (`awaitingAddressProof`): the account sees it only once
 * its address has been proven. Staff, mails and the reference work as before.
 *
 * The main site (lib/bookings/addressOwner.ts) and the app's service
 * (src/utils/ownBookings.ts) read and write the same fields in the same
 * database. A field renamed here is a field they do not see.
 */
type Account = {
  _id: unknown;
  role?: string;
  emailVerified?: boolean;
  password?: string;
  firebaseUid?: string;
};

export type BookedAs = 'signed_in' | 'guest' | 'staff';

/** Not read by default, and needed to tell whether anybody can sign in to the account. */
export const SIGN_IN_FIELDS = '+password +firebaseUid';

/** Somebody can sign in to this customer account, and nobody has proven its address. */
function mayBeAStrangers(account: Account): boolean {
  return (account.role ?? 'customer') === 'customer'
    && account.emailVerified !== true
    && Boolean(account.password || account.firebaseUid);
}

/** Spread into every new booking. Load the account with SIGN_IN_FIELDS. */
export function addressMarks(
  account: Account,
  booked: { name: string; by: 'guest' | 'staff'; signedInAccountId?: string | null },
): { bookedAs: BookedAs; awaitingAddressProof?: true; bookedForName?: string } {
  const signedIn = Boolean(booked.signedInAccountId) && String(account._id) === booked.signedInAccountId;
  return {
    bookedAs: signedIn ? 'signed_in' : booked.by,
    ...(mayBeAStrangers(account) && !signedIn
      ? { awaitingAddressProof: true as const, bookedForName: booked.name.trim().slice(0, 160) }
      : {}),
  };
}

/**
 * The bookings a signed-in guest may list, open, cancel or review.
 *
 * While the address of an account is unconfirmed, the account sees only
 * bookings recorded as made while signed in to it. Every other booking stays
 * with the account for the team and waits, including those from before
 * `bookedAs` was recorded. Confirming the address brings them all in at once.
 * Read each time; no booking is changed.
 *
 * Undo, same name on the main site and in the app's service:
 * SHOW_UNRECORDED_BOOKINGS=true. Bookings marked as waiting stay hidden.
 */
export function bookingsOfAccount(account: { _id: unknown; emailVerified?: boolean }): Record<string, unknown> {
  const recordedOnly = process.env.SHOW_UNRECORDED_BOOKINGS === 'true' ? {} : { bookedAs: 'signed_in' };
  return {
    user: account._id,
    ...(account.emailVerified === true ? {} : { ...recordedOnly, awaitingAddressProof: { $ne: true } }),
  };
}

/** The name of the person travelling: a stranger's account name must not reach the guide or a mail. */
export function bookingGuestName(
  booking: { bookedForName?: string | null } | null | undefined,
  user: { firstName?: string; lastName?: string; name?: string } | null | undefined,
): string {
  return booking?.bookedForName?.trim()
    || [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim()
    || user?.name
    || '';
}

/** The account's phone may have been typed by somebody who does not own the address. */
export function bookingGuestPhone(
  booking: { customerPhone?: string | null; awaitingAddressProof?: boolean },
  user: { phone?: string } | null | undefined,
): string | undefined {
  return booking.customerPhone || (booking.awaitingAddressProof ? undefined : user?.phone) || undefined;
}
