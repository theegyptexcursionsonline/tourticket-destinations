// lib/jobs/emailJobs.ts
import type { Types } from 'mongoose';
import { bookingGuestName } from '@/lib/bookings/accountBookings';
import { publishedContact } from '@/lib/contact/publishedContact';
import { contentPath } from '@/lib/content/contentUrl';
import dbConnect from '@/lib/dbConnect';
import { EmailService } from '@/lib/email/emailService';
import { hasStoppedTripMails, unsubscribeLinks } from '@/lib/email/tripMailOptOut';
import { TRIP_MAIL_SITES } from '@/lib/email/tripMailSites';
import type { TenantEmailBranding, UnsubscribeLinks } from '@/lib/email/type';
import Booking, { type IBooking } from '@/lib/models/Booking';
import Tenant, { type ITenant } from '@/lib/models/Tenant';
import Tour, { type ITour } from '@/lib/models/Tour';
import User, { type IUser } from '@/lib/models/user';
import { getTenantEmailBranding } from '@/lib/tenant';

type PopulatedBooking = Omit<IBooking, 'tour' | 'user'> & { _id: Types.ObjectId; tour?: ITour; user?: IUser };
type Claim = 'tripReminderSentAt' | 'tripCompletionSentAt';

/** What a run actually did. Never a row count dressed as a send. */
export interface EmailJobResult {
  success: boolean;
  /** Bookings the day matched, before claiming. */
  matched: number;
  sent: number;
  failed: number;
  /** Already claimed by another run. */
  skipped: number;
  /** Guests who asked that site to stop these mails. */
  optedOut: number;
}

/** The day as stored, whatever the server's own time zone. */
function formatBookingDate(value: Date | string | undefined): string {
  const day = value ? new Date(value) : null;
  if (!day || Number.isNaN(day.getTime())) return '';
  return day.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
}

function dayWindow(offsetDays: number): { $gte: Date; $lte: Date } {
  const start = new Date();
  start.setDate(start.getDate() + offsetDays);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setHours(23, 59, 59, 999);
  return { $gte: start, $lte: end };
}

interface ReadyMail {
  booking: PopulatedBooking;
  tour: ITour;
  tenant: ITenant;
  /** The brand's own site, so no link leads a guest to another brand. */
  site: string;
  mail: {
    customerName: string;
    customerEmail: string;
    tourTitle: string;
    bookingDate: string;
    bookingLink: string;
    unsubscribe: UnsubscribeLinks;
    tenantBranding: TenantEmailBranding;
  };
}

/**
 * One run of one mail over one day of these sites' confirmed bookings. A booking is claimed with
 * a guarded write before its mail goes, so two runs cannot write to a guest twice; a mail that
 * did not go gives the claim back.
 */
async function run(claim: Claim, offsetDays: number, send: (ready: ReadyMail) => Promise<void>): Promise<EmailJobResult> {
  await dbConnect();
  const bookings = await Booking.find({
    tenantId: { $in: TRIP_MAIL_SITES },
    date: dayWindow(offsetDays),
    status: 'Confirmed',
    [claim]: { $exists: false },
  }).populate([{ path: 'tour', model: Tour }, { path: 'user', model: User }]) as unknown as PopulatedBooking[];

  const result: EmailJobResult = { success: true, matched: bookings.length, sent: 0, failed: 0, skipped: 0, optedOut: 0 };
  for (const booking of bookings) {
    let claimed = false;
    try {
      const { tour, user } = booking;
      const tenant = await Tenant.findOne({ tenantId: booking.tenantId }).lean<ITenant | null>();
      const tenantBranding = getTenantEmailBranding(tenant);
      if (!user?.email || !tour?.title || !tour.slug || !tenant || !tenantBranding?.website) {
        throw new Error('no address, trip or brand to write with');
      }
      // Throws when it cannot be read: a mail we are not sure about is not sent.
      if (await hasStoppedTripMails(booking.tenantId, user.email)) {
        result.optedOut += 1;
        continue;
      }
      const site = tenantBranding.website;
      const mail = {
        customerName: bookingGuestName(booking as never, user as never) || 'there',
        customerEmail: user.email,
        tourTitle: tour.title,
        bookingDate: formatBookingDate(booking.date),
        bookingLink: `${site}/booking/verify/${encodeURIComponent(booking.bookingReference)}`,
        unsubscribe: unsubscribeLinks(booking._id, site),
        tenantBranding,
      };
      const taken = await Booking.updateOne(
        { _id: booking._id, tenantId: booking.tenantId, [claim]: { $exists: false } },
        { $set: { [claim]: new Date() } },
      );
      if (taken.modifiedCount !== 1) {
        result.skipped += 1;
        continue;
      }
      claimed = true;
      await send({ booking, tour, tenant, site, mail });
      result.sent += 1;
    } catch (error) {
      result.failed += 1;
      console.error(`${claim} not sent booking=${String(booking._id)}:`, error instanceof Error ? error.message : 'error');
      if (claimed) {
        await Booking.updateOne({ _id: booking._id, tenantId: booking.tenantId }, { $unset: { [claim]: 1 } })
          .catch(() => console.error(`${claim} claim not given back booking=${String(booking._id)}`));
      }
    }
  }
  result.success = result.failed === 0;
  return result;
}

/** The day before (run once a day). */
export function sendTripReminders(): Promise<EmailJobResult> {
  return run('tripReminderSentAt', 1, ({ booking, tour, tenant, mail }) => EmailService.sendTripReminder({
    ...mail,
    bookingTime: booking.time,
    meetingPoint: tour.meetingPoint || 'Meeting point will be confirmed by our team',
    contactNumber: publishedContact(tenant.contact).phone || undefined,
    // No weather: nothing here knows it, and a fixed "Sunny, 28°C" is a forecast nobody looked up.
    whatToBring: ['Comfortable walking shoes', 'Sun hat and sunglasses', 'Water bottle', 'A light layer for the evening'],
    importantNotes: 'Please arrive 15 minutes early at the meeting point.',
    bookingId: booking.bookingReference,
  }));
}

/** The day after (run once a day). */
export function sendTripCompletionEmails(): Promise<EmailJobResult> {
  return run('tripCompletionSentAt', -1, ({ tour, site, mail }) => EmailService.sendTripCompletion({
    ...mail,
    // No recommended trips and no photo link: both were made up, with prices and pages that do not exist.
    reviewLink: `${site}${contentPath('tour', tour.slug, (tour as { urlType?: string }).urlType)}?review=true`,
  }));
}
