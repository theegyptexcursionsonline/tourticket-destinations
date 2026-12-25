// app/booking/verify/[reference]/page.tsx
'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { parseLocalDate } from '@/utils/date';
import { useTenant } from '@/contexts/TenantContext';
import Image from 'next/image';
import { whatsAppLink } from '@/lib/contact/whatsAppLink';
import { answeringTime } from '@/lib/content/answeringTime';

interface BookingDetails {
  bookingReference: string;
  tour: {
    title: string;
    image?: string;
    duration?: string;
  };
  date: string;
  dateString?: string; // YYYY-MM-DD format - timezone-safe
  time: string;
  guests: number;
  status: string;
  selectedBookingOption?: {
    title: string;
  };
}

export default function BookingVerificationPage() {
  const { tenant } = useTenant();
  const t = useTranslations('verifyPage');
  const locale = useLocale();
  const params = useParams();
  const reference = params?.reference as string;
  const [booking, setBooking] = useState<BookingDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<'missing' | 'failed' | null>(null);
  const [attempt, setAttempt] = useState(0);

  // Tenant-specific contact info
  const contactEmail = tenant?.contact?.email || '';
  const whatsApp = whatsAppLink(tenant?.contact?.whatsapp);

  useEffect(() => {
    async function fetchBooking() {
      try {
        setLoading(true);
        setError(null);
        const response = await fetch(`/api/booking/verify/${encodeURIComponent(reference)}`);
        if (response.status === 404) {
          setError('missing');
          return;
        }
        if (!response.ok) throw new Error(`verify ${response.status}`);
        const data = await response.json();
        setBooking(data.booking);
      } catch {
        // A fault on our side is not "no such booking".
        setError('failed');
      } finally {
        setLoading(false);
      }
    }

    if (reference) {
      fetchBooking();
    }
  }, [reference, attempt]);

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mb-4"></div>
          <p className="text-gray-600">{t('loading')}</p>
        </div>
      </div>
    );
  }

  if (error || !booking) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-xl p-8 text-center">
          <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-gray-900 mb-2">{error === 'missing' ? t('notFoundTitle') : t('failedTitle')}</h1>
          <p className="text-gray-600 mb-6">{error === 'missing' ? t('notFoundText') : t('failedText')}</p>
          {error !== 'missing' && (
            <button type="button" onClick={() => setAttempt((count) => count + 1)} className="me-3 inline-block rounded-lg border border-gray-300 px-6 py-3 font-medium text-gray-900 hover:bg-gray-50">
              {t('tryAgain')}
            </button>
          )}
          <Link 
            href="/" 
            className="inline-block px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            {t('home')}
          </Link>
        </div>
      </div>
    );
  }

  const formatDate = (dateString: string) => {
    const date = parseLocalDate(dateString);
    if (!date || isNaN(date.getTime())) return '';

    return date.toLocaleDateString(locale === 'en' ? 'en-US' : `${locale}-u-nu-latn`, {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  const getStatusColor = (status: string) => {
    switch (status.toLowerCase()) {
      case 'confirmed':
        return 'bg-green-100 text-green-800 border-green-200';
      case 'pending':
        return 'bg-yellow-100 text-yellow-800 border-yellow-200';
      case 'cancelled':
        return 'bg-red-100 text-red-800 border-red-200';
      default:
        return 'bg-gray-100 text-gray-800 border-gray-200';
    }
  };

  // The heading says what the booking is, not only that it exists.
  const status = booking.status.toLowerCase();
  const state = status === 'confirmed' || status === 'completed' ? 'confirmed'
    : status === 'pending' ? 'pending'
      : status === 'cancelled' || status === 'refunded' ? 'cancelled' : 'other';
  const good = state === 'confirmed';

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50 py-8 px-4">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          <div className={`inline-flex items-center justify-center w-16 h-16 rounded-full mb-4 ${good ? 'bg-green-100' : state === 'cancelled' ? 'bg-red-100' : 'bg-yellow-100'}`}>
            <svg aria-hidden="true" className={`w-8 h-8 ${good ? 'text-green-600' : state === 'cancelled' ? 'text-red-600' : 'text-yellow-700'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={good ? 'M5 13l4 4L19 7' : state === 'cancelled' ? 'M6 18L18 6M6 6l12 12' : 'M12 8v5m0 3h.01'} />
            </svg>
          </div>
          <h1 className="text-3xl font-bold text-gray-900 mb-2">{t(`${state}Title`)}</h1>
          <p className="text-gray-600">{t(`${state}Text`)}</p>
        </div>

        {/* Main Card */}
        <div className="bg-white rounded-2xl shadow-xl overflow-hidden mb-6">
          {/* Tour Image */}
          {booking.tour.image && (
            <div className="h-48 bg-gradient-to-r from-blue-600 to-purple-600 relative overflow-hidden">
              <Image
                src={booking.tour.image} 
                alt={booking.tour.title}
                fill
                unoptimized
                sizes="(max-width: 768px) 100vw, 768px"
                className="object-cover opacity-80"
              />
            </div>
          )}

          {/* Content */}
          <div className="p-8">
            {/* Tour Title */}
            <div className="mb-6">
              <h2 className="text-2xl font-bold text-gray-900 mb-2">{booking.tour.title}</h2>
              {booking.selectedBookingOption && (
                <p className="text-blue-600 font-medium">{booking.selectedBookingOption.title}</p>
              )}
            </div>

            {/* Status Badge */}
            <div className="mb-6">
              <span className={`inline-block px-4 py-2 rounded-full text-sm font-semibold border ${getStatusColor(booking.status)}`}>
                {t.has(`status.${status}`) ? t(`status.${status}`) : booking.status}
              </span>
            </div>

            {/* Details Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
              {/* Booking Reference */}
              <div className="bg-gray-50 rounded-xl p-4">
                <div className="text-sm text-gray-600 mb-1">{t('reference')}</div>
                <div className="text-lg font-mono font-bold text-gray-900">{booking.bookingReference}</div>
              </div>

              {/* Date & Time */}
              <div className="bg-gray-50 rounded-xl p-4">
                <div className="text-sm text-gray-600 mb-1">{t('dateTime')}</div>
                <div className="text-lg font-semibold text-gray-900">{formatDate(booking.dateString || booking.date)}</div>
                <div className="text-sm text-gray-600">{booking.time}</div>
              </div>

              {/* Guests */}
              <div className="bg-gray-50 rounded-xl p-4">
                <div className="text-lg font-semibold text-gray-900">{t('guests', { count: booking.guests })}</div>
              </div>
            </div>

            <p className="mb-6 text-sm text-gray-500">
              {t('private')}
            </p>

            {/* Nothing to bring to a trip that is cancelled */}
            {state !== 'cancelled' && (
            <div className="border-t border-gray-200 pt-6">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">{t('important')}</h3>
              <div className="space-y-3">
                <div className="flex items-start">
                  <div className="flex-shrink-0 w-6 h-6 bg-blue-100 rounded-full flex items-center justify-center me-3">
                    <span className="text-blue-600 text-sm">📱</span>
                  </div>
                  <p className="text-sm text-gray-600">{t('save')}</p>
                </div>
                <div className="flex items-start">
                  <div className="flex-shrink-0 w-6 h-6 bg-blue-100 rounded-full flex items-center justify-center me-3">
                    <span className="text-blue-600 text-sm">⏰</span>
                  </div>
                  <p className="text-sm text-gray-600">{t('arrive')}</p>
                </div>
                <div className="flex items-start">
                  <div className="flex-shrink-0 w-6 h-6 bg-blue-100 rounded-full flex items-center justify-center me-3">
                    <span className="text-blue-600 text-sm">🆔</span>
                  </div>
                  <p className="text-sm text-gray-600">{t('bring')}</p>
                </div>
              </div>
            </div>
            )}
          </div>
        </div>

        {/* Contact Support */}
        <div className="bg-gradient-to-r from-blue-600 to-purple-600 rounded-2xl shadow-xl p-8 text-white text-center">
          <h3 className="text-xl font-bold mb-2">{t('help')}</h3>
          <p className="mb-4 opacity-90">{answeringTime(locale).full}</p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            {contactEmail && (
              <a 
                href={`mailto:${contactEmail}`} 
                className="inline-flex items-center px-6 py-3 bg-white text-blue-600 rounded-lg font-semibold hover:bg-gray-100 transition-colors"
              >
                <svg className="w-5 h-5 me-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
                {t('email')}
              </a>
            )}
            {whatsApp && (
              <a 
                href={whatsApp}
                target="_blank" 
                rel="noopener noreferrer"
                className="inline-flex items-center px-6 py-3 bg-green-500 text-white rounded-lg font-semibold hover:bg-green-600 transition-colors"
              >
                <svg className="w-5 h-5 me-2" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
                </svg>
                WhatsApp
              </a>
            )}
            {!(contactEmail && whatsApp) && (
              <Link href="/contact" data-contact-form-link className="inline-flex items-center px-6 py-3 bg-white text-blue-600 rounded-lg font-semibold hover:bg-gray-100 transition-colors">
                {t('contactForm')}
              </Link>
            )}
          </div>
        </div>

        {/* Back to Home */}
        <div className="text-center mt-8">
          <Link 
            href="/" 
            className="inline-flex items-center text-blue-600 hover:text-blue-700 font-medium transition-colors"
          >
            <svg className="w-5 h-5 me-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
            {t('home')}
          </Link>
        </div>
      </div>
    </div>
  );
}
