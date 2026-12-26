import { addressMarks, SIGN_IN_FIELDS } from '@/lib/bookings/accountBookings';
import { randomReferencePart } from '@/lib/booking/randomReferencePart';
import type { Types } from 'mongoose';
import { withAdminAudit } from '@/lib/admin/adminAudit';
// app/api/bookings/manual/route.ts
/**
 * Manual Booking API (Admin-only)
 *
 * POST /api/bookings/manual
 * Creates a booking for phone/walk-in/corporate bookings.
 *
 * Requirements handled:
 * - Admin auth + createdBy
 * - source = 'manual'
 * - Tenant/brand selection required
 * - Auto-calc pricing from booking option + participants
 * - Apply best active offer
 * - Generate tenant-prefixed unique booking reference
 * - Optional confirmation email
 */

import { NextRequest, NextResponse } from 'next/server';
import dbConnect from '@/lib/dbConnect';
import Booking from '@/lib/models/Booking';
import Tour from '@/lib/models/Tour';
import User from '@/lib/models/user';
import SpecialOffer from '@/lib/models/SpecialOffer';
import { canAccessTenant, requireAdminAuth, tenantForbiddenResponse } from '@/lib/auth/adminAuth';
import { getTenantConfigCached } from '@/lib/tenant';
import { ITenant } from '@/lib/models/Tenant';
import { EmailService } from '@/lib/email/emailService';
import { TenantEmailBranding } from '@/lib/email/type';
import { resolveTenantEmailWebsite } from '@/lib/email/tenantWebsite';
import {
  getBestOffer,
  isOfferApplicableToTour,
  isOfferApplicableByTravelDate,
  type OfferData,
} from '@/lib/utils/offerCalculations';
import { resolveEffectivePrice } from '@/lib/revenue/pricingResolver';
import { STANDARD_OPTION_KEY } from '@/lib/revenue/pricingContract';
import { guestPricedSubtotal } from '@/lib/revenue/guestPrices';
import { ParticipantCountError, validateParticipantCounts } from '@/lib/bookings/participantCounts';
import { contactFormUrl, publishedContact } from '@/lib/contact/publishedContact';

function splitName(fullName: string): { firstName: string; lastName: string } {
  const safe = String(fullName || '').trim();
  if (!safe) return { firstName: 'Guest', lastName: 'Customer' };
  const parts = safe.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return { firstName: parts[0], lastName: '' };
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
}

function ensureDateOnlyString(dateInput: string): string | null {
  const match = String(dateInput || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  return `${match[1]}-${match[2]}-${match[3]}`;
}

function getTenantEmailBranding(tenantConfig: ITenant | null, baseUrl: string): TenantEmailBranding | undefined {
  if (!tenantConfig) return undefined;

  const contact = publishedContact(tenantConfig.contact);
  return {
    tenantId: tenantConfig.tenantId,
    companyName: tenantConfig.name,
    logo: tenantConfig.branding?.logo,
    primaryColor: tenantConfig.branding?.primaryColor || '#E63946',
    secondaryColor: tenantConfig.branding?.secondaryColor || '#1D3557',
    accentColor: tenantConfig.branding?.accentColor || '#F4A261',
    contactEmail: contact.email,
    contactFormUrl: contactFormUrl(tenantConfig.domain),
    contactPhone: contact.phone,
    website: resolveTenantEmailWebsite(tenantConfig.domain, baseUrl),
    supportEmail: contact.supportEmail,
    socialLinks: {
      facebook: tenantConfig.socialLinks?.facebook,
      instagram: tenantConfig.socialLinks?.instagram,
      twitter: tenantConfig.socialLinks?.twitter,
    },
    fromName: tenantConfig.email?.fromName || tenantConfig.name,
    fromEmail: tenantConfig.email?.fromEmail,
  };
}

async function generateUniqueBookingReference(tenantId: string, tenantConfig?: ITenant | null): Promise<string> {
  const maxAttempts = 10;

  let prefix = 'BKG';
  if (tenantConfig?.name) {
    prefix =
      tenantConfig.name
        .split(' ')
        .map((w) => w.charAt(0).toUpperCase())
        .join('')
        .slice(0, 4) || 'BKG';
  } else if (tenantId) {
    prefix = tenantId.replace(/-/g, '').slice(0, 4).toUpperCase() || 'BKG';
  }

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const timestamp = Date.now().toString().slice(-8);
    const random = randomReferencePart(6);
    const reference = `${prefix}-${timestamp}-${random}`;
    const existing = await Booking.findOne({ tenantId, bookingReference: reference }).lean();
    if (!existing) return reference;
    await new Promise((r) => setTimeout(r, 50));
  }

  return `${prefix}-${Date.now()}-${randomReferencePart(10)}`;
}

function formatMoney(amount: number, symbol = '$'): string {
  const safe = Number.isFinite(amount) ? Number(amount) : 0;
  return `${symbol}${safe.toFixed(2)}`;
}

async function POSTHandler(request: NextRequest) {
  const auth = await requireAdminAuth(request, { permissions: ['manageBookings'] });
  if (auth instanceof NextResponse) return auth;

  await dbConnect();

  try {
    const body = await request.json();

    const {
      tenantId,
      tourId,
      bookingOptionType, // Tour.bookingOptions[].type
      bookingOptionKey,
      quoteVersion,
      date, // YYYY-MM-DD
      time, // HH:MM
      adults = 1,
      children = 0,
      infants = 0,

      customerName,
      customerEmail,
      customerPhone,
      customerCountry,
      specialRequests,

      pickupLocation,
      pickupAddress,
      hotelPickupDetails,

      paymentStatus = 'paid', // paid | pending | pay_on_arrival
      paymentMethod = 'cash', // cash | card | bank | other
      amountPaid,

      internalNotes,
      sendConfirmationEmail = true,
    } = body || {};

    if (!tenantId || tenantId === 'all') {
      return NextResponse.json(
        { success: false, error: 'Brand selection is required.' },
        { status: 400 },
      );
    }
    if (!canAccessTenant(auth, tenantId)) return tenantForbiddenResponse();

    if (!tourId || !bookingOptionType || !date || !time) {
      return NextResponse.json(
        { success: false, error: 'Tour, option, date, and time are required.' },
        { status: 400 },
      );
    }

    if (!customerName || !customerEmail || !customerPhone) {
      return NextResponse.json(
        { success: false, error: 'Customer name, email, and phone are required.' },
        { status: 400 },
      );
    }

    const dateString = ensureDateOnlyString(date);
    if (!dateString) {
      return NextResponse.json({ success: false, error: 'Invalid date format.' }, { status: 400 });
    }

    const {
      adults: numericAdults,
      children: numericChildren,
      infants: numericInfants,
      total: totalGuests,
    } = validateParticipantCounts({ adults, children, infants });

    const tour = await Tour.findOne({
      _id: tourId,
      archivedAt: null,
      $or: [{ tenantId }, { tenantIds: tenantId }],
    }).lean();
    if (!tour) {
      return NextResponse.json({ success: false, error: 'Tour not found.' }, { status: 404 });
    }

    const bookingOptions = Array.isArray(tour.bookingOptions) ? tour.bookingOptions : [];
    const optionsByType = bookingOptions.filter((option: any) => option?.type === bookingOptionType);
    const selectedOption = bookingOptionKey === STANDARD_OPTION_KEY && bookingOptions.length === 0
      ? {
          id: 'standard-default',
          pricingKey: STANDARD_OPTION_KEY,
          type: 'Per Person',
          label: `${tour.title} - Standard Experience`,
          price: tour.discountPrice,
          originalPrice: tour.originalPrice,
          duration: tour.duration,
        }
      : bookingOptionKey
        ? bookingOptions.find((option: any) => option?.pricingKey === bookingOptionKey)
        : optionsByType.length === 1 ? optionsByType[0] : undefined;
    if (!selectedOption || (bookingOptionKey && selectedOption.type !== bookingOptionType)) {
      return NextResponse.json(
        { success: false, error: 'Selected booking option not found for this tour.' },
        { status: 400 },
      );
    }
    if (!selectedOption.pricingKey) {
      return NextResponse.json(
        { success: false, error: 'This booking option is awaiting its RevenuePilot pricing key.' },
        { status: 409 },
      );
    }

    const quote = await resolveEffectivePrice({
      tenantId,
      tourId: String(tourId),
      optionKey: selectedOption.pricingKey || STANDARD_OPTION_KEY,
      date: dateString,
      time: String(time),
    });
    if (!Number.isInteger(Number(quoteVersion)) || Number(quoteVersion) !== quote.version) {
      return NextResponse.json(
        { success: false, code: 'PRICE_CHANGED', error: 'The selected price changed. Review the refreshed quote before creating the booking.', quote },
        { status: 409, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    const guestPrices = quote.prices;
    const subtotal = guestPricedSubtotal(selectedOption, guestPrices, numericAdults, numericChildren, numericInfants);
    const basePrice = guestPrices.adult;

    // Apply best active offer (server-side)
    const now = new Date();
    const travelDate = new Date(`${dateString}T00:00:00.000Z`);

    const activeOffersRaw = await SpecialOffer.find({
      tenantId,
      isActive: true,
      startDate: { $lte: now },
      endDate: { $gte: now },
      $or: [
        { usageLimit: { $exists: false } },
        { usageLimit: null },
        { $expr: { $lt: ['$usedCount', '$usageLimit'] } },
      ],
    })
      .sort({ priority: -1, discountValue: -1 })
      .lean();

    const applicableOffers: OfferData[] = [];
    for (const offer of activeOffersRaw) {
      const normalized: OfferData = {
        ...(offer as any),
        _id: String((offer as any)._id),
        applicableTours: (offer as any).applicableTours?.map((t: any) => String(t)) || [],
        excludedTours: (offer as any).excludedTours?.map((t: any) => String(t)) || [],
        tourOptionSelections:
          (offer as any).tourOptionSelections?.map((ts: any) => ({
            tourId: String(ts.tourId),
            selectedOptions: ts.selectedOptions || [],
            allOptions: ts.allOptions !== false,
          })) || [],
      };

      if (!isOfferApplicableToTour(normalized, String(tourId), String(bookingOptionType))) continue;
      if (!isOfferApplicableByTravelDate(normalized, travelDate)) continue;
      applicableOffers.push(normalized);
    }

    const best = getBestOffer(applicableOffers, subtotal, travelDate, totalGuests);
    const discountedTotal = best?.discountedPrice ?? subtotal;
    const discountAmount = best?.discountAmount ?? 0;

    // Payment mapping
    const normalizedPaymentStatus =
      paymentStatus === 'pay_on_arrival' ? 'pay_on_arrival' : paymentStatus === 'pending' ? 'pending' : 'paid';

    const normalizedPaymentMethod =
      paymentMethod === 'card' ? 'card' : paymentMethod === 'bank' ? 'bank' : paymentMethod === 'other' ? 'other' : 'cash';

    const bookingStatus: 'Confirmed' | 'Pending' | 'Cancelled' =
      normalizedPaymentStatus === 'paid' ? 'Confirmed' : 'Pending';

    // Find or create user by email
    const emailLower = String(customerEmail).trim().toLowerCase();
    let user: any = await User.findOne({ email: emailLower }).select(SIGN_IN_FIELDS).lean();
    if (!user) {
      const nameParts = splitName(String(customerName));
      const created = await User.create({
        firstName: nameParts.firstName,
        lastName: nameParts.lastName,
        email: emailLower,
        authProvider: 'jwt',
        emailVerified: false,
        // role defaults to customer via schema default
      });
      user = created.toObject();
    }

    const tenantConfig = await getTenantConfigCached(tenantId);
    const bookingReference = await generateUniqueBookingReference(tenantId, tenantConfig);

    const bookingDoc = await Booking.create({
      tenantId,
      bookingReference,
      tour: tourId,
      user: (user as any)._id,
      ...addressMarks(user, { name: String(customerName), by: 'staff' }),
      source: 'manual',
      // The model turns the signed-in user's id into a record id when it saves.
      createdBy: auth.userId === 'env-admin' ? undefined : (auth.userId as unknown as Types.ObjectId),
      customerPhone: String(customerPhone),
      customerCountry: customerCountry ? String(customerCountry) : undefined,
      date: new Date(`${dateString}T00:00:00.000Z`),
      dateString,
      time: String(time),
      guests: totalGuests,
      totalPrice: discountedTotal,
      currency: quote.currency,
      status: bookingStatus,
      paymentMethod: normalizedPaymentMethod,
      paymentStatus: normalizedPaymentStatus,
      amountPaid: amountPaid !== undefined && amountPaid !== '' ? Number(amountPaid) : undefined,
      specialRequests: specialRequests ? String(specialRequests) : undefined,
      pickupLocation: pickupLocation ? String(pickupLocation) : undefined,
      pickupAddress: pickupAddress ? String(pickupAddress) : undefined,
      hotelPickupDetails: hotelPickupDetails ? String(hotelPickupDetails) : undefined,
      internalNotes: internalNotes ? String(internalNotes) : undefined,
      adultGuests: numericAdults,
      childGuests: numericChildren,
      infantGuests: numericInfants,
      guestPrices,
      selectedBookingOption: {
        id: String(selectedOption.id),
        pricingKey: String(selectedOption.pricingKey),
        type: String(selectedOption.type),
        title: String(selectedOption.label),
        price: basePrice,
        originalPrice: selectedOption.originalPrice ? Number(selectedOption.originalPrice) : undefined,
        duration: selectedOption.duration ? String(selectedOption.duration) : undefined,
        badge: selectedOption.badge ? String(selectedOption.badge) : undefined,
      },
      priceSnapshot: {
        guestPrices,
        version: quote.version,
        sourceVersion: quote.sourceVersion,
        executionId: quote.executionId || undefined,
        overrideId: quote.overrideId || undefined,
        source: quote.source,
        capturedAt: new Date(),
      },
      appliedOffer: best
        ? {
            id: best.offer._id,
            name: best.offer.name,
            offerType: best.offer.type,
            discountAmount: best.discountAmount,
            discountValue: best.offer.discountValue,
            endDate: best.offer.endDate ? new Date(best.offer.endDate) : undefined,
          }
        : undefined,
    });

    // Optional confirmation email
    if (sendConfirmationEmail) {
      try {
        const emailBaseUrl = process.env.NEXT_PUBLIC_BASE_URL || '';
        await EmailService.sendBookingConfirmation({
          customerName: String(customerName),
          customerEmail: emailLower,
          customerPhone: String(customerPhone),
          tourTitle: (tour as any).title || 'Tour',
          bookingDate: new Date(`${dateString}T00:00:00.000Z`).toLocaleDateString('en-US', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          }),
          bookingTime: String(time),
          participants: `${totalGuests} participant${totalGuests !== 1 ? 's' : ''}`,
          participantBreakdown: [
            numericAdults > 0 ? `${numericAdults} x Adult ($${basePrice.toFixed(2)})` : null,
            numericChildren > 0 ? `${numericChildren} x Child ($${guestPrices.child.toFixed(2)})` : null,
            numericInfants > 0
              ? (guestPrices.infant > 0 ? `${numericInfants} x Infant ($${guestPrices.infant.toFixed(2)})` : `${numericInfants} x Infant (Free)`)
              : null,
          ]
            .filter(Boolean)
            .join(', '),
          totalPrice: formatMoney(discountedTotal),
          bookingId: bookingDoc.bookingReference || (bookingDoc._id as any).toString(),
          bookingOption: String(selectedOption.label),
          specialRequests: specialRequests ? String(specialRequests) : undefined,
          hotelPickupDetails: hotelPickupDetails ? String(hotelPickupDetails) : undefined,
          meetingPoint: (tour as any).meetingPoint || 'Meeting point will be confirmed',
          contactNumber: publishedContact(tenantConfig?.contact).phone || undefined,
          tourImage: (tour as any).image,
          baseUrl: emailBaseUrl,
          orderedItems: [
            {
              title: (tour as any).title || 'Tour',
              quantity: numericAdults,
              childQuantity: numericChildren,
              infantQuantity: numericInfants,
              price: basePrice,
              guestPrices,
              totalPrice: formatMoney(discountedTotal),
              selectedBookingOption: String(selectedOption.label),
            },
          ],
          pricingDetails: {
            currencySymbol: '$',
            subtotal: formatMoney(subtotal),
            serviceFee: formatMoney(0),
            tax: formatMoney(0),
            discount: formatMoney(discountAmount),
            total: formatMoney(discountedTotal),
          },
          tenantBranding: getTenantEmailBranding(tenantConfig, emailBaseUrl),
        } as any);
        await Booking.updateOne(
          { _id: bookingDoc._id },
          { $set: { confirmationSentAt: new Date() }, $unset: { confirmationEmailFailedAt: 1, confirmationEmailFailureCode: 1 } },
        ).catch(() => undefined);
      } catch (e) {
        // Don't fail booking creation if email fails — record it for the admin UI.
        console.error('Manual booking: failed to send confirmation email', e);
        const failureCode = (e instanceof Error ? e.message : 'unknown_error').slice(0, 200);
        await Booking.updateOne(
          { _id: bookingDoc._id },
          { $set: { confirmationEmailFailedAt: new Date(), confirmationEmailFailureCode: failureCode } },
        ).catch(() => undefined);
      }
    }

    // Admin/operator alert email (always try; independent of customer confirmation toggle)
    try {
      const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || '';
      const operatorEmail = publishedContact(tenantConfig?.contact).email || process.env.ADMIN_NOTIFICATION_EMAIL;
      console.log(`📧 [Manual Booking] Sending operator notification for booking ${bookingDoc.bookingReference || bookingDoc._id} to: ${operatorEmail || 'NOT CONFIGURED'}`);

      await EmailService.sendAdminBookingAlert({
        customerName: String(customerName),
        customerEmail: emailLower,
        customerPhone: String(customerPhone),
        tourTitle: (tour as any).title || 'Tour',
        bookingId: bookingDoc.bookingReference || String(bookingDoc._id),
        bookingDate: new Date(`${dateString}T00:00:00.000Z`).toLocaleDateString('en-US', {
          weekday: 'long',
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        }),
        bookingTime: String(time),
        totalPrice: formatMoney(discountedTotal),
        paymentMethod: normalizedPaymentMethod,
        paymentStatus: paymentMethod === 'pay_later' ? 'Pay on Arrival' : 'Paid',
        bookingSource: 'manual',
        specialRequests: specialRequests ? String(specialRequests) : undefined,
        hotelPickupDetails: hotelPickupDetails ? String(hotelPickupDetails) : undefined,
        adminDashboardLink: `https://dashboard.egypt-excursionsonline.com/admin/bookings/${String(bookingDoc._id)}`,
        baseUrl,
        tours: [
          {
            title: (tour as any).title || 'Tour',
            date: new Date(`${dateString}T00:00:00.000Z`).toLocaleDateString('en-US', {
              weekday: 'short',
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            }),
            time: String(time),
            adults: numericAdults,
            children: numericChildren,
            infants: numericInfants,
            bookingOption: String(selectedOption.label),
            price: formatMoney(discountedTotal),
          },
        ],
        bookedAt: new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }),
        tenantBranding: getTenantEmailBranding(tenantConfig, baseUrl),
        adminEmail: publishedContact(tenantConfig?.contact).email || undefined,
      } as any);
    } catch (e) {
      console.error(`❌ [Manual Booking] Failed to send operator notification email for booking ${bookingDoc.bookingReference || bookingDoc._id}:`, e);
    }

    return NextResponse.json({
      success: true,
      data: {
        id: (bookingDoc._id as any).toString(),
        bookingReference: bookingDoc.bookingReference,
        totalPrice: bookingDoc.totalPrice,
        subtotal,
        discountAmount,
        appliedOffer: bookingDoc.appliedOffer,
        status: bookingDoc.status,
        paymentStatus: bookingDoc.paymentStatus,
      },
    });
  } catch (error: any) {
    console.error('Failed to create manual booking:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to create manual booking' },
      { status: error instanceof ParticipantCountError ? 400 : 500 },
    );
  }
}

export const POST = withAdminAudit(POSTHandler);
