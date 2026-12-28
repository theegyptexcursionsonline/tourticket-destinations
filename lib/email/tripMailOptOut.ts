// "Stop these emails" for the two mails a guest did not ask for one by one: the reminder the
// day before and the thank-you the day after. Confirmations, changes, cancellations, refunds
// and password mails never look here. The main site does the same with the same record
// (its lib/email/tripMailOptOut.ts): the link, the collection and the hash must stay alike.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import mongoose from 'mongoose';
import dbConnect from '@/lib/dbConnect';
import Booking from '@/lib/models/Booking';
import TripMailOptOut from '@/lib/models/TripMailOptOut';
import User from '@/lib/models/user';
import { TRIP_MAIL_SITES } from '@/lib/email/tripMailSites';

const TOKEN = /^([0-9a-f]{24})([A-Za-z0-9_-]{43})$/;

function signature(bookingId: string): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is not set.');
  return createHmac('sha256', secret).update(`trip-mail-unsubscribe:v1:${bookingId}`).digest('base64url');
}

/**
 * The booking's id and our signature: no address, no name. No dot either, because the proxy
 * takes an address with a dot for a file.
 */
export function unsubscribeToken(bookingId: unknown): string {
  const id = String(bookingId).toLowerCase();
  return `${id}${signature(id)}`;
}

/** The booking's id, or null when the link was not made by us. */
export function readUnsubscribeToken(token: string): string | null {
  const [, id, given] = TOKEN.exec(token) ?? [];
  if (!id) return null;
  return timingSafeEqual(Buffer.from(signature(id)), Buffer.from(given)) ? id : null;
}

export function unsubscribeLinks(bookingId: unknown, baseUrl: string) {
  const token = unsubscribeToken(bookingId);
  const origin = baseUrl.replace(/\/+$/, '');
  return {
    /** For the reader. Opening it changes nothing: mail scanners open links too. */
    page: `${origin}/unsubscribe/${token}`,
    /** For the mail program's own unsubscribe button, which sends a POST (RFC 8058). */
    oneClick: `${origin}/api/unsubscribe/${token}`,
  };
}

export const hashGuestAddress = (email: string) =>
  createHash('sha256').update(email.trim().toLowerCase()).digest('hex');

/** Throws when the answer cannot be read: a mail we are not sure about is not sent. */
export async function hasStoppedTripMails(tenantId: string, email: string): Promise<boolean> {
  return Boolean(await TripMailOptOut.exists({ tenantId, emailHash: hashGuestAddress(email) }));
}

/** The guest behind a genuine link of this site; null for a forged one, or one of another site. */
async function guestOf(tenantId: string, token: string): Promise<{ tenantId: string; emailHash: string } | null> {
  const bookingId = readUnsubscribeToken(token);
  if (!bookingId || !TRIP_MAIL_SITES.includes(tenantId)) return null;
  await dbConnect();
  const booking = await Booking.findOne({ _id: new mongoose.Types.ObjectId(bookingId), tenantId })
    .select('user').lean<{ user?: unknown } | null>();
  const guest = booking?.user
    ? await User.findById(booking.user).select('email').lean<{ email?: string } | null>()
    : null;
  return guest?.email ? { tenantId, emailHash: hashGuestAddress(guest.email) } : null;
}

export type TripMailState = 'on' | 'off';

export async function tripMailState(tenantId: string, token: string): Promise<TripMailState | null> {
  const guest = await guestOf(tenantId, token);
  if (!guest) return null;
  return await TripMailOptOut.exists(guest) ? 'off' : 'on';
}

/** Stops or restarts the mails. Doing it twice is the same as doing it once. */
export async function setTripMails(tenantId: string, token: string, state: TripMailState): Promise<TripMailState | null> {
  const guest = await guestOf(tenantId, token);
  if (!guest) return null;
  if (state === 'on') {
    await TripMailOptOut.deleteMany(guest);
  } else {
    await TripMailOptOut.updateOne(guest, { $setOnInsert: guest }, { upsert: true }).catch((error) => {
      // Two at once: the other one has just written the same record.
      if ((error as { code?: unknown })?.code !== 11000) throw error;
    });
  }
  return state;
}
