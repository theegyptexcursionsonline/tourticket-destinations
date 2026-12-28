'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { effectiveOptionPrice, effectiveTourPrice, isRealPrice, percentageOff } from '@/lib/pricing/effectivePrice';
import { bookableTripPrice } from '@/lib/pricing/displayPrice';
import { motion, AnimatePresence } from 'framer-motion';
import { useRouter } from '@/i18n/navigation';
import Image from 'next/image';
import {
  X, ArrowRight, ArrowLeft, Calendar, ShoppingCart, CreditCard,
  Loader2, Clock, User, Users, Plus, Minus, Check, Languages,
  ChevronDown, ChevronLeft, ChevronRight, Star, MapPin, Shield,
  Heart, Camera, Car,
  Gift, Sparkles, TrendingUp, CheckCircle, AlertCircle,
  Coffee, Calculator,
  BadgeDollarSign, Edit,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useLocale, useTranslations } from 'next-intl';
import { calendarMonthTitle, calendarWeekdayNames, formatBookingDate } from '@/lib/i18n/bookingDates';
import { formatDuration, formatLanguageList } from '@/lib/i18n/displayValues';
import { tourDifficultyLabel } from '@/lib/tours/difficultyLabel';
import { useCart } from '@/hooks/useCart';
import { useSettings } from '@/hooks/useSettings';
import { toDateOnlyString, parseLocalDate } from '@/utils/date';
import { loadCurrentBookingOptions } from '@/lib/bookings/liveBookingOptions';
import { ADD_ON_QUANTITY_VERSION, isPerPersonAddOn } from '@/lib/checkout/addOnPricing';
import { isAddOnAvailableForOption, normalizedBookingOptionKeys } from '@/lib/bookings/addOnAvailability';
import {
  bindTimeSlotsToOption,
  findSelectedBookingOption,
  isSelectedTimeSlot,
  nextAddOnSelectionQuantity,
  clampAddOnQuantity,
  addOnQuantityLimit,
  clampSelectedAddOnQuantities,
} from '@/lib/bookings/bookingSelection';
import { createLatestRequestGate } from '@/lib/bookings/latestRequestGate';
import { optionSubtotal } from '@/lib/bookings/optionSubtotal';
import { displayGuestPrices, guestPricedSubtotal, resolveCatalogueGuestPrices } from '@/lib/revenue/guestPrices';
import { groupAvailableAddOns } from '@/lib/bookings/addOnAvailability';
import { capacityAvailability, isUnitPricedType, unitCount, unitNounKey, effectiveUnitSize } from '@/lib/bookings/unitPricing';
import { bookingTerms, withoutFeePromises } from '@/lib/policy/bookingTerms';

// Enhanced Types with database compatibility
interface Tour {
  id?: string | number;
  _id?: string;
  title: string;
  image: string;
  originalPrice?: number;
  discountPrice: number;
  discountPercent?: number;
  destination?: {
    _id: string;
    name: string;
    slug?: string;
  } | string;
  duration?: string;
  rating?: number;
  bookings?: number;
  reviews?: number | any[];
  description?: string;
  longDescription?: string;
  slug?: string;
  maxGroupSize?: number;
  highlights?: string[];
  includes?: string[];
  whatsIncluded?: string[];
  whatsNotIncluded?: string[];
  revenueGuestPrices?: { adult: number; child: number; infant: number };
  bookingOptions?: BookingOption[];
  addOns?: any[];
  location?: {
    lat: number;
    lng: number;
    address: string;
  } | string;
  difficulty?: string;
  category?: {
    _id: string;
    name: string;
    slug?: string;
  } | string;
  tags?: string[];
  isFeatured?: boolean;
  availability?: {
    type?: string;
    availableDays?: number[];
    slots?: { time: string; capacity: number; price?: number; guestPrices?: { child?: number; infant?: number } }[];
    blockedDates?: string[];
    startDate?: string;
    endDate?: string;
    specificDates?: string[];
  };
  cancellationPolicy?: string;
  languages?: string[];
  operatedBy?: string;
  meetingPoint?: string;
}

interface BookingOption {
  id?: string;
  pricingKey?: string;
  type: string;
  label: string;
  price: number;
  originalPrice?: number;
  description?: string;
  duration?: string;
  languages?: string[];
  highlights?: string[];
  included?: string[];
  groupSize?: string;
  difficulty?: string;
  badge?: string;
  discount?: number;
  isRecommended?: boolean;
  applyTourDiscount?: boolean;
  guestPrices?: { adult: number; child: number; infant: number };
  timeSlots?: Array<{ id?: string; time: string; capacity?: number; available?: number; price?: number; originalPrice?: number; guestPrices?: { adult?: number; child?: number; infant?: number } }>;
}

interface TimeSlot {
  id: string;
  optionId?: string;
  time: string;
  available: number;
  price: number;
  originalPrice?: number;
  isPopular?: boolean;
  originalAvailable?: number;
  discount?: number;
  guestPrices?: { adult: number; child: number; infant: number };
  priceVersion?: number;
  priceSourceVersion?: string | null;
  priceExecutionId?: string | null;
  priceOverrideId?: string | null;
  priceSource?: 'catalogue' | 'override';
}

interface AddOnTour {
  id: string;
  name?: string;
  title?: string;
  duration?: string;
  languages?: string[];
  description: string;
  price: number;
  originalPrice?: number;
  availableTimes?: string[];
  required?: boolean;
  maxQuantity?: number;
  popular?: boolean;
  category?: 'Transport' | 'Photography' | 'Food' | 'Experience';
  icon?: React.ElementType;
  savings?: number;
  perGuest?: boolean;
  groupKey?: string;
  groupTitle?: string;
  pricingMethod?: 'per_unit' | 'per_person';
  bookingOptionKeys?: string[];
}

interface AvailabilityData {
  date: string;
  timeSlots: TimeSlot[];
  addOns: AddOnTour[];
  tourOptions: TourOption[];
  weatherInfo?: {
    condition: string;
    temperature: string;
    icon: string;
  };
  specialOffers?: SpecialOffer[];
}

interface TourOption {
  id: string;
  pricingKey?: string;
  type?: string;
  /** Participants one priced unit covers, and the booking minimum. */
  minCapacity?: number;
  /** Largest party allowed on one booking of this option. */
  maxCapacity?: number;
  title: string;
  price: number;
  guestPrices?: { adult: number; child: number; infant: number };
  originalPrice?: number;
  duration: string;
  languages: string[];
  description: string;
  timeSlots: TimeSlot[];
  highlights?: string[];
  included?: string[];
  groupSize?: string;
  difficulty?: string;
  badge?: string;
  discount?: number;
  isRecommended?: boolean;
  isStopSale?: boolean;
  stopSaleReason?: string;
  /** Nobody could ask whether it is free. It cannot be booked, and it is not called sold out either. */
  checkFailed?: boolean;
  /** No departure of this option has a real price: shown, never bookable online. */
  priceUnavailable?: boolean;
  /** Cheapest priced departure, used to quote a 0-base option before a time is chosen. */
  priceFromTime?: string;
}

interface SpecialOffer {
  id: string;
  title: string;
  description: string;
  discount: number;
  validUntil: string;
  type: 'early-bird' | 'group' | 'seasonal';
}

interface BookingData {
  selectedDate: Date | null;
  selectedTimeSlot: TimeSlot | null;
  adults: number;
  children: number;
  infants: number;
  selectedAddOns: { [key: string]: number };
  selectedLanguage: string;
  specialRequests?: string;
  contactInfo?: {
    email: string;
    phone: string;
  };
}

// Icons for authored add-ons.
const getAddOnIcon = (category: string) => {
  switch (category) {
    case 'Photography': return Camera;
    case 'Transport': return Car;
    case 'Food': return Coffee;
    default: return Gift;
  }
};

// Steps configuration
const STEPS = [
  // Message keys: the step names follow the page language (they were fixed
  // words in one language on every locale).
  { id: 1, title: 'booking.stepDateGuests', shortTitle: 'booking.stepShortDate', icon: Calendar },
  { id: 2, title: 'booking.stepTourOptions', shortTitle: 'booking.stepShortOptions', icon: Star },
  { id: 3, title: 'booking.stepEnhance', shortTitle: 'booking.stepShortEnhance', icon: Sparkles },
  { id: 4, title: 'booking.stepReviewBook', shortTitle: 'booking.stepShortReview', icon: CheckCircle },
];

const StepsIndicator: React.FC<{
  currentStep: number;
  onStepClick?: (step: number) => void;
  isClickable?: boolean;
}> = ({ currentStep, onStepClick, isClickable = false }) => {
  const t = useTranslations();
  return (
    <div
      data-testid="booking-drawer-progress"
      className="relative z-20 flex-shrink-0 px-3 py-2 sm:px-4 sm:py-3 bg-white border-b border-gray-200"
    >
      <div className="grid grid-cols-7 items-center max-w-xl mx-auto gap-0">
        {STEPS.map((step, index) => {
          const isCompleted = step.id < currentStep;
          const isActive = step.id === currentStep;
          const isClickable_ = isClickable && (isCompleted || isActive);
          
          return (
            <React.Fragment key={step.id}>
              {/* Step Circle with Perfect Alignment */}
              <motion.button
                onClick={() => isClickable_ && onStepClick?.(step.id)}
                disabled={!isClickable_}
                className={`flex flex-col items-center justify-center group ${
                  isClickable_ ? 'cursor-pointer' : 'cursor-default'
                }`}
                whileHover={isClickable_ ? { scale: 1.05 } : {}}
                whileTap={isClickable_ ? { scale: 0.95 } : {}}
              >
                {/* Circle */}
                <div className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center transition-all duration-300 border-2 mb-1 ${
                  isCompleted
                    ? 'bg-green-600 text-white border-green-500 shadow-md'
                    : isActive
                    ? 'bg-red-600 text-white border-red-500 shadow-lg scale-110'
                    : 'bg-white text-gray-500 border-gray-300 shadow-sm'
                } ${isClickable_ ? 'group-hover:shadow-lg group-hover:scale-110' : ''}`}>
                  
                  {isCompleted ? (
                    <Check size={14} strokeWidth={3} />
                  ) : (
                    <step.icon size={14} strokeWidth={2} />
                  )}
                  
                  {isActive && (
                    <motion.div
                      className="absolute w-8 h-8 sm:w-9 sm:h-9 rounded-full border-2 border-red-400/50"
                      animate={{ scale: [1, 1.3, 1], opacity: [0.8, 0, 0.8] }}
                      transition={{ duration: 1.8, repeat: Infinity }}
                    />
                  )}
                </div>

                {/* Text Below - Ultra Compact */}
                <div className="text-center">
                  <div className={`text-xs font-medium leading-tight ${
                    isActive || isCompleted ? 'text-gray-800' : 'text-gray-500'
                  }`}>
                    <div className="sm:hidden text-xs">{t(step.shortTitle)}</div>
                    <div className="hidden sm:block text-xs">{t(step.title)}</div>
                  </div>
                  <div className={`hidden sm:block text-xs mt-0.5 ${
                    isActive ? 'text-red-600' : isCompleted ? 'text-green-600' : 'text-gray-400'
                  }`}>
                    {isActive ? t('booking.stepCurrent') : isCompleted ? t('booking.stepDone') : t('booking.stepNext')}
                  </div>
                </div>
              </motion.button>

              {/* Arrow in Grid */}
              {index < STEPS.length - 1 && (
                <div className="flex justify-center">
                  <ArrowRight 
                    size={16} 
                    className={`${isCompleted ? 'text-green-500' : 'text-gray-300'} transition-colors duration-300`}
                    strokeWidth={2}
                  />
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};

// Enhanced Calendar Component with availability indicators
const CalendarWidget: React.FC<{
  selectedDate: Date | null;
  onDateSelect: (date: Date) => void;
  availabilityData?: { [key: string]: 'high' | 'medium' | 'low' | 'full' };
  availableDays?: number[]; // 0-6 for Sunday-Saturday
  // When false, stop-sale data hasn't been fetched yet. Suppresses the
  // colored dots + date clicks until the overlay loads so a stop-saled date
  // doesn't briefly render as "available".
  hasLoadedStopSales?: boolean;
}> = ({ selectedDate, onDateSelect, availabilityData = {}, availableDays, hasLoadedStopSales = true }) => {
  const ui = useTranslations('ui');
  const t = useTranslations();
  const locale = useLocale();
  const [currentMonth, setCurrentMonth] = useState(new Date());

  const daysInMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 0).getDate();
  const firstDayOfMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1).getDay();
  const today = new Date();

  // Month and weekday names follow the page language (they were English everywhere).
  const dayNames = calendarWeekdayNames(locale);

  const navigateMonth = (direction: 'prev' | 'next') => {
    setCurrentMonth(prev => {
      const newMonth = new Date(prev);
      if (direction === 'prev') {
        newMonth.setMonth(prev.getMonth() - 1);
      } else {
        newMonth.setMonth(prev.getMonth() + 1);
      }
      return newMonth;
    });
  };

  const getAvailabilityColor = (availability: string) => {
    switch (availability) {
      case 'high': return 'bg-green-100 border-green-300 text-green-800';
      case 'medium': return 'bg-yellow-100 border-yellow-300 text-yellow-800';
      case 'low': return 'bg-orange-100 border-orange-300 text-orange-800';
      case 'full': return 'bg-red-100 border-red-300 text-red-800 cursor-not-allowed';
      default: return 'bg-gray-50 border-gray-200 text-gray-700';
    }
  };

  const renderCalendarDays = () => {
    const days = [];

    // Previous month's trailing days
    for (let i = 0; i < firstDayOfMonth; i++) {
      const prevMonth = new Date(currentMonth);
      prevMonth.setMonth(currentMonth.getMonth() - 1);
      const prevMonthDays = new Date(prevMonth.getFullYear(), prevMonth.getMonth() + 1, 0).getDate();
      const day = prevMonthDays - firstDayOfMonth + i + 1;

      days.push(
        <div key={`prev-${day}`} className="w-10 h-10 text-sm text-gray-300 flex items-center justify-center">
          {day}
        </div>
      );
    }

    // Current month days
    for (let day = 1; day <= daysInMonth; day++) {
      const currentDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), day);
      const isToday = currentDate.toDateString() === today.toDateString();
      const isSelected = selectedDate && currentDate.toDateString() === selectedDate.toDateString();
      const isPast = currentDate < today && !isToday;
      const dateKey = toDateOnlyString(currentDate);
      const availability = availabilityData[dateKey];
      const isFull = availability === 'full';

      // Check if day of week is available (if availableDays is provided)
      const dayOfWeek = currentDate.getDay();
      const isDayUnavailable = availableDays && availableDays.length > 0 && !availableDays.includes(dayOfWeek);
      const isUnavailable = isPast || isFull || isDayUnavailable;

      const unavailableTitle = isPast
        ? undefined
        : isFull
        ? t('booking.unavailable')
        : isDayUnavailable
        ? t('booking.unavailable')
        : undefined;

      days.push(
        <motion.button
          key={day}
          onClick={() => !isUnavailable && onDateSelect(currentDate)}
          disabled={isUnavailable}
          title={unavailableTitle}
          aria-label={unavailableTitle ? `${day} — ${unavailableTitle}` : String(day)}
          whileHover={{ scale: isUnavailable ? 1 : 1.1 }}
          whileTap={{ scale: isUnavailable ? 1 : 0.95 }}
          className={`relative w-10 h-10 text-sm rounded-full border-2 transition-all font-medium ${
            isSelected
              ? 'bg-gradient-to-br from-red-500 to-orange-600 text-white border-red-600 shadow-lg scale-110'
              : isToday && !isDayUnavailable && !isFull
              ? 'bg-gradient-to-br from-red-100 to-red-200 text-red-700 border-red-300 font-bold'
              : isPast || isDayUnavailable || isFull
              ? 'text-gray-300 bg-gray-50 border-gray-100 cursor-not-allowed line-through'
              : availability
              ? getAvailabilityColor(availability) + ' hover:scale-105'
              : 'bg-white border-gray-200 text-gray-700 hover:border-gray-300 hover:scale-105'
          }`}
        >
          {day}
          {availability && availability !== 'full' && !isDayUnavailable && (
            <div className={`absolute -bottom-1 start-1/2 transform -translate-x-1/2 w-2 h-2 rounded-full ${
              availability === 'high' ? 'bg-green-400' :
              availability === 'medium' ? 'bg-yellow-400' :
              'bg-orange-400'
            }`} />
          )}
        </motion.button>
      );
    }

    return days;
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-white rounded-2xl shadow-xl border border-gray-100 p-4 sm:p-6"
    >
      {/* Calendar Header */}
      <div className="flex items-center justify-between mb-4 sm:mb-6">
        <div>
          <h3 className="text-lg sm:text-xl font-bold text-gray-800">
            {calendarMonthTitle(currentMonth, locale)}
          </h3>
          <p className="text-xs sm:text-sm text-gray-500 mt-1">{t('booking.selectDate')}</p>
        </div>
        <div className="flex gap-2">
          <motion.button
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            onClick={() => navigateMonth('prev')}
            className="p-2 hover:bg-gray-100 rounded-full transition-colors"
          >
            <ChevronLeft size={20} className="text-gray-600" />
          </motion.button>
          <motion.button
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            onClick={() => navigateMonth('next')}
            className="p-2 hover:bg-gray-100 rounded-full transition-colors"
          >
            <ChevronRight size={20} className="text-gray-600" />
          </motion.button>
        </div>
      </div>

      {hasLoadedStopSales ? (
        <>
          {/* Availability Legend - Mobile Friendly */}
          <div className="flex items-center justify-center gap-2 sm:gap-4 mb-4 text-xs">
            <div className="flex items-center gap-1">
              <div className="w-3 h-3 rounded-full bg-green-400"></div>
              <span className="text-gray-600">{t('booking.availabilityHigh')}</span>
            </div>
            <div className="flex items-center gap-1">
              <div className="w-3 h-3 rounded-full bg-yellow-400"></div>
              <span className="text-gray-600">{t('booking.availabilityMedium')}</span>
            </div>
            <div className="flex items-center gap-1">
              <div className="w-3 h-3 rounded-full bg-orange-400"></div>
              <span className="text-gray-600">{t('booking.availabilityLow')}</span>
            </div>
            <div className="flex items-center gap-1">
              <div className="w-3 h-3 rounded-full bg-red-400"></div>
              <span className="text-gray-600">{t('booking.unavailable')}</span>
            </div>
          </div>

          {/* Day names */}
          <div className="grid grid-cols-7 gap-1 mb-3">
            {dayNames.map(day => (
              <div key={day} className="text-center text-xs font-semibold text-gray-500 py-2">
                {day}
              </div>
            ))}
          </div>

          {/* Calendar grid */}
          <div className="grid grid-cols-7 gap-1">
            {renderCalendarDays()}
          </div>
        </>
      ) : (
        // Full-calendar skeleton while availability is loading. We hide the
        // legend (meaningless without data) and render one pulsing circle
        // per day cell so the entire calendar reads as "loading".
        <div aria-busy="true" aria-label={ui('loadingAvailability')}>
          <div className="flex items-center justify-center mb-4">
            <div className="h-3 w-56 bg-gray-100 rounded-full animate-pulse" />
          </div>
          <div className="grid grid-cols-7 gap-1 mb-3">
            {dayNames.map(day => (
              <div key={day} className="text-center text-xs font-semibold text-gray-300 py-2">
                {day}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: 42 }).map((_, i) => (
              <div key={i} className="flex items-center justify-center">
                <div className="w-10 h-10 rounded-full bg-gray-100 animate-pulse" />
              </div>
            ))}
          </div>
        </div>
      )}
    </motion.div>
  );
};

// MODIFIED: TourOptionCard now uses real tour data
/**
 * The money line in the drawer footer. A total that is not a real price (no
 * priced option chosen or estimable yet) is never printed as 0; the
 * customer is asked to choose an option instead.
 */
export const BookingFooterTotal: React.FC<{ total: number; totalSavings: number }> = ({ total, totalSavings }) => {
  const t = useTranslations();
  const { formatPrice } = useSettings();
  if (!isRealPrice(total)) {
    return (
      <div data-testid="booking-footer-total" data-total-state="choose-option" className="min-w-0 pe-2">
        <span className="block text-sm font-semibold text-gray-700 leading-snug">{t('booking.chooseOptionForTotal')}</span>
      </div>
    );
  }
  return (
    <div data-testid="booking-footer-total" data-total-state="priced">
      <span className="block font-bold text-lg text-red-600">{formatPrice(total)}</span>
      <span className="text-xs text-gray-500">
        {t('price.totalPrice')} {totalSavings > 0 && `(${t('price.save')} ${formatPrice(totalSavings)})`}
      </span>
    </div>
  );
};

const TourOptionCard: React.FC<{
  option: TourOption;
  onSelect: (timeSlot: TimeSlot) => void;
  selectedTimeSlot: TimeSlot | null;
  adults: number;
  children: number;
  infants: number;
  tour: Tour; // Added tour prop
  /** Several options on screen: each card collapses to its summary. */
  collapsible?: boolean;
  expanded?: boolean;
  onToggleExpanded?: () => void;
}> = ({ option, onSelect, selectedTimeSlot, adults, children, infants, tour, collapsible = false, expanded = true, onToggleExpanded }) => {
  const t = useTranslations();
  const locale = useLocale();
  const { formatPrice } = useSettings();
  const [descExpanded, setDescExpanded] = useState(false);
  const [descOverflows, setDescOverflows] = useState(false);
  const descRef = useRef<HTMLParagraphElement>(null);

  // Only offer "Read more" when the clamped text is actually cut off. A card
  // that mounts collapsed sits inside a hidden subtree where every box is
  // 0px, so the measurement must repeat once the card is actually shown
  // (client report, MT sheet 2026-08-31: "descriptions do not expand").
  useEffect(() => {
    const el = descRef.current;
    if (!el || !expanded) return;
    const measure = () => setDescOverflows(el.scrollHeight > el.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [option.description, expanded]);

  const basePrice = option.price;
  // Per Couple / Per Family / Per Group price a WHOLE unit, never one guest.
  // Multiplying them per participant is what overcharged a Per Group option
  // by the head count (client report, EEO sheet 2026-08-20). Per Person
  // options quote each guest type at the STORED child/infant price of the
  // selected departure (MT sheet 2026-08-31 — guest prices parity with EEO),
  // exactly what the server will charge.
  const selectedSlotForOption = option.timeSlots.find((timeSlot) =>
    isSelectedTimeSlot(selectedTimeSlot, option.id, timeSlot.id));
  const cardGuestPrices = displayGuestPrices(tour, {
    selectedBookingOption: { id: option.id },
    selectedTime: selectedSlotForOption?.time ?? option.priceFromTime ?? null,
  }, selectedSlotForOption?.guestPrices ?? option.guestPrices ?? null);
  const subtotal = tour && cardGuestPrices
    ? guestPricedSubtotal(option, cardGuestPrices, adults, children, infants)
    : optionSubtotal(option, basePrice, adults, children, infants);
  // Capacity gate: an option is offered only for a party it can actually take.
  // Graying here is presentation; the server re-enforces the same rule.
  const participants = adults + children + infants;
  const capacity = capacityAvailability(option, participants);
  const capacityMessage = capacity.available
    ? null
    : t(
        capacity.reason === 'below_minimum'
          ? 'booking.capacityBelowMinimum'
          : 'booking.capacityAboveMaximum',
        { limit: capacity.limit, unit: t('booking.participants'), participants },
      );
  const units = isUnitPricedType(option.type) ? unitCount(participants, effectiveUnitSize(option)) : 1;
  // One departure stays an inline chip; several move into a dropdown so a
  // long timetable cannot bury the other options.
  const usesSlotDropdown = option.timeSlots.length > 1;
  const [slotMenuOpen, setSlotMenuOpen] = useState(false);
  const bookableSlotCount = option.timeSlots.filter((timeSlot) => timeSlot.available > 0).length;
  const capacityBlocked = !capacity.available || Boolean(option.isStopSale);
  // A collapsed card shows only its summary (title, badges, specs, price);
  // everything below opens on click.
  const isOpen = !collapsible || expanded;
  const headerId = `option-header-${option.id}`;
  const bodyId = `option-body-${option.id}`;
  const originalSubtotal = option.originalPrice
    ? optionSubtotal(option, option.originalPrice, adults, children, infants)
    : subtotal;
  const savings = originalSubtotal - subtotal;

  // Use real tour data instead of hardcoded values
  const rating = tour.rating || 4.5;
  const reviewsCount = Array.isArray(tour.reviews) ? tour.reviews.length : tour.reviews;
  const totalBookings = tour.bookings || reviewsCount || 0;
  const maxParticipants = tour.maxGroupSize || 15;

  return (
    <motion.div
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      className={`relative border-2 rounded-xl p-3 transition-all bg-white hover:shadow-md ${
        option.isRecommended
          ? 'border-red-400 bg-gradient-to-br from-red-50 to-orange-50 ring-1 ring-red-200 shadow-sm'
          : 'border-gray-200 hover:border-red-300 hover:bg-gray-50'
      } ${option.isStopSale ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`}
      whileHover={{ scale: option.isStopSale ? 1 : 1.01 }}
    >
      {capacityMessage && (
        <div className="mb-2 flex items-center gap-2 bg-slate-50 border border-slate-200 text-slate-700 px-2.5 py-1.5 rounded-xl text-xs">
          <AlertCircle size={14} className="text-slate-500" />
          <div className="flex-1">
            <div className="font-semibold">{t('booking.notAvailableForPartySize')}</div>
            <div>{capacityMessage}</div>
          </div>
        </div>
      )}
      {option.isStopSale && (
        <div className="mb-2 flex items-center gap-2 bg-amber-50 border border-amber-200 text-amber-900 px-2.5 py-1.5 rounded-xl text-xs">
          <AlertCircle size={14} className="text-amber-600" />
          <div className="flex-1">
            <div className="font-semibold">{t(option.checkFailed ? 'booking.checkFailed' : 'booking.unavailable')}</div>
            {option.stopSaleReason && <div className="text-[11px] text-amber-800 mt-0.5">{option.stopSaleReason}</div>}
          </div>
        </div>
      )}
      {!option.isStopSale && option.priceUnavailable && (
        <div role="status" data-price-state="on-request" className="mb-2 flex items-start gap-2 bg-slate-50 border border-slate-200 text-slate-700 px-2.5 py-2 rounded-xl text-sm">
          <AlertCircle size={14} className="shrink-0 mt-0.5" />
          <p>{t('booking.optionPriceUnavailable')}</p>
        </div>
      )}
      {!option.isStopSale && !option.priceUnavailable && option.timeSlots.length === 0 && (
        <div role="status" className="mb-2 flex items-start gap-2 bg-amber-50 border border-amber-200 text-amber-900 px-2.5 py-2 rounded-xl text-sm">
          <AlertCircle size={14} className="shrink-0 mt-0.5" />
          <p>No departures are available for this date. Please choose another date.</p>
        </div>
      )}
      {/* Header with Badges — the whole summary is the expand/collapse control */}
      <div
        {...(collapsible
          ? {
              id: headerId,
              role: 'button' as const,
              tabIndex: 0,
              'aria-expanded': isOpen,
              'aria-controls': bodyId,
              onClick: onToggleExpanded,
              onKeyDown: (event: React.KeyboardEvent) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onToggleExpanded?.();
                }
              },
            }
          : {})}
        className={collapsible ? 'rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400' : undefined}
      >
      <div className="flex items-start justify-between mb-2 gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 mb-1.5 flex-wrap">
            {option.isRecommended && (
              <span className="bg-gradient-to-r from-red-600 to-orange-600 text-white px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 shadow-sm">
                <Sparkles size={10} />
                {option.badge || t('booking.recommended')}
              </span>
            )}
            {Boolean(option.discount && option.discount > 0) && (
              <span className="bg-gradient-to-r from-green-600 to-emerald-600 text-white px-2 py-0.5 rounded-full text-[10px] font-bold shadow-sm">
                {t('price.save')} {option.discount}%
              </span>
            )}
          </div>

          <h3 className="text-sm font-bold text-gray-900 leading-tight mb-1.5">
            {option.title}
          </h3>

          {/* Rating and Bookings Row */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <div className="flex items-center gap-1 bg-gray-100 px-2 py-0.5 rounded-full">
              <Star size={11} className="text-yellow-500 fill-yellow-500" />
              <span className="text-xs font-semibold text-gray-800">{rating}</span>
            </div>
            {totalBookings > 0 && (
              <div className="flex items-center gap-1 bg-gray-100 px-2 py-0.5 rounded-full">
                <Users size={11} className="text-blue-500" />
                <span className="text-xs font-medium text-gray-700">{totalBookings.toLocaleString()} {t('tour.bookings')}</span>
              </div>
            )}
            <div className="flex items-center gap-1 bg-gray-100 px-2 py-0.5 rounded-full">
              <User size={11} className="text-purple-500" />
              <span className="text-xs font-medium text-gray-700">{t('tourCard.max')} {maxParticipants}</span>
            </div>
          </div>
        </div>

        {/* Price Section */}
        <div className="flex-shrink-0 text-end bg-gray-50 rounded-xl px-2.5 py-2 w-[96px] sm:w-[104px]">
          {option.priceUnavailable ? (
            <div className="text-sm font-bold text-slate-700 leading-tight" data-price-state="on-request">
              {t('price.onRequest')}
            </div>
          ) : (
          <>
          {originalSubtotal > subtotal && (
            <div className="text-xs text-gray-400 line-through whitespace-nowrap">
              {formatPrice(originalSubtotal)}
            </div>
          )}
          <div className="text-base font-bold text-red-600 whitespace-nowrap leading-tight">
            {formatPrice(subtotal)}
          </div>
          <div className="text-[10px] text-gray-500 whitespace-nowrap">
            {t('price.totalPrice')}
          </div>
          </>
          )}
        </div>
      </div>

      {/* Specs Row */}
      <div className="flex items-center gap-3 text-xs text-gray-600 mb-2 bg-gray-50 rounded-full px-3 py-1.5">
        {/* A typed duration ("6 hours") is written in the page language; other
            operator text is shown as entered. Languages and difficulty come
            from fixed lists and are translated. */}
        {option.duration ? (
        <div className="flex items-center gap-1.5">
          <Clock size={13} className="text-red-500" />
          <span className="font-medium">{formatDuration(option.duration, locale)}</span>
        </div>
        ) : null}
        <div className="flex items-center gap-1.5">
          <Languages size={13} className="text-green-500" />
          <span className="font-medium">{formatLanguageList(option.languages.slice(0, 2), locale)}</span>
          {option.languages.length > 2 && (
            <span className="text-[10px] bg-gray-200 px-1 py-0.5 rounded-full">
              +{option.languages.length - 2}
            </span>
          )}
        </div>
        {option.difficulty ? (
        <div className="flex items-center gap-1.5">
          <TrendingUp size={13} className="text-orange-500" />
          <span className="font-medium">{tourDifficultyLabel(option.difficulty, t)}</span>
        </div>
        ) : null}
        {collapsible && (
          <div className={`ms-auto flex items-center gap-1 text-[11px] font-semibold ${option.priceUnavailable ? 'text-slate-600' : 'text-red-600'}`}>
            {/* An option with no price has no time to select: its toggle only
                opens the description, so it must not read "Select Time". */}
            {isOpen ? t('common.showLess') : option.priceUnavailable ? t('common.readMore') : t('booking.selectTime')}
            <ChevronDown size={14} className={`transition-transform ${isOpen ? 'rotate-180' : ''}`} />
          </div>
        )}
      </div>
      </div>

      <div id={bodyId} hidden={!isOpen}>
      {/* Description */}
      {option.description && (
        <div className="mb-2 bg-white rounded-xl border border-gray-100">
          <div className="relative">
            <p
              ref={descRef}
              className={`text-xs text-gray-700 leading-relaxed px-3 pt-2 ${descExpanded ? 'pb-1' : 'pb-2 line-clamp-2'}`}
            >
              {option.description}
            </p>
            {!descExpanded && descOverflows && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-gradient-to-t from-white to-transparent rounded-b-xl" />
            )}
          </div>
          {descOverflows && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setDescExpanded((prev) => !prev);
              }}
              className="flex items-center gap-1 px-3 pb-2 text-[11px] font-semibold text-red-600 hover:text-red-700"
            >
              {descExpanded ? t('common.showLess') : t('common.readMore')}
              <ChevronDown
                size={12}
                className={`transition-transform ${descExpanded ? 'rotate-180' : ''}`}
              />
            </button>
          )}
        </div>
      )}

      {/* Highlights */}
      {option.highlights && (
        <div className="mb-2">
          <h4 className="font-semibold text-gray-800 text-xs mb-1">{t('tour.includes')}</h4>
          <div className="grid grid-cols-1 gap-1">
            {option.highlights.slice(0, 3).map((highlight, index) => (
              <div key={index} className="flex items-center gap-1.5 bg-green-50 rounded-full px-2.5 py-1">
                <CheckCircle size={12} className="text-green-600 flex-shrink-0" />
                <span className="text-xs text-gray-800 font-medium">{highlight}</span>
              </div>
            ))}
            {option.highlights.length > 3 && (
              <div className="text-xs text-red-600 font-medium bg-red-50 rounded-full px-2.5 py-1 text-center">
                +{option.highlights.length - 3} {t('booking.moreBenefits')}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Price Summary — an unpriced option has no total and no times to pick */}
      {!option.priceUnavailable && (
      <>
      <div className="bg-gradient-to-r from-gray-50 to-gray-100 rounded-xl px-3 py-2 mb-2 border border-gray-200">
        <div className="flex justify-between items-center text-xs mb-1">
          <span className="text-gray-700 font-medium">
            {adults} {adults > 1 ? t('booking.adults') : t('booking.adult')}{children > 0 && `, ${children} ${children > 1 ? t('booking.children') : t('booking.child')}`}
          </span>
          {savings > 0 && (
            <span className="text-green-600 font-bold bg-green-100 px-1.5 py-0.5 rounded-full text-[10px]">
              {t('price.save')} {formatPrice(savings)}
            </span>
          )}
        </div>
        <div className="flex justify-between items-center">
          {/* A whole-unit option is priced per unit, so labelling its rate
              "per person" misreports what the customer is charged. */}
          <span className="text-gray-600 text-xs">
            {isUnitPricedType(option.type)
              ? `${units} ${t(unitNounKey(option.type, units))} × ${formatPrice(basePrice)}`
              : cardGuestPrices && (
                <>
                  <span className="block">{t('booking.adult')}: {formatPrice(cardGuestPrices.adult)}</span>
                  <span className="block">{t('booking.child')}: {formatPrice(cardGuestPrices.child)}</span>
                  <span className="block">{t('booking.infant')}: {formatPrice(cardGuestPrices.infant)}</span>
                </>
              )}
          </span>
          <span className="text-sm font-bold text-gray-900">{formatPrice(subtotal)}</span>
        </div>
      </div>

      {/* Time Slots */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h4 className="font-semibold text-gray-800 text-xs">{t('booking.selectTime')}</h4>
          <span className="text-[10px] text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">{t('booking.selectOneToContinue')}</span>
        </div>

        {/* More than one departure: a dropdown, so a long timetable does not
            push the other options off the screen. Price and remaining spots
            stay visible on every row, and a sold-out time is not selectable. */}
        {usesSlotDropdown && (
          <div className="relative">
            <button
              type="button"
              onClick={() => !capacityBlocked && setSlotMenuOpen(open => !open)}
              disabled={capacityBlocked}
              aria-expanded={slotMenuOpen}
              aria-haspopup="listbox"
              className={`w-full flex items-center justify-between gap-2 rounded-xl border-2 px-3 py-2 text-start transition-all ${
                capacityBlocked
                  ? 'border-gray-200 bg-gray-100 text-gray-400 cursor-not-allowed'
                  : selectedSlotForOption
                  ? 'border-red-500 bg-red-50 text-gray-900'
                  : 'border-gray-300 bg-white text-gray-800 hover:border-red-400'
              }`}
            >
              <span className="min-w-0">
                <span className="block text-sm font-bold leading-tight">
                  {selectedSlotForOption ? selectedSlotForOption.time : t('booking.selectTime')}
                </span>
                <span className="block text-[10px] text-gray-500">
                  {selectedSlotForOption
                    ? t('tour.spotsLeft', { count: selectedSlotForOption.available })
                    : t('booking.timesAvailable', { available: bookableSlotCount, total: option.timeSlots.length })}
                </span>
              </span>
              <span className="flex items-center gap-2 flex-shrink-0">
                {selectedSlotForOption && (
                  <span className="text-xs font-semibold text-gray-700">{formatPrice(selectedSlotForOption.price)}</span>
                )}
                <ChevronDown size={16} className={`text-gray-400 transition-transform ${slotMenuOpen ? 'rotate-180' : ''}`} />
              </span>
            </button>

            {slotMenuOpen && !capacityBlocked && (
              <div
                role="listbox"
                className="mt-2 max-h-64 overflow-y-auto rounded-xl border-2 border-gray-200 bg-white shadow-lg divide-y divide-gray-100"
              >
                {option.timeSlots.map(timeSlot => {
                  const isSelected = isSelectedTimeSlot(selectedTimeSlot, option.id, timeSlot.id);
                  const isSoldOut = timeSlot.available === 0;
                  const slotDiscount = percentageOff(timeSlot.originalPrice, timeSlot.price);
                  return (
                    <button
                      key={timeSlot.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={isSoldOut}
                      onClick={() => {
                        if (isSoldOut) return;
                        onSelect(timeSlot);
                        setSlotMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-start transition-colors ${
                        isSoldOut
                          ? 'bg-gray-50 text-gray-400 cursor-not-allowed'
                          : isSelected
                          ? 'bg-red-50 text-gray-900'
                          : 'text-gray-800 hover:bg-gray-50'
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="block text-sm font-bold leading-tight">{timeSlot.time}</span>
                        <span className={`block text-[10px] ${isSoldOut ? 'text-gray-400' : 'text-gray-500'}`}>
                          {isSoldOut ? t('tour.fullyBooked') : t('tour.spotsLeft', { count: timeSlot.available })}
                        </span>
                      </span>
                      <span className="flex items-center gap-2 flex-shrink-0">
                        {slotDiscount > 0 && !isSoldOut && (
                          <span className="rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                            {slotDiscount}% {t('price.off')}
                          </span>
                        )}
                        <span className={`text-xs font-semibold ${isSoldOut ? 'text-gray-400' : 'text-gray-700'}`}>
                          {formatPrice(timeSlot.price)}
                        </span>
                        {isSelected && <Check size={12} className="text-red-600" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className={`grid grid-cols-1 gap-2 ${usesSlotDropdown ? 'hidden' : ''}`}>
          {option.timeSlots.map(timeSlot => {
            const isSelected = isSelectedTimeSlot(selectedTimeSlot, option.id, timeSlot.id);
            const isLowAvailability = timeSlot.available <= 3;
            const isSoldOut = timeSlot.available === 0;
            const isDisabled = isSoldOut || Boolean(option.isStopSale) || !capacity.available;
            const slotDiscount = percentageOff(timeSlot.originalPrice, timeSlot.price);

            return (
              <motion.button
                key={timeSlot.id}
                onClick={() => !isDisabled && onSelect(timeSlot)}
                disabled={isDisabled}
                whileHover={{ scale: isDisabled ? 1 : 1.02 }}
                whileTap={{ scale: isDisabled ? 1 : 0.98 }}
                className={`relative px-3 py-2 rounded-full text-sm font-medium transition-all border-2 ${
                  isSelected
                    ? 'bg-gradient-to-r from-red-600 to-orange-600 text-white border-red-600 shadow-md'
                    : isDisabled
                    ? 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed'
                    : 'bg-white border-gray-300 text-gray-800 hover:border-red-400 hover:shadow-sm hover:bg-red-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="text-start">
                    <div className="font-bold text-sm leading-tight">{timeSlot.time}</div>
                    <div className={`text-[10px] ${isSelected ? 'text-red-100' : 'text-gray-500'}`}>
                      {isSoldOut ? t('tour.fullyBooked') : t('tour.spotsLeft', { count: timeSlot.available })}
                    </div>
                  </div>

                  <div className="text-end">
                    {timeSlot.isPopular && !isSelected && (
                      <div className="bg-orange-500 text-white text-[10px] px-1.5 py-0.5 rounded-full font-bold">
                        {t('booking.popular')}
                      </div>
                    )}
                    {timeSlot.originalPrice != null && timeSlot.originalPrice > timeSlot.price && (
                      <div className={`text-[10px] line-through ${isSelected ? 'text-red-100' : 'text-gray-400'}`}>
                        {formatPrice(timeSlot.originalPrice)}
                      </div>
                    )}
                    {slotDiscount > 0 && (
                      <div className={`text-[10px] font-bold ${isSelected ? 'text-white' : 'text-red-600'}`}>
                        {slotDiscount}% {t('price.off')}
                      </div>
                    )}
                    <div className={`text-xs font-semibold ${isSelected ? 'text-white' : 'text-gray-600'}`}>
                      {formatPrice(timeSlot.price)}
                    </div>
                  </div>
                </div>

                {isLowAvailability && !isSoldOut && !isSelected && (
                  <div className="absolute -top-1.5 start-1/2 transform -translate-x-1/2">
                    <div className="bg-red-500 text-white text-[10px] px-2 py-0.5 rounded-full font-bold shadow">
                      {t('booking.almostFull')}
                    </div>
                  </div>
                )}

                {isSelected && (
                  <div className="absolute top-1.5 end-1.5 w-4 h-4 rounded-full bg-white/20 flex items-center justify-center">
                    <Check size={10} />
                  </div>
                )}
              </motion.button>
            );
          })}
        </div>
      </div>
      </>
      )}

      {/* Trust Indicators */}
      <div className="flex items-center gap-2.5 mt-2 pt-2 border-t border-gray-200">
        <div className="flex items-center gap-1 text-[10px] text-gray-600">
          <Shield size={10} className="text-green-500" />
          <span>{t('tour.freeCancellationShort')}</span>
        </div>
        <div className="flex items-center gap-1 text-[10px] text-gray-600">
          <CheckCircle size={10} className="text-blue-500" />
          <span>{t('tour.instantConfirmation')}</span>
        </div>
        <div className="flex items-center gap-1 text-[10px] text-gray-600">
          <Heart size={10} className="text-red-500" />
          <span>{t('booking.highlyRated')}</span>
        </div>
      </div>
      </div>
    </motion.div>
  );
};

// Enhanced Add-on Card
const AddOnCard: React.FC<{
  addOn: AddOnTour;
  quantity: number;
  onQuantityChange: (id: string, quantity: number) => void;
  guestCount: number;
}> = ({ addOn, quantity, onQuantityChange, guestCount }) => {
  const ui = useTranslations('ui');
  const t = useTranslations();
  const { formatPrice } = useSettings();
  const IconComponent = addOn.icon || Gift;
  const isSelected = quantity > 0;

  // Per-person add-ons are chosen 1..N by the guest (N = paying participants)
  // instead of being multiplied by the party size automatically.
  const quantityLimit = addOnQuantityLimit(addOn, guestCount, 0);
  const calculatedQuantity = isSelected ? clampAddOnQuantity(quantity, quantityLimit) : 0;
  const lineTotal = isSelected ? addOn.price * calculatedQuantity : 0;
  const _totalSavings = isSelected && addOn.savings ? addOn.savings * calculatedQuantity : 0;
  const stepQuantity = (event: React.MouseEvent, delta: 1 | -1) => {
    event.stopPropagation();
    const next = calculatedQuantity + delta;
    if (next < 1 || next > quantityLimit) return;
    onQuantityChange(addOn.id, next);
  };

  const getCategoryColor = (category: string) => {
    switch (category) {
      case 'Photography': return 'from-purple-400 to-pink-400';
      case 'Transport': return 'from-red-400 to-orange-400';
      case 'Experience': return 'from-green-400 to-emerald-400';
      case 'Food': return 'from-orange-400 to-red-400';
      default: return 'from-gray-400 to-gray-500';
    }
  };

  const handleToggle = () => {
    onQuantityChange(addOn.id, nextAddOnSelectionQuantity(quantity));
  };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      onClick={handleToggle}
      className={`relative border-2 rounded-2xl p-4 sm:p-5 transition-all cursor-pointer ${
        isSelected
          ? 'border-red-400 bg-red-50 shadow-lg scale-105'
          : 'border-gray-200 bg-white hover:border-gray-300 hover:shadow-md'
      }`}
    >
      {/* Category Badge */}
      <div className="absolute -top-2 start-4">
        <span className={`bg-gradient-to-r ${getCategoryColor(addOn.category || '')} text-white px-3 py-1 rounded-full text-xs font-semibold`}>
          {addOn.category}
        </span>
      </div>

      {/* Popular Badge */}
      {addOn.popular && (
        <div className="absolute -top-2 end-4">
          <span className="bg-gradient-to-r from-yellow-400 to-orange-400 text-white px-3 py-1 rounded-full text-xs font-semibold flex items-center gap-1">
            <Star size={10} fill="white" />
            Popular
          </span>
        </div>
      )}

      <div className="flex items-start gap-3 sm:gap-4 mb-4 mt-2">
        {/* Icon */}
        <div className={`w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-gradient-to-br ${getCategoryColor(addOn.category || '')} flex items-center justify-center text-white flex-shrink-0`}>
          <IconComponent size={20} />
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <h4 className="font-bold text-gray-800 text-sm sm:text-base mb-1">{addOn.title}</h4>
          <p className="text-xs sm:text-sm text-gray-600 line-clamp-2 leading-relaxed mb-3">{addOn.description}</p>

          {/* Price Section */}
          <div className="flex items-center justify-between">
            <div>
              {addOn.originalPrice != null && addOn.originalPrice > addOn.price && (
                <span className="text-sm text-gray-400 line-through block">
                  {formatPrice(addOn.originalPrice)}
                </span>
              )}
              <div className="flex items-center gap-2">
                <span className="text-base sm:text-lg font-bold text-red-600">
                  {formatPrice(addOn.price)}
                </span>
                {Number(addOn.savings) > 0 && (
                  <span className="text-xs text-green-600 font-semibold bg-green-100 px-2 py-1 rounded-full">
                    {t('price.save')} {formatPrice(addOn.savings ?? 0)}
                  </span>
                )}
              </div>
              <div className="text-xs text-gray-500 mt-1">
                {addOn.perGuest ? t('booking.pricePerPerson') : t('booking.pricePerGroup')}
              </div>
              {isSelected && quantityLimit > 1 && (
                <div className="mt-2 flex items-center gap-2" data-testid={`addon-quantity-${addOn.id}`}>
                  <div className="inline-flex items-center rounded-full border border-red-200 bg-white" role="group" aria-label={ui('extraQuantity', { name: addOn.title ?? '' })}>
                    <button
                      type="button"
                      aria-label={ui('fewer', { name: addOn.title ?? '' })}
                      disabled={calculatedQuantity <= 1}
                      onClick={(event) => stepQuantity(event, -1)}
                      className="h-8 w-8 rounded-full text-base font-bold text-red-600 disabled:opacity-40"
                    >
                      −
                    </button>
                    <span className="min-w-[1.5rem] text-center text-sm font-bold text-gray-900" aria-live="polite">{calculatedQuantity}</span>
                    <button
                      type="button"
                      aria-label={ui('more', { name: addOn.title ?? '' })}
                      disabled={calculatedQuantity >= quantityLimit}
                      onClick={(event) => stepQuantity(event, 1)}
                      className="h-8 w-8 rounded-full text-base font-bold text-red-600 disabled:opacity-40"
                    >
                      +
                    </button>
                  </div>
                  <span className="text-xs text-gray-500">
                    {calculatedQuantity >= quantityLimit
                      ? ui(addOn.perGuest ? 'extraMaximumPerGuest' : 'extraMaximum', { count: quantityLimit })
                      : ui('extraUpTo', { count: quantityLimit })} · {formatPrice(lineTotal)}
                  </span>
                </div>
              )}
            </div>

            {/* Selection Indicator */}
            {isSelected ? (
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-red-500 text-white flex items-center justify-center"
              >
                <Check size={16} />
              </motion.div>
            ) : (
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                className="w-8 h-8 sm:w-10 sm:h-10 rounded-full border-2 border-gray-300 text-gray-500 flex items-center justify-center"
              >
                <Plus size={16} />
              </motion.div>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
};

const BookingSummaryCard: React.FC<{
  bookingData: BookingData;
  tour: Tour | null;
  availability: AvailabilityData | null;
  onEditClick: (section: 'date' | 'guests' | 'language') => void;
}> = ({ bookingData, tour, availability, onEditClick }) => {
  const t = useTranslations();
  const locale = useLocale();
  const { formatPrice: _formatPrice } = useSettings();

  const formatDate = (date: Date) => formatBookingDate(date, locale);

  const formatParticipants = () => {
    const total = bookingData.adults + bookingData.children + bookingData.infants;
    const parts = [];
    if (bookingData.adults > 0) parts.push(`${bookingData.adults} ${bookingData.adults > 1 ? t('booking.adults') : t('booking.adult')}`);
    if (bookingData.children > 0) parts.push(`${bookingData.children} ${bookingData.children > 1 ? t('booking.children') : t('booking.child')}`);
    if (bookingData.infants > 0) parts.push(`${bookingData.infants} ${bookingData.infants > 1 ? t('booking.infants') : t('booking.infant')}`);
    return `${total} ${total === 1 ? t('booking.participant') : t('booking.participants')} (${parts.join(', ')})`;
  };

  // Get tour display data with proper fallbacks
  const tourDisplayData = tour ? {
    id: tour.id || tour._id,
    title: tour.title,
    image: tour.image,
    duration: tour.duration,
    rating: tour.rating || 4.5,
    bookings: tour.bookings || (Array.isArray(tour.reviews) ? tour.reviews.length : tour.reviews) || 0,
    destination: typeof tour.destination === 'string' 
      ? tour.destination 
      : tour.destination?.name || '',
    discountPercent: tour.discountPercent,
  } : null;

  return (
    <div className="bg-gradient-to-br from-slate-50 to-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-lg">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg sm:text-xl font-bold text-slate-900">{t('booking.bookingSummary')}</h3>
        <div className="bg-red-100 text-red-700 px-3 py-1 rounded-full text-xs font-semibold">
          {t('booking.finalReview')}
        </div>
      </div>

      <div className="space-y-4">
        {/* Date & Time */}
        <motion.div 
          className="flex items-start justify-between p-4 bg-white rounded-2xl border border-slate-200 hover:shadow-md transition-all group"
          whileHover={{ scale: 1.01 }}
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-100 rounded-full flex items-center justify-center">
              <Calendar size={20} className="text-blue-600" />
            </div>
            <div>
              <div className="font-semibold text-slate-800 text-sm sm:text-base">
                {bookingData.selectedDate ? formatDate(bookingData.selectedDate) : t('booking.noDateSelected')}
              </div>
              <div className="text-xs sm:text-sm text-slate-500">
                {bookingData.selectedTimeSlot ? `${bookingData.selectedTimeSlot.time}` : t('booking.noTimeSelected')}
              </div>
            </div>
          </div>
          <motion.button
            onClick={() => onEditClick('date')}
            className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-full transition-all opacity-0 group-hover:opacity-100"
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.95 }}
          >
            <Edit size={16} />
          </motion.button>
        </motion.div>

        {/* Participants */}
        <motion.div 
          className="flex items-start justify-between p-4 bg-white rounded-2xl border border-slate-200 hover:shadow-md transition-all group"
          whileHover={{ scale: 1.01 }}
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-purple-100 rounded-full flex items-center justify-center">
              <Users size={20} className="text-purple-600" />
            </div>
            <div>
              <div className="font-semibold text-slate-800 text-sm sm:text-base">
                {formatParticipants()}
              </div>
              <div className="text-xs sm:text-sm text-slate-500">
                {t('tour.groupSize')}
              </div>
            </div>
          </div>
          <motion.button
            onClick={() => onEditClick('guests')}
            className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-full transition-all opacity-0 group-hover:opacity-100"
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.95 }}
          >
            <Edit size={16} />
          </motion.button>
        </motion.div>

        {/* Language */}
        <motion.div 
          className="flex items-start justify-between p-4 bg-white rounded-2xl border border-slate-200 hover:shadow-md transition-all group"
          whileHover={{ scale: 1.01 }}
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-green-100 rounded-full flex items-center justify-center">
              <Languages size={20} className="text-green-600" />
            </div>
            <div>
              <div className="font-semibold text-slate-800 text-sm sm:text-base">
                {bookingData.selectedLanguage || 'English'}
              </div>
              <div className="text-xs sm:text-sm text-slate-500">
                {t('tour.languages')}
              </div>
            </div>
          </div>
          <motion.button
            onClick={() => onEditClick('language')}
            className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-full transition-all opacity-0 group-hover:opacity-100"
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.95 }}
          >
            <Edit size={16} />
          </motion.button>
        </motion.div>

        {/* Selected Tour Option */}
        {(() => {
          const selectedOption = findSelectedBookingOption(
            availability?.tourOptions,
            bookingData.selectedTimeSlot,
          );
          
          if (selectedOption) {
            return (
              <motion.div 
                className="flex items-start justify-between p-4 bg-white rounded-2xl border border-slate-200 hover:shadow-md transition-all group"
                whileHover={{ scale: 1.01 }}
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-orange-100 rounded-full flex items-center justify-center">
                    <Star size={20} className="text-orange-600" />
                  </div>
                  <div>
                    <div className="font-semibold text-slate-800 text-sm sm:text-base">
                      {selectedOption.title}
                    </div>
                    <div className="text-xs sm:text-sm text-slate-500 flex items-center gap-2">
                      <span>{formatDuration(selectedOption.duration, locale)}</span>
                      <span>•</span>
                      <span>{formatLanguageList(selectedOption.languages.slice(0, 2), locale)}</span>
                      {selectedOption.badge && (
                        <>
                          <span>•</span>
                          <span className="text-orange-600 font-medium">{selectedOption.badge}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
                <motion.button
                  onClick={() => onEditClick('date')}
                  className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-full transition-all opacity-0 group-hover:opacity-100"
                  whileHover={{ scale: 1.1 }}
                  whileTap={{ scale: 0.95 }}
                >
                  <Edit size={16} />
                </motion.button>
              </motion.div>
            );
          }
          return null;
        })()}

        {/* Tour Information */}
        {tourDisplayData && (
          <div className="flex items-start gap-3 p-4 bg-gradient-to-r from-red-50 to-orange-50 rounded-2xl border border-red-200">
            <div className="w-12 h-12 rounded-full overflow-hidden flex-shrink-0">
              <Image 
                src={tourDisplayData.image} 
                alt={tourDisplayData.title} 
                width={48} 
                height={48} 
                className="w-full h-full object-cover" 
              />
            </div>
            <div className="flex-1">
              <div className="font-bold text-slate-800 text-sm sm:text-base line-clamp-2">
                {tourDisplayData.title}
              </div>
              <div className="text-xs sm:text-sm text-slate-600 mt-1">
                {tourDisplayData.duration} • {tourDisplayData.rating} ⭐ ({tourDisplayData.bookings.toLocaleString()} reviews)
              </div>
              {tourDisplayData.destination && (
                <div className="text-xs text-slate-500 mt-1 flex items-center gap-1">
                  <MapPin size={12} />
                  {tourDisplayData.destination}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// Main Enhanced Booking Sidebar Component
interface BookingSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  tour: Tour;
  // Server-prefetched stop-sale state. When provided, the calendar renders
  // with correct state on first paint and skips the loading skeleton. A
  // background refresh still runs on mount to pick up late changes.
  initialStopSaleDates?: Record<string, 'full' | 'partial'>;
}

const BookingSidebar: React.FC<BookingSidebarProps> = ({ isOpen, onClose, tour, initialStopSaleDates }) => {
  const ui = useTranslations('ui');
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const { formatPrice } = useSettings();
  const { addToCart } = useCart();
  const [currentStep, setCurrentStep] = useState(1);
  const [isProcessing, setIsProcessing] = useState<false | 'cart' | 'checkout'>(false);
  
  const datePickerRef = useRef<HTMLDivElement>(null);
  const participantsRef = useRef<HTMLDivElement>(null);
  const scrollableContentRef = useRef<HTMLDivElement>(null);
  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  const lastToastTimeSlotRef = useRef<string | null>(null);
  const priceRequestGateRef = useRef(createLatestRequestGate());

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [showParticipantsDropdown, setShowParticipantsDropdown] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [availability, setAvailability] = useState<AvailabilityData | null>(null);
  const [animationKey, setAnimationKey] = useState(0);

  // Stop-sale state keyed by YYYY-MM-DD. A date appears here if the admin has
  // blocked (all options) or partially blocked (some options) that day. The
  // calendar merges this into its day-status map so blocked dates render red
  // and can't be clicked — the old behavior let users select a stop-saled day,
  // advance to the Tour Options step, and only then discover the "Unavailable"
  // banner, which was confusing.
  const [stopSaleDates, setStopSaleDates] = useState<Record<string, 'full' | 'partial'>>(
    () => initialStopSaleDates || {},
  );
  // Flipped true after the first stop-sale fetch completes (success or
  // failure). The calendar renders a full-calendar skeleton until this is
  // true so stop-saled dates can't briefly render as "available". When we
  // already have server-prefetched data, we're loaded on first paint.
  const [hasLoadedStopSales, setHasLoadedStopSales] = useState(
    !!initialStopSaleDates,
  );

  const [bookingData, setBookingData] = useState<BookingData>({
    selectedDate: null,
    selectedTimeSlot: null,
    adults: 1,
    children: 0,
    infants: 0,
    selectedAddOns: {},
    selectedLanguage: 'English',
    specialRequests: '',
  });

  // Fetch per-day stop-sale state for the next 6 months so the calendar can
  // render blocked dates. We use the month endpoint (which already aggregates
  // StopSale records per day) instead of fetching per-date, so a single tour
  // detail render performs ≤6 API calls total rather than N×daysPerMonth.
  useEffect(() => {
    const tourId = tour?.id || tour?._id;
    if (!tourId) return;
    let cancelled = false;

    (async () => {
      try {
        const today = new Date();
        const monthsToFetch: Array<{ month: number; year: number }> = [];
        for (let offset = 0; offset < 6; offset += 1) {
          const d = new Date(today.getFullYear(), today.getMonth() + offset, 1);
          monthsToFetch.push({ month: d.getMonth() + 1, year: d.getFullYear() });
        }

        const responses = await Promise.all(
          monthsToFetch.map(({ month, year }) =>
            fetch(`/api/availability/${tourId}?month=${month}&year=${year}`, {
              cache: 'no-store',
            })
              .then((r) => (r.ok ? r.json() : null))
              .catch(() => null),
          ),
        );

        if (cancelled) return;

        const next: Record<string, 'full' | 'partial'> = {};
        for (const res of responses) {
          const days = res?.data?.days as Record<
            string,
            { status: 'none' | 'partial' | 'full' }
          > | undefined;
          if (!days) continue;
          for (const [key, value] of Object.entries(days)) {
            if (value?.status === 'full' || value?.status === 'partial') {
              // Full wins over partial if the same date appears in multiple
              // months (shouldn't happen, but be defensive).
              if (next[key] !== 'full') next[key] = value.status;
            }
          }
        }
        setStopSaleDates(next);
      } catch (err) {
        // Non-fatal: if the fetch fails, the calendar degrades to its
        // pre-stop-sale behavior rather than breaking the booking flow.
        console.warn('[BookingSidebar] stop-sale month fetch failed:', err);
      } finally {
        if (!cancelled) setHasLoadedStopSales(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [tour?.id, tour?._id]);

  // Generate calendar availability based on tour's availability settings
  const calendarAvailability = useMemo(() => {
    const availabilityMap: { [key: string]: 'high' | 'medium' | 'low' | 'full' } = {};

    if (!tour?.availability) return availabilityMap;

    const { type, availableDays = [], blockedDates = [], startDate, endDate, specificDates = [] } = tour.availability;

    // Generate dates for the next 6 months
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const sixMonthsLater = new Date();
    sixMonthsLater.setMonth(sixMonthsLater.getMonth() + 6);

    // Convert blocked dates to a Set for quick lookup
    const blockedSet = new Set(
      blockedDates.map(d => {
        const date = new Date(d);
        return date.toISOString().split('T')[0];
      })
    );

    // For specific_dates type, only those dates are available
    if (type === 'specific_dates' && specificDates.length > 0) {
      specificDates.forEach(d => {
        // Catalogue dates are stored as UTC date values; keep that authored
        // civil key, then compare civil days in the browser calendar.
        const dateKey = new Date(d).toISOString().split('T')[0];
        const date = parseLocalDate(dateKey)!;
        if (!blockedSet.has(dateKey) && date >= today) {
          availabilityMap[dateKey] = 'high';
        }
      });
      return availabilityMap;
    }

    // For date_range type, check if date falls within range
    const rangeStart = startDate ? parseLocalDate(new Date(startDate).toISOString().slice(0, 10))! : today;
    const rangeEnd = endDate ? parseLocalDate(new Date(endDate).toISOString().slice(0, 10))! : sixMonthsLater;

    // Iterate through each day
    for (let d = new Date(today); d <= sixMonthsLater; d.setDate(d.getDate() + 1)) {
      const dateKey = toDateOnlyString(d);
      const dayOfWeek = d.getDay(); // 0 = Sunday, 6 = Saturday

      // Check if blocked
      if (blockedSet.has(dateKey)) {
        availabilityMap[dateKey] = 'full';
        continue;
      }

      // Check date range for date_range type
      if (type === 'date_range') {
        if (d < rangeStart || d > rangeEnd) {
          continue; // Outside date range, not available
        }
      }

      // Check if day of week is available
      if (availableDays.length > 0 && !availableDays.includes(dayOfWeek)) {
        // Day not in available days - mark as unavailable (don't show indicator)
        continue;
      }

      // Day is available - assign availability level
      // Use 'high' for available days (can be enhanced with actual booking data later)
      availabilityMap[dateKey] = 'high';
    }

    // Overlay stop-sale state on top of the availability config. A fully
    // blocked day becomes `'full'` (the calendar renders this red and
    // disables the button); a partially blocked day is downgraded to
    // `'low'` so it still opens but visually warns the user that not every
    // option is available. This is the single source of truth the calendar
    // uses to decide whether a date is clickable.
    for (const [key, status] of Object.entries(stopSaleDates)) {
      if (status === 'full') {
        availabilityMap[key] = 'full';
      } else if (status === 'partial' && availabilityMap[key] !== 'full') {
        availabilityMap[key] = 'low';
      }
    }

    return availabilityMap;
  }, [tour?.availability, stopSaleDates]);

  // Get tour display data with proper fallbacks
  const tourDisplayData = useMemo(() => {
    if (!tour) return null;
    
    return {
      id: tour.id || tour._id,
      title: tour.title,
      image: tour.image,
      duration: tour.duration,
      rating: tour.rating || 4.5,
      bookings: tour.bookings || (Array.isArray(tour.reviews) ? tour.reviews.length : tour.reviews) || 0,
      destination: typeof tour.destination === 'string' 
        ? tour.destination 
        : tour.destination?.name || '',
      discountPrice: tour.discountPrice,
      discountPercent: tour.discountPercent,
      originalPrice: tour.originalPrice,
      maxGroupSize: tour.maxGroupSize || 15,
      highlights: withoutFeePromises(tour.highlights),
      includes: withoutFeePromises(tour.includes),
      whatsIncluded: withoutFeePromises(tour.whatsIncluded),
      bookingOptions: tour.bookingOptions || [],
      tags: tour.tags || [],
      cancellationPolicy: bookingTerms(locale).rule,
      operatedBy: tour.operatedBy || 'Tour Operator',
      meetingPoint: tour.meetingPoint || 'Central meeting point',
      languages: tour.languages || ['English'],
    };
  }, [tour]);

  const tourBasePricing = useMemo(
    () => effectiveTourPrice(tourDisplayData),
    [tourDisplayData],
  );
  // The panel headline matches the trip page: the tour's own price, else its
  // cheapest real option price, else "price on request" (never $0.00).
  const headlinePricing = useMemo(
    () => bookableTripPrice(tourDisplayData),
    [tourDisplayData],
  );

  // Helper function to generate time slots from tour availability settings
  const generateTimeSlotsFromAvailability = useCallback((price: number, optionIndex: number, option?: BookingOption): TimeSlot[] => {
    // Use actual slots from tour.availability if available
    if (tour?.availability?.slots && tour.availability.slots.length > 0) {
      return tour.availability.slots.map((slot, slotIndex) => {
        const pricing = option
          ? effectiveOptionPrice(tourDisplayData, option, slot)
          : effectiveTourPrice(tourDisplayData, slot);
        const resolvedPrice = pricing.price || price;
        return {
          id: `slot-${optionIndex}-${slotIndex}`,
          time: slot.time,
          available: slot.capacity,
          price: resolvedPrice,
          originalPrice: pricing.discountApplied ? pricing.originalPrice : undefined,
          discount: pricing.discountApplied ? percentageOff(pricing.originalPrice, resolvedPrice) : undefined,
          isPopular: slotIndex === 0,
          originalAvailable: slot.capacity,
        };
      });
    }

    // Availability is authoritative. Never invent a departure time.
    return [];
  }, [tour, tourDisplayData]);

  // OPTIMIZED: Use pre-fetched data from tour prop (SSR/ISR) instead of client-side API calls
  const fetchAvailability = useCallback(async (date: Date, _totalGuests: number) => {
    setIsLoading(true);
    setError('');

    try {
      const tourId = tour._id || tour.id;
      if (!tourId) {
        throw new Error("Tour ID is missing");
      }

      // Pricing keys can change while this ISR page is cached. Reconcile the
      // embedded options with the live, tenant-scoped endpoint before quoting.
      const bookingOptions = await loadCurrentBookingOptions<BookingOption>(
        String(tourId),
        tour.bookingOptions || []
      );

      let tourOptions: TourOption[];
      if (bookingOptions.length > 0) {
        tourOptions = bookingOptions.map((option: any, index: number) => {
          // Same helper the server charges with, so the quoted price and the
          // charged price cannot drift apart.
          const pricing = effectiveOptionPrice(tourDisplayData, option);
          const optionId = option.id || option._id || `option-${index}`;
          const hasOwnSlots = Array.isArray(option.timeSlots) && option.timeSlots.length > 0;
          // A departure is offered only at a real price. A new option starts
          // with a 0 base; staff may price it per start time, or not yet at
          // all. Checkout charges the option base for a departure the option
          // does not list itself, so a 0-base option without its own priced
          // times cannot be sold, and showing it at the tour price (or an
          // invented amount) quoted something checkout would never charge.
          const pricedSlots: TimeSlot[] = (hasOwnSlots
            ? option.timeSlots.map((slot: any, slotIndex: number) => {
                const slotPricing = effectiveOptionPrice(tourDisplayData, option, slot);
                return {
                  id: slot.id || `slot-${index}-${slotIndex}`,
                  time: slot.time,
                  available: slot.available ?? slot.capacity ?? 15,
                  originalAvailable: slot.available ?? slot.capacity ?? 15,
                  price: slotPricing.price,
                  originalPrice: slotPricing.discountApplied ? slotPricing.originalPrice : undefined,
                  guestPrices: slot.guestPrices,
                  isPopular: slotIndex === 0,
                };
              })
            : (isRealPrice(pricing.price) ? generateTimeSlotsFromAvailability(pricing.price, index, option) : [])
          ).filter((slot: TimeSlot) => isRealPrice(slot.price));
          const cheapestSlot = pricedSlots.reduce<TimeSlot | null>(
            (best, slot) => (!best || slot.price < best.price ? slot : best),
            null,
          );
          const baseIsReal = isRealPrice(pricing.price);
          const optionPrice = baseIsReal ? pricing.price : (cheapestSlot?.price ?? 0);
          const optionSlots = pricedSlots;
          const priceUnavailable = !baseIsReal && !cheapestSlot;
          return {
            id: optionId,
            pricingKey: option.pricingKey,
            type: option.type,
            title: option.label || option.title || 'Tour Option',
            price: optionPrice,
            guestPrices: option.guestPrices,
            originalPrice: pricing.discountApplied
              ? pricing.originalPrice
              : (option.originalPrice || optionPrice),
            duration: option.duration || tourDisplayData?.duration || '',
            languages: option.languages || tourDisplayData?.languages || ['English'],
            description: option.description || 'Experience our tour',
            timeSlots: bindTimeSlotsToOption(
              optionId,
              optionSlots,
            ),
            highlights: (option.highlights && withoutFeePromises(option.highlights)) || tourDisplayData?.highlights?.slice(0, 3) || ['Expert guide included', 'Small group experience', 'Photo opportunities'],
            included: (option.included && withoutFeePromises(option.included)) || tourDisplayData?.includes?.slice(0, 3) || ['Professional guide', 'Entry tickets', 'Group photos'],
            groupSize: option.groupSize || `Max ${tourDisplayData?.maxGroupSize || 15} people`,
            // Only a difficulty the operator chose; none is not "Easy".
            difficulty: option.difficulty || undefined,
            badge: option.badge || (index === 0 ? 'Most Popular' : undefined),
            discount: pricing.discountApplied
              ? percentageOff(pricing.originalPrice, pricing.price)
              : option.discount,
            // An option that cannot be booked is never the recommended one.
            isRecommended: !priceUnavailable && (option.isRecommended ?? index === 0),
            priceUnavailable,
            priceFromTime: baseIsReal ? undefined : cheapestSlot?.time,
          };
        })
          // Bookable options first; an unpriced one is still listed, last.
          .sort((a: TourOption, b: TourOption) => Number(Boolean(a.priceUnavailable)) - Number(Boolean(b.priceUnavailable)));
      } else {
        // Fallback to default tour options using actual availability slots
        const standardPrice = tourBasePricing.price;
        const standardPriced = isRealPrice(standardPrice);
        tourOptions = [
          {
            id: 'standard-default',
            pricingKey: 'standard',
            title: 'Standard Tour Experience',
            price: standardPrice,
            guestPrices: resolveCatalogueGuestPrices(tourDisplayData, {
              selectedBookingOption: null,
              selectedTime: undefined,
            }),
            originalPrice: tourBasePricing.discountApplied ? tourBasePricing.originalPrice : standardPrice,
            duration: tourDisplayData?.duration || '',
            languages: tourDisplayData?.languages || ['English'],
            description: 'Perfect introduction to the destination with expert guide',
            timeSlots: standardPriced
              ? bindTimeSlotsToOption(
                  'standard-default',
                  generateTimeSlotsFromAvailability(standardPrice, 0).filter((slot) => isRealPrice(slot.price)),
                )
              : [],
            highlights: tourDisplayData?.highlights?.slice(0, 3) || ['Expert guide included', 'Small group experience', 'Photo opportunities'],
            included: tourDisplayData?.includes?.slice(0, 3) || ['Professional guide', 'Entry tickets', 'Group photos'],
            groupSize: `Max ${tourDisplayData?.maxGroupSize || 15} people`,
            difficulty: 'Easy',
            badge: 'Most Popular',
            discount: tourBasePricing.discountApplied
              ? percentageOff(tourBasePricing.originalPrice, tourBasePricing.price)
              : undefined,
            isRecommended: true,
            priceUnavailable: !standardPriced,
          }
        ];
      }

      // Apply option-level stop-sale (if any) for the selected date
      try {
        const dateKey = toDateOnlyString(date);
        const stopRes = await fetch(`/api/availability/${tourId}?date=${encodeURIComponent(dateKey)}`);
        const stopJson = await stopRes.json();
        if (stopJson?.success) {
          const status = stopJson.data?.stopSaleStatus as 'none' | 'partial' | 'full';
          const stoppedIds = new Set<string>(stopJson.data?.stoppedOptionIds || []);
          const reasons = (stopJson.data?.reasons || {}) as Record<string, string>;
          const futureTimes = stopJson.data?.availableTimesByOption as Record<string, string[]> | undefined;

          tourOptions = tourOptions.map((opt) => {
            const isStopped = status === 'full' ? true : stoppedIds.has(opt.id);
            return {
              ...opt,
              timeSlots: futureTimes ? (opt.timeSlots || []).filter(slot => (futureTimes[opt.id] || []).includes(slot.time)) : opt.timeSlots,
              isStopSale: isStopped,
              stopSaleReason: status === 'full' ? reasons.all : reasons[opt.id],
            };
          });
        } else {
          throw new Error('Availability could not be checked.');
        }
      } catch {
        tourOptions = tourOptions.map(opt => ({ ...opt, timeSlots: [], isStopSale: true, checkFailed: true }));
      }

      // Use pre-fetched addOns from tour prop (SSR) if available
      let addOnsToUse: AddOnTour[];
      if (tour.addOns && tour.addOns.length > 0) {
        // Transform pre-fetched addOns to the expected format
        addOnsToUse = tour.addOns.map((addon: any, index: number) => {
          const price = Number(addon.price);
          const perGuest = isPerPersonAddOn(addon);
          return {
            id: addon.id || addon._id || `addon-${index}`,
            title: addon.name || addon.title || 'Tour Enhancement',
            description: addon.description || 'Enhance your tour experience',
            price,
            originalPrice: addon.originalPrice ?? (price > 0 ? Math.round(price * 1.3) : undefined),
            required: addon.required ?? false,
            maxQuantity: Number.isInteger(addon.maxQuantity) && addon.maxQuantity > 0
              ? addon.maxQuantity
              : (perGuest ? undefined : 1),
            popular: addon.popular ?? index === 0,
            category: (addon.category || 'Experience') as 'Transport' | 'Photography' | 'Food' | 'Experience',
            icon: getAddOnIcon(addon.category || 'Experience'),
            savings: addon.savings ?? (price > 0 ? Math.round(price * 0.3) : undefined),
            perGuest,
            groupKey: typeof addon.groupKey === 'string' ? addon.groupKey : undefined,
            groupTitle: typeof addon.groupTitle === 'string' ? addon.groupTitle : undefined,
            bookingOptionKeys: normalizedBookingOptionKeys(addon),
          };
        }).filter((addon: AddOnTour) => Boolean(addon.id && addon.title) && Number.isFinite(addon.price) && addon.price >= 0);
      } else {
        addOnsToUse = [];
      }

      const newAvailabilityData: AvailabilityData = {
        date: toDateOnlyString(date),
        timeSlots: [],
        addOns: addOnsToUse,
        tourOptions: tourOptions,
        weatherInfo: {
          condition: 'Sunny',
          temperature: '25°C',
          icon: '☀️'
        },
        specialOffers: []
      };

      setAvailability(newAvailabilityData);
      setCurrentStep(2);
      setAnimationKey(prev => prev + 1);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Unable to check availability.';
      setError(errorMessage);
      toast.error(errorMessage);
    } finally {
      setIsLoading(false);
    }
  }, [generateTimeSlotsFromAvailability, tour, tourBasePricing, tourDisplayData]);

  // Enhanced price calculations with savings
  const { subtotal, addOnsTotal, total, totalSavings } = useMemo(() => {
    let basePrice = 0;
    let originalBasePrice = 0;

    if (bookingData.selectedTimeSlot) {
      basePrice = bookingData.selectedTimeSlot.price;
      
      const selectedOption = findSelectedBookingOption(
        availability?.tourOptions,
        bookingData.selectedTimeSlot,
      );
      
      originalBasePrice = bookingData.selectedTimeSlot.originalPrice || 
                         selectedOption?.originalPrice || 
                         bookingData.selectedTimeSlot.price;
    } else if (tourDisplayData) {
      basePrice = tourBasePricing.price;
      originalBasePrice = tourBasePricing.originalPrice;
    }

    const slotOption = bookingData.selectedTimeSlot
      ? findSelectedBookingOption(availability?.tourOptions, bookingData.selectedTimeSlot)
      : null;
    // Before a departure is chosen the running total is an estimate. Basing
    // it on the tour's per-guest price contradicts the option cards when the
    // options are whole-unit priced — the footer read $525 beside a $150
    // card. Estimate from the cheapest option the party can actually take.
    const estimateOption = !slotOption
      ? (availability?.tourOptions ?? [])
          .filter((candidate) => !candidate.priceUnavailable)
          .filter((candidate) => capacityAvailability(
            candidate,
            bookingData.adults + bookingData.children + bookingData.infants,
          ).available)
          .map((candidate) => ({
            candidate,
            price: optionSubtotal(candidate, candidate.price, bookingData.adults, bookingData.children, bookingData.infants),
          }))
          .sort((a, b) => a.price - b.price)[0]
      : null;
    // Nothing on this tour can be booked online: there is no figure to
    // estimate, so the footer asks for an option instead of quoting the
    // own base price of the tour (which no option sells at).
    const estimableOptions = availability?.tourOptions ?? [];
    const nothingBookable = !slotOption && !estimateOption && estimableOptions.length > 0
      && estimableOptions.every((candidate) => candidate.priceUnavailable);
    if (estimateOption) {
      basePrice = estimateOption.candidate.price;
      originalBasePrice = estimateOption.candidate.originalPrice || estimateOption.candidate.price;
    }
    const pricedOption = slotOption ?? estimateOption?.candidate ?? null;
    // Quote children and infants at the stored guest prices of the chosen
    // departure — the same resolution the server applies at checkout.
    const quotedGuestPrices = tour
      ? displayGuestPrices(tour, {
          selectedBookingOption: pricedOption ? { id: pricedOption.id, pricingKey: pricedOption.pricingKey } : null,
          selectedTime: bookingData.selectedTimeSlot?.time ?? pricedOption?.priceFromTime ?? null,
        })
      : null;
    const effectiveGuestPrices = bookingData.selectedTimeSlot?.guestPrices || pricedOption?.guestPrices || quotedGuestPrices;
    const subtotalCalc = effectiveGuestPrices
      ? guestPricedSubtotal(pricedOption, effectiveGuestPrices, bookingData.adults, bookingData.children, bookingData.infants)
      : optionSubtotal(pricedOption, basePrice, bookingData.adults, bookingData.children, bookingData.infants);
    const originalSubtotal = optionSubtotal(pricedOption, originalBasePrice, bookingData.adults, bookingData.children, bookingData.infants);

    const addOnsCalc = Object.entries(bookingData.selectedAddOns).reduce((acc, [addOnId, quantity]) => {
      const addOn = availability?.addOns.find(a => a.id === addOnId);
      if (addOn) {
        const itemQuantity = clampAddOnQuantity(
          quantity,
          addOnQuantityLimit(addOn, bookingData.adults, bookingData.children),
        );
        return acc + (addOn.price * itemQuantity);
      }
      return acc;
    }, 0);

    const addOnsSavings = Object.entries(bookingData.selectedAddOns).reduce((acc, [addOnId, quantity]) => {
      const addOn = availability?.addOns.find(a => a.id === addOnId);
      if (addOn && addOn.savings) {
        const itemQuantity = clampAddOnQuantity(
          quantity,
          addOnQuantityLimit(addOn, bookingData.adults, bookingData.children),
        );
        return acc + (addOn.savings * itemQuantity);
      }
      return acc;
    }, 0);

    const tourSavings = originalSubtotal - subtotalCalc;
    const totalSavingsCalc = tourSavings + addOnsSavings;

    if (nothingBookable) {
      return { subtotal: 0, addOnsTotal: 0, total: 0, totalSavings: 0 };
    }
    return {
      subtotal: subtotalCalc,
      addOnsTotal: addOnsCalc,
      total: subtotalCalc + addOnsCalc,
      totalSavings: totalSavingsCalc,
    };
  }, [bookingData, availability, tour, tourBasePricing, tourDisplayData]);

  const selectedBookingOption = useMemo(() => findSelectedBookingOption(
    availability?.tourOptions,
    bookingData.selectedTimeSlot,
  ), [availability?.tourOptions, bookingData.selectedTimeSlot]);
  const participantGuestPrices = useMemo(() => displayGuestPrices(tour, {
    selectedBookingOption: selectedBookingOption
      ? { id: selectedBookingOption.id, pricingKey: selectedBookingOption.pricingKey }
      : null,
    selectedTime: bookingData.selectedTimeSlot?.time ?? null,
  }, bookingData.selectedTimeSlot?.guestPrices ?? selectedBookingOption?.guestPrices ?? null),
  [tour, selectedBookingOption, bookingData.selectedTimeSlot?.time, bookingData.selectedTimeSlot?.guestPrices]);

  // With several options the list is a stack of collapsed cards; one expands
  // at a time. A single option is never collapsed — there is nothing to
  // compare it against.
  const [expandedOptionId, setExpandedOptionId] = useState<string | null>(null);
  const toggleOptionExpanded = useCallback((optionId: string) => {
    setExpandedOptionId(prev => (prev === optionId ? null : optionId));
  }, []);
  // The card holding the current selection stays open even after a collapse,
  // so the chosen departure never hides behind a closed card.
  const effectiveExpandedOptionId = expandedOptionId
    ?? (bookingData.selectedTimeSlot?.optionId || null);

  const availableAddOns = useMemo(() => (
    availability?.addOns || []
  ).filter((addOn) => isAddOnAvailableForOption(
    addOn,
    selectedBookingOption?.pricingKey || selectedBookingOption?.id || null,
  )), [availability?.addOns, selectedBookingOption]);

  useEffect(() => {
    const availableIds = new Set(availableAddOns.map((addOn) => addOn.id));
    setBookingData((previous) => {
      const selectedAddOns = Object.fromEntries(Object.entries(previous.selectedAddOns).filter(([id]) => availableIds.has(id)));
      return Object.keys(selectedAddOns).length === Object.keys(previous.selectedAddOns).length
        ? previous
        : { ...previous, selectedAddOns };
    });
  }, [availableAddOns]);

  // Reset when sidebar opens
  useEffect(() => {
    if (isOpen) {
      priceRequestGateRef.current.cancel();
      setCurrentStep(1);
      setIsProcessing(false);
      setIsLoading(false);
      setError('');
      setShowParticipantsDropdown(false);
      setShowDatePicker(false);
      setAvailability(null);
      setAnimationKey(0);
      setBookingData({
        selectedDate: null,
        selectedTimeSlot: null,
        adults: 1,
        children: 0,
        infants: 0,
        selectedAddOns: {},
        selectedLanguage: 'English',
        specialRequests: '',
      });
      lastToastTimeSlotRef.current = null; // Reset toast tracking
    }
  }, [isOpen]);

  // Scroll to top of booking content
  const scrollToTop = useCallback(() => {
    if (scrollableContentRef.current) {
      scrollableContentRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  // Availability loading advances step 1 outside the regular Next handler.
  // Keep every newly rendered step visible and announce it to keyboard users.
  useEffect(() => {
    if (currentStep === 1) return;

    const timeoutId = window.setTimeout(() => {
      scrollToTop();
      stepHeadingRef.current?.focus({ preventScroll: true });
    }, 400);

    return () => window.clearTimeout(timeoutId);
  }, [currentStep, scrollToTop]);

  // Enhanced navigation handlers
  const handleNext = useCallback(() => {
    if (currentStep === 2 && !bookingData.selectedTimeSlot) {
      toast.error(t('booking.selectTimeToContinue'), {
        icon: '⏰',
        style: { background: '#FEF2F2', color: '#DC2626' }
      });
      return;
    }

    if (currentStep < 4) {
      setCurrentStep(s => s + 1);
      setAnimationKey(prev => prev + 1);
      // Scroll to top after step change
      setTimeout(scrollToTop, 100);
    }
  }, [currentStep, bookingData.selectedTimeSlot, scrollToTop, t]);

  const handleBack = useCallback(() => {
    if (currentStep > 1) {
      setCurrentStep(s => s - 1);
      setAnimationKey(prev => prev + 1);
      // Scroll to top after step change
      setTimeout(scrollToTop, 100);
    }
  }, [currentStep, scrollToTop]);

  const handleStepClick = useCallback((step: number) => {
    if (step <= currentStep || step === 1) {
      setCurrentStep(step);
      setAnimationKey(prev => prev + 1);
      // Scroll to top after step change
      setTimeout(scrollToTop, 100);
    }
  }, [currentStep, scrollToTop]);

  // Enhanced availability check
  const handleCheckAvailability = useCallback(() => {
    if (!bookingData.selectedDate) {
      setError(t('booking.selectDateFirst'));
      toast.error(t('booking.selectDateFirst'), { icon: '📅' });
      return;
    }

    const totalGuests = bookingData.adults + bookingData.children + bookingData.infants;
    if (totalGuests === 0) {
      setError(t('booking.selectGuestRequired'));
      toast.error(t('booking.selectGuestRequired'), { icon: '👥' });
      return;
    }

    const maxSize = tourDisplayData?.maxGroupSize || 20;
    if (totalGuests > maxSize) {
      setError(t('booking.groupTooLarge', { max: maxSize }));
      toast.error(t('booking.groupTooLarge', { max: maxSize }), { icon: '⚠️' });
      return;
    }

    setError('');
    fetchAvailability(bookingData.selectedDate, totalGuests);
  }, [bookingData, tourDisplayData?.maxGroupSize, fetchAvailability, t]);

  // Enhanced date selection
  const handleDateSelect = useCallback((date: Date) => {
    priceRequestGateRef.current.cancel();
    setBookingData(prev => ({ ...prev, selectedDate: date, selectedTimeSlot: null }));
    setShowDatePicker(false);
    setAvailability(null);
    setCurrentStep(1);

    const dateKey = toDateOnlyString(date);
    const dayAvailability = calendarAvailability[dateKey];

    if (dayAvailability === 'full') {
      toast.error(t('booking.dateFullyBooked'), {
        id: 'availability-toast',
        duration: 4000,
        icon: '😞'
      });
    } else if (dayAvailability === 'low') {
      toast(t('booking.limitedAvailability'), {
        id: 'availability-toast',
        icon: '⚡',
        style: { background: '#FEF3C7', color: '#D97706' }
      });
    } else if (dayAvailability === 'high') {
      toast.success(t('booking.greatChoice'), {
        id: 'availability-toast',
        icon: '✨'
      });
    } else if (!dayAvailability) {
      // Day not in availability map - tour not available on this day
      toast(t('booking.tourAvailableOnDate'), {
        id: 'availability-toast',
        icon: '📅'
      });
    }
  }, [calendarAvailability, t]);

  const handleTimeSlotSelect = useCallback(async (timeSlot: TimeSlot) => {
    const requestToken = priceRequestGateRef.current.issue();
    if (timeSlot.available === 0) {
      toast.error(t('booking.timeSlotFullyBooked'));
      return;
    }

    let effectiveSlot = timeSlot;
    try {
      const selectedOption = findSelectedBookingOption(availability?.tourOptions, timeSlot);
      const tourId = tour._id || tour.id;
      if (selectedOption && !selectedOption.pricingKey) {
        throw new Error('This booking option is awaiting a pricing migration. Please choose another option or contact support.');
      }
      if (tourId && bookingData.selectedDate) {
        const query = new URLSearchParams({
          date: toDateOnlyString(bookingData.selectedDate),
          time: timeSlot.time,
          optionKey: selectedOption?.pricingKey || 'standard',
        });
        const response = await fetch(`/api/tours/${tourId}/quote?${query}`, { cache: 'no-store' });
        const payload = await response.json();
        if (!priceRequestGateRef.current.isCurrent(requestToken)) return;
        if (!response.ok) throw new Error(payload?.error?.message || 'Unable to confirm the live price.');
        effectiveSlot = {
          ...timeSlot,
          price: payload.quote.prices.adult,
          guestPrices: payload.quote.prices,
          priceVersion: payload.quote.version,
          priceSourceVersion: payload.quote.sourceVersion,
          priceExecutionId: payload.quote.executionId,
          priceOverrideId: payload.quote.overrideId,
          priceSource: payload.quote.source === 'override' ? 'override' : 'catalogue',
        };
      }
    } catch (error: unknown) {
      if (!priceRequestGateRef.current.isCurrent(requestToken)) return;
      toast.error(error instanceof Error ? error.message : 'Unable to confirm the live price.');
      return;
    }

    if (!priceRequestGateRef.current.isCurrent(requestToken)) return;

    const selectedOption = findSelectedBookingOption(availability?.tourOptions, effectiveSlot);
    const selectedOptionKey = selectedOption?.pricingKey || null;
    setBookingData(prev => ({
      ...prev,
      selectedTimeSlot: effectiveSlot,
      selectedAddOns: Object.fromEntries(Object.entries(prev.selectedAddOns).filter(([addOnId]) => {
        const addOn = availability?.addOns.find((candidate) => candidate.id === addOnId);
        return Boolean(addOn && isAddOnAvailableForOption(addOn, selectedOptionKey));
      })),
    }));

    // Prevent duplicate toasts in React Strict Mode
    const toastId = `${timeSlot.id}-${timeSlot.time}`;
    if (lastToastTimeSlotRef.current !== toastId) {
      lastToastTimeSlotRef.current = toastId;
      toast.success(`${timeSlot.time} ${t('booking.selected')}`, {
        icon: '⏰',
        duration: 2000
      });

      // Reset after toast duration to allow future selections to show toast
      setTimeout(() => {
        lastToastTimeSlotRef.current = null;
      }, 2100);
    }
  }, [availability, bookingData.selectedDate, t, tour]);

  // Enhanced participant controls
  const handleParticipantChange = useCallback((type: 'adults' | 'children' | 'infants', increment: boolean) => {
    priceRequestGateRef.current.cancel();
    setBookingData(prev => {
      const currentCount = prev[type];
      const minValue = type === 'adults' ? 1 : 0;
      const maxValue = (tourDisplayData?.maxGroupSize || 20) - (prev.adults + prev.children + prev.infants - currentCount);

      let newCount = increment
        ? Math.min(maxValue, currentCount + 1)
        : Math.max(minValue, currentCount - 1);

      if (increment && newCount === currentCount && newCount < maxValue) {
        newCount = currentCount + 1;
      }

      const nextAdults = type === 'adults' ? newCount : prev.adults;
      const nextChildren = type === 'children' ? newCount : prev.children;
      const next = {
        ...prev,
        [type]: newCount,
        selectedAddOns: clampSelectedAddOnQuantities(
          prev.selectedAddOns,
          availability?.addOns || [],
          nextAdults,
          nextChildren,
        ),
      };
      // A party change can invalidate the chosen option (below its minimum or
      // past its maximum). Clear the selection in the same transition rather
      // than carrying a selection the server would refuse.
      if (next.selectedTimeSlot) {
        const chosen = findSelectedBookingOption(availability?.tourOptions, next.selectedTimeSlot);
        if (chosen && !capacityAvailability(chosen, next.adults + next.children + next.infants).available) {
          next.selectedTimeSlot = null;
        }
      }
      return next;
    });
  }, [tourDisplayData?.maxGroupSize, availability?.addOns, availability?.tourOptions]);

  const getParticipantsText = useCallback(() => {
    const totalGuests = bookingData.adults + bookingData.children + bookingData.infants;
    let text = `${totalGuests} ${totalGuests === 1 ? t('booking.participant') : t('booking.participants')}`;
    const details = [];

    if (bookingData.adults > 0) details.push(`${bookingData.adults} ${bookingData.adults > 1 ? t('booking.adults') : t('booking.adult')}`);
    if (bookingData.children > 0) details.push(`${bookingData.children} ${bookingData.children > 1 ? t('booking.children') : t('booking.child')}`);
    if (bookingData.infants > 0) details.push(`${bookingData.infants} ${bookingData.infants > 1 ? t('booking.infants') : t('booking.infant')}`);

    return details.length > 0 ? `${text} (${details.join(', ')})` : text;
  }, [bookingData, t]);

  // Enhanced add-on quantity management
  const handleAddOnQuantityChange = useCallback((addOnId: string, quantity: number) => {
    setBookingData(prev => {
      const selectedAddOns = { ...prev.selectedAddOns };
      if (quantity === 0) {
        delete selectedAddOns[addOnId];
      } else {
        const addOn = availability?.addOns.find((candidate) => candidate.id === addOnId);
        if (!addOn) return prev;
        selectedAddOns[addOnId] = clampAddOnQuantity(
          quantity,
          addOnQuantityLimit(addOn, prev.adults, prev.children),
        );
      }
      return { ...prev, selectedAddOns };
    });
  }, [availability?.addOns]);

  // Enhanced final booking actions
  const handleFinalAction = useCallback(async (action: 'cart' | 'checkout') => {
    if (isProcessing || !tourDisplayData) return;

    setIsProcessing(action);

    const loadingToast = toast.loading(
      action === 'checkout'
        ? t('booking.preparingBooking')
        : t('booking.addingToCart'),
      {
        position: 'bottom-center',
        style: { background: '#1F2937', color: 'white' }
      }
    );

    try {
      const selectedOption = findSelectedBookingOption(
        availability?.tourOptions,
        bookingData.selectedTimeSlot,
      );

      if (!selectedOption && !tourDisplayData) {
        throw new Error('Tour data not available.');
      }

      const selectedDateValue = bookingData.selectedDate;
      const selectedTimeSlot = bookingData.selectedTimeSlot;

      if (!selectedDateValue || !selectedTimeSlot) {
        throw new Error('Incomplete booking data.');
      }

      const normalizedDate = toDateOnlyString(selectedDateValue);
      const selectedAddOns = clampSelectedAddOnQuantities(
        bookingData.selectedAddOns,
        availability?.addOns || [],
        bookingData.adults,
        bookingData.children,
      );

      // Prepare add-on details for cart storage
      const selectedAddOnDetails: { [key: string]: any } = {};
      Object.keys(selectedAddOns).forEach(addOnId => {
        const addOnData = availability?.addOns.find(a => a.id === addOnId);
        if (addOnData) {
          selectedAddOnDetails[addOnId] = {
            id: addOnData.id,
            title: addOnData.title,
            price: addOnData.price,
            category: addOnData.category,
            perGuest: addOnData.perGuest || false,
            quantity: selectedAddOns[addOnId],
            maxQuantity: addOnData.maxQuantity,
          };
        }
      });

      // Prepare selected booking option details
      const selectedBookingOptionDetails = selectedOption ? {
        id: selectedOption.id,
        pricingKey: selectedOption.pricingKey,
        title: selectedOption.title,
        // The pricing type rides along so the cart can total a whole-unit
        // option the way the server will charge it.
        type: selectedOption.type,
        price: selectedTimeSlot.price,
        originalPrice: selectedOption.originalPrice,
        duration: selectedOption.duration,
        badge: selectedOption.badge,
      } : undefined;

      if (!selectedBookingOptionDetails?.pricingKey) {
        throw new Error('The selected booking option is not ready for checkout. Please choose another option.');
      }

      const guestPrices = selectedTimeSlot.guestPrices || selectedOption?.guestPrices || resolveCatalogueGuestPrices(tour, {
        selectedBookingOption: selectedOption ? { id: selectedOption.id, pricingKey: selectedOption.pricingKey } : null,
        selectedTime: selectedTimeSlot.time,
      });

      // Prepare the cart item
      const newCartItem = {
        ...tourDisplayData,
        id: tourDisplayData.id,
        uniqueId: `${tourDisplayData.id}-${selectedBookingOptionDetails.pricingKey}-${normalizedDate}-${selectedTimeSlot.id}-${JSON.stringify(selectedAddOns)}`,
        quantity: bookingData.adults,
        childQuantity: bookingData.children,
        infantQuantity: bookingData.infants,
        selectedDate: normalizedDate,
        selectedTime: selectedTimeSlot.time,
        selectedAddOns,
        selectedAddOnDetails,
        addOnQuantityVersion: ADD_ON_QUANTITY_VERSION,
        selectedBookingOption: selectedBookingOptionDetails,
        guestPrices,
        priceVersion: selectedTimeSlot.priceVersion,
        priceSourceVersion: selectedTimeSlot.priceSourceVersion,
        priceExecutionId: selectedTimeSlot.priceExecutionId,
        priceOverrideId: selectedTimeSlot.priceOverrideId,
        priceSource: selectedTimeSlot.priceSource,
        bookingOptions: tour.bookingOptions || [],
        revenueGuestPrices: tour.revenueGuestPrices,
        availability: tour.availability,
        price: selectedTimeSlot.price,
        originalPrice: selectedOption?.originalPrice || tourDisplayData.originalPrice,
        discountPrice: selectedTimeSlot.price,
        totalPrice: 0,
      };

      addToCart(newCartItem as any, false);

      toast.dismiss(loadingToast);
      onClose();

      await new Promise(resolve => setTimeout(resolve, 300));

      if (action === 'checkout') {
        toast.success(t('booking.redirectingToCheckout'), {
          icon: '🔒',
          duration: 1500,
          style: { background: '#10B981', color: 'white' }
        });
        // Redirect to intermediate loading page with tour name
        const tourTitle = encodeURIComponent(tourDisplayData.title || 'Your Adventure');
        // Show the customer what they are buying, not stock filler.
        const imageParam = tourDisplayData?.image ? `&image=${encodeURIComponent(tourDisplayData.image)}` : '';
        router.push(`/redirecting?to=/checkout&tour=${tourTitle}${imageParam}`);
      } else {
        toast.success(t('cart.addedToCart'), {
          duration: 6000,
          position: 'bottom-center',
          style: { background: '#059669', color: 'white' }
        });
      }
    } catch (_error) {
      toast.dismiss(loadingToast);
      toast.error(t('common.somethingWentWrong'));
    } finally {
      setIsProcessing(false);
    }
  }, [isProcessing, onClose, router, bookingData, availability, tour, tourDisplayData, addToCart, t]);

  const formatDate = useCallback((date: Date) => formatBookingDate(date, locale), [locale]);

  // Handle editing from final step
  const handleEditClick = useCallback((section: 'date' | 'guests' | 'language') => {
    switch (section) {
      case 'date':
        setShowDatePicker(true);
        setCurrentStep(1);
        break;
      case 'guests':
        setShowParticipantsDropdown(true);
        setCurrentStep(1);
        break;
      case 'language':
        toast.success(t('booking.languageSelectionComingSoon'));
        break;
    }
    setAnimationKey(prev => prev + 1);
  }, [t]);

  // Scrolling logic
  useEffect(() => {
    if (showDatePicker && datePickerRef.current && scrollableContentRef.current) {
      setTimeout(() => {
        const scrollContainer = scrollableContentRef.current;
        const elementToScrollTo = datePickerRef.current;

        if (!scrollContainer || !elementToScrollTo) return;

        const topPosition = elementToScrollTo.offsetTop;

        scrollContainer.scrollTo({
          top: topPosition,
          behavior: 'smooth'
        });
      }, 150);
    }
  }, [showDatePicker]);

  useEffect(() => {
    if (showParticipantsDropdown && participantsRef.current && scrollableContentRef.current) {
      setTimeout(() => {
        const scrollContainer = scrollableContentRef.current;
        const elementToScrollTo = participantsRef.current;

        if (!scrollContainer || !elementToScrollTo) return;

        scrollContainer.scrollTo({
          top: elementToScrollTo.offsetTop,
          behavior: 'smooth'
        });
      }, 150);
    }
  }, [showParticipantsDropdown]);

  // Click outside handler
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      
      if (showParticipantsDropdown && 
          !target.closest('.participants-dropdown') && 
          !target.closest('.participants-content')) {
        setShowParticipantsDropdown(false);
      }
      
      if (showDatePicker && 
          !target.closest('.date-picker-dropdown') && 
          !target.closest('.date-picker-content')) {
        setShowDatePicker(false);
      }
    };

    if (isOpen && (showParticipantsDropdown || showDatePicker)) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [isOpen, showParticipantsDropdown, showDatePicker]);

  // Step content renderer
  const renderStepContent = () => {
    if (isLoading) {
      return (
        <div className="space-y-6 p-4 sm:p-6">
          <div className="animate-pulse">
            <div className="h-6 bg-gray-200 rounded-full w-2/3 mb-4"></div>
            <div className="h-24 bg-gray-200 rounded-2xl mb-4"></div>
            <div className="h-4 bg-gray-200 rounded-full w-1/3 mb-4"></div>
            <div className="h-16 bg-gray-200 rounded-2xl"></div>
          </div>
        </div>
      );
    }

    const contentVariants = {
      enter: { opacity: 0, x: 20 },
      center: { opacity: 1, x: 0 },
      exit: { opacity: 0, x: -20 }
    };

    switch (currentStep) {
      case 1:
        return (
          <motion.div
            key={`step1-${animationKey}`}
            variants={contentVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: 0.3 }}
            className="space-y-3 p-3 sm:space-y-4 sm:p-6"
          >
            {/* Tour info chips */}
            <div className="flex items-center gap-2 mb-4 flex-wrap">
              <div className="bg-blue-100 text-blue-700 px-3 py-1 rounded-full text-xs font-semibold flex items-center gap-1">
                <Star size={14} className="text-blue-500 fill-current" />
                {tourDisplayData ? `${tourDisplayData.rating} (${tourDisplayData.bookings.toLocaleString()} reviews)` : 'No ratings yet'}
              </div>
              <div className="bg-red-100 text-red-700 px-3 py-1 rounded-full text-xs font-semibold flex items-center gap-1">
                <Users size={14} className="text-red-500" />
                Max {tourDisplayData?.maxGroupSize || 15}
              </div>
            </div>

            {/* Compact Price Section */}
            <div className="flex justify-between items-center bg-gray-100 rounded-2xl p-4 text-gray-800 border border-gray-200">
              {headlinePricing ? (
              <div>
                {headlinePricing.discountApplied && (
                  <span className="text-sm text-gray-500 line-through block">
                    {formatPrice(headlinePricing.originalPrice)}
                  </span>
                )}
                {headlinePricing.discountApplied && percentageOff(headlinePricing.originalPrice, headlinePricing.price) > 0 && (
                  <span className="mb-1 inline-block rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
                    {percentageOff(headlinePricing.originalPrice, headlinePricing.price)}% OFF
                  </span>
                )}
                <span className="text-2xl sm:text-3xl font-bold text-red-600 block">
                  {formatPrice(headlinePricing.price)}
                </span>
                <span className="text-xs text-gray-500">{t('price.perPerson')}</span>
              </div>
              ) : (
              <div data-price-state="on-request">
                <span className="text-xl sm:text-2xl font-bold text-slate-700 block">{t('price.onRequest')}</span>
              </div>
              )}
              <div className="flex items-center gap-2 text-green-700 font-semibold bg-green-100 px-3 py-1 rounded-full text-sm">
                <BadgeDollarSign size={16} />
                <span>{t('booking.greatValue')}</span>
              </div>
            </div>

            {/* Compact Highlights */}
            <div className="grid grid-cols-1 gap-2">
              {tourDisplayData?.highlights?.slice(0, 2).map((highlight, index) => (
                <div key={index} className="flex items-center gap-2 bg-gray-50 rounded-full p-2">
                  <CheckCircle size={14} className="text-green-500 flex-shrink-0" />
                  <span className="text-xs text-gray-700 font-medium leading-tight">{highlight}</span>
                </div>
              ))}
              {tourDisplayData?.highlights && tourDisplayData.highlights.length > 2 && (
                <div className="text-xs text-red-600 font-medium text-center">
                  +{tourDisplayData.highlights.length - 2} {t('booking.moreBenefits')}
                </div>
              )}
            </div>

            {/* Date Picker */}
            <div ref={datePickerRef} className="date-picker-dropdown">
              <h3 className="font-semibold text-gray-800 mb-2 text-sm">1. {t('booking.selectDate')}</h3>
              <div className="relative">
                <motion.button
                  onClick={() => setShowDatePicker(!showDatePicker)}
                  className="w-full flex items-center justify-between p-3 border-2 border-gray-200 rounded-2xl bg-white text-start hover:border-red-300 transition-all shadow-sm"
                >
                  <div className="flex items-center gap-2">
                    <Calendar size={18} className="text-red-500 flex-shrink-0" />
                    <div>
                      <div className="font-medium text-gray-800 text-sm">
                        {bookingData.selectedDate ? formatDate(bookingData.selectedDate) : t('booking.selectDate')}
                      </div>
                    </div>
                  </div>
                  <ChevronDown size={18} className={`text-gray-400 transition-transform ${showDatePicker ? 'rotate-180' : ''}`} />
                </motion.button>
                <AnimatePresence>
                  {showDatePicker && (
                    <motion.div
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      className="relative mt-2 z-30 sm:absolute sm:top-full sm:start-0 sm:end-0 date-picker-content"
                    >
                      <CalendarWidget
                        selectedDate={bookingData.selectedDate}
                        onDateSelect={handleDateSelect}
                        availabilityData={calendarAvailability}
                        availableDays={tour?.availability?.availableDays}
                        hasLoadedStopSales={hasLoadedStopSales}
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* Participants */}
            <div ref={participantsRef} className="participants-dropdown">
              <h3 className="font-semibold text-gray-800 mb-2 text-sm">2. {t('booking.numberOfPeople')}</h3>
              <div className="relative">
                <motion.button
                  onClick={() => setShowParticipantsDropdown(!showParticipantsDropdown)}
                  className="w-full flex items-center justify-between p-3 border-2 border-gray-200 rounded-2xl bg-white text-start hover:border-red-300 transition-all shadow-sm"
                >
                  <div className="flex items-center gap-2">
                    <Users size={18} className="text-red-500 flex-shrink-0" />
                    <div>
                      <div className="font-medium text-gray-800 text-sm">
                        {getParticipantsText()}
                      </div>
                    </div>
                  </div>
                  <ChevronDown size={18} className={`text-gray-400 transition-transform ${showParticipantsDropdown ? 'rotate-180' : ''}`} />
                </motion.button>
                <AnimatePresence>
                  {showParticipantsDropdown && (
                    <motion.div
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      className="relative mt-2 bg-white border border-gray-200 rounded-xl shadow-sm z-30 p-3 sm:absolute sm:top-full sm:start-0 sm:end-0 sm:border-2 sm:rounded-2xl sm:shadow-xl sm:p-4 participants-content"
                    >
                      <div className="space-y-3">
                        {/* Adult Counter */}
                        <div className="flex items-center justify-between">
                          <div className="flex-1 pe-3">
                            <div className="font-medium text-gray-800 text-sm">{t('booking.adults')}</div>
                            <div className="text-xs text-gray-500">{t('booking.age12Plus')}{participantGuestPrices ? ` · ${formatPrice(participantGuestPrices.adult)}` : ''}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            <motion.button
                              aria-label={ui('fewer', { name: t('booking.adults') })} onClick={() => handleParticipantChange('adults', false)}
                              disabled={bookingData.adults <= 1}
                              className="w-8 h-8 rounded-full border-2 border-gray-300 flex items-center justify-center disabled:opacity-50 text-sm"
                            >
                              <Minus size={14} />
                            </motion.button>
                            <span className="w-6 text-center font-bold text-sm">{bookingData.adults}</span>
                            <motion.button
                              aria-label={ui('more', { name: t('booking.adults') })} onClick={() => handleParticipantChange('adults', true)}
                              className="w-8 h-8 rounded-full border-2 border-red-500 text-red-500 flex items-center justify-center text-sm"
                            >
                              <Plus size={14} />
                            </motion.button>
                          </div>
                        </div>
                        {/* Children Counter */}
                        <div className="flex items-center justify-between">
                          <div className="flex-1 pe-3">
                            <div className="font-medium text-gray-800 text-sm">{t('booking.children')}</div>
                            <div className="text-xs text-gray-500">{t('booking.age2to11')}{participantGuestPrices ? ` · ${formatPrice(participantGuestPrices.child)}` : ''}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            <motion.button
                              aria-label={ui('fewer', { name: t('booking.children') })} onClick={() => handleParticipantChange('children', false)}
                              disabled={bookingData.children <= 0}
                              className="w-8 h-8 rounded-full border-2 border-gray-300 flex items-center justify-center disabled:opacity-50 text-sm"
                            >
                              <Minus size={14} />
                            </motion.button>
                            <span className="w-6 text-center font-bold text-sm">{bookingData.children}</span>
                            <motion.button
                              aria-label={ui('more', { name: t('booking.children') })} onClick={() => handleParticipantChange('children', true)}
                              className="w-8 h-8 rounded-full border-2 border-red-500 text-red-500 flex items-center justify-center text-sm"
                            >
                              <Plus size={14} />
                            </motion.button>
                          </div>
                        </div>
                        {/* Infants Counter */}
                        <div className="flex items-center justify-between">
                          <div className="flex-1 pe-3">
                            <div className="font-medium text-gray-800 text-sm">{t('booking.infants')}</div>
                            <div className="text-xs text-gray-500">{t('booking.under2')}{participantGuestPrices ? ` · ${formatPrice(participantGuestPrices.infant)}` : ''}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            <motion.button
                              aria-label={ui('fewer', { name: t('booking.infants') })} onClick={() => handleParticipantChange('infants', false)}
                              disabled={bookingData.infants <= 0}
                              className="w-8 h-8 rounded-full border-2 border-gray-300 flex items-center justify-center disabled:opacity-50 text-sm"
                            >
                              <Minus size={14} />
                            </motion.button>
                            <span className="w-6 text-center font-bold text-sm">{bookingData.infants}</span>
                            <motion.button
                              aria-label={ui('more', { name: t('booking.infants') })} onClick={() => handleParticipantChange('infants', true)}
                              className="w-8 h-8 rounded-full border-2 border-red-500 text-red-500 flex items-center justify-center text-sm"
                            >
                              <Plus size={14} />
                            </motion.button>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {error && (
              <p className="text-red-500 text-center text-sm">{error}</p>
            )}
          </motion.div>
        );

      case 2:
        return (
          <motion.div
            key={`step2-${animationKey}`}
            variants={contentVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: 0.3 }}
            className="space-y-6 p-4 sm:p-6"
          >
            <h2 ref={stepHeadingRef} tabIndex={-1} className="text-xl sm:text-2xl font-bold text-gray-800 mb-2 focus:outline-none">{t('booking.tourOptions')}</h2>
            <p className="text-gray-600 mb-6">{t('booking.selectBestOption')} {getParticipantsText()}.</p>
            {availability?.tourOptions.map(option => (
              <TourOptionCard
                key={option.id}
                option={option}
                onSelect={handleTimeSlotSelect}
                selectedTimeSlot={bookingData.selectedTimeSlot}
                adults={bookingData.adults}
                infants={bookingData.infants}
                children={bookingData.children}
                tour={tour}
                collapsible={(availability?.tourOptions.length || 0) > 1}
                expanded={effectiveExpandedOptionId === option.id}
                onToggleExpanded={() => toggleOptionExpanded(option.id)}
              />
            ))}
          </motion.div>
        );

      case 3:
        return (
          <motion.div
            key={`step3-${animationKey}`}
            variants={contentVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: 0.3 }}
            className="space-y-6 p-4 sm:p-6"
          >
            <h2 ref={stepHeadingRef} tabIndex={-1} className="text-xl sm:text-2xl font-bold text-gray-800 mb-2 focus:outline-none">{t('booking.enhance')}</h2>
            <p className="text-gray-600 mb-6">{t('booking.enhanceDescription')}</p>
            <div className="space-y-4 sm:space-y-6">
              {groupAvailableAddOns(availableAddOns).map((group) => (
                <div key={group.key} className="space-y-4 sm:space-y-6" data-testid={`addon-group-${group.key}`}>
                  {group.title && (
                    <h3 className="text-sm font-bold uppercase tracking-wide text-gray-500">{group.title}</h3>
                  )}
                  {group.addOns.map(addOn => (
                    <AddOnCard
                      key={addOn.id}
                      addOn={addOn}
                      quantity={bookingData.selectedAddOns[addOn.id] || 0}
                      onQuantityChange={handleAddOnQuantityChange}
                      guestCount={bookingData.adults + bookingData.children}
                    />
                  ))}
                </div>
              ))}
              {availableAddOns.length === 0 && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 text-center text-sm text-slate-600">
                  {ui('noExtras')}
                </div>
              )}
            </div>
          </motion.div>
        );

      case 4:
        return (
          <motion.div
            key={`step4-${animationKey}`}
            variants={contentVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: 0.3 }}
            className="space-y-6 p-4 sm:p-6"
          >
            <h2 ref={stepHeadingRef} tabIndex={-1} className="text-xl sm:text-2xl font-bold text-gray-800 mb-2 focus:outline-none">{t('booking.review')}</h2>
            <p className="text-gray-600 mb-6">{t('booking.reviewDescription')}</p>

            <BookingSummaryCard
              bookingData={bookingData}
              tour={tourDisplayData}
              availability={availability}
              onEditClick={handleEditClick}
            />

            {/* Add-ons Summary */}
            {Object.keys(bookingData.selectedAddOns).length > 0 && (
              <div className="bg-gradient-to-br from-purple-50 to-indigo-50 border border-purple-200 rounded-2xl p-4 sm:p-6">
                <h3 className="text-lg font-bold text-purple-900 mb-4 flex items-center gap-2">
                  <Sparkles size={20} className="text-purple-600" />
                  {t('booking.tourEnhancements')}
                </h3>
                <div className="space-y-3">
                  {Object.entries(bookingData.selectedAddOns).map(([addOnId, quantity]) => {
                    const addOn = availability?.addOns.find(a => a.id === addOnId);
                    if (!addOn) return null;
                    
                    const IconComponent = addOn.icon || Gift;
                    const addOnQuantity = clampAddOnQuantity(
                      quantity,
                      addOnQuantityLimit(addOn, bookingData.adults, bookingData.children),
                    );
                    const totalPrice = addOn.price * addOnQuantity;
                    
                    return (
                      <div key={addOnId} className="flex items-center gap-3 bg-white p-3 rounded-2xl">
                        <div className="w-8 h-8 bg-purple-100 rounded-full flex items-center justify-center">
                          <IconComponent size={16} className="text-purple-600" />
                        </div>
                        <div className="flex-1">
                          <div className="font-semibold text-gray-800 text-sm">{addOn.title}</div>
                          <div className="text-xs text-gray-500">{addOn.category} · ×{addOnQuantity}</div>
                        </div>
                        <div className="text-end">
                          <div className="font-bold text-purple-600">{formatPrice(totalPrice)}</div>
                          {Number(addOn.savings) > 0 && (
                            <div className="text-xs text-green-600">
                              {t('price.save')} {formatPrice((addOn.savings ?? 0) * addOnQuantity)}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Price Breakdown */}
            <div className="bg-white rounded-2xl p-4 sm:p-6 border border-gray-200 shadow-lg">
              <h3 className="font-bold text-gray-800 text-lg mb-4 flex items-center gap-2">
                <Calculator size={20} className="text-green-600" />
                {t('booking.priceBreakdown')}
              </h3>
              <div className="space-y-2">
                <div className="flex justify-between text-gray-600">
                  <span>{t('booking.tourPrice')} ({bookingData.adults} {t('booking.adults')}{bookingData.children > 0 ? `, ${bookingData.children} ${t('booking.children')}` : ''})</span>
                  <span>{formatPrice(subtotal)}</span>
                </div>
                {addOnsTotal > 0 && (
                  <div className="flex justify-between text-gray-600">
                    <span>{t('booking.addOns')} ({Object.keys(bookingData.selectedAddOns).length})</span>
                    <span>{formatPrice(addOnsTotal)}</span>
                  </div>
                )}
                {totalSavings > 0 && (
                  <div className="flex justify-between text-green-700 font-medium">
                    <span>{t('booking.totalSavings')}</span>
                    <span>-{formatPrice(totalSavings)}</span>
                  </div>
                )}
                <div className="h-px bg-gray-200 my-2"></div>
                <div className="flex justify-between text-xl font-bold text-gray-800">
                  <span>{t('booking.total')}</span>
                  <span className="text-red-600">{formatPrice(total)}</span>
                </div>
                <p data-testid="booking-fee-note" className="text-sm text-gray-600">{bookingTerms(locale).feeNote}</p>
              </div>
            </div>

            {/* Trust Badges */}
            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              <div className="flex items-center gap-2 bg-green-50 p-3 sm:p-4 rounded-full">
                <Shield size={20} className="text-green-600" />
                <span className="text-sm font-medium text-green-800">{t('booking.securePayment')}</span>
              </div>
              <div className="flex items-center gap-2 bg-red-50 p-3 sm:p-4 rounded-full">
                <Clock size={20} className="text-red-600" />
                <span className="text-sm font-medium text-red-800">{t('tour.freeCancellationShort')}</span>
              </div>
            </div>
            <p data-testid="booking-refund-rule" className="text-sm text-gray-600">{bookingTerms(locale).rule}</p>
          </motion.div>
        );

      default:
        return null;
    }
  };

  if (!tour || !tourDisplayData) return null;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fixed inset-0 z-[999999] flex justify-end"
          aria-modal="true"
          role="dialog"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />

          <motion.div
            data-testid="booking-drawer-shell"
            className="relative isolate bg-white h-[100dvh] sm:h-full w-full max-w-md shadow-2xl flex flex-col overflow-hidden"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
          >
            {/* Header */}
            <div
              data-testid="booking-drawer-header"
              className="relative z-20 flex flex-shrink-0 items-center justify-between p-3 sm:p-4 border-b border-gray-200 bg-white"
            >
              <div className="flex min-w-0 flex-1 items-center gap-2">
                {currentStep > 1 && (
                  <motion.button
                    onClick={handleBack}
                    className="p-2 text-gray-600 hover:bg-gray-100 rounded-full transition-colors"
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                  >
                    <ArrowLeft size={20} />
                  </motion.button>
                )}
                <div className="min-w-0 flex-1">
                  <h3 className="font-bold text-gray-800 text-lg">
                    {currentStep === 1 ? t('booking.startYourBooking') : t('booking.customizeYourTrip')}
                  </h3>
                  {tourDisplayData && (
                    <p className="text-xs text-gray-500 line-clamp-1">{tourDisplayData.title}</p>
                  )}
                </div>
              </div>
              <motion.button
                onClick={onClose}
                className="flex-shrink-0 p-2 text-gray-600 hover:bg-gray-100 rounded-full transition-colors"
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
              >
                <X size={20} />
              </motion.button>
            </div>

            {/* Steps Progress Indicator */}
            <StepsIndicator
              currentStep={currentStep}
              onStepClick={handleStepClick}
              isClickable={currentStep >= 2}
            />

            <div
              data-testid="booking-drawer-scroll-boundary"
              className="relative flex-1 min-h-0 overflow-hidden bg-white"
            >
              <div
                ref={scrollableContentRef}
                data-testid="booking-drawer-scroll-region"
                className="h-full touch-pan-y overflow-y-auto overscroll-contain scroll-pt-4 scroll-pb-4 [-webkit-overflow-scrolling:touch] [scrollbar-gutter:stable]"
              >
                <AnimatePresence mode="wait">
                  {renderStepContent()}
                </AnimatePresence>
              </div>
              <div data-testid="booking-drawer-top-guard" aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 z-10 h-3 bg-gradient-to-b from-white to-transparent" />
              <div data-testid="booking-drawer-bottom-guard" aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-3 bg-gradient-to-t from-white to-transparent" />
            </div>

            {/* Footer Actions */}
            <AnimatePresence>
              {/* Fixed Action Button for Step 1 */}
              {currentStep === 1 && (
                <motion.div
                  data-testid="booking-drawer-footer"
                  initial={{ opacity: 0, y: 50 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 50 }}
                  className="relative z-20 flex-shrink-0 bg-white border-t border-gray-200 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:p-4 shadow-lg"
                >
                  <motion.button
                    onClick={handleCheckAvailability}
                    disabled={!bookingData.selectedDate || (bookingData.adults + bookingData.children + bookingData.infants === 0) || isLoading}
                    className="w-full min-h-12 bg-red-600 text-white text-sm sm:text-base font-bold py-3 rounded-full transition-all disabled:opacity-50 flex items-center justify-center gap-2 shadow-lg"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="animate-spin" size={18} />
                        <span>{t('booking.checkingAvailability')}</span>
                      </>
                    ) : (
                      <>
                        <Sparkles size={18} />
                        <span>{t('booking.checkAvailability')}</span>
                      </>
                    )}
                  </motion.button>
                </motion.div>
              )}

              {/* Footer with Price and Actions - Only for Steps 2+ */}
              {currentStep > 1 && (
                <motion.div
                  data-testid="booking-drawer-footer"
                  initial={{ opacity: 0, y: 50 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 50 }}
                  className="relative z-20 flex-shrink-0 bg-white border-t border-gray-200 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:p-4 shadow-lg"
                >
                  {/* Price Display */}
                  <div className="flex items-center justify-between mb-4">
                    <BookingFooterTotal total={total} totalSavings={totalSavings} />
                    
                    {/* Action Buttons */}
                    <div className="flex gap-2">
                      {currentStep < 4 && (
                        <motion.button
                          onClick={handleNext}
                          disabled={isLoading || (currentStep === 2 && !bookingData.selectedTimeSlot)}
                          className="flex items-center gap-2 px-6 py-3 bg-red-600 text-white font-bold rounded-full disabled:opacity-50 shadow-lg"
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.98 }}
                        >
                          {t('common.next')} <ArrowRight size={18} />
                        </motion.button>
                      )}
                      
                      {currentStep === 4 && (
                        <>
                          <motion.button
                            onClick={() => handleFinalAction('cart')}
                            disabled={!!isProcessing}
                            className="flex items-center gap-2 px-4 py-2 border border-red-600 text-red-600 font-bold rounded-full disabled:opacity-50"
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                          >
                            <ShoppingCart size={18} /> {t('tour.addToCart')}
                          </motion.button>
                          <motion.button
                            onClick={() => handleFinalAction('checkout')}
                            disabled={!!isProcessing}
                            className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white font-bold rounded-full disabled:opacity-50 shadow-lg"
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                          >
                            {isProcessing === 'checkout' ? (
                              <Loader2 className="animate-spin" size={18} />
                            ) : (
                              <CreditCard size={18} />
                            )}
                            {t('booking.bookNow')}
                          </motion.button>
                        </>
                      )}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default BookingSidebar;
