import { AuditActorSchema } from '@/lib/models/schemas/AuditActorSchema';
import { isValidBookingCutoff } from '@/lib/bookings/bookingCutoff';
// lib/models/Tour.ts
 
import mongoose, { Document, Schema, Model } from 'mongoose';
import crypto from 'crypto';
import './Review';
import type { ImageMetadata } from '@/lib/content/imageMetadata';
import { ImageMetadataSchema } from '@/lib/models/schemas/ImageMetadataSchema';
import { URL_TYPES, type UrlType } from '@/lib/content/contentUrl';
import { ParentPageSchema, breadcrumbLabelField } from '@/lib/models/contentNavigationSchema';

export interface IItineraryItem {
  time?: string;
  title: string;
  description: string;
  duration?: string;
  location?: string;
  coordinates?: { lat: number; lng: number };
  includes?: string[];
  icon?: string;
  day?: number;
}

/** Optional child/infant overrides; a blank value inherits the option/tour guest price. */
export interface ISlotGuestPrices {
  child?: number;
  infant?: number;
}

/** A complete guest-price set — adult mirrors the base price it was saved with. */
export interface IGuestPrices {
  adult: number;
  child: number;
  infant: number;
}

export interface IAvailabilitySlot {
  time: string;
  capacity: number;
  price?: number;
  guestPrices?: ISlotGuestPrices;
}

export interface IAvailability extends Document {
  type: 'daily' | 'date_range' | 'specific_dates';
  availableDays?: number[];
  startDate?: Date;
  endDate?: Date;
  specificDates?: Date[];
  slots: IAvailabilitySlot[];
  blockedDates?: Date[];
}

export interface IFAQ {
  question: string;
  answer: string;
}

export interface IBookingOption {
  id?: string; // Stable option id used for option-level stop-sale
  /** Immutable machine-facing identifier; unlike array order it survives edits and reordering. */
  pricingKey?: string;
  type: string;
  label: string;
  price: number;
  /** Child/infant prices for this option (adult mirrors `price`). Absent = network default (child half, infant free). */
  guestPrices?: IGuestPrices;
  originalPrice?: number;
  /** Participants one priced unit covers (Per Couple/Family/Group) and the booking minimum. */
  minCapacity?: number;
  /** Optional per-booking participant cap for this option. */
  maxCapacity?: number;
  description?: string;
  duration?: string;
  languages?: string[];
  highlights?: string[];
  groupSize?: string;
  difficulty?: string;
  badge?: string;
  discount?: number;
  isRecommended?: boolean;
  /** Opt this option into the tour's discount percentage. */
  applyTourDiscount?: boolean;
  /** Optional per-slot pricing; a blank price inherits the option's base. */
  timeSlots?: Array<{ time: string; capacity?: number; price?: number; guestPrices?: ISlotGuestPrices }>;
}

export interface IAddOn {
  name: string;
  description?: string;
  price: number;
  category?: string;
  pricingMethod?: 'per_unit' | 'per_person';
  groupKey?: string;
  groupTitle?: string;
  bookingOptionKeys?: string[];
  maxQuantity?: number;
}

// Complete Tour Interface
export interface ITour extends Document {
  // Multi-tenant support
  //
  // `tenantId` is the PRIMARY tenant that owns the tour — the one that shows up
  // in admin ownership/metrics. `tenantIds` is the full list of brands the tour
  // is VISIBLE on (always contains `tenantId` plus any additional brands the
  // admin ticked in the multi-brand selector). Public queries match on the
  // `tenantIds` array so a tour can appear on multiple branded sites at once;
  // see `buildTenantQuery` in `lib/tenant.ts`.
  tenantId: string;
  tenantIds?: string[];

  // Basic fields
  title: string;
  slug: string;
  urlType?: UrlType;
  breadcrumbLabel?: string;
  parentPage?: { id?: string; slug: string; label: string; kind: 'destination' | 'attraction' | 'category' | 'category-2' | 'landing'; href?: string } | null;
  destination: mongoose.Types.ObjectId;
  category: mongoose.Types.ObjectId | mongoose.Types.ObjectId[];
  description: string;
  longDescription?: string;
  price?: number;
  originalPrice?: number;
  discountPrice: number;
  /** Whole-number percentage applied to opted-in booking options. */
  discountPercent?: number;
  /** Tour-level guest prices for RevenuePilot; adult mirrors the base price. */
  revenueGuestPrices?: IGuestPrices;
  duration: string;
  difficulty?: string;
  maxGroupSize?: number;
  location?: string;

  // Media
  image: string;
  images?: string[];
  imageMetadata?: ImageMetadata[];

  // Lists and highlights
  includes?: string[];
  highlights?: string[];
  whatsIncluded?: string[];
  whatsNotIncluded?: string[];
  tags?: string[];

  // Enhanced content
  itinerary?: IItineraryItem[];
  faq?: IFAQ[];
  bookingOptions?: IBookingOption[];
  addOns?: IAddOn[];

  // Practical information
  whatToBring?: string[];
  whatToWear?: string[];
  physicalRequirements?: string;
  accessibilityInfo?: string[];
  groupSize?: { min: number; max: number };
  transportationDetails?: string;
  mealInfo?: string;
  weatherPolicy?: string;
  photoPolicy?: string;
  tipPolicy?: string;
  healthSafety?: string[];
  culturalInfo?: string[];
  seasonalVariations?: string;
  localCustoms?: string[];
  notSuitableFor?: string[];
  needToKnow?: string[];
  meetingPoint?: string;
  languages?: string[];
  ageRestriction?: string;
  cancellationPolicy?: string;
  operatedBy?: string;

  // Status
  isFeatured?: boolean;
  isPublished?: boolean;
  archivedAt?: Date;
  createdBy?: { id?: string; name?: string; email?: string };
  updatedBy?: { id?: string; name?: string; email?: string };
  archivedBy?: string;

  // Relationships
  reviews?: mongoose.Types.ObjectId[];
  bookingCutoffMinutes?: number;
  availability: IAvailability;
  /** Per-tenant listing summaries; a shared tour may have different live prices on each brand. */
  pricingSummaries?: Array<{ tenantId: string; fromPrice: number; currency: string; version: number; validThrough?: Date }>;
  pricingSearchProjections?: Array<{
    tenantId: string;
    status: 'pending' | 'syncing' | 'verified' | 'failed';
    summaryVersion: number;
    authoritativeVersion: number;
    projectionToken: string;
    attempts: number;
    lastAttemptAt?: Date;
    nextAttemptAt?: Date;
    syncedAt?: Date;
    lastErrorCode?: string;
  }>;
  attractions?: mongoose.Types.ObjectId[]; // Link to AttractionPage
  interests?: mongoose.Types.ObjectId[]; // Link to AttractionPage (interest type)

  // Meta
  rating?: number;
  bookings?: number;
  createdAt?: Date;
  updatedAt?: Date;
  
  // SEO fields
  metaTitle?: string;
  metaDescription?: string;
  keywords?: string[];

  // Multi-language translations
  translations?: {
    [locale: string]: {
      title?: string;
      description?: string;
      longDescription?: string;
      shortDescription?: string;
      location?: string;
      duration?: string;
      meetingPoint?: string;
      cancellationPolicy?: string;
      includes?: string[];
      highlights?: string[];
      whatsIncluded?: string[];
      whatsNotIncluded?: string[];
      tags?: string[];
      metaTitle?: string;
      metaDescription?: string;
      itinerary?: Array<{
        title?: string;
        description?: string;
        location?: string;
        includes?: string[];
      }>;
      faq?: Array<{
        question?: string;
        answer?: string;
      }>;
      bookingOptions?: Array<{
        label?: string;
        description?: string;
        badge?: string;
      }>;
      addOns?: Array<{
        name?: string;
        description?: string;
      }>;
    };
  };

  // Virtual fields
  reviewDetails?: unknown[];
}

const ItineraryCoordinatesSchema = new Schema({
  lat: { type: Number, required: true, min: -90, max: 90 },
  lng: { type: Number, required: true, min: -180, max: 180 },
}, { _id: false });

const ItineraryItemSchema = new Schema<IItineraryItem>({
  time: { type: String },
  title: { type: String, required: true, trim: true },
  description: { type: String, required: true, trim: true },
  duration: { type: String, trim: true },
  location: { type: String, trim: true },
  coordinates: { type: ItineraryCoordinatesSchema },
  includes: [{ type: String, trim: true }],
  icon: {
    type: String,
    default: 'location',
  },
  day: { type: Number, min: 1 },
}, { _id: false });

// Per-departure child/infant overrides. Either may be blank (inherits), but a
// present value must be a real non-negative amount.
const SlotGuestPricesSchema = new Schema({
  child: { type: Number, min: [0, 'Child price cannot be negative'], max: [999999, 'Child price cannot exceed 999999'] },
  infant: { type: Number, min: [0, 'Infant price cannot be negative'], max: [999999, 'Infant price cannot exceed 999999'] },
}, { _id: false });

// A complete guest-price set. All three are required together so a partial
// pair can never reach checkout half-configured.
const RevenueGuestPricesSchema = new Schema({
  adult: { type: Number, required: [true, 'Adult price is required'], min: [0, 'Adult price cannot be negative'], max: [999999, 'Adult price cannot exceed 999999'] },
  child: { type: Number, required: [true, 'Child price is required'], min: [0, 'Child price cannot be negative'], max: [999999, 'Child price cannot exceed 999999'] },
  infant: { type: Number, required: [true, 'Infant price is required'], min: [0, 'Infant price cannot be negative'], max: [999999, 'Infant price cannot exceed 999999'] },
}, { _id: false });

const AvailabilitySlotSchema = new Schema<IAvailabilitySlot>({
  time: { 
    type: String, 
    required: true,
    validate: {
      validator: function(v: string) {
        return /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/.test(v);
      },
      message: 'Time must be in HH:MM format'
    }
  },
  capacity: { 
    type: Number, 
    required: true, 
    min: [1, 'Capacity must be at least 1'],
    max: [1000, 'Capacity cannot exceed 1000']
  },
  // Optional universal fallback price. Booking-option slot prices take priority.
  price: {
    type: Number,
    min: [0, 'Price cannot be negative'],
    max: [999999, 'Price cannot exceed 999999'],
  },
  guestPrices: { type: SlotGuestPricesSchema },
}, { _id: false });

const AvailabilitySchema = new Schema<IAvailability>({
  type: {
    type: String,
    enum: ['daily', 'date_range', 'specific_dates'],
    required: true,
    default: 'daily',
  },
  availableDays: {
    type: [Number],
    default: [0, 1, 2, 3, 4, 5, 6],
    validate: {
      validator: function(days: number[]) {
        return days.every(day => day >= 0 && day <= 6) && days.length <= 7;
      },
      message: 'Available days must be between 0-6 (Sunday-Saturday) and maximum 7 days'
    }
  },
  startDate: {
    type: Date,
    validate: {
      validator: function(this: IAvailability, v: Date) {
        return !v || v >= new Date();
      },
      message: 'Start date must be in the future'
    }
  },
  endDate: {
    type: Date,
    validate: {
      validator: function(this: IAvailability, v: Date) {
        return !v || !this.startDate || v > this.startDate;
      },
      message: 'End date must be after start date'
    }
  },
  specificDates: [{
    type: Date,
    validate: {
      validator: function(this: IAvailability, v: Date) {
        return v >= new Date();
      },
      message: 'Specific dates must be in the future'
    }
  }],
  slots: {
    type: [AvailabilitySlotSchema],
    required: true,
    default: [{ time: '10:00', capacity: 10 }],
    validate: {
      validator: function(slots: IAvailabilitySlot[]) {
        return slots.length > 0;
      },
      message: 'At least one time slot is required'
    }
  },
  blockedDates: [{
    type: Date,
    index: true
  }],
}, { _id: false });

const FAQSchema = new Schema<IFAQ>({
  question: { 
    type: String, 
    required: true, 
    trim: true,
    minlength: [5, 'Question must be at least 5 characters'],
    maxlength: [500, 'Question cannot exceed 500 characters']
  },
  answer: { 
    type: String, 
    required: true, 
    trim: true,
    minlength: [10, 'Answer must be at least 10 characters'],
    maxlength: [2000, 'Answer cannot exceed 2000 characters']
  },
}, { _id: false });

const BookingOptionSchema = new Schema<IBookingOption>({
  id: {
    type: String,
    default: () => crypto.randomUUID(),
    index: true,
  },
  pricingKey: {
    type: String,
    trim: true,
    immutable: true,
    match: [/^[a-z0-9][a-z0-9_-]{2,79}$/, 'Invalid pricing key'],
  },
  type: {
    type: String,
    required: true,
    trim: true
  },
  label: { 
    type: String, 
    required: true, 
    trim: true,
    minlength: [2, 'Label must be at least 2 characters'],
    maxlength: [100, 'Label cannot exceed 100 characters']
  },
  price: { 
    type: Number, 
    required: true, 
    min: [0, 'Price cannot be negative'],
    max: [999999, 'Price cannot exceed 999999']
  },
  guestPrices: { type: RevenueGuestPricesSchema },
  originalPrice: { 
    type: Number, 
    min: [0, 'Original price cannot be negative'],
    max: [999999, 'Original price cannot exceed 999999']
  },
  minCapacity: {
    type: Number,
    min: [1, 'Minimum capacity must be at least 1'],
    max: [100, 'Minimum capacity cannot exceed 100'],
    validate: {
      validator: Number.isInteger,
      message: 'Minimum capacity must be a whole number',
    },
  },
  maxCapacity: {
    type: Number,
    min: [1, 'Maximum capacity must be at least 1'],
    max: [1000, 'Maximum capacity cannot exceed 1000'],
    validate: [
      { validator: Number.isInteger, message: 'Maximum capacity must be a whole number' },
      {
        validator(this: { minCapacity?: number }, value: number) {
          const min = Number(this?.minCapacity);
          return !Number.isFinite(min) || value >= min;
        },
        message: 'Maximum capacity cannot be below the minimum capacity',
      },
    ],
  },
  applyTourDiscount: { type: Boolean, default: false },
  timeSlots: [{
    _id: false,
    time: { type: String, trim: true, required: true },
    capacity: { type: Number, min: 0 },
    // Blank means "use the option's base price".
    price: { type: Number, min: 0, max: 999999 },
    guestPrices: { type: SlotGuestPricesSchema },
  }],
  description: { 
    type: String, 
    trim: true,
    maxlength: [1000, 'Description cannot exceed 1000 characters']
  },
  duration: { 
    type: String, 
    trim: true,
    maxlength: [50, 'Duration cannot exceed 50 characters']
  },
  languages: [{ 
    type: String, 
    trim: true,
    maxlength: [50, 'Language cannot exceed 50 characters']
  }],
  highlights: [{ 
    type: String, 
    trim: true,
    maxlength: [200, 'Highlight cannot exceed 200 characters']
  }],
  groupSize: { 
    type: String, 
    trim: true,
    maxlength: [50, 'Group size cannot exceed 50 characters']
  },
  difficulty: { 
    type: String, 
    enum: ['Easy', 'Moderate', 'Challenging', 'Difficult'],
    trim: true 
  },
  badge: { 
    type: String, 
    trim: true,
    maxlength: [50, 'Badge cannot exceed 50 characters']
  },
  discount: { 
    type: Number, 
    min: [0, 'Discount cannot be negative'], 
    max: [100, 'Discount cannot exceed 100%']
  },
  isRecommended: { type: Boolean, default: false },
  // NOTE: keep _id disabled; we use `id` as the stable identifier
}, { _id: false });

const AddOnSchema = new Schema<IAddOn>({
  name: { 
    type: String, 
    required: true, 
    trim: true,
    minlength: [2, 'Add-on name must be at least 2 characters'],
    maxlength: [100, 'Add-on name cannot exceed 100 characters']
  },
  description: { 
    type: String, 
    trim: true,
    maxlength: [500, 'Add-on description cannot exceed 500 characters']
  },
  price: { 
    type: Number, 
    required: true, 
    min: [0, 'Add-on price cannot be negative'],
    max: [99999, 'Add-on price cannot exceed 99999']
  },
  category: {
    type: String,
    trim: true
  },
  pricingMethod: {
    type: String,
    enum: ['per_unit', 'per_person']
  },
  groupKey: { type: String, trim: true, maxlength: 80 },
  groupTitle: { type: String, trim: true, maxlength: 120 },
  bookingOptionKeys: [{ type: String, trim: true, maxlength: 80 }],
  maxQuantity: {
    type: Number,
    min: 1,
    max: 50,
    validate: { validator: Number.isInteger, message: 'Add-on maximum quantity must be a whole number' },
  },
});

// COMPLETE Tour Schema with all fields and validation
const TourSchema: Schema<ITour> = new Schema({
  // Multi-tenant support. `tenantId` is the primary owning brand; `tenantIds`
  // is the full visibility list (always contains tenantId). Kept as two fields
  // for backwards compatibility — legacy code that only reads `tour.tenantId`
  // still works, while new code uses `tenantIds` for multi-brand assignment.
  tenantId: {
    type: String,
    required: [true, 'Tenant ID is required'],
    index: true,
    ref: 'Tenant',
  },
  tenantIds: {
    type: [String],
    default: undefined,
    index: true,
  },

  // Basic fields
  title: { 
    type: String, 
    required: [true, 'Tour title is required'], 
    trim: true,
    minlength: [5, 'Title must be at least 5 characters'],
    maxlength: [200, 'Title cannot exceed 200 characters'],
    index: true
  },
  slug: { 
    type: String, 
    required: [true, 'Slug is required'], 
    lowercase: true,
    trim: true,
    match: [/^[a-z0-9-]+$/, 'Slug can only contain lowercase letters, numbers, and hyphens'],
    minlength: [3, 'Slug must be at least 3 characters'],
    maxlength: [100, 'Slug cannot exceed 100 characters'],
    index: true
  },
  urlType: {
    type: String,
    enum: URL_TYPES,
    default: 'direct',
  },
  breadcrumbLabel: breadcrumbLabelField,
  parentPage: { type: ParentPageSchema, default: undefined },
  destination: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'Destination', 
    required: [true, 'Destination is required'],
    index: true,
    validate: {
      validator: function(v: any) {
        return mongoose.Types.ObjectId.isValid(v);
      },
      message: 'Invalid destination ID'
    }
  },
  category: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Category',
    required: [true, 'At least one category is required'],
    index: true,
    validate: {
      validator: function(v: any) {
        return mongoose.Types.ObjectId.isValid(v);
      },
      message: 'Invalid category ID'
    }
  }],
  description: { 
    type: String, 
    required: [true, 'Description is required'],
    trim: true,
    minlength: [20, 'Description must be at least 20 characters'],
    maxlength: [1000, 'Description cannot exceed 1000 characters']
  },
  longDescription: { 
    type: String,
    trim: true,
    maxlength: [5000, 'Long description cannot exceed 5000 characters']
  },
  location: {
    type: String,
    trim: true,
    maxlength: [200, 'Location cannot exceed 200 characters'],
    index: true
  },
  price: { 
    type: Number,
    min: [0, 'Price cannot be negative'],
    max: [999999, 'Price cannot exceed 999999']
  },
  originalPrice: { 
    type: Number,
    min: [0, 'Original price cannot be negative'],
    max: [999999, 'Original price cannot exceed 999999']
  },
  discountPrice: { 
    type: Number, 
    required: [true, 'Discount price is required'],
    min: [0, 'Discount price cannot be negative'],
    max: [999999, 'Discount price cannot exceed 999999'],
    index: true
  },
  // Percentage form of the discount, applied to booking options that opt in.
  // The displayed price stays a money amount; only the input changes.
  discountPercent: {
    type: Number,
    min: [0, 'Discount percent cannot be negative'],
    max: [100, 'Discount percent cannot exceed 100'],
  },
  // Tour-level guest prices ("Guest prices for RevenuePilot"). Adult mirrors
  // discountPrice; child/infant are charged for the standard (no option) path.
  revenueGuestPrices: { type: RevenueGuestPricesSchema },
  duration: { 
    type: String, 
    required: [true, 'Duration is required'],
    trim: true,
    minlength: [1, 'Duration must be specified'],
    maxlength: [100, 'Duration cannot exceed 100 characters']
  },
  difficulty: { 
    type: String, 
    default: 'Easy',
    enum: {
      values: ['Easy', 'Moderate', 'Challenging', 'Difficult'],
      message: 'Difficulty must be Easy, Moderate, Challenging, or Difficult'
    },
    index: true
  },
  maxGroupSize: { 
    type: Number, 
    default: 10,
    min: [1, 'Max group size must be at least 1'],
    max: [1000, 'Max group size cannot exceed 1000']
  },

  // Media
  image: {
    type: String,
    required: [true, 'Main image is required'],
    trim: true,
  },
  images: [{
    type: String,
    trim: true,
  }],
  imageMetadata: {
    type: [ImageMetadataSchema],
    default: [],
  },

  // Lists
  includes: [{ 
    type: String,
    trim: true,
    maxlength: [300, 'Include item cannot exceed 300 characters']
  }],
  highlights: [{ 
    type: String,
    trim: true,
    maxlength: [300, 'Highlight cannot exceed 300 characters']
  }],
  whatsIncluded: [{ 
    type: String,
    trim: true,
    maxlength: [300, 'Included item cannot exceed 300 characters']
  }],
  whatsNotIncluded: [{ 
    type: String,
    trim: true,
    maxlength: [300, 'Not included item cannot exceed 300 characters']
  }],
  tags: [{ 
    type: String,
    trim: true,
    lowercase: true,
    maxlength: [50, 'Tag cannot exceed 50 characters']
  }],

  // Enhanced content
  itinerary: {
    type: [ItineraryItemSchema],
  },
  faq: { 
    type: [FAQSchema], 
    default: [],
  },
  bookingOptions: {
    type: [BookingOptionSchema],
  },
  addOns: {
    type: [AddOnSchema],
  },

  // Practical information
  whatToBring: [{ 
    type: String,
    trim: true,
    maxlength: [200, 'What to bring item cannot exceed 200 characters']
  }],
  whatToWear: [{ 
    type: String,
    trim: true,
    maxlength: [200, 'What to wear item cannot exceed 200 characters']
  }],
  physicalRequirements: { 
    type: String,
    trim: true,
    maxlength: [1000, 'Physical requirements cannot exceed 1000 characters']
  },
  accessibilityInfo: [{ 
    type: String,
    trim: true,
    maxlength: [300, 'Accessibility info item cannot exceed 300 characters']
  }],
  groupSize: {
    min: { 
      type: Number, 
      default: 1, 
      min: [1, 'Minimum group size must be at least 1'],
      max: [100, 'Minimum group size cannot exceed 100']
    },
    max: { 
      type: Number, 
      default: 10, 
      min: [1, 'Maximum group size must be at least 1'],
      max: [1000, 'Maximum group size cannot exceed 1000']
    }
  },
  transportationDetails: { 
    type: String,
    trim: true,
    maxlength: [1000, 'Transportation details cannot exceed 1000 characters']
  },
  mealInfo: { 
    type: String,
    trim: true,
    maxlength: [1000, 'Meal info cannot exceed 1000 characters']
  },
  weatherPolicy: { 
    type: String,
    trim: true,
    maxlength: [1000, 'Weather policy cannot exceed 1000 characters']
  },
  photoPolicy: { 
    type: String,
    trim: true,
    maxlength: [1000, 'Photo policy cannot exceed 1000 characters']
  },
  tipPolicy: { 
    type: String,
    trim: true,
    maxlength: [1000, 'Tip policy cannot exceed 1000 characters']
  },
  healthSafety: [{ 
    type: String,
    trim: true,
    maxlength: [500, 'Health safety item cannot exceed 500 characters']
  }],
  culturalInfo: [{ 
    type: String,
    trim: true,
    maxlength: [500, 'Cultural info item cannot exceed 500 characters']
  }],
  seasonalVariations: { 
    type: String,
    trim: true,
    maxlength: [1000, 'Seasonal variations cannot exceed 1000 characters']
  },
  localCustoms: [{ 
    type: String,
    trim: true,
    maxlength: [500, 'Local custom cannot exceed 500 characters']
  }],
  notSuitableFor: [{
    type: String,
    trim: true,
    maxlength: [500, 'Not suitable for item cannot exceed 500 characters']
  }],
  needToKnow: [{
    type: String,
    trim: true,
    maxlength: [500, 'Need to know item cannot exceed 500 characters']
  }],
  meetingPoint: { 
    type: String,
    trim: true,
    maxlength: [500, 'Meeting point cannot exceed 500 characters']
  },
  languages: [{ 
    type: String,
    trim: true,
    maxlength: [50, 'Language cannot exceed 50 characters']
  }],
  ageRestriction: { 
    type: String,
    trim: true,
    maxlength: [200, 'Age restriction cannot exceed 200 characters']
  },
  cancellationPolicy: { 
    type: String,
    trim: true,
    maxlength: [2000, 'Cancellation policy cannot exceed 2000 characters']
  },
  operatedBy: { 
    type: String,
    trim: true,
    maxlength: [200, 'Operated by cannot exceed 200 characters']
  },

  // Status
  isFeatured: { 
    type: Boolean, 
    default: false,
    index: true
  },
  isPublished: {
    type: Boolean,
    default: true,
    index: true
  },
  archivedAt: { type: Date, index: true },
  // Snapshot rather than a live ref: team members get removed, and the record
  // of who touched a tour must survive that. A staff member's name and address:
  // left out of every read unless a staff screen selects it.
  createdBy: { type: AuditActorSchema, default: undefined, select: false },
  updatedBy: { type: AuditActorSchema, default: undefined, select: false },
  archivedBy: { type: String, trim: true, maxlength: 255, select: false },

  // Meta
  rating: { 
    type: Number, 
    default: 4.5,
    min: [0, 'Rating cannot be negative'],
    max: [5, 'Rating cannot exceed 5'],
    index: true
  },
  bookings: { 
    type: Number, 
    default: 0,
    min: [0, 'Bookings cannot be negative'],
    index: true
  },
  
  // Relationships
  reviews: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Review'
  }],
  bookingCutoffMinutes: { type: Number, default: 0, validate: { validator: isValidBookingCutoff, message: "Invalid booking cutoff" } },
  availability: {
    type: AvailabilitySchema,
    required: true,
    default: () => ({
      type: 'daily',
      availableDays: [0, 1, 2, 3, 4, 5, 6],
      slots: [{ time: '10:00', capacity: 10 }]
    })
  },
  pricingSummaries: [{
    _id: false,
    tenantId: { type: String, required: true, trim: true },
    fromPrice: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, uppercase: true, minlength: 3, maxlength: 3 },
    version: { type: Number, required: true, default: 0, min: 0 },
    validThrough: { type: Date },
  }],
  pricingSearchProjections: [{
    _id: false,
    tenantId: { type: String, required: true, trim: true },
    status: { type: String, enum: ['pending', 'syncing', 'verified', 'failed'], default: 'pending' },
    summaryVersion: { type: Number, default: 0, min: 0 },
    authoritativeVersion: { type: Number, default: 0, min: 0 },
    projectionToken: { type: String, maxlength: 80 },
    attempts: { type: Number, default: 0, min: 0 },
    lastAttemptAt: { type: Date },
    nextAttemptAt: { type: Date },
    syncedAt: { type: Date },
    lastErrorCode: { type: String, maxlength: 80 },
  }],
  attractions: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'AttractionPage',
    index: true,
    validate: {
      validator: function(v: any) {
        return !v || mongoose.Types.ObjectId.isValid(v);
      },
      message: 'Invalid attraction ID'
    }
  }],
  interests: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'AttractionPage',
    index: true,
    validate: {
      validator: function(v: any) {
        return !v || mongoose.Types.ObjectId.isValid(v);
      },
      message: 'Invalid interest ID'
    }
  }],
  
  // SEO fields
  metaTitle: { 
    type: String, 
    trim: true,
    maxlength: [60, 'Meta title cannot exceed 60 characters']
  },
  metaDescription: { 
    type: String, 
    trim: true,
    maxlength: [160, 'Meta description cannot exceed 160 characters']
  },
  keywords: [{
    type: String,
    trim: true,
    lowercase: true,
    maxlength: [50, 'Keyword cannot exceed 50 characters']
  }],

  // Multi-language translations (optional, backward-compatible)
  // The original fields (title, description, etc.) serve as the English default.
  // This field stores translations for other locales.
  translations: {
    type: Schema.Types.Mixed,
    default: {},
    // Structure: { ar: { title: "...", description: "..." }, ru: { ... }, de: { ... } }
  },
}, {
  timestamps: true,
  collection: 'tours',
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Add virtual property for review details
TourSchema.virtual('reviewDetails', {
  ref: 'Review',
  localField: '_id',
  foreignField: 'tour',
  justOne: false
});

// Validation for group size consistency
TourSchema.pre('validate', function() {
  if (this.groupSize && this.groupSize.min && this.groupSize.max) {
    if (this.groupSize.min > this.groupSize.max) {
      throw new Error('Minimum group size cannot be greater than maximum group size');
    }
  }
});

// Pre-save middleware for slug generation and validation
TourSchema.pre('save', async function() {
  try {
    // Sync tenantIds with tenantId so queries using either field always agree.
    // Rules:
    //   - tenantIds must always contain tenantId (the primary owning brand).
    //   - tenantIds is the authoritative "visible on" list for the multi-brand
    //     selector in the admin form.
    //   - Legacy tours saved without tenantIds get auto-backfilled here so that
    //     buildTenantQuery's `tenantIds: tenantId` match still hits them.
    if (this.tenantId) {
      const existing = Array.isArray(this.tenantIds) ? this.tenantIds.filter(Boolean) : [];
      const deduped = Array.from(new Set([this.tenantId, ...existing]));
      if (deduped.length !== existing.length || !existing.includes(this.tenantId)) {
        this.tenantIds = deduped;
      }
    }

    // Generate slug if title is modified and slug is not manually set
    if (this.isModified('title') && (!this.slug || !this.isModified('slug'))) {
      let baseSlug = this.title
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, '') // Remove special characters
        .replace(/\s+/g, '-')         // Replace spaces with hyphens
        .replace(/-+/g, '-')          // Replace multiple hyphens with single
        .replace(/^-+|-+$/g, '');     // Remove leading/trailing hyphens
      
      // Reserved words that cannot be used as tour slugs
      const reservedSlugs = [
        'admin', 'api', 'auth', 'login', 'signup', 'destinations', 
        'categories', 'blog', 'about', 'contact', 'privacy', 'terms', 
        'cart', 'checkout', 'profile', 'bookings', 'wishlist', 'search',
        'help', 'support', 'careers', 'press', 'partners', 'tours',
        'experiences', 'activities', 'booking', 'payment', 'confirmation',
        'sitemap', 'robots', 'manifest', 'favicon', 'images', 'uploads',
        'static', '_next', 'monitoring', 'dashboard', 'settings', 'account',
        'reviews', 'ratings', 'gallery', 'pricing', 'schedule', 'calendar'
      ];
      
      // If slug conflicts with reserved words, prefix with 'tour-'
      if (reservedSlugs.includes(baseSlug)) {
        baseSlug = `tour-${baseSlug}`;
      }
      
      // Check for existing slugs and append number if needed
      let slug = baseSlug;
      let counter = 1;
      
      while (await (this.constructor as any).findOne({ 
        slug, 
        _id: { $ne: this._id } 
      }).lean()) {
        slug = `${baseSlug}-${counter}`;
        counter++;
        
        // Prevent infinite loop
        if (counter > 1000) {
          slug = `${baseSlug}-${Date.now()}`;
          break;
        }
      }
      
      this.slug = slug;
    }
    
    // Validation for price consistency
    if (this.originalPrice && this.discountPrice && this.discountPrice > this.originalPrice) {
      throw new Error('Discount price cannot be higher than original price');
    }
    
    // Auto-generate meta title if not provided
    if (!this.metaTitle && this.title) {
      this.metaTitle = this.title.length > 60 ? 
        this.title.substring(0, 57) + '...' : 
        this.title;
    }
    
    // Auto-generate meta description if not provided
    if (!this.metaDescription && this.description) {
      this.metaDescription = this.description.length > 160 ? 
        this.description.substring(0, 157) + '...' : 
        this.description;
    }
  } catch (error) {
    throw error;
  }
});

// Post-save hook to sync to Algolia
TourSchema.post('save', async function(doc) {
  try {
    // Only sync if tour is published
    if (doc.isPublished) {
      // Dynamic import to avoid circular dependencies
      const { syncTourToAlgolia } = await import('../algolia');

      // Populate category and destination before syncing
      await doc.populate('category', 'name');
      await doc.populate('destination', 'name');

      await syncTourToAlgolia(doc);
      console.log(`Auto-synced tour ${doc._id} to Algolia`);
    }
  } catch (error) {
    // Log error but don't fail the save operation
    console.error('Error auto-syncing tour to Algolia:', error);
  }
});

// Post-delete hook to remove from Algolia
TourSchema.post('findOneAndDelete', async function(doc) {
  try {
    if (doc) {
      // Dynamic import to avoid circular dependencies
      const { deleteTourFromAlgolia } = await import('../algolia');
      await deleteTourFromAlgolia(doc._id.toString());
      console.log(`Auto-deleted tour ${doc._id} from Algolia`);
    }
  } catch (error) {
    console.error('Error auto-deleting tour from Algolia:', error);
  }
});

TourSchema.post('deleteOne', async function(doc) {
  try {
    if (doc) {
      const { deleteTourFromAlgolia } = await import('../algolia');
      await deleteTourFromAlgolia(doc._id.toString());
      console.log(`Auto-deleted tour ${doc._id} from Algolia`);
    }
  } catch (error) {
    console.error('Error auto-deleting tour from Algolia:', error);
  }
});

// Text search indexes for flexible search
TourSchema.index({
  title: 'text',
  description: 'text',
  location: 'text',
  tags: 'text',
  highlights: 'text',
  longDescription: 'text'
}, {
  weights: {
    title: 10,
    location: 8,
    tags: 6,
    highlights: 5,
    description: 3,
    longDescription: 1
  },
  name: 'tour_text_index'
});

// Multi-tenant indexes - CRITICAL for performance
// Slug must be unique per tenant, not globally
TourSchema.index({ tenantId: 1, slug: 1 }, { unique: true });
TourSchema.index({ tenantId: 1, isPublished: 1 });
TourSchema.index({ tenantId: 1, isFeatured: 1, isPublished: 1 });
TourSchema.index({ tenantId: 1, destination: 1, isPublished: 1 });
TourSchema.index({ tenantId: 1, category: 1, isPublished: 1 });
TourSchema.index({ tenantId: 1, createdAt: -1 });

// Additional performance indexes (with tenant)
TourSchema.index({ tenantId: 1, rating: -1, bookings: -1 });
TourSchema.index({ tenantId: 1, discountPrice: 1, isPublished: 1 });
TourSchema.index({ tenantId: 1, difficulty: 1, isPublished: 1 });

// Compound indexes for common query patterns (with tenant)
TourSchema.index({ 
  tenantId: 1,
  category: 1, 
  destination: 1, 
  isPublished: 1 
});

TourSchema.index({ 
  tenantId: 1,
  discountPrice: 1, 
  rating: -1, 
  isPublished: 1 
});

TourSchema.index({
  tenantId: 1,
  isFeatured: 1,
  rating: -1,
  bookings: -1,
  isPublished: 1
});

// Geospatial index if you add coordinates later
TourSchema.index({ "coordinates": "2dsphere" });

// Static methods for common operations (all include tenantId for multi-tenant support)
TourSchema.statics.findPublished = function(tenantId?: string) {
  const query: any = { isPublished: true };
  if (tenantId) query.tenantId = tenantId;
  return this.find(query);
};

TourSchema.statics.findFeatured = function(tenantId?: string) {
  const query: any = { isFeatured: true, isPublished: true };
  if (tenantId) query.tenantId = tenantId;
  return this.find(query);
};

TourSchema.statics.findByCategory = function(categoryId: string, tenantId?: string) {
  const query: any = { 
    category: categoryId, 
    isPublished: true 
  };
  if (tenantId) query.tenantId = tenantId;
  return this.find(query);
};

TourSchema.statics.findByDestination = function(destinationId: string, tenantId?: string) {
  const query: any = { 
    destination: destinationId, 
    isPublished: true 
  };
  if (tenantId) query.tenantId = tenantId;
  return this.find(query);
};

TourSchema.statics.searchTours = function(query: string, tenantId?: string) {
  const searchQuery: any = {
    $text: { $search: query },
    isPublished: true
  };
  if (tenantId) searchQuery.tenantId = tenantId;
  
  return this.find(searchQuery, {
    score: { $meta: "textScore" }
  }).sort({
    score: { $meta: "textScore" }
  });
};

// Check if slug is available within a tenant
TourSchema.statics.isSlugAvailable = async function(slug: string, tenantId: string, excludeId?: string) {
  const query: any = { slug, tenantId };
  if (excludeId) {
    query._id = { $ne: excludeId };
  }
  
  const existing = await this.findOne(query).lean();
  return !existing;
};

// Generate unique slug within a tenant
TourSchema.statics.generateUniqueSlug = async function(baseSlug: string, tenantId: string, excludeId?: string) {
  let slug = baseSlug;
  let counter = 1;
  
  while (!(await (this as any).isSlugAvailable(slug, tenantId, excludeId))) {
    slug = `${baseSlug}-${counter}`;
    counter++;
    
    if (counter > 1000) {
      slug = `${baseSlug}-${Date.now()}`;
      break;
    }
  }
  
  return slug;
};

// Find tour by slug within a tenant
TourSchema.statics.findBySlug = async function(slug: string, tenantId: string) {
  return this.findOne({ slug, tenantId, isPublished: true });
};

// Find tour by slug across all tenants (for admin)
TourSchema.statics.findBySlugGlobal = async function(slug: string) {
  return this.findOne({ slug });
};

// Instance methods
TourSchema.methods.updateRating = async function() {
  try {
    const Review = mongoose.model('Review');
    const stats = await Review.aggregate([
      { $match: { tour: this._id } },
      { $group: { 
        _id: null, 
        avgRating: { $avg: '$rating' },
        totalReviews: { $sum: 1 }
      }}
    ]);
    
    if (stats.length > 0) {
      this.rating = Math.round(stats[0].avgRating * 10) / 10;
      await this.save();
    }
  } catch (error) {
    console.error('Error updating tour rating:', error);
  }
};

TourSchema.methods.incrementBookings = async function() {
  try {
    this.bookings = (this.bookings || 0) + 1;
    await this.save();
  } catch (error) {
    console.error('Error incrementing bookings:', error);
  }
};

TourSchema.methods.generateSlug = async function() {
  if (!this.title) return;
  
  const baseSlug = this.title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  
  this.slug = await (this.constructor as any).generateUniqueSlug(baseSlug, this._id);
};

// Create and export the model
const Tour: Model<ITour> = mongoose.models.Tour || mongoose.model<ITour>('Tour', TourSchema);

export default Tour;

// Export additional types for use in other files
// Types are already exported via interface declarations above
