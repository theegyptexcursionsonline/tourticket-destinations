// lib/tenant.ts
// Multi-tenant utility helpers for server-side operations

import { headers, cookies } from 'next/headers';
import dbConnect from './dbConnect';
import Tenant, { ITenant } from './models/Tenant';
import { resolveTenantBranding } from './tenantBranding';
import { resolveTenantEmailWebsite } from './email/tenantWebsite';
import { getTenantPresentationSourceTenantId, resolveTenantPresentation } from './tenantPresentation';
import { resolveExecutablePaymentMethods } from './payments/paymentProviderPolicy';
import { paymentExperienceOrDefault, type PaymentExperience } from './checkout/paymentExperience';
import { contactFormUrl, publishedContact } from '@/lib/contact/publishedContact';

// ============================================
// TYPES
// ============================================

export interface TenantConfig {
  tenantId: string;
  name: string;
  domain: string;
  branding: {
    logo: string;
    logoDark?: string;
    logoAlt: string;
    favicon: string;
    primaryColor: string;
    secondaryColor: string;
    accentColor: string;
    backgroundColor?: string;
    textColor?: string;
    fontFamily: string;
    fontFamilyHeading?: string;
    borderRadius?: string;
  };
  seo: {
    defaultTitle: string;
    titleSuffix: string;
    defaultDescription: string;
    defaultKeywords: string[];
    ogImage: string;
    twitterHandle?: string;
    googleAnalyticsId?: string;
    googleTagManagerId?: string;
  };
  contact: {
    email: string;
    phone: string;
    whatsapp?: string;
    address?: string;
  };
  socialLinks: {
    facebook?: string;
    instagram?: string;
    twitter?: string;
    youtube?: string;
    tiktok?: string;
  };
  features: {
    enableBlog: boolean;
    enableReviews: boolean;
    enableWishlist: boolean;
    enableAISearch: boolean;
    enableIntercom: boolean;
    enableMultiCurrency: boolean;
    enableMultiLanguage: boolean;
    enableHotelPickup: boolean;
  };
  payments: {
    currency: string;
    currencySymbol: string;
    supportedCurrencies?: string[];
    supportedPaymentMethods?: string[];
    paymentExperience?: PaymentExperience;
  };
  localization: {
    defaultLanguage: string;
    supportedLanguages: string[];
    defaultTimezone: string;
  };
  homepage: {
    heroType: 'slider' | 'video' | 'static';
    showDestinations: boolean;
    showCategories: boolean;
    showFeaturedTours: boolean;
    showReviews: boolean;
    showFAQ: boolean;
  };
}

export interface TenantPublicConfig {
  tenantId: string;
  name: string;
  domain: string;
  branding: TenantConfig['branding'];
  theme?: ITenant['theme'];
  seo: Pick<TenantConfig['seo'], 'defaultTitle' | 'titleSuffix' | 'defaultDescription' | 'ogImage' | 'googleTagManagerId'>;
  contact: Pick<TenantConfig['contact'], 'email' | 'phone' | 'whatsapp'>;
  socialLinks: TenantConfig['socialLinks'];
  features: TenantConfig['features'];
  localization: Pick<TenantConfig['localization'], 'defaultLanguage' | 'supportedLanguages'>;
  payments: Pick<TenantConfig['payments'], 'currency' | 'currencySymbol' | 'supportedCurrencies' | 'supportedPaymentMethods' | 'paymentExperience'>;
}

// ============================================
// SERVER-SIDE TENANT DETECTION
// ============================================

/**
 * Get tenant ID from the current request (Server Component)
 * Uses headers set by middleware
 */
export async function getTenantFromRequest(): Promise<string> {
  try {
    const headersList = await headers();
    const tenantId = headersList.get('x-tenant-id');
    
    if (tenantId) {
      return tenantId;
    }
    
    // Fallback to cookie
    const cookieStore = await cookies();
    const cookieTenant = cookieStore.get('tenantId');
    
    if (cookieTenant?.value) {
      return cookieTenant.value;
    }
  } catch (error) {
    // Headers might not be available in some contexts
    console.warn('Could not read tenant from headers/cookies:', error);
  }
  
  // Return default tenant
  return process.env.DEFAULT_TENANT_ID || 'default';
}

/**
 * Get tenant domain from the current request
 */
export async function getTenantDomainFromRequest(): Promise<string> {
  try {
    const headersList = await headers();
    return headersList.get('x-tenant-domain') || headersList.get('host') || 'localhost';
  } catch (_error) {
    return 'localhost';
  }
}

/**
 * Check if the current request is in tenant preview mode
 * Preview mode is enabled via ?tenant=xxx query parameter
 */
export async function isPreviewMode(): Promise<boolean> {
  try {
    const headersList = await headers();
    return headersList.get('x-tenant-preview') === 'true';
  } catch (_error) {
    // Fallback to cookie
    try {
      const cookieStore = await cookies();
      return cookieStore.get('tenantPreview')?.value === 'true';
    } catch {
      return false;
    }
  }
}

/**
 * Get preview mode information including tenant ID and domain
 * Useful for displaying preview indicators in the UI
 */
export async function getPreviewInfo(): Promise<{
  isPreview: boolean;
  tenantId: string;
  originalDomain: string;
} | null> {
  try {
    const headersList = await headers();
    const isPreview = headersList.get('x-tenant-preview') === 'true';

    if (!isPreview) {
      return null;
    }

    return {
      isPreview: true,
      tenantId: headersList.get('x-tenant-id') || 'default',
      originalDomain: headersList.get('x-tenant-domain') || 'localhost',
    };
  } catch (_error) {
    return null;
  }
}

/**
 * Generate a preview URL for a specific tenant
 * @param tenantId - The tenant ID to preview
 * @param path - Optional path to navigate to (defaults to '/')
 * @param baseUrl - Optional base URL (defaults to current domain)
 */
export function generatePreviewUrl(
  tenantId: string,
  path: string = '/',
  baseUrl?: string
): string {
  const base = baseUrl || process.env.NEXT_PUBLIC_APP_URL || '';
  const url = new URL(path, base || 'http://localhost:3000');
  url.searchParams.set('tenant', tenantId);
  return url.toString();
}

/**
 * Generate a reset URL to exit preview mode and return to domain-based tenant
 * @param path - Optional path to navigate to (defaults to '/')
 * @param baseUrl - Optional base URL (defaults to current domain)
 */
export function generateResetPreviewUrl(
  path: string = '/',
  baseUrl?: string
): string {
  const base = baseUrl || process.env.NEXT_PUBLIC_APP_URL || '';
  const url = new URL(path, base || 'http://localhost:3000');
  url.searchParams.set('reset_tenant', 'true');
  return url.toString();
}

// ============================================
// TENANT CONFIGURATION
// ============================================

/**
 * Get full tenant configuration from database
 * Includes all settings, branding, SEO, etc.
 * Uses tenant-specific database if configured
 */
export async function getTenantConfig(tenantId: string): Promise<ITenant | null> {
  try {
    // Connect to tenant-specific database if configured
    await dbConnect(tenantId);
    
    const tenant = await Tenant.findOne({ tenantId, isActive: true })
      .populate('heroSettings')
      .populate('primaryDestination')
      .lean() as ITenant | null;
    
    return tenant;
  } catch (error) {
    console.error(`Error fetching tenant config for ${tenantId}:`, error);
    return null;
  }
}

/**
 * Get tenant configuration by domain
 * Note: This function checks the main database since we need to look up
 * which tenant/database to use based on domain
 */
export async function getTenantByDomain(domain: string): Promise<ITenant | null> {
  try {
    // First connect to main database to look up tenant mapping
    await dbConnect();
    
    // Normalize domain
    const normalizedDomain = domain.toLowerCase().replace(/^www\./, '');
    
    const tenant = await Tenant.findOne({
      $or: [
        { domain: normalizedDomain },
        { domain: `www.${normalizedDomain}` },
        { domains: normalizedDomain },
        { domains: `www.${normalizedDomain}` },
      ],
      isActive: true,
    })
      .populate('heroSettings')
      .lean() as ITenant | null;
    
    return tenant;
  } catch (error) {
    console.error(`Error fetching tenant by domain ${domain}:`, error);
    return null;
  }
}

/**
 * Get public tenant configuration (safe for client-side)
 * Excludes sensitive information
 */
export async function getTenantPublicConfig(tenantId: string): Promise<TenantPublicConfig | null> {
  try {
    const tenant = await getTenantConfigCached(tenantId);
    
    if (!tenant) {
      // Only warn for non-default tenants (default tenant is not used in this deployment)
      if (tenantId !== 'default') {
        console.warn(`[Tenant] No active tenant found for "${tenantId}" — DB record may be missing or isActive=false`);
      }
      return null;
    }

    const presentationSourceTenantId = getTenantPresentationSourceTenantId(tenant.tenantId);
    const sourceTenant =
      presentationSourceTenantId && presentationSourceTenantId !== tenant.tenantId
        ? await getTenantConfigCached(presentationSourceTenantId)
        : null;
    const { branding, theme } = resolveTenantPresentation(tenant, sourceTenant);

    const contact = publishedContact(tenant.contact);

    // Return only public/safe configuration (with fallbacks for missing nested objects)
    return {
      tenantId: tenant.tenantId,
      name: tenant.name,
      domain: tenant.domain,
      branding,
      theme,
      seo: {
        defaultTitle: tenant.seo?.defaultTitle ?? '',
        titleSuffix: tenant.seo?.titleSuffix ?? '',
        defaultDescription: tenant.seo?.defaultDescription ?? '',
        ogImage: tenant.seo?.ogImage ?? '',
        googleTagManagerId: tenant.seo?.googleTagManagerId ?? '',
      },
      contact: {
        email: contact.email,
        phone: contact.phone,
        whatsapp: contact.whatsapp,
      },
      socialLinks: tenant.socialLinks,
      features: tenant.features,
      localization: {
        defaultLanguage: tenant.localization?.defaultLanguage ?? 'en',
        supportedLanguages: tenant.localization?.supportedLanguages ?? ['en'],
      },
      payments: {
        currency: tenant.payments?.currency ?? 'USD',
        currencySymbol: tenant.payments?.currencySymbol ?? '$',
        supportedCurrencies: tenant.payments?.supportedCurrencies ?? ['USD'],
        supportedPaymentMethods: resolveExecutablePaymentMethods(
          tenant.payments?.supportedPaymentMethods ?? ['card'],
        ),
        paymentExperience: paymentExperienceOrDefault(tenant.payments?.paymentExperience),
      },
    };
  } catch (error) {
    console.error(`Error fetching public tenant config for ${tenantId}:`, error);
    return null;
  }
}

/**
 * Get default tenant configuration
 */
export async function getDefaultTenant(): Promise<ITenant | null> {
  try {
    await dbConnect();
    
    const tenant = await Tenant.findOne({ isDefault: true, isActive: true })
      .populate('heroSettings')
      .lean() as ITenant | null;
    
    if (!tenant) {
      // Try to get any active tenant as fallback
      return await Tenant.findOne({ isActive: true })
        .populate('heroSettings')
        .lean() as ITenant | null;
    }
    
    return tenant;
  } catch (error) {
    console.error('Error fetching default tenant:', error);
    return null;
  }
}

/**
 * Get all active tenants
 */
export async function getAllActiveTenants(): Promise<ITenant[]> {
  try {
    await dbConnect();
    
    const tenants = await Tenant.find({ isActive: true })
      .sort({ name: 1 })
      .lean<ITenant[]>();
    
    return tenants;
  } catch (error) {
    console.error('Error fetching all tenants:', error);
    return [];
  }
}

// ============================================
// TENANT-AWARE QUERY HELPERS
// ============================================

/**
 * Add tenant filter to a query object
 */
export function withTenantFilter<T extends Record<string, unknown>>(
  query: T,
  tenantId: string
): T & { tenantId: string } {
  return {
    ...query,
    tenantId,
  };
}

/**
 * Create a tenant-aware query builder
 * Usage: const tours = await withTenant(Tour.find({ isPublished: true }), tenantId);
 */
export function withTenant<T>(
  query: { where: (filter: { tenantId: string }) => T },
  tenantId: string
): T {
  return query.where({ tenantId });
}

/**
 * Build tenant-filtered query for Mongoose
 * Usage: const filter = buildTenantQuery({ isPublished: true }, tenantId);
 *
 * Matches documents where EITHER:
 *   - the primary `tenantId` equals the current tenant, OR
 *   - the `tenantIds` array (multi-brand assignment) contains the current
 *     tenant
 * This is what makes Issue #17 (one tour assignable to multiple brands) work:
 * as long as a tour's `tenantIds` list contains a brand, that brand's public
 * queries will surface the tour even if its primary `tenantId` is a different
 * brand.
 *
 * Options:
 * - includeDefault: If true, includes 'default' tenant content as fallback
 * - includeShared: If true, includes content marked as shared (tenantId: null or 'shared')
 */
export function buildTenantQuery(
  baseQuery: Record<string, unknown>,
  tenantId: string,
  options?: { includeDefault?: boolean; includeShared?: boolean }
): Record<string, unknown> {
  const { includeDefault = true, includeShared = false } = options || {};

  // Build tenant filter
  if (includeDefault || includeShared) {
    const candidateTenants: (string | null)[] = [tenantId];

    // Include default tenant content as fallback
    if (includeDefault && tenantId !== 'default') {
      candidateTenants.push('default');
    }

    // Include shared content (null or 'shared' tenantId)
    if (includeShared) {
      candidateTenants.push(null as any, 'shared');
    }

    return {
      ...baseQuery,
      $or: [
        { tenantId: { $in: candidateTenants } },
        { tenantIds: { $in: candidateTenants } },
        { tenantId: { $exists: false } }, // Legacy content without tenantId
      ],
    };
  }

  // Strict tenant filtering (no fallback to default) — still matches both
  // fields so multi-brand tours show up for the right tenants.
  return {
    ...baseQuery,
    $or: [
      { tenantId },
      { tenantIds: tenantId },
    ],
  };
}

/**
 * Build tenant-filtered query with STRICT tenant filtering (no fallback).
 * Use this when you only want content for the specific tenant and do NOT
 * want the 'default' fallback. Still honors multi-brand `tenantIds`.
 */
export function buildStrictTenantQuery(
  baseQuery: Record<string, unknown>,
  tenantId: string
): Record<string, unknown> {
  return {
    ...baseQuery,
    $or: [
      { tenantId },
      { tenantIds: tenantId },
    ],
  };
}

// ============================================
// TENANT VALIDATION
// ============================================

/**
 * Check if a tenant exists and is active
 * Uses tenant-specific database if configured
 */
export async function isTenantActive(tenantId: string): Promise<boolean> {
  try {
    // Connect to tenant-specific database if configured
    await dbConnect(tenantId);
    
    const tenant = await Tenant.findOne({ tenantId, isActive: true })
      .select('_id')
      .lean();
    
    return !!tenant;
  } catch (error) {
    console.error(`Error checking tenant status for ${tenantId}:`, error);
    return false;
  }
}

/**
 * Validate that the current user has access to a tenant
 * (For admin dashboard multi-tenant access control)
 */
export async function canAccessTenant(
  userId: string,
  tenantId: string,
  userRole: string
): Promise<boolean> {
  // Super admins can access all tenants
  if (userRole === 'super_admin') {
    return true;
  }
  
  try {
    await dbConnect();
    const User = (await import('@/lib/models/user')).default;
    const user = await User.findOne({
      _id: userId,
      isActive: true,
      role: { $ne: 'customer' },
      tenantIds: tenantId,
    }).select('_id').lean();
    return Boolean(user);
  } catch {
    return false;
  }
}

// ============================================
// CSS VARIABLE GENERATOR
// ============================================

/**
 * Generate CSS variables from tenant branding
 * For use in layout components
 */
export function generateCSSVariables(branding: TenantConfig['branding']): string {
  return `
    :root {
      --primary-color: ${branding.primaryColor};
      --secondary-color: ${branding.secondaryColor};
      --accent-color: ${branding.accentColor};
      --background-color: ${branding.backgroundColor || '#FFFFFF'};
      --text-color: ${branding.textColor || '#1F2937'};
      --font-family: ${branding.fontFamily}, system-ui, sans-serif;
      --font-family-heading: ${branding.fontFamilyHeading || branding.fontFamily}, system-ui, sans-serif;
      --border-radius: ${branding.borderRadius || '8px'};
    }
  `;
}

/**
 * Generate inline style object from tenant branding
 * For React components
 */
export function generateBrandingStyles(branding: TenantConfig['branding']): React.CSSProperties {
  return {
    '--primary-color': branding.primaryColor,
    '--secondary-color': branding.secondaryColor,
    '--accent-color': branding.accentColor,
    '--background-color': branding.backgroundColor || '#FFFFFF',
    '--text-color': branding.textColor || '#1F2937',
  } as React.CSSProperties;
}

// ============================================
// TENANT CACHE (For performance)
// ============================================

// Simple in-memory cache for tenant config
const tenantCache = new Map<string, { config: ITenant; timestamp: number }>();
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes
const tenantConfigInFlight = new Map<string, Promise<ITenant | null>>();

/**
 * Get tenant config with caching
 * Uses tenant-specific database if configured
 */
export async function getTenantConfigCached(tenantId: string): Promise<ITenant | null> {
  const cached = tenantCache.get(tenantId);
  
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    return cached.config;
  }

  // The layout, metadata and page of one render ask for the same tenant at
  // the same moment. Share the one lookup already on its way instead of
  // sending a query each (reported as an N+1 on Tenant.findOne).
  const pending = tenantConfigInFlight.get(tenantId);
  if (pending) return pending;

  // getTenantConfig already uses tenant-specific database
  const lookup = getTenantConfig(tenantId)
    .then((config) => {
      if (config && tenantConfigInFlight.get(tenantId) === lookup) {
        tenantCache.set(tenantId, { config, timestamp: Date.now() });
      }
      return config;
    })
    .finally(() => {
      if (tenantConfigInFlight.get(tenantId) === lookup) tenantConfigInFlight.delete(tenantId);
    });
  tenantConfigInFlight.set(tenantId, lookup);
  return lookup;
}

/**
 * Clear tenant cache (call after updating tenant config)
 */
export function clearTenantCache(tenantId?: string): void {
  // A lookup started before the change must not repopulate the cache.
  if (tenantId) {
    tenantCache.delete(tenantId);
    tenantConfigInFlight.delete(tenantId);
  } else {
    tenantCache.clear();
    tenantConfigInFlight.clear();
  }
}

// ============================================
// DEFAULT TENANT CONFIG (For new tenants)
// ============================================

export function getDefaultTenantConfig(tenantId: string, name: string): Partial<ITenant> {
  return {
    tenantId,
    name,
    slug: tenantId,
    domain: `${tenantId}tours.com`,
    domains: [`${tenantId}tours.com`, `www.${tenantId}tours.com`],
    branding: {
      logo: '/EEO-logo.png',
      logoAlt: `${name} Logo`,
      favicon: '/favicon.ico',
      primaryColor: '#E63946',
      secondaryColor: '#1D3557',
      accentColor: '#F4A261',
      backgroundColor: '#FFFFFF',
      textColor: '#1F2937',
      fontFamily: 'Inter',
      borderRadius: '8px',
    },
    seo: {
      defaultTitle: `${name} - Tours & Excursions`,
      titleSuffix: name,
      defaultDescription: `Discover amazing tours and experiences with ${name}. Book your adventure today!`,
      defaultKeywords: ['tours', 'excursions', 'travel', tenantId],
      ogImage: '/hero1.jpg',
    },
    contact: {
      email: `info@${tenantId}tours.com`,
      phone: '+20 000 000 0000',
    },
    socialLinks: {},
    features: {
      enableBlog: true,
      enableReviews: true,
      enableWishlist: true,
      enableAISearch: true,
      enableIntercom: false,
      enableMultiCurrency: true,
      enableMultiLanguage: true,
      enableLiveChat: false,
      enableNewsletter: true,
      enablePromoBar: false,
      enableHotelPickup: true,
      enableGiftCards: false,
    },
    payments: {
      currency: 'USD',
      currencySymbol: '$',
      supportedCurrencies: ['USD', 'EUR', 'GBP', 'EGP'],
      supportedPaymentMethods: ['card'],
    },
    email: {
      fromName: name,
      fromEmail: `noreply@${tenantId}tours.com`,
    },
    localization: {
      defaultLanguage: 'en',
      supportedLanguages: ['en', 'ar'],
      defaultTimezone: 'Africa/Cairo',
      dateFormat: 'DD/MM/YYYY',
      timeFormat: 'HH:mm',
    },
    homepage: {
      heroType: 'slider',
      showDestinations: true,
      showCategories: true,
      showFeaturedTours: true,
      showPopularInterests: true,
      showDayTrips: true,
      showReviews: true,
      showFAQ: true,
      showAboutUs: true,
      showPromoSection: false,
    },
    isActive: true,
    isDefault: false,
  };
}

// ============================================
// EMAIL BRANDING HELPER
// ============================================

/**
 * Convert tenant config to email branding object.
 * Shared utility used by checkout, admin, cron jobs, etc.
 */
export function getTenantEmailBranding(tenantConfig: ITenant | null, baseUrl?: string): import('@/lib/email/type').TenantEmailBranding | undefined {
  if (!tenantConfig) return undefined;

  const branding = resolveTenantBranding(tenantConfig);
  const website = resolveTenantEmailWebsite(tenantConfig.domain, baseUrl);

  const contact = publishedContact(tenantConfig.contact);
  return {
    tenantId: tenantConfig.tenantId,
    companyName: tenantConfig.name,
    logo: branding.logo,
    primaryColor: branding.primaryColor,
    secondaryColor: branding.secondaryColor,
    accentColor: branding.accentColor,
    contactEmail: contact.email,
    contactFormUrl: contactFormUrl(tenantConfig.domain),
    contactPhone: contact.phone,
    website,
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
