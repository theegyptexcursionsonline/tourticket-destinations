import mongoose, { Document, Schema, Model } from 'mongoose';
import {
  ADMIN_PERMISSIONS,
  ADMIN_ROLES,
  AdminPermission,
  AdminRole,
  DEFAULT_ADMIN_ROLE,
  getDefaultPermissions,
} from '@/lib/constants/adminPermissions';
import type { AdminPortalScope } from '@/lib/auth/serializeAdminIdentity';

// Cart item interface for storing in user document
export interface ICartItem {
  tourId: mongoose.Types.ObjectId;
  tourSlug: string;
  tourTitle: string;
  tourImage?: string;
  selectedDate: string;
  selectedTime?: string;
  quantity: number;
  childQuantity?: number;
  infantQuantity?: number;
  adultPrice: number;
  childPrice?: number;
  selectedBookingOption?: {
    id?: string;
    pricingKey?: string;
    title?: string;
    type?: string;
    price?: number;
    originalPrice?: number;
    duration?: string;
    badge?: string;
  };
  guestPrices?: { adult: number; child: number; infant: number };
  priceVersion?: number;
  priceSourceVersion?: string | null;
  priceExecutionId?: string | null;
  priceOverrideId?: string | null;
  priceSource?: 'catalogue' | 'override';
  addOnQuantityVersion?: 1;
  selectedAddOns?: Array<{
    id: string;
    name: string;
    price: number;
    quantity: number;
    category?: string;
    perGuest?: boolean;
    maxQuantity?: number;
  }>;
  uniqueId: string;
  addedAt: Date;
}

export interface IUser extends Document {
  firstName: string;
  lastName: string;
  email: string;
  password?: string; // Password is required for creation, but shouldn't be sent to client
  firebaseUid?: string; // Firebase user ID for Firebase Auth users
  authProvider?: 'firebase' | 'jwt' | 'google'; // Authentication provider
  photoURL?: string; // Profile photo URL (from Google or Firebase)
  emailVerified?: boolean; // Email verification status (from Firebase)
  createdAt: Date;
  role: AdminRole;
  permissions: AdminPermission[];
  isActive: boolean;
  lastLoginAt?: Date;
  failedLoginAttempts?: number;
  loginLockedUntil?: Date;
  invitationToken?: string;
  invitationExpires?: Date;
  requirePasswordChange?: boolean;
  /** Sign-ins older than this moment no longer count (lib/auth/sessionValidity.ts). */
  sessionsValidFrom?: Date;
  // Written by the main site and by the app; read here only to end them.
  passwordResetTokenHash?: string;
  passwordResetToken?: string;
  passwordResetExpires?: Date;
  /** A mailed link that proves the address (lib/auth/emailConfirmation.ts). */
  emailConfirmTokenHash?: string;
  emailConfirmExpires?: Date;
  // Admin access an invitee has been offered but has NOT yet accepted. Nothing
  // here grants access: the grant only moves onto role/permissions/scopes when
  // the invitation is accepted, so an existing customer keeps shopping with the
  // account they already had until then.
  pendingAdminRole?: AdminRole;
  pendingAdminPermissions?: AdminPermission[];
  pendingAdminScopes?: AdminPortalScope[];
  pendingAdminTenantIds?: string[];
  pendingAdminInvitedAt?: Date;
  pendingAdminInvitedBy?: string;
  wishlist?: mongoose.Types.ObjectId[]; // Array of Tour IDs
  cart?: ICartItem[]; // Array of cart items
  // Multi-tenant support — which brands this team member can access
  tenantIds?: string[];
  adminPortalScopes?: AdminPortalScope[];
  formerAdminScopes?: AdminPortalScope[];
  formerAdminTenantIds?: string[];
  twoFactorEnabled: boolean;
  twoFactorSecret?: string;
  twoFactorPendingSecret?: string;
  twoFactorRecoveryCodeHashes?: string[];
  twoFactorRecoveryPending?: boolean;
  twoFactorEnabledAt?: Date;
  twoFactorLastUsedStep?: number;
}

const UserSchema: Schema<IUser> = new Schema({
  firstName: {
    type: String,
    required: [true, 'Please provide your first name.'],
    trim: true,
  },
  lastName: {
    type: String,
    required: [true, 'Please provide your last name.'],
    trim: true,
  },
  email: {
    type: String,
    required: [true, 'Please provide an email.'],
    unique: true,
    lowercase: true,
    match: [
      // Allow '+' sub-addressing and modern multi-char TLDs (.online, .agency…).
      /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/,
      'Please provide a valid email address.',
    ],
  },
  password: {
    type: String,
    required: false, // Optional - Firebase users won't have passwords
    minlength: 8,
    select: false, // Do not send password field in query results by default
  },
  firebaseUid: {
    type: String,
    unique: true,
    sparse: true, // Allows null values while maintaining uniqueness for non-null values
    select: false, // Don't include in queries by default
  },
  authProvider: {
    type: String,
    enum: ['firebase', 'jwt', 'google'],
    default: 'jwt', // Default to JWT for backward compatibility with admin users
  },
  photoURL: {
    type: String,
  },
  emailVerified: {
    type: Boolean,
    default: false,
  },
  role: {
    type: String,
    enum: ADMIN_ROLES,
    default: DEFAULT_ADMIN_ROLE,
  },
  permissions: {
    type: [String],
    enum: ADMIN_PERMISSIONS,
    default: [],
  },
  isActive: {
    type: Boolean,
    default: true,
  },
  lastLoginAt: {
    type: Date,
  },
  failedLoginAttempts: {
    type: Number,
    default: 0,
    min: 0,
    select: false,
  },
  loginLockedUntil: {
    type: Date,
    select: false,
  },
  invitationToken: {
    type: String,
    select: false, // Don't include in queries by default
  },
  invitationExpires: {
    type: Date,
    select: false,
  },
  requirePasswordChange: {
    type: Boolean,
    default: false,
  },
  sessionsValidFrom: { type: Date },
  passwordResetTokenHash: { type: String, select: false },
  passwordResetToken: { type: String, select: false },
  passwordResetExpires: { type: Date, select: false },
  emailConfirmTokenHash: { type: String, select: false },
  emailConfirmExpires: { type: Date, select: false },
  pendingAdminRole: {
    type: String,
    enum: ADMIN_ROLES.filter((role) => role !== 'customer'),
  },
  pendingAdminPermissions: {
    type: [String],
    enum: ADMIN_PERMISSIONS,
    default: undefined,
  },
  pendingAdminScopes: {
    type: [String],
    enum: ['main', 'multiTenant'],
    default: undefined,
  },
  pendingAdminTenantIds: {
    type: [String],
    default: undefined,
  },
  pendingAdminInvitedAt: { type: Date },
  pendingAdminInvitedBy: { type: String, trim: true, maxlength: 255 },
  // Multi-tenant support — array of brand IDs this team member can access
  tenantIds: {
    type: [String],
    default: [],
    index: true,
  },
  adminPortalScopes: {
    type: [String],
    enum: ['main', 'multiTenant'],
    default: undefined,
  },
  // Revoking team access preserves the customer identity. These markers keep
  // former members recoverable and make permanent deletion an explicit action.
  formerAdminScopes: {
    type: [String],
    enum: ['main', 'multiTenant'],
    default: undefined,
  },
  formerAdminTenantIds: {
    type: [String],
    default: undefined,
  },
  twoFactorEnabled: {
    type: Boolean,
    default: false,
  },
  twoFactorSecret: { type: String, select: false },
  twoFactorPendingSecret: { type: String, select: false },
  twoFactorRecoveryCodeHashes: { type: [String], select: false, default: undefined },
  twoFactorRecoveryPending: { type: Boolean, default: false },
  twoFactorEnabledAt: { type: Date },
  twoFactorLastUsedStep: { type: Number, select: false },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  wishlist: [{
    type: Schema.Types.ObjectId,
    ref: 'Tour',
  }],
  cart: [{
    tourId: { type: Schema.Types.ObjectId, ref: 'Tour', required: true },
    tourSlug: { type: String, required: true },
    tourTitle: { type: String, required: true },
    tourImage: { type: String },
    selectedDate: { type: String, required: true },
    selectedTime: { type: String },
    quantity: { type: Number, required: true, default: 1 },
    childQuantity: { type: Number, default: 0 },
    infantQuantity: { type: Number, default: 0, min: 0, max: 50 },
    adultPrice: { type: Number, required: true },
    childPrice: { type: Number },
    selectedBookingOption: {
      id: String,
      pricingKey: String,
      title: String,
      type: { type: String },
      price: { type: Number, min: 0 },
      originalPrice: { type: Number, min: 0 },
      duration: String,
      badge: String,
    },
    guestPrices: {
      adult: { type: Number, min: 0 },
      child: { type: Number, min: 0 },
      infant: { type: Number, min: 0 },
    },
    priceVersion: { type: Number, min: 0 },
    priceSourceVersion: { type: String },
    priceExecutionId: { type: String },
    priceOverrideId: { type: String },
    priceSource: { type: String, enum: ['catalogue', 'override'] },
    addOnQuantityVersion: { type: Number, enum: [1], required: false },
    selectedAddOns: [{
      id: String,
      name: String,
      price: Number,
      quantity: Number,
      category: String,
      perGuest: Boolean,
      maxQuantity: { type: Number, min: 1, max: 50 },
    }],
    uniqueId: { type: String, required: true },
    addedAt: { type: Date, default: Date.now },
  }],
});

UserSchema.pre('save', function ensurePermissions() {
  if (!this.role) {
    this.role = DEFAULT_ADMIN_ROLE;
  }

  if ((!this.permissions || this.permissions.length === 0) && this.role !== 'customer') {
    this.permissions = getDefaultPermissions(this.role);
  }
});

// Avoid recompiling the model if it's already defined
const User: Model<IUser> = mongoose.models.User || mongoose.model<IUser>('User', UserSchema);

export default User;
