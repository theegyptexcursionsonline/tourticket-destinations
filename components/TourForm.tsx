'use client';

import { normalizeTourDifficulty, TOUR_DIFFICULTIES } from '@/lib/admin/tourDifficulty';
import { isMissingMainImage, MAIN_IMAGE_REQUIRED_MESSAGE } from '@/lib/admin/tourMainImage';
import { cutoffAwareTourPayload, isValidBookingCutoff } from '@/lib/bookings/bookingCutoff';
import BookingCutoffFields from '@/components/admin/BookingCutoffFields';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import CouldNotLoad from '@/components/admin/CouldNotLoad';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import UnpricedOptionsWarning from '@/components/admin/UnpricedOptionsWarning';
import { unpricedOptionsMessage } from '@/lib/admin/unpricedBookingOptions';
import { useSettings } from '@/hooks/useSettings';
import { useAdminTenant } from '@/contexts/AdminTenantContext';
import TranslationEditor from '@/components/admin/TranslationEditor';
import TourStructuredTranslationEditor from '@/components/admin/TourStructuredTranslationEditor';
import { tourTranslationFields, normalizeTranslations } from '@/lib/i18n/translationFields';
import {
    Loader2,
    XCircle,
    ChevronDown,
    X,
    Plus,
    Image as ImageIcon,
    Check,
    Copy,
    Calendar,
    Clock,
    HelpCircle,
    Settings,
    MapPin,
    Tag,
    Star,
    Euro,
    DollarSign,
    Users,
    Timer,
    Mountain,
    Eye,
    FileText,
    Sparkles,
    Camera,
    Grid3x3,
    Info,
    Globe,
    UploadCloud,
    Trash2,
    CreditCard,
    Zap,
    Map,
    Edit,
    PlusCircle,
    Minus,
    Building2,
    Percent,
} from 'lucide-react';
import SearchableCheckboxList from '@/components/admin/SearchableCheckboxList';
import ImageSeoFields from '@/components/admin/ImageSeoFields';
import { uploadImageFiles } from '@/lib/admin/uploadImages';
import { ensureImageMetadata, type ImageMetadata } from '@/lib/content/imageMetadata';
import { applyDiscountPercent } from '@/lib/pricing/effectivePrice';
import ContentNavigationFields from '@/components/admin/ContentNavigationFields';
import type { ParentPageValue } from '@/lib/content/contentNavigation';
import { bookingOptionUnitLabel } from '@/lib/bookings/bookingOptionLabels';
import { practicalDefaultText, type PracticalDefaultKey } from '@/lib/tours/practicalDefaults';
import { defaultMinCapacity, isUnitPricedType, minCapacityRequired } from '@/lib/bookings/unitPricing';
import { hasPartialGuestPrices, normalizeGuestPriceSet, pruneBookingOptionTimeSlots } from '@/lib/revenue/guestPrices';

// --- Interface Definitions ---
interface Category {
    _id: string;
    name: string;
}

interface Destination {
    _id: string;
    name: string;
}

interface AttractionInterest {
    _id: string;
    title: string;
    slug: string;
    pageType: 'attraction' | 'category';
}

interface SlotGuestPrices {
    child?: number;
    infant?: number;
}

interface TimeSlot {
    time: string;
    capacity: number;
    price?: number;
    guestPrices?: SlotGuestPrices;
}

interface Availability {
    type: string;
    slots?: TimeSlot[];
    availableDays?: number[];
}

/** Editor-side guest prices: blank strings until the admin fills both. */
interface GuestPriceInput {
    adult?: number | string;
    child: number | string;
    infant: number | string;
}

interface BookingOption {
    id?: string; // Stable id used for option-level stop-sale
    pricingKey?: string; // Immutable RevenuePilot identifier
    type: string;
    label: string;
    price: number;
    /** Child/infant for this option; adult mirrors `price`. */
    guestPrices?: GuestPriceInput;
    originalPrice?: number;
    /** Participants one priced unit covers (Per Couple/Family/Group) and the booking minimum. */
    minCapacity?: number | string;
    /** Optional per-booking participant cap for this option. */
    maxCapacity?: number | string;
    description?: string;
    duration?: string;
    languages?: string[];
    highlights?: string[];
    groupSize?: string;
    difficulty?: string;
    badge?: string;
    discount?: number;
    isRecommended?: boolean;
    applyTourDiscount?: boolean;
    timeSlots?: Array<{ time: string; capacity?: number; price?: number; guestPrices?: SlotGuestPrices }>;
}

interface ItineraryItem {
    day: number;
    title: string;
    description: string;
    icon?: string;
    // Stored by the model and rendered on the live page; the editor simply
    // never exposed them.
    time?: string;
    duration?: string;
    location?: string;
    coordinates?: { lat?: number | string; lng?: number | string };
    includes?: string[];
}

interface FAQ {
    question: string;
    answer: string;
}

interface AddOn {
    _id?: string;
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

interface TourFormData {
    tenantId: string;
    tenantIds: string[];
    translations: Record<string, Record<string, unknown>>;
    title: string;
    slug: string;
    breadcrumbLabel: string;
    parentPage: ParentPageValue | null;
    description: string;
    longDescription: string;
    duration: string;
    discountPrice: string | number;
    discountPercent: string | number;
    /** "Guest prices for RevenuePilot" — adult mirrors discountPrice. */
    revenueGuestPrices?: GuestPriceInput;
    destination: string;
    category: string[];
    image: string;
    images: string[];
    imageMetadata: ImageMetadata[];
    highlights: string[];
    includes: string[];
    tags: string;
    isFeatured: boolean;
    whatsIncluded: string[];
    whatsNotIncluded: string[];
    whatToBring: string[];
    whatToWear: string[];
    physicalRequirements: string;
    accessibilityInfo: string[];
    meetingPoint: string;
    transportationDetails: string;
    mealInfo: string;
    weatherPolicy: string;
    photoPolicy: string;
    tipPolicy: string;
    healthSafety: string[];
    culturalInfo: string[];
    seasonalVariations: string;
    localCustoms: string[];
    notSuitableFor: string[];
    needToKnow: string[];
    itinerary: ItineraryItem[];
    faqs: FAQ[];
    bookingOptions: BookingOption[];
    bookingCutoffMinutes: number;
    availability: Availability;
    addOns: AddOn[];
    attractions?: string[];
    interests?: string[];
    isPublished?: boolean;
    difficulty?: string;
    maxGroupSize?: number | string;
    metaTitle?: string;
    metaDescription?: string;
    keywords?: string;
}

interface Tour extends Partial<TourFormData> {
    _id?: string;
    tenantId?: string;
    tenantIds?: string[];
    faq?: FAQ[];
    price?: number | string;
}

/** Restore a stored guest-price set into editor inputs (blank when unset). */
const guestPriceInputs = (adult: number | string, stored?: { child?: number; infant?: number } | null): GuestPriceInput => (
    stored && stored.child !== undefined && stored.infant !== undefined
        ? { adult, child: stored.child, infant: stored.infant }
        : { child: '', infant: '' }
);

/** Payload form: a complete set, or null so a cleared pair is unset on save. */
const normalizeGuestPrices = (adult: number | string, prices?: GuestPriceInput) => normalizeGuestPriceSet(adult, prices);

/** Legacy add-ons saved before grouping existed collect under one group. */
const LEGACY_ADD_ON_GROUP = 'legacy-add-ons';

// --- Helper Components ---
const FormLabel = ({ children, icon: Icon, required = false }: {
    children: React.ReactNode;
    icon?: React.ComponentType<{ className?: string }>;
    required?: boolean;
}) => (
    <div className="flex items-center gap-2 mb-3">
        {Icon && <Icon className="h-4 w-4 text-indigo-500" />}
        <label className="text-sm font-semibold text-slate-700">
            {children}
            {required && <span className="text-red-500 text-xs ms-1">*</span>}
        </label>
    </div>
);

const SmallHint = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
    <p className={`mt-2 text-xs text-slate-500 ${className}`}>{children}</p>
);

const ContentTextarea = ({
    label,
    value,
    onChange,
    placeholder,
    list = false,
    defaultKey,
}: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    placeholder: string;
    list?: boolean;
    defaultKey?: PracticalDefaultKey;
}) => (
    <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
            <label className="text-sm font-semibold text-slate-700">{label}</label>
            {defaultKey ? (
                <button
                    type="button"
                    onClick={() => onChange(practicalDefaultText(defaultKey))}
                    aria-pressed={value.trim() === practicalDefaultText(defaultKey).trim()}
                    className="rounded-full border border-indigo-200 bg-white px-3 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                >
                    Use recommended default
                </button>
            ) : null}
        </div>
        <textarea
            value={value}
            onChange={(event) => onChange(event.target.value)}
            rows={list ? 4 : 3}
            className={textareaBase}
            placeholder={placeholder}
        />
        {list && <SmallHint>Enter one item per line.</SmallHint>}
    </div>
);

const inputBase = "block w-full px-4 py-3 border border-slate-300 rounded-xl shadow-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent sm:text-sm disabled:bg-slate-50 disabled:cursor-not-allowed transition-all duration-200 font-medium text-slate-700";
const textareaBase = "block w-full px-4 py-3 border border-slate-300 rounded-xl shadow-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent sm:text-sm disabled:bg-slate-50 disabled:cursor-not-allowed transition-all duration-200 font-medium text-slate-700 resize-vertical min-h-[100px]";

const generateBookingOptionId = () =>
    (globalThis.crypto as any)?.randomUUID?.() || `opt-${Date.now()}-${Math.random().toString(16).slice(2)}`;

const TourTranslationHelp = ({ isDraft }: { isDraft: boolean }) => (
    <div className="rounded-2xl border border-indigo-100 bg-indigo-50/70 p-4 space-y-2">
        <p className="text-sm font-semibold text-slate-800">Translation scope</p>
        <p className="text-sm text-slate-700">
            This tab localizes the core tour copy used across listings and detail pages:
            title, descriptions, duration, highlights, includes, tags, SEO meta fields,
            plus structured itinerary, FAQ, booking option, and add-on content below.
        </p>
        {isDraft && (
            <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                You can draft manual translations now. Auto-translate becomes available after the tour is saved the first time.
            </p>
        )}
    </div>
);

// --- Availability Manager Sub-Component ---
const AvailabilityManager = ({ availability, setAvailability, CurrencyIcon }: { availability: Availability, setAvailability: (data: Availability) => void, CurrencyIcon: React.ComponentType<{ className?: string }> }) => {
    
    const handleTypeChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        setAvailability({ ...availability, type: e.target.value });
    };

    const handleSlotChange = (index: number, field: string, value: string | number | undefined) => {
        const newSlots = [...(availability.slots || [])];
        newSlots[index] = { ...newSlots[index], [field]: value };
        setAvailability({ ...availability, slots: newSlots });
    };

    // Child/infant are independent per-slot overrides: blank inherits the
    // tour's guest price, so an empty pair stores nothing at all.
    const handleSlotGuestPriceChange = (index: number, guest: 'child' | 'infant', value: string) => {
        const newSlots = [...(availability.slots || [])];
        const slot = newSlots[index];
        const guestPrices = { ...slot.guestPrices };
        if (value === '') delete guestPrices[guest];
        else guestPrices[guest] = Number(value);
        newSlots[index] = {
            ...slot,
            guestPrices: Object.keys(guestPrices).length > 0 ? guestPrices : undefined,
        };
        setAvailability({ ...availability, slots: newSlots });
    };

    const addSlot = () => {
        const newSlots = [...(availability.slots || []), { time: '12:00', capacity: 10 }];
        setAvailability({ ...availability, slots: newSlots });
    };

    const removeSlot = (index: number) => {
        const newSlots = availability.slots?.filter((_, i: number) => i !== index) || [];
        setAvailability({ ...availability, slots: newSlots });
    };

    const handleDayToggle = (dayIndex: number) => {
        const currentDays = availability.availableDays || [];
        const newAvailableDays = [...currentDays];
        if (newAvailableDays.includes(dayIndex)) {
            setAvailability({ ...availability, availableDays: newAvailableDays.filter(d => d !== dayIndex) });
        } else {
            setAvailability({ ...availability, availableDays: [...newAvailableDays, dayIndex] });
        }
    };

    return (
        <div className="space-y-6">
            {/* Availability Type Selection */}
            <div className="space-y-3">
                <FormLabel icon={Clock}>Availability Type</FormLabel>
                <div className="relative">
                    <select 
                        value={availability?.type || 'daily'} 
                        onChange={handleTypeChange} 
                        className={`${inputBase} appearance-none cursor-pointer`}
                    >
                        <option value="daily">🔄 Daily (Repeats Weekly)</option>
                    </select>
                    <div className="absolute inset-y-0 end-0 flex items-center px-3 pointer-events-none">
                        <ChevronDown className="h-5 w-5 text-slate-400" />
                    </div>
                </div>
            </div>

            {/* Available Days Selection */}
            {availability?.type === 'daily' && (
                <div>
                    <FormLabel icon={Calendar}>Available Days</FormLabel>
                    <div className="flex flex-wrap gap-3">
                        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day, index) => (
                            <button 
                                key={day} 
                                type="button" 
                                onClick={() => handleDayToggle(index)} 
                                className={`px-6 py-3 text-sm font-semibold rounded-xl transition-all duration-200 transform hover:scale-105 active:scale-95 ${
                                    availability?.availableDays?.includes(index) 
                                        ? 'bg-gradient-to-r from-indigo-500 to-purple-600 text-white shadow-lg shadow-indigo-200' 
                                        : 'bg-white text-slate-600 border border-slate-200 hover:border-indigo-300 hover:text-indigo-600 shadow-sm'
                                }`}
                            >
                                {day}
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {/* Time Slots Section */}
            <div className="space-y-6">
                <FormLabel icon={Users}>Time Slots & Capacity</FormLabel>
                
                <div className="space-y-4">
                    {(availability?.slots || []).map((slot: TimeSlot, index: number) => (
                        <div 
                            key={index} 
                            className="group grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-white p-4 transition-all duration-200 hover:border-indigo-300 hover:shadow-md sm:grid-cols-2 xl:grid-cols-[repeat(5,minmax(0,1fr))_auto]"
                        >
                            {/* Time Input */}
                            <div className="flex-1">
                                <label className="block text-xs font-medium text-slate-500 mb-1">Time</label>
                                <div className="relative">
                                    <Clock className="absolute start-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-slate-400" />
                                    <input 
                                        type="time" 
                                        value={slot.time || ''} 
                                        onChange={(e) => handleSlotChange(index, 'time', e.target.value)} 
                                        className={`${inputBase} ps-10`}
                                    />
                                </div>
                            </div>

                            {/* Capacity Input */}
                            <div className="flex-1">
                                <label className="block text-xs font-medium text-slate-500 mb-1">Capacity</label>
                                <div className="relative">
                                    <Users className="absolute start-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-slate-400" />
                                    <input 
                                        type="number" 
                                        value={slot.capacity || 0} 
                                        onChange={(e) => handleSlotChange(index, 'capacity', Number(e.target.value))} 
                                        className={`${inputBase} ps-10`}
                                        placeholder="Max guests"
                                        min="1"
                                    />
                                </div>
                            </div>

                            <div className="flex-1">
                                <label className="block text-xs font-medium text-slate-500 mb-1">Base slot price (optional)</label>
                                <div className="relative">
                                    <CurrencyIcon className="absolute start-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-slate-400" />
                                    <input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        value={slot.price ?? ''}
                                        onChange={(e) => handleSlotChange(
                                            index,
                                            'price',
                                            e.target.value === '' ? undefined : Number(e.target.value),
                                        )}
                                        className={`${inputBase} ps-10`}
                                        placeholder="Use tour price"
                                    />
                                </div>
                            </div>

                            {(['child', 'infant'] as const).map((guest) => (
                                <div key={guest} className="flex-1">
                                    <label className="mb-1 block text-xs font-medium capitalize text-slate-500" htmlFor={`availability-slot-${index}-${guest}`}>{guest} price (optional)</label>
                                    <input
                                        id={`availability-slot-${index}-${guest}`}
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        value={slot.guestPrices?.[guest] ?? ''}
                                        onChange={(event) => handleSlotGuestPriceChange(index, guest, event.target.value)}
                                        className={inputBase}
                                        placeholder={`Use ${guest} base`}
                                    />
                                </div>
                            ))}

                            {/* Remove Button */}
                            <button 
                                type="button" 
                                onClick={() => removeSlot(index)} 
                                className="flex items-center justify-center w-10 h-10 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all duration-200 group-hover:opacity-100 opacity-70 self-end"
                            >
                                <XCircle className="h-4 w-4"/>
                            </button>
                        </div>
                    ))}
                </div>

                {/* Add Time Slot Button */}
                <button 
                    type="button" 
                    onClick={addSlot} 
                    className="w-full flex items-center justify-center gap-3 px-6 py-4 text-sm font-semibold text-indigo-600 bg-gradient-to-r from-indigo-50 to-purple-50 border-2 border-dashed border-indigo-300 rounded-xl hover:from-indigo-100 hover:to-purple-100 hover:border-indigo-400 transition-all duration-200 group"
                >
                    <Plus className="h-5 w-5 group-hover:scale-110 transition-transform duration-200"/> 
                    Add Time Slot
                </button>
            </div>
        </div>
    );
};

// --- Main Tour Form Component ---
/** The list as it was when this trip was opened. Any other address is ignored. */
function toursListAddress(): string {
  const wanted = new URLSearchParams(window.location.search).get('returnTo') || '';
  return wanted.startsWith('/admin/tours?') ? wanted : '/admin/tours';
}

export default function TourForm({ tourToEdit, onSave, fullPage = false }: { tourToEdit?: Tour, onSave?: () => void, fullPage?: boolean }) {
    const router = useRouter();
    const { selectedCurrency } = useSettings();
    const { tenants, selectedTenantId, isAllTenantsSelected } = useAdminTenant();
    const CurrencyIcon = selectedCurrency.code === 'USD' ? DollarSign : Euro;
    
    const [isPanelOpen, setIsPanelOpen] = useState(fullPage);
    const [isSlugManuallyEdited, setIsSlugManuallyEdited] = useState(false);
    const [activeTab, setActiveTab] = useState('basic');

    // Add state for managing collapsible items
    const [expandedOptionIndex, setExpandedOptionIndex] = useState<number | null>(0);
    const [expandedItineraryIndex, setExpandedItineraryIndex] = useState<number | null>(0);
    const [expandedFaqIndex, setExpandedFaqIndex] = useState<number | null>(0);
    const [expandedAddOnGroupKey, setExpandedAddOnGroupKey] = useState<string | null>(null);

    // Determine the default tenantId for a new tour (Issue #15).
    //
    // Old behavior: if the admin was viewing "All Brands", this would silently
    // fall back to `tenants.find(t => t.isDefault)` or the first tenant — so
    // a tour created from "All Brands" scope was secretly attributed to the
    // default brand without any indication. Multi-brand tours don't fix that
    // on their own because the form still needs a starting value.
    //
    // New behavior:
    //   - If a specific brand is selected in the admin header, use it.
    //   - Otherwise return an empty string. The multi-brand checkbox UI
    //     requires the admin to TICK at least one brand before the submit
    //     handler accepts the form (see `handleSubmit`), so an empty default
    //     forces a conscious choice in "All Brands" mode instead of a silent
    //     assignment.
    const getDefaultTenantId = useCallback(() => {
        if (!isAllTenantsSelected() && selectedTenantId) {
            return selectedTenantId;
        }
        return '';
    }, [isAllTenantsSelected, selectedTenantId]);

    const loadedForm = useRef<TourFormData | null>(null);
    // Asks for the lists again without touching what has been typed.
    const loadLists = useRef<() => void>(() => {});
    const [listsFailed, setListsFailed] = useState(false);
    const [formData, setFormData] = useState<TourFormData>(() => {
        const initial = getDefaultTenantId();
        return {
            tenantId: initial,
            // Empty array in All-Brands mode — admin has to tick explicitly.
            tenantIds: initial ? [initial] : [],
            translations: {},
            title: '',
        slug: '',
        breadcrumbLabel: '',
        parentPage: null,
        description: '',
        longDescription: '',
        duration: '',
        discountPrice: '',
        discountPercent: '',
        revenueGuestPrices: { child: '', infant: '' },
        destination: '',
        category: [],
        image: '',
        images: [],
        imageMetadata: [],
        highlights: [''],
        includes: [''],
        tags: '',
        isFeatured: false,
        whatsIncluded: [''],
        whatsNotIncluded: [''],
        whatToBring: [''],
        whatToWear: [''],
        physicalRequirements: '',
        accessibilityInfo: [''],
        meetingPoint: '',
        transportationDetails: '',
        mealInfo: '',
        weatherPolicy: '',
        photoPolicy: '',
        tipPolicy: '',
        healthSafety: [''],
        culturalInfo: [''],
        seasonalVariations: '',
        localCustoms: [''],
        notSuitableFor: [''],
        needToKnow: [''],
        itinerary: [],
        faqs: [],
        bookingOptions: [],
        addOns: [],
        isPublished: false,
        difficulty: '',
        maxGroupSize: 10,
        bookingCutoffMinutes: 0,
        availability: {
            type: 'daily',
            availableDays: [0, 1, 2, 3, 4, 5, 6],
            slots: [{ time: '10:00', capacity: 10 }]
        },
        attractions: [],
        interests: [],
        };
    });

    // Update default tenantId when tenants are loaded and formData is empty
    useEffect(() => {
        if (!tourToEdit && tenants.length > 0 && !formData.tenantId) {
            const next = getDefaultTenantId();
            setFormData(prev => ({ ...prev, tenantId: next, tenantIds: next ? [next] : [] }));
        }
    }, [formData.tenantId, getDefaultTenantId, tenants, tourToEdit]);

    const [destinations, setDestinations] = useState<Destination[]>([]);
    const [categories, setCategories] = useState<Category[]>([]);
    const [attractions, setAttractions] = useState<AttractionInterest[]>([]);
    const [interests, setInterests] = useState<AttractionInterest[]>([]);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isUploading, setIsUploading] = useState(false);

    useEffect(() => {
        if (tourToEdit) {
            setIsSlugManuallyEdited(Boolean(tourToEdit.slug));

            const primaryTenant = tourToEdit.tenantId || getDefaultTenantId();
            const extraTenants = Array.isArray(tourToEdit.tenantIds) ? tourToEdit.tenantIds : [];
            const mergedTenantIds = Array.from(new Set([primaryTenant, ...extraTenants])).filter(Boolean);
            const initialData: Partial<TourFormData> = {
                tenantId: primaryTenant,
                tenantIds: mergedTenantIds.length > 0 ? mergedTenantIds : [primaryTenant],
                // Load existing translations so the admin can edit them per
                // locale in the Translations tab (Issue #16).
                translations: normalizeTranslations((tourToEdit as any).translations),
                title: tourToEdit.title || '',
                slug: tourToEdit.slug || '',
                breadcrumbLabel: tourToEdit.breadcrumbLabel || '',
                parentPage: tourToEdit.parentPage || null,
                description: tourToEdit.description || '',
                longDescription: tourToEdit.longDescription || '',
                bookingCutoffMinutes: tourToEdit.bookingCutoffMinutes ?? 0,
                duration: tourToEdit.duration || '',
                discountPrice: tourToEdit.discountPrice || tourToEdit.price || '',
                discountPercent: tourToEdit.discountPercent ?? '',
                revenueGuestPrices: guestPriceInputs(
                    tourToEdit.discountPrice || tourToEdit.price || '',
                    tourToEdit.revenueGuestPrices as { child?: number; infant?: number } | undefined,
                ),
                destination: (tourToEdit.destination as any)?._id?.toString() || tourToEdit.destination || '',
                category: Array.isArray(tourToEdit.category)
                    ? tourToEdit.category.map((cat: any) => cat?._id?.toString() || cat?.toString() || cat)
                    : ((tourToEdit.category as any)?._id?.toString() || tourToEdit.category ? [(tourToEdit.category as any)?._id?.toString() || tourToEdit.category] : []),
                image: tourToEdit.image || '', 
                images: tourToEdit.images || [],
                imageMetadata: ensureImageMetadata(tourToEdit.imageMetadata, [tourToEdit.image || '', ...(tourToEdit.images || [])]),
                highlights: (tourToEdit.highlights?.length ?? 0) > 0 ? tourToEdit.highlights : [''],
                includes: (tourToEdit.includes?.length ?? 0) > 0 ? tourToEdit.includes : [''],
                tags: Array.isArray(tourToEdit.tags) ? tourToEdit.tags.join(', ') : (tourToEdit.tags || ''),
                isFeatured: tourToEdit.isFeatured || false,
                whatsIncluded: (tourToEdit.whatsIncluded?.length ?? 0) > 0 ? tourToEdit.whatsIncluded : [''],
                whatsNotIncluded: (tourToEdit.whatsNotIncluded?.length ?? 0) > 0 ? tourToEdit.whatsNotIncluded : [''],
                whatToBring: (tourToEdit.whatToBring?.length ?? 0) > 0 ? tourToEdit.whatToBring! : [''],
                whatToWear: (tourToEdit.whatToWear?.length ?? 0) > 0 ? tourToEdit.whatToWear! : [''],
                physicalRequirements: tourToEdit.physicalRequirements || '',
                accessibilityInfo: (tourToEdit.accessibilityInfo?.length ?? 0) > 0 ? tourToEdit.accessibilityInfo! : [''],
                meetingPoint: tourToEdit.meetingPoint || '',
                transportationDetails: tourToEdit.transportationDetails || '',
                mealInfo: tourToEdit.mealInfo || '',
                weatherPolicy: tourToEdit.weatherPolicy || '',
                photoPolicy: tourToEdit.photoPolicy || '',
                tipPolicy: tourToEdit.tipPolicy || '',
                healthSafety: (tourToEdit.healthSafety?.length ?? 0) > 0 ? tourToEdit.healthSafety! : [''],
                culturalInfo: (tourToEdit.culturalInfo?.length ?? 0) > 0 ? tourToEdit.culturalInfo! : [''],
                seasonalVariations: tourToEdit.seasonalVariations || '',
                localCustoms: (tourToEdit.localCustoms?.length ?? 0) > 0 ? tourToEdit.localCustoms! : [''],
                notSuitableFor: (tourToEdit.notSuitableFor?.length ?? 0) > 0 ? tourToEdit.notSuitableFor! : [''],
                needToKnow: (tourToEdit.needToKnow?.length ?? 0) > 0 ? tourToEdit.needToKnow! : [''],
                itinerary: (tourToEdit.itinerary?.length ?? 0) > 0 ? tourToEdit.itinerary : [{ day: 1, title: '', description: '' }],
                faqs: ((tourToEdit.faq || tourToEdit.faqs)?.length ?? 0) > 0 ? (tourToEdit.faq || tourToEdit.faqs) : [{ question: '', answer: '' }],
                bookingOptions: (tourToEdit.bookingOptions?.length ?? 0) > 0
                    ? tourToEdit.bookingOptions!.map((option: BookingOption) => ({
                        id: (option as any).id || generateBookingOptionId(),
                        pricingKey: (option as any).pricingKey,
                        type: option.type || 'Per Person',
                        label: option.label || '',
                        price: option.price || 0,
                        // This mapping is a whitelist: any editable option field
                        // missing here is blanked on open and erased on save.
                        guestPrices: guestPriceInputs(option.price || 0, option.guestPrices as { child?: number; infant?: number } | undefined),
                        description: option.description || '',
                        originalPrice: option.originalPrice || undefined,
                        minCapacity: option.minCapacity ?? '',
                        maxCapacity: option.maxCapacity ?? '',
                        duration: option.duration || '',
                        languages: option.languages || [],
                        highlights: option.highlights || [],
                        groupSize: option.groupSize || '',
                        difficulty: option.difficulty || '',
                        badge: option.badge || '',
                        discount: option.discount || 0,
                        applyTourDiscount: (option as any).applyTourDiscount || false,
                        timeSlots: Array.isArray((option as any).timeSlots) && (option as any).timeSlots.length > 0
                            ? (option as any).timeSlots
                            : (tourToEdit.availability?.slots || [{ time: '10:00', capacity: 10 }]).map((slot) => ({
                                time: slot.time,
                                capacity: slot.capacity,
                                price: slot.price,
                                guestPrices: slot.guestPrices,
                            })),
                        isRecommended: option.isRecommended || false
                    }))
                    : [{ 
                        id: generateBookingOptionId(),
                        type: 'Per Person', 
                        label: '', 
                        price: 0, 
                        guestPrices: { child: '', infant: '' },
                        description: '',
                        originalPrice: undefined,
                        minCapacity: '',
                        maxCapacity: '',
                        duration: '',
                        languages: [],
                        highlights: [],
                        groupSize: '',
                        difficulty: '',
                        badge: '',
                        discount: 0,
                        applyTourDiscount: false,
                        timeSlots: (tourToEdit.availability?.slots || [{ time: '10:00', capacity: 10 }]).map((slot) => ({
                            time: slot.time,
                            capacity: slot.capacity,
                            price: slot.price,
                            guestPrices: slot.guestPrices,
                        })),
                        isRecommended: false
                    }],
                addOns: (tourToEdit.addOns?.length ?? 0) > 0
                    ? tourToEdit.addOns!.map((addon) => ({
                        ...addon,
                        groupKey: addon.groupKey || LEGACY_ADD_ON_GROUP,
                        groupTitle: addon.groupTitle || '',
                        bookingOptionKeys: Array.isArray(addon.bookingOptionKeys) ? addon.bookingOptionKeys : [],
                        pricingMethod: addon.pricingMethod || (addon.category === 'Food' ? 'per_person' : 'per_unit'),
                        maxQuantity: addon.maxQuantity,
                    }))
                    : [],
             isPublished: tourToEdit.isPublished || false,
                difficulty: normalizeTourDifficulty(tourToEdit.difficulty),
                maxGroupSize: tourToEdit.maxGroupSize || 10,
                metaTitle: tourToEdit.metaTitle || '',
                metaDescription: tourToEdit.metaDescription || '',
                keywords: Array.isArray(tourToEdit.keywords) ? tourToEdit.keywords.join(', ') : (tourToEdit.keywords || ''),
            };
            
            if (tourToEdit.availability && tourToEdit.availability.slots) {
                initialData.availability = {
                    type: tourToEdit.availability.type || 'daily',
                    availableDays: tourToEdit.availability.availableDays || [0, 1, 2, 3, 4, 5, 6],
                    slots: tourToEdit.availability.slots?.length > 0 ? tourToEdit.availability.slots : [{ time: '10:00', capacity: 10 }]
                };
            } else {
                initialData.availability = {
                    type: 'daily',
                    availableDays: [0, 1, 2, 3, 4, 5, 6],
                    slots: [{ time: '10:00', capacity: 10 }]
                };
            }

            // Handle attractions and interests - extract IDs if they're populated objects
            const attractionIds = Array.isArray(tourToEdit.attractions)
                ? tourToEdit.attractions.map((a: any) => {
                    const id = typeof a === 'string' ? a : (a._id || a);
                    return typeof id === 'string' ? id : String(id);
                  })
                : [];
            const interestIds = Array.isArray(tourToEdit.interests)
                ? tourToEdit.interests.map((i: any) => {
                    const id = typeof i === 'string' ? i : (i._id || i);
                    return typeof id === 'string' ? id : String(id);
                  })
                : [];

            initialData.attractions = attractionIds;
            initialData.interests = interestIds;

            console.log('Loading tour with attractions:', attractionIds);
            console.log('Loading tour with interests:', interestIds);
            console.log('Attraction IDs types:', attractionIds.map(id => typeof id));

            loadedForm.current = initialData as TourFormData;
            setFormData(initialData as TourFormData);
            
            // On edit, expand the first item in each collapsible section if they exist
            if (initialData.bookingOptions?.length && initialData.bookingOptions.length > 0) setExpandedOptionIndex(0);
            if (initialData.itinerary?.length && initialData.itinerary.length > 0) setExpandedItineraryIndex(0);
            if (initialData.faqs?.length && initialData.faqs.length > 0) setExpandedFaqIndex(0);
        }

        const fetchData = async () => {
            try {
                const lookupTenantId = tourToEdit?.tenantId || formData.tenantId || getDefaultTenantId();
                if (!lookupTenantId) {
                    setDestinations([]);
                    setCategories([]);
                    setAttractions([]);
                    setInterests([]);
                    return;
                }
                const tenantQuery = `tenantId=${encodeURIComponent(lookupTenantId)}`;
                const [destRes, catRes, attractionsRes] = await Promise.all([
                    fetch(`/api/admin/tours/destinations?${tenantQuery}`),
                    fetch(`/api/categories?${tenantQuery}&includeEmpty=true`),
                    fetch(`/api/attractions-interests?${tenantQuery}`)
                ]);

                if (!destRes.ok) throw new Error(`Failed to fetch destinations: ${destRes.statusText}`);
                if (!catRes.ok) throw new Error(`Failed to fetch categories: ${catRes.statusText}`);

                const destData = await destRes.json();
                const catData = await catRes.json();
                if (!attractionsRes.ok) throw new Error(`Failed to fetch attractions: ${attractionsRes.statusText}`);

                const attractionsData = await attractionsRes.json();

                if (destData?.success) setDestinations(destData.data);
                if (catData?.success) setCategories(catData.data);
                if (attractionsData?.success) {
                    setAttractions(attractionsData.data.attractions || []);
                    setInterests(attractionsData.data.interests || []);
                }
            } catch (err) {
                console.error('Error fetching data:', err);
                setListsFailed(true);
            }
        };
        loadLists.current = () => { setListsFailed(false); void fetchData(); };
        fetchData();
    }, [formData.tenantId, getDefaultTenantId, tourToEdit]);

    // Debug logging for attractions/interests
    useEffect(() => {
        console.log('FormData changed - Attractions:', formData.attractions);
        console.log('FormData changed - Interests:', formData.interests);
        console.log('Available attractions:', attractions.map(a => ({ id: a._id, title: a.title })));
        console.log('Available interests:', interests.map(i => ({ id: i._id, title: i.title })));
    }, [formData.attractions, formData.interests, attractions, interests]);

    const resetForm = () => {
        setFormData({
            tenantId: formData.tenantId || '',
            tenantIds: formData.tenantIds && formData.tenantIds.length > 0 ? formData.tenantIds : (formData.tenantId ? [formData.tenantId] : []),
            translations: {},
            title: '',
            slug: '',
            breadcrumbLabel: '',
            parentPage: null,
            description: '',
            longDescription: '',
            duration: '',
            discountPrice: '',
            discountPercent: '',
            revenueGuestPrices: { child: '', infant: '' },
            destination: '',
            category: [],
            image: '',
            images: [],
            imageMetadata: [],
            highlights: [''],
            includes: [''],
            tags: '',
            isFeatured: false,
            whatsIncluded: [''],
            whatsNotIncluded: [''],
            whatToBring: [''],
            whatToWear: [''],
            physicalRequirements: '',
            accessibilityInfo: [''],
            meetingPoint: '',
            transportationDetails: '',
            mealInfo: '',
            weatherPolicy: '',
            photoPolicy: '',
            tipPolicy: '',
            healthSafety: [''],
            culturalInfo: [''],
            seasonalVariations: '',
            localCustoms: [''],
            notSuitableFor: [''],
            needToKnow: [''],
            itinerary: [{ day: 1, title: '', description: '' }],
            faqs: [{ question: '', answer: '' }],
            bookingOptions: [{
                id: generateBookingOptionId(),
                type: 'Per Person',
                label: '',
                price: 0,
                timeSlots: [{ time: '10:00', capacity: 10 }],
            }],
           addOns: [],
        isPublished: false,
        difficulty: '',
        maxGroupSize: 10,
        bookingCutoffMinutes: 0,
        availability: {
            type: 'daily',
            availableDays: [0, 1, 2, 3, 4, 5, 6],
            slots: [{ time: '10:00', capacity: 10 }]
        },
        attractions: [],
        interests: [],
        metaTitle: '',
        metaDescription: '',
        keywords: '',
    });
    };

    const openPanelForCreate = () => {
        resetForm();
        setActiveTab('basic');
        setIsPanelOpen(true);
    };

    const openPanelForEdit = () => {
        setActiveTab('basic');
        setIsPanelOpen(true);
    };

    const setAvailability = (availabilityData: Availability) => {
        setFormData((prev) => ({
            ...prev,
            availability: availabilityData,
            // Removing or renaming a universal slot must also remove it from
            // every option. Otherwise the hidden stale slot remains bookable.
            bookingOptions: pruneBookingOptionTimeSlots(prev.bookingOptions, availabilityData.slots),
        }));
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        const target = e.target as HTMLInputElement;
        const { name, value, type } = target;

        if (type === 'checkbox') {
            setFormData((p) => ({ ...p, [name]: (target as HTMLInputElement).checked }));
            return;
        }

        setFormData((p) => ({ ...p, [name]: value }));

        if (name === 'title' && !isSlugManuallyEdited) {
            const newSlug = value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
            setFormData((p) => ({ ...p, slug: newSlug }));
        }

        if (name === 'slug') {
            setIsSlugManuallyEdited(true);
        }
    };

    const handleMultiSelectChange = (fieldName: 'attractions' | 'interests' | 'category', selectedId: string) => {
        setFormData((prev) => {
            const currentValues = prev[fieldName] || [];
            const isSelected = currentValues.includes(selectedId);

            if (isSelected) {
                // Remove if already selected
                return { ...prev, [fieldName]: currentValues.filter(id => id !== selectedId) };
            } else {
                // Add if not selected
                return { ...prev, [fieldName]: [...currentValues, selectedId] };
            }
        });
    };

    const handleTextAreaArrayChange = (fieldName: string, e: React.ChangeEvent<HTMLTextAreaElement>) => {
        const value = e.target.value;
        const arrayValue = value.split('\n');
        setFormData((p) => ({ ...p, [fieldName]: arrayValue }));
    };

    const toggleItineraryItem = (index: number) => {
        setExpandedItineraryIndex(expandedItineraryIndex === index ? null : index);
    };

   // Make sure the itinerary icon handling is correct in the form
// The storefront renders one "Includes" chip per entry, so the textarea is
// stored as a list rather than a blob.
const handleItineraryIncludesChange = (index: number, value: string) => {
  const updatedItinerary = [...formData.itinerary];
  updatedItinerary[index] = {
    ...updatedItinerary[index],
    includes: value.split('\n').map((line) => line.trim()).filter(Boolean),
  };
  setFormData((p) => ({ ...p, itinerary: updatedItinerary }));
};

const handleItineraryChange = (index: number, field: string, value: string | number) => {
  const updatedItinerary = [...formData.itinerary];
  updatedItinerary[index] = { ...updatedItinerary[index], [field]: value };
  setFormData((p) => ({ ...p, itinerary: updatedItinerary }));
};

const handleItineraryCoordinateChange = (index: number, field: 'lat' | 'lng', value: string) => {
  const updatedItinerary = [...formData.itinerary];
  const current = updatedItinerary[index];
  if (!current) return;
  updatedItinerary[index] = {
    ...current,
    coordinates: { ...current.coordinates, [field]: value },
  };
  setFormData((previous) => ({ ...previous, itinerary: updatedItinerary }));
};

// Ensure icon is properly saved when adding new items
const addItineraryItem = () => {
  const newDay = formData.itinerary.length + 1;
  setFormData((p) => ({ 
    ...p, 
    itinerary: [...p.itinerary, { 
      day: newDay, 
      title: '', 
      description: '', 
      icon: 'location' // Default icon
    }] 
  }));
  setExpandedItineraryIndex(formData.itinerary.length);
};

    const removeItineraryItem = (index: number) => {
        if (formData.itinerary.length <= 1) return;
        const updatedItinerary = formData.itinerary.filter((_, i: number) => i !== index);
        updatedItinerary.forEach((item, i: number) => {
            item.day = i + 1;
        });
        setFormData((p) => ({ ...p, itinerary: updatedItinerary }));
        setExpandedItineraryIndex(null);
    };

    const toggleFaqItem = (index: number) => {
        setExpandedFaqIndex(expandedFaqIndex === index ? null : index);
    };

    const handleFAQChange = (index: number, field: string, value: string) => {
        const updatedFAQs = [...formData.faqs];
        updatedFAQs[index] = { ...updatedFAQs[index], [field]: value };
        setFormData((p) => ({ ...p, faqs: updatedFAQs }));
    };

    const addFAQ = () => {
        setFormData((p) => ({
            ...p,
            faqs: [...p.faqs, { question: '', answer: '' }]
        }));
        setExpandedFaqIndex(formData.faqs.length);
    };

    const removeFAQ = (index: number) => {
        if (formData.faqs.length <= 1) return;
        const updatedFAQs = formData.faqs.filter((_, i: number) => i !== index);
        setFormData((p) => ({ ...p, faqs: updatedFAQs }));
        setExpandedFaqIndex(null);
    };

    const toggleBookingOption = (index: number) => {
        setExpandedOptionIndex(expandedOptionIndex === index ? null : index);
    };

    const handleBookingOptionChange = (index: number, field: string, value: string | number | boolean | string[] | GuestPriceInput) => {
        const updatedOptions = [...formData.bookingOptions];
        updatedOptions[index] = { ...updatedOptions[index], [field]: value };
        if (field === 'type') {
            // Switching pricing type resets the minimum to that type's default
            // (person 1, couple 2, family 4); Per Group must be authored.
            const fallback = defaultMinCapacity(String(value));
            updatedOptions[index].minCapacity = fallback === null ? '' : fallback;
        }
        setFormData((p) => ({ ...p, bookingOptions: updatedOptions }));
    };

    const handleBookingOptionSlotToggle = (optionIndex: number, slot: TimeSlot) => {
        const updatedOptions = [...formData.bookingOptions];
        const option = updatedOptions[optionIndex];
        const currentSlots = Array.isArray(option.timeSlots) ? option.timeSlots : [];
        const isSelected = currentSlots.some((entry) => entry.time === slot.time);
        const nextSlots = isSelected
            ? currentSlots.filter((entry) => entry.time !== slot.time)
            : [...currentSlots, { time: slot.time, capacity: slot.capacity, price: slot.price, guestPrices: slot.guestPrices }];
        updatedOptions[optionIndex] = { ...option, timeSlots: nextSlots };
        setFormData((previous) => ({ ...previous, bookingOptions: updatedOptions }));
    };

    const handleBookingOptionSlotPrice = (optionIndex: number, time: string, value: string) => {
        const updatedOptions = [...formData.bookingOptions];
        const option = updatedOptions[optionIndex];
        updatedOptions[optionIndex] = {
            ...option,
            timeSlots: (option.timeSlots || []).map((slot) => (
                slot.time === time
                    ? { ...slot, price: value === '' ? undefined : Number(value) }
                    : slot
            )),
        };
        setFormData((previous) => ({ ...previous, bookingOptions: updatedOptions }));
    };

    // Per-slot child/infant overrides for one option; blank inherits the
    // option's guest price.
    const handleBookingOptionSlotGuestPrice = (optionIndex: number, time: string, guest: 'child' | 'infant', value: string) => {
        const updatedOptions = [...formData.bookingOptions];
        const option = updatedOptions[optionIndex];
        updatedOptions[optionIndex] = {
            ...option,
            timeSlots: (option.timeSlots || []).map((slot) => {
                if (slot.time !== time) return slot;
                const guestPrices = { ...slot.guestPrices };
                if (value === '') delete guestPrices[guest];
                else guestPrices[guest] = Number(value);
                return { ...slot, guestPrices: Object.keys(guestPrices).length > 0 ? guestPrices : undefined };
            }),
        };
        setFormData((previous) => ({ ...previous, bookingOptions: updatedOptions }));
    };

    const addBookingOption = () => {
        setFormData((p) => ({ 
            ...p, 
            bookingOptions: [...p.bookingOptions, {
                id: generateBookingOptionId(),
                type: 'Per Person',
                label: '',
                price: 0,
                guestPrices: { child: '', infant: '' },
                duration: '',
                timeSlots: (p.availability.slots || []).map((slot) => ({
                    time: slot.time,
                    capacity: slot.capacity,
                    price: slot.price,
                    guestPrices: slot.guestPrices,
                })),
            }]
        }));
        setExpandedOptionIndex(formData.bookingOptions.length);
    };

    const removeBookingOption = (index: number) => {
        if (formData.bookingOptions.length <= 1) return;
        const updatedOptions = formData.bookingOptions.filter((_, i: number) => i !== index);
        setFormData((p) => ({ ...p, bookingOptions: updatedOptions }));
        setExpandedOptionIndex(null);
    };

    // A save that leaves options without a price still succeeds ("Price on
    // request" options are kept on purpose); staff are told which ones.
    const showUnpricedOptionsNotice = (names: unknown) => {
        if (!Array.isArray(names)) return;
        const message = unpricedOptionsMessage(names.filter((name): name is string => typeof name === 'string'));
        if (message) toast(message, { duration: 10000, id: 'unpriced-options-notice' });
    };

    const saveIndividualBookingOption = async (index: number) => {
        if (!tourToEdit?._id) {
            toast.error('Please save the tour first before updating individual options');
            return;
        }

        // Only universal slots are bookable; a stale slot the panel cannot
        // show must not reach the API (it refuses it).
        const option = pruneBookingOptionTimeSlots([formData.bookingOptions[index]], formData.availability?.slots)[0];
        if (!option.label?.trim()) {
            toast.error('Option name is required');
            return;
        }
        if (hasPartialGuestPrices(option.guestPrices)) {
            toast.error('Enter both child and infant prices, or leave both blank');
            return;
        }

        try {
            const response = await fetch(`/api/tours/${tourToEdit._id}/booking-options`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ 
                    index, 
                    option: {
                        ...option,
                        price: parseFloat(String(option.price)) || 0,
                        guestPrices: normalizeGuestPrices(option.price, option.guestPrices),
                        originalPrice: option.originalPrice ? parseFloat(String(option.originalPrice)) : undefined,
                        minCapacity: option.minCapacity === '' || option.minCapacity === undefined ? undefined : Number(option.minCapacity),
                        maxCapacity: option.maxCapacity === '' || option.maxCapacity === undefined ? undefined : Number(option.maxCapacity),
                    }
                }),
            });

            if (response.ok) {
                toast.success('Booking option saved successfully!');
                const saved = await response.json().catch(() => null);
                showUnpricedOptionsNotice(saved?.warnings?.unpricedOptions);
            } else {
                const errorData = await response.json();
                toast.error(`Failed to save option: ${errorData.error || 'Unknown error'}`);
            }
        } catch (error) {
            console.error('Save option error:', error);
            toast.error('Failed to save booking option');
        }
    };

    const handleAddOnChange = (index: number, field: string, value: string | number | string[] | undefined) => {
        const updatedAddOns = [...formData.addOns];
        updatedAddOns[index] = { ...updatedAddOns[index], [field]: value };
        setFormData((p) => ({ ...p, addOns: updatedAddOns }));
    };

    // Add-ons live in groups: a group carries the title and the booking-option
    // assignment; every add-on inside it inherits both.
    const addAddOn = (groupKey?: string) => {
        const resolvedGroupKey = groupKey || `addon-group-${Date.now()}`;
        const existingGroup = formData.addOns.find((addOn) => addOn.groupKey === resolvedGroupKey);
        setFormData((p) => ({
            ...p,
            addOns: [...p.addOns, {
                name: '',
                description: '',
                price: 0,
                pricingMethod: 'per_unit' as const,
                maxQuantity: 1,
                groupKey: resolvedGroupKey,
                groupTitle: existingGroup?.groupTitle || '',
                bookingOptionKeys: existingGroup?.bookingOptionKeys || [],
            }]
        }));
        setExpandedAddOnGroupKey(resolvedGroupKey);
    };

    const removeAddOn = (index: number) => {
        const updatedAddOns = formData.addOns.filter((_, i: number) => i !== index);
        setFormData((p) => ({ ...p, addOns: updatedAddOns }));
    };

    const addOnGroups = useMemo(() => {
        const groups = new globalThis.Map<string, { key: string; title: string; bookingOptionKeys: string[]; entries: Array<{ addOn: AddOn; index: number }> }>();
        formData.addOns.forEach((addOn, index) => {
            const key = addOn.groupKey || LEGACY_ADD_ON_GROUP;
            const group = groups.get(key) || { key, title: addOn.groupTitle || '', bookingOptionKeys: addOn.bookingOptionKeys || [], entries: [] };
            group.entries.push({ addOn, index });
            groups.set(key, group);
        });
        return Array.from(groups.values());
    }, [formData.addOns]);

    const updateAddOnGroup = (groupKey: string, changes: Pick<AddOn, 'groupTitle' | 'bookingOptionKeys'>) => {
        setFormData((previous) => ({
            ...previous,
            addOns: previous.addOns.map((addOn) => (addOn.groupKey || LEGACY_ADD_ON_GROUP) === groupKey ? { ...addOn, ...changes } : addOn),
        }));
    };

    const removeAddOnGroup = (groupKey: string) => {
        setFormData((previous) => ({
            ...previous,
            addOns: previous.addOns.filter((addOn) => (addOn.groupKey || LEGACY_ADD_ON_GROUP) !== groupKey),
        }));
        setExpandedAddOnGroupKey(null);
    };

    const handleListChange = (index: number, value: string, field: 'highlights' | 'includes') => {
        const updated = [...formData[field]];
        updated[index] = value;
        setFormData((p) => ({ ...p, [field]: updated }));
    };

    const addListItem = (field: 'highlights' | 'includes') => {
        setFormData((p) => ({ ...p, [field]: [...p[field], ''] }));
    };

    const removeListItem = (index: number, field: 'highlights' | 'includes') => {
        if (formData[field].length <= 1) return;
        setFormData((p) => ({ ...p, [field]: p[field].filter((_, i: number) => i !== index) }));
    };

    const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>, isMainImage = true) => {
        const files = Array.from(e.target.files || []);
        if (files.length === 0) return;

        setIsUploading(true);
        const promise = uploadImageFiles(isMainImage ? files.slice(0, 1) : files)
            .then((urls) => {
                setFormData((prevData) => {
                    const image = isMainImage ? urls[0] : prevData.image;
                    const images = isMainImage ? prevData.images : [...prevData.images, ...urls];
                    return {
                        ...prevData,
                        image,
                        images,
                        imageMetadata: ensureImageMetadata(prevData.imageMetadata, [image, ...images]),
                    };
                });
                return `${urls.length} image${urls.length === 1 ? '' : 's'} uploaded successfully!`;
            });

        toast.promise(promise, {
            loading: 'Uploading image...',
            success: (message) => message as string,
            error: (err) => err.message || 'Upload failed. Please try again.',
        }).finally(() => {
            setIsUploading(false);
        });
    };

    const removeGalleryImage = (imageUrl: string) => {
        setFormData((p) => ({
            ...p,
            images: p.images.filter((u: string) => u !== imageUrl),
            imageMetadata: p.imageMetadata.filter((item) => item.url !== imageUrl),
        }));
    };

    const updateImageMetadata = (value: ImageMetadata) => {
        setFormData((prev) => ({
            ...prev,
            imageMetadata: [
                ...prev.imageMetadata.filter((item) => item.url !== value.url),
                value,
            ],
        }));
    };

    const isCutoffOnlyChange = Boolean(tourToEdit && loadedForm.current &&
        formData.bookingCutoffMinutes !== loadedForm.current.bookingCutoffMinutes &&
        JSON.stringify({ ...formData, bookingCutoffMinutes: 0 }) === JSON.stringify({ ...loadedForm.current, bookingCutoffMinutes: 0 }));

   const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSubmitting(true);

        if (!isValidBookingCutoff(formData.bookingCutoffMinutes)) {
            toast.error('Enter a valid booking cutoff, up to 30 days.');
            setActiveTab('pricing');
            setIsSubmitting(false);
            return;
        }
        const narrowPayload = cutoffAwareTourPayload({ ...formData }, { ...formData }, tourToEdit && loadedForm.current ? { ...loadedForm.current } : null);
        if (tourToEdit && Object.keys(narrowPayload).length === 1 && 'bookingCutoffMinutes' in narrowPayload) {
            try {
                const response = await fetch(`/api/admin/tours/${tourToEdit._id}`, {
                    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(narrowPayload),
                });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || 'Could not save the booking cutoff.');
                toast.success('Booking cutoff updated.');
                loadedForm.current = { ...formData };
                if (!fullPage) setIsPanelOpen(false);
                if (onSave) onSave();
                router.refresh();
            } catch (error) {
                toast.error(error instanceof Error ? error.message : 'Could not save the booking cutoff.');
            } finally { setIsSubmitting(false); }
            return;
        }
        // Enhanced validation
        if (
            !formData.title?.trim() ||
            !formData.description?.trim() ||
            !formData.duration?.trim() ||
            !formData.discountPrice ||
            !formData.destination ||
            !formData.category?.length
        ) {
            toast.error('Please fill all required fields: Title, Description, Duration, Discount Price, Destination, and at least one Category.');
            setIsSubmitting(false);
            return;
        }
        // A removed main image must be replaced before saving; there is no
        // fallback picture to save in its place.
        if (isMissingMainImage(formData.image)) {
            toast.error(MAIN_IMAGE_REQUIRED_MESSAGE);
            setActiveTab('media');
            setIsSubmitting(false);
            return;
        }
        if (hasPartialGuestPrices(formData.revenueGuestPrices) || formData.bookingOptions.some((option) => hasPartialGuestPrices(option.guestPrices))) {
            toast.error('Each price set must include both child and infant prices, or leave both blank.');
            setActiveTab(hasPartialGuestPrices(formData.revenueGuestPrices) ? 'pricing' : 'booking');
            setIsSubmitting(false);
            return;
        }

        const invalidCoordinateIndex = formData.itinerary.findIndex((item) => {
            const latText = String(item.coordinates?.lat ?? '').trim();
            const lngText = String(item.coordinates?.lng ?? '').trim();
            if (!latText && !lngText) return false;
            const lat = Number(latText);
            const lng = Number(lngText);
            return !latText || !lngText || !Number.isFinite(lat) || !Number.isFinite(lng)
                || lat < -90 || lat > 90 || lng < -180 || lng > 180;
        });
        if (invalidCoordinateIndex >= 0) {
            toast.error(`Step ${invalidCoordinateIndex + 1} needs a valid latitude and longitude, or both fields must be empty.`);
            setActiveTab('itinerary');
            setExpandedItineraryIndex(invalidCoordinateIndex);
            setIsSubmitting(false);
            return;
        }

        try {
            const cleanedData = { ...formData };

            // Ensure at least one brand is ticked in the multi-brand selector
            // (Issue #15). The old silent default of "first tenant" is gone —
            // the admin must pick consciously, which matches the multi-brand
            // checkbox UI the form renders.
            if (!cleanedData.tenantId || !Array.isArray(cleanedData.tenantIds) || cleanedData.tenantIds.length === 0) {
                toast.error('Please tick at least one brand for this tour under Basic Info → Assign to Brand(s).');
                setIsSubmitting(false);
                return;
            }

            // Normalize the multi-brand selector: `tenantIds` must be a non-empty
            // array containing the primary `tenantId`. The pre-save hook on the
            // model does this too, but doing it client-side means the admin sees
            // consistent data if the save fails and they re-open the form.
            const normalizedTenantIds = Array.from(
                new Set([cleanedData.tenantId, ...(Array.isArray(cleanedData.tenantIds) ? cleanedData.tenantIds : [])])
            ).filter(Boolean);

            const payload = {
                tenantId: cleanedData.tenantId,
                tenantIds: normalizedTenantIds,
                // Only send `translations` when there's something to persist.
                // An empty {} would overwrite any server-side translations the
                // admin added in another session.
                ...(cleanedData.translations && Object.keys(cleanedData.translations).length > 0
                    ? { translations: cleanedData.translations }
                    : {}),
                title: cleanedData.title.trim(),
                slug: cleanedData.slug.trim(),
                breadcrumbLabel: cleanedData.breadcrumbLabel.trim(),
                parentPage: cleanedData.parentPage,
                description: cleanedData.description.trim(),
                duration: cleanedData.duration.trim(),
                bookingCutoffMinutes: cleanedData.bookingCutoffMinutes,
                price: parseFloat(String(cleanedData.discountPrice)) || 0,
                discountPrice: parseFloat(String(cleanedData.discountPrice)) || 0,
                // Blank means "no percentage discount", not zero-priced.
                discountPercent: String(cleanedData.discountPercent ?? '').trim() === ''
                    ? undefined
                    : Math.max(0, Math.min(100, parseFloat(String(cleanedData.discountPercent)) || 0)),
                // Complete set or null: null unsets a cleared pair on update.
                revenueGuestPrices: normalizeGuestPrices(cleanedData.discountPrice, cleanedData.revenueGuestPrices),
                longDescription: cleanedData.longDescription?.trim() || cleanedData.description.trim(),
                destination: cleanedData.destination,
                category: cleanedData.category,
                difficulty: normalizeTourDifficulty(cleanedData.difficulty),
                maxGroupSize: parseInt(String(cleanedData.maxGroupSize)) || 10,
                isPublished: Boolean(cleanedData.isPublished),
                isFeatured: Boolean(cleanedData.isFeatured),
                image: cleanedData.image,
                images: Array.isArray(cleanedData.images) ? cleanedData.images : [],
                imageMetadata: ensureImageMetadata(
                    cleanedData.imageMetadata,
                    [cleanedData.image, ...(cleanedData.images || [])].filter(Boolean),
                ),
                highlights: Array.isArray(cleanedData.highlights) ? cleanedData.highlights.filter((item: string) => item.trim() !== '') : [],
                includes: Array.isArray(cleanedData.includes) ? cleanedData.includes.filter((item: string) => item.trim() !== '') : [],
                whatsIncluded: Array.isArray(cleanedData.whatsIncluded) ? cleanedData.whatsIncluded.filter((item: string) => item.trim() !== '') : [],
                whatsNotIncluded: Array.isArray(cleanedData.whatsNotIncluded) ? cleanedData.whatsNotIncluded.filter((item: string) => item.trim() !== '') : [],
                whatToBring: cleanedData.whatToBring.filter((item) => item.trim()),
                whatToWear: cleanedData.whatToWear.filter((item) => item.trim()),
                physicalRequirements: cleanedData.physicalRequirements.trim(),
                accessibilityInfo: cleanedData.accessibilityInfo.filter((item) => item.trim()),
                meetingPoint: cleanedData.meetingPoint.trim(),
                transportationDetails: cleanedData.transportationDetails.trim(),
                mealInfo: cleanedData.mealInfo.trim(),
                weatherPolicy: cleanedData.weatherPolicy.trim(),
                photoPolicy: cleanedData.photoPolicy.trim(),
                tipPolicy: cleanedData.tipPolicy.trim(),
                healthSafety: cleanedData.healthSafety.filter((item) => item.trim()),
                culturalInfo: cleanedData.culturalInfo.filter((item) => item.trim()),
                seasonalVariations: cleanedData.seasonalVariations.trim(),
                localCustoms: cleanedData.localCustoms.filter((item) => item.trim()),
                notSuitableFor: cleanedData.notSuitableFor.filter((item) => item.trim()),
                needToKnow: cleanedData.needToKnow.filter((item) => item.trim()),
                itinerary: Array.isArray(cleanedData.itinerary)
                    ? cleanedData.itinerary
                        .filter((item: ItineraryItem) => item.title?.trim() && item.description?.trim())
                        .map((item: ItineraryItem) => ({
                            ...item,
                            title: item.title.trim(),
                            description: item.description.trim(),
                            coordinates: String(item.coordinates?.lat ?? '').trim()
                                ? {
                                    lat: Number(item.coordinates!.lat),
                                    lng: Number(item.coordinates!.lng),
                                }
                                : undefined,
                        }))
                    : [],
                faq: Array.isArray(cleanedData.faqs) ? cleanedData.faqs.filter((faq: FAQ) => faq.question?.trim() && faq.answer?.trim()) : [],
                bookingOptions: Array.isArray(cleanedData.bookingOptions)
                    ? pruneBookingOptionTimeSlots(cleanedData.bookingOptions, cleanedData.availability?.slots)
                        .filter((option: BookingOption) => option.label?.trim())
                        .map((option: BookingOption) => ({
                            ...option,
                            guestPrices: normalizeGuestPrices(option.price, option.guestPrices),
                        }))
                    : [],
                addOns: Array.isArray(cleanedData.addOns) ? cleanedData.addOns.filter((addon: AddOn) => addon.name?.trim()) : [],
                tags: typeof cleanedData.tags === 'string'
                    ? cleanedData.tags.split(',').map((t: string) => t.trim()).filter(Boolean)
                    : Array.isArray(cleanedData.tags) ? cleanedData.tags : [],
             availability: cleanedData.availability || {
                    type: 'daily',
                    availableDays: [0, 1, 2, 3, 4, 5, 6],
                    slots: [{ time: '10:00', capacity: 10 }]
                },
                metaTitle: cleanedData.metaTitle?.trim() || '',
                metaDescription: cleanedData.metaDescription?.trim() || '',
                keywords: typeof cleanedData.keywords === 'string'
                    ? cleanedData.keywords.split(',').map((t: string) => t.trim()).filter(Boolean)
                    : Array.isArray(cleanedData.keywords) ? cleanedData.keywords : [],
                attractions: Array.isArray(cleanedData.attractions) ? cleanedData.attractions.filter(Boolean) : [],
                interests: Array.isArray(cleanedData.interests) ? cleanedData.interests.filter(Boolean) : [],
            };

            console.log('Payload being sent:', payload);
            console.log('Attractions:', payload.attractions);
            console.log('Interests:', payload.interests);

            const apiEndpoint = tourToEdit ? `/api/admin/tours/${tourToEdit._id}` : '/api/admin/tours';
            const method = tourToEdit ? 'PUT' : 'POST';

            const response = await fetch(apiEndpoint, {
                method,
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(cutoffAwareTourPayload(payload,
                    { ...formData }, tourToEdit && loadedForm.current ? { ...loadedForm.current } : null)),
            });

            const responseData = await response.json();
            console.log('API Response:', responseData);

            if (response.ok) {
                toast.success(`Tour ${tourToEdit ? 'updated' : 'created'} successfully!`);
                showUnpricedOptionsNotice(responseData?.warnings?.unpricedOptions);
                loadedForm.current = { ...formData };
                if (!fullPage) setIsPanelOpen(false);
                if (onSave) onSave();
                router.refresh();
            } else {
                const errorMessage = responseData?.error || responseData?.message || `HTTP ${response.status}: ${response.statusText}`;
                console.error('API Error:', errorMessage, responseData);
                toast.error(`Failed to save tour: ${errorMessage}`);
            }

        } catch (error) {
            console.error('Submit error:', error);
            toast.error('An unexpected error occurred while saving the tour.');
        } finally {
            setIsSubmitting(false);
        }
    };

    const tabs = [
        { id: 'basic', label: 'Basic Info', icon: Info },
        { id: 'pricing', label: 'Pricing & Details', icon: CreditCard },
        { id: 'media', label: 'Media', icon: Camera },
        { id: 'content', label: 'Content', icon: Sparkles },
        { id: 'itinerary', label: 'Itinerary', icon: Map },
        { id: 'booking', label: 'Booking Options', icon: Settings },
        { id: 'addons', label: 'Add-ons', icon: Zap },
        { id: 'settings', label: 'Settings', icon: Eye },
        // Keep the same translation workflow in tenant admin as main EEO.
        // The current manual editor is intentionally scoped to the flat
        // translatable tour fields only; the UI callout explains that scope.
        { id: 'translations', label: 'Translations', icon: Globe },
        { id: 'seo', label: 'SEO', icon: Globe }
    ];

    // Component for tour to show when no panel is open
    const TourOverview = () => (
        <div className="max-w-4xl mx-auto">
            <div className="bg-gradient-to-br from-white to-slate-50 backdrop-blur-sm border border-slate-200/60 rounded-2xl shadow-xl shadow-slate-200/40 p-8">
                <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
                    <div className="flex items-center gap-4">
                        <div className="flex items-center justify-center w-12 h-12 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-xl shadow-lg">
                            <FileText className="h-6 w-6 text-white" />
                        </div>
                        <div>
                            <h1 className="text-3xl font-bold bg-gradient-to-r from-slate-800 to-slate-600 bg-clip-text text-transparent">
                                {tourToEdit ? 'Edit Tour' : 'Create New Tour'}
                            </h1>
                            <p className="text-slate-500 mt-1">
                                {tourToEdit ? `Editing: ${tourToEdit.title}` : 'Fill out the form to create your tour'}
                            </p>
                        </div>
                    </div>
                    
                    <button 
                        onClick={tourToEdit ? openPanelForEdit : openPanelForCreate}
                        className="group inline-flex items-center gap-3 px-6 py-3 bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-semibold rounded-xl shadow-lg hover:shadow-xl transition-all duration-200 transform hover:scale-105 active:scale-95"
                    >
                        {tourToEdit ? (
                            <>
                                <Edit className="h-5 w-5 group-hover:rotate-12 transition-transform duration-200" />
                                Edit Tour
                            </>
                        ) : (
                            <>
                                <PlusCircle className="h-5 w-5 group-hover:rotate-90 transition-transform duration-200" />
                                Create Tour
                            </>
                        )}
                    </button>
                </div>

                {tourToEdit && (
                    <div className="mt-6 pt-6 border-t border-slate-200/60 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="flex items-center gap-2 text-sm text-slate-600">
                            <Calendar className="h-4 w-4 text-indigo-500" />
                            <span className="font-medium">{tourToEdit.duration || 'No duration'}</span>
                        </div>
                        <div className="flex items-center gap-2 text-sm text-slate-600">
                            <CurrencyIcon className="h-4 w-4 text-green-500" />
                            <span className="font-medium">{selectedCurrency.symbol}{tourToEdit.discountPrice || tourToEdit.price || '0'}</span>
                        </div>
                        <div className="flex items-center gap-2 text-sm text-slate-600">
                            <Users className="h-4 w-4 text-blue-500" />
                            <span className="font-medium">Max {tourToEdit.maxGroupSize || 10}</span>
                        </div>
                        <div className="flex items-center gap-2 text-sm text-slate-600">
                            {tourToEdit.isPublished ? (
                                <Eye className="h-4 w-4 text-green-500" />
                            ) : (
                                <X className="h-4 w-4 text-red-500" />
                            )}
                            <span className="font-medium">{tourToEdit.isPublished ? 'Published' : 'Draft'}</span>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );

    return (
        <div className={fullPage ? '' : 'space-y-8'}>
            {listsFailed && (
                <div className="mb-4"><CouldNotLoad line what="The lists of destinations, categories and attractions" note="What is saved for this tour stays as it is." onRetry={() => loadLists.current()} /></div>
            )}
            {!fullPage && !isPanelOpen && <TourOverview />}
            
            {/* Backdrop Overlay - hidden in full-page mode */}
            {!fullPage && (
                <AnimatePresence>
                    {isPanelOpen && (
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm"
                            data-testid="tour-editor-backdrop"
                            aria-hidden="true"
                        />
                    )}
                </AnimatePresence>
            )}

            {/* Form Panel - full-page inline or slide-out panel */}
            <AnimatePresence>
                {isPanelOpen && (
                    <motion.div
                        initial={fullPage ? false : { x: '100%' }}
                        animate={fullPage ? {} : { x: 0 }}
                        exit={fullPage ? {} : { x: '100%' }}
                        transition={fullPage ? {} : { type: 'spring', stiffness: 300, damping: 30 }}
                        className={fullPage
                            ? 'bg-white rounded-2xl shadow-sm border border-slate-200 flex flex-col'
                            : 'fixed top-0 end-0 h-full w-full max-w-5xl bg-white z-50 shadow-2xl flex flex-col'
                        }
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="tour-editor-title"
                    >
                        {/* Panel Header - hidden in full-page mode (page has its own header) */}
                        {!fullPage && (
                            <div className="flex items-center justify-between p-8 border-b border-slate-200 bg-gradient-to-r from-slate-50 to-white">
                                <div className="flex items-center gap-3">
                                    <div className="flex items-center justify-center w-10 h-10 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-xl shadow-sm">
                                        {tourToEdit ? <Edit className="h-5 w-5 text-white" /> : <PlusCircle className="h-5 w-5 text-white" />}
                                    </div>
                                    <div>
                                        <h2 id="tour-editor-title" className="text-xl font-bold text-slate-800">
                                            {tourToEdit ? 'Edit Tour' : 'Create New Tour'}
                                        </h2>
                                        <p className="text-sm text-slate-500">
                                            {tourToEdit ? `Editing: ${tourToEdit.title}` : 'Fill out the form to create your tour'}
                                        </p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setIsPanelOpen(false)} 
                                    aria-label="Close tour editor"
                                    className="flex items-center justify-center w-10 h-10 rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-700 transition-all duration-200"
                                >
                                    <X size={20} />
                                </button>
                            </div>
                        )}

                        {/* Tab Navigation */}
                        <div className={`flex border-b border-slate-200 bg-slate-50 px-8 overflow-x-auto ${fullPage ? 'rounded-t-2xl' : ''}`}>
                            {tabs.map((tab) => {
                                const Icon = tab.icon;
                                return (
                                    <button
                                        key={tab.id}
                                        onClick={() => setActiveTab(tab.id)}
                                        className={`flex items-center gap-2 px-4 py-3 font-medium text-sm transition-all duration-200 whitespace-nowrap ${
                                            activeTab === tab.id
                                                ? 'text-indigo-600 border-b-2 border-indigo-600 bg-white'
                                                : 'text-slate-600 hover:text-slate-900'
                                        }`}
                                    >
                                        <Icon className="h-4 w-4" />
                                        {tab.label}
                                    </button>
                                );
                            })}
                        </div>

                        {/* Form Content */}
                        <form method="post" onSubmit={handleSubmit} className={fullPage ? 'flex-1' : 'flex-1 overflow-y-auto'}>
                            <div className="p-8 space-y-8">
                                
                                {/* Basic Info Tab */}
                                {activeTab === 'basic' && (
                                    <div className="space-y-6">
                                        {/* Tenant/Brand Selector — multi-select so one tour can be
                                            assigned to multiple brands at once (Issue #17). The first
                                            selected brand is the owner and is stored in
                                            `tenantId`; the full ticked list is stored in `tenantIds`,
                                            which public queries match against via `buildTenantQuery`. */}
                                        <div className="p-4 bg-gradient-to-r from-indigo-50 to-purple-50 border border-indigo-200 rounded-xl">
                                            <FormLabel icon={Building2} required>Assign to Brand(s)</FormLabel>
                                            <div className="max-h-56 overflow-y-auto space-y-2 rounded-lg border border-indigo-200 bg-white p-3">
                                                {tenants.length === 0 ? (
                                                    <p className="text-sm text-slate-500 italic">Loading brands…</p>
                                                ) : (
                                                    tenants.map(t => {
                                                        const isChecked = (formData.tenantIds || []).includes(t.tenantId);
                                                        const isPrimary = formData.tenantId === t.tenantId;
                                                        return (
                                                            <label
                                                                key={t.tenantId}
                                                                className={`flex items-center gap-3 rounded-lg border px-3 py-2 cursor-pointer transition-colors ${
                                                                    isChecked ? 'border-indigo-400 bg-indigo-50' : 'border-slate-200 hover:bg-slate-50'
                                                                }`}
                                                            >
                                                                <input
                                                                    type="checkbox"
                                                                    checked={isChecked}
                                                                    onChange={() => {
                                                                        setFormData(prev => {
                                                                            const current = Array.isArray(prev.tenantIds) ? prev.tenantIds : [];
                                                                            let nextTenantIds: string[];
                                                                            if (current.includes(t.tenantId)) {
                                                                                nextTenantIds = current.filter(id => id !== t.tenantId);
                                                                            } else {
                                                                                nextTenantIds = [...current, t.tenantId];
                                                                            }
                                                                            // Guarantee at least one brand is selected — admins
                                                                            // cannot create an orphan tour with no visibility.
                                                                            if (nextTenantIds.length === 0) {
                                                                                nextTenantIds = [t.tenantId];
                                                                            }
                                                                            // The primary tenant is always the first in the list.
                                                                            // If the admin unticks the current primary, promote
                                                                            // whatever ended up at index 0.
                                                                            const nextPrimary =
                                                                                nextTenantIds.includes(prev.tenantId)
                                                                                    ? prev.tenantId
                                                                                    : nextTenantIds[0];
                                                                            return { ...prev, tenantIds: nextTenantIds, tenantId: nextPrimary };
                                                                        });
                                                                    }}
                                                                    className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                                                                />
                                                                <div className="flex-1 min-w-0">
                                                                    <div className="font-medium text-slate-800 truncate">{t.name}</div>
                                                                    <div className="text-xs text-slate-500 truncate">{t.domain}</div>
                                                                </div>
                                                                {isPrimary && isChecked && (
                                                                    <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-indigo-600 text-white">
                                                                        Owner
                                                                    </span>
                                                                )}
                                                                {isChecked && !isPrimary && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={(ev) => {
                                                                            ev.preventDefault();
                                                                            setFormData(prev => ({ ...prev, tenantId: t.tenantId }));
                                                                        }}
                                                                        className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 hover:bg-indigo-100 hover:text-indigo-700"
                                                                    >
                                                                        Make owner
                                                                    </button>
                                                                )}
                                                            </label>
                                                        );
                                                    })
                                                )}
                                            </div>
                                            <SmallHint className="text-indigo-600">
                                                Tick every brand this tour should appear on. The brand marked <strong>Owner</strong> owns the tour for admin and reporting purposes.
                                            </SmallHint>
                                        </div>

                                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                            <div className="space-y-3">
                                                <FormLabel icon={Sparkles} required>Title</FormLabel>
                                                <input 
                                                    name="title" 
                                                    value={formData.title || ''} 
                                                    onChange={handleChange} 
                                                    className={`${inputBase} text-lg font-medium`} 
                                                    placeholder="e.g., 1-Hour Amsterdam Canal Cruise" 
                                                    required 
                                                />
                                                <SmallHint>Make the title descriptive — it will appear on listing pages and search results.</SmallHint>
                                            </div>
                                            <div className="space-y-3">
                                                <FormLabel icon={Tag} required>URL Slug</FormLabel>
                                                <input 
                                                    name="slug" 
                                                    value={formData.slug || ''} 
                                                    onChange={handleChange} 
                                                    className={inputBase} 
                                                    placeholder="auto-generated-from-title" 
                                                    required 
                                                />
                                                <div className="flex items-center gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg">
                                                    <span className="text-xs font-medium text-slate-500">Preview:</span>
                                                    <span className="text-xs font-mono text-slate-700 bg-white px-2 py-1 rounded border">
                                                        /{formData.slug || 'your-slug'}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>

                                        <ContentNavigationFields
                                            breadcrumbLabel={formData.breadcrumbLabel}
                                            parentPage={formData.parentPage}
                                            onBreadcrumbLabelChange={(breadcrumbLabel) => setFormData((prev) => ({ ...prev, breadcrumbLabel }))}
                                            onParentPageChange={(parentPage) => setFormData((prev) => ({ ...prev, parentPage }))}
                                            excludeId={tourToEdit?._id}
                                            tenantId={formData.tenantId}
                                        />

                                        <div className="space-y-3">
                                            <FormLabel icon={FileText} required>Short Description</FormLabel>
                                            <textarea 
                                                name="description" 
                                                value={formData.description || ''} 
                                                onChange={handleChange} 
                                                rows={3} 
                                                className={`${textareaBase} resize-none`} 
                                                placeholder="Short summary that appears on the listing" 
                                                required
                                            />
                                        </div>

                                        <div className="space-y-3">
                                            <FormLabel icon={FileText}>Long Description</FormLabel>
                                            <textarea 
                                                name="longDescription" 
                                                value={formData.longDescription || ''} 
                                                onChange={handleChange} 
                                                rows={5} 
                                                className={textareaBase} 
                                                placeholder="Full description shown on the tour detail page" 
                                            />
                                        </div>

                                        {/* Location & Category */}
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                            <div className="space-y-3">
                                                <FormLabel icon={MapPin} required>Destination</FormLabel>
                                                <div className="relative">
                                                    <MapPin className="absolute start-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-slate-400" />
                                                    <select 
                                                        name="destination" 
                                                        value={formData.destination} 
                                                        onChange={handleChange} 
                                                        className={`${inputBase} ps-10 appearance-none cursor-pointer`}
                                                        required
                                                    >
                                                        <option value="">Select a Destination</option>
                                                        {destinations.map(d => <option key={d._id} value={d._id}>{d.name}</option>)}
                                                    </select>
                                                    <ChevronDown className="absolute end-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 pointer-events-none" />
                                                </div>
                                            </div>
                                            <div className="space-y-3">
                                                <FormLabel icon={Grid3x3} required>Categories</FormLabel>
                                                <SearchableCheckboxList
                                                    options={categories.map((cat) => ({ id: String(cat._id), label: cat.name }))}
                                                    selectedIds={(formData.category || []).map(String)}
                                                    onToggle={(id) => handleMultiSelectChange('category', id)}
                                                    emptyLabel={listsFailed ? 'Not loaded. Use “Try again” at the top.' : 'No categories available'}
                                                    searchPlaceholder="Search categories…"
                                                />
                                                <SmallHint>Select one or more categories for this tour</SmallHint>
                                            </div>
                                        </div>

                                        {/* Attractions & Interests Multi-Select */}
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                            {/* Attractions */}
                                            <div className="space-y-3">
                                                <FormLabel icon={MapPin}>Attractions</FormLabel>
                                                <SearchableCheckboxList
                                                    options={attractions.map((attr) => ({ id: String(attr._id), label: attr.title }))}
                                                    selectedIds={(formData.attractions || []).map(String)}
                                                    onToggle={(id) => handleMultiSelectChange('attractions', id)}
                                                    emptyLabel={listsFailed ? 'Not loaded. Use “Try again” at the top.' : 'No attractions available'}
                                                    searchPlaceholder="Search attractions…"
                                                />
                                                <SmallHint>Select attractions related to this tour</SmallHint>
                                            </div>

                                            {/* Catalogue pages */}
                                            <div className="space-y-3">
                                                <FormLabel icon={Star}>Category 2</FormLabel>
                                                <SearchableCheckboxList
                                                    options={interests.map((interest) => ({ id: String(interest._id), label: interest.title }))}
                                                    selectedIds={(formData.interests || []).map(String)}
                                                    onToggle={(id) => handleMultiSelectChange('interests', id)}
                                                    emptyLabel="No catalogue pages available"
                                                    searchPlaceholder="Search Category 2 pages…"
                                                />
                                                <SmallHint>Select catalogue pages that should feature this tour</SmallHint>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* Pricing & Details Tab */}
                                {activeTab === 'pricing' && (
                                    <div className="space-y-6">
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                            <div className="space-y-3">
                                                <FormLabel icon={CurrencyIcon} required>Base Price ({selectedCurrency.symbol})</FormLabel>
                                                <div className="relative">
                                                    <CurrencyIcon className="absolute start-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-slate-400" />
                                                    <input 
                                                        name="discountPrice" 
                                                        type="number" 
                                                        step="0.01" 
                                                        value={formData.discountPrice} 
                                                        onChange={handleChange} 
                                                        className={`${inputBase} ps-10`} 
                                                        placeholder="15.50" 
                                                        required 
                                                    />
                                                </div>
                                            </div>
                                            <div className="space-y-3">
                                                <FormLabel icon={Percent}>Discount %</FormLabel>
                                                <input
                                                    name="discountPercent"
                                                    type="number"
                                                    min="0"
                                                    max="100"
                                                    step="1"
                                                    value={formData.discountPercent}
                                                    onChange={handleChange}
                                                    className={inputBase}
                                                    placeholder="e.g. 15"
                                                />
                                                <SmallHint>
                                                    Automatically applies to the Base Price and universal departure slots.
                                                    Booking options use it only when “Apply tour discount” is selected.
                                                </SmallHint>
                                                {Number(formData.discountPrice) > 0 && Number(formData.discountPercent) > 0 && (
                                                    <p className="text-sm font-semibold text-emerald-700" data-testid="customer-price-preview">
                                                        Customer price: {selectedCurrency.symbol}
                                                        {applyDiscountPercent(
                                                            Number(formData.discountPrice),
                                                            Number(formData.discountPercent),
                                                        ).toFixed(2)}
                                                    </p>
                                                )}
                                            </div>
                                            <div className="space-y-3">
                                                <FormLabel icon={Tag}>Tags (comma separated)</FormLabel>
                                                <input 
                                                    name="tags" 
                                                    value={formData.tags} 
                                                    onChange={handleChange} 
                                                    className={inputBase} 
                                                    placeholder="e.g., Staff Favourite, -25%, New" 
                                                />
                                            </div>
                                        </div>

                                        <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-5" data-testid="revenue-guest-prices">
                                            <div className="mb-4">
                                                <p className="text-sm font-semibold text-slate-800">Guest prices for RevenuePilot</p>
                                                <p className="mt-1 text-xs leading-5 text-slate-600">
                                                    Adult follows the base price above. Enter both child and infant prices to charge them for this tour; leave both blank to keep the default (children half price, infants free).
                                                </p>
                                            </div>
                                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                                <div className="space-y-2">
                                                    <label className="block text-sm font-medium text-slate-700">Adult ({selectedCurrency.symbol})</label>
                                                    <input type="number" value={formData.discountPrice} disabled className={`${inputBase} bg-slate-100`} aria-label="Adult price follows base price" />
                                                </div>
                                                <div className="space-y-2">
                                                    <label className="block text-sm font-medium text-slate-700" htmlFor="revenue-guest-price-child">Child ({selectedCurrency.symbol})</label>
                                                    <input
                                                        id="revenue-guest-price-child"
                                                        type="number"
                                                        min="0"
                                                        step="0.01"
                                                        value={formData.revenueGuestPrices?.child ?? ''}
                                                        onChange={(event) => setFormData((current) => ({
                                                            ...current,
                                                            revenueGuestPrices: { child: event.target.value, infant: current.revenueGuestPrices?.infant ?? '' },
                                                        }))}
                                                        className={inputBase}
                                                        placeholder="0.00"
                                                    />
                                                </div>
                                                <div className="space-y-2">
                                                    <label className="block text-sm font-medium text-slate-700" htmlFor="revenue-guest-price-infant">Infant ({selectedCurrency.symbol})</label>
                                                    <input
                                                        id="revenue-guest-price-infant"
                                                        type="number"
                                                        min="0"
                                                        step="0.01"
                                                        value={formData.revenueGuestPrices?.infant ?? ''}
                                                        onChange={(event) => setFormData((current) => ({
                                                            ...current,
                                                            revenueGuestPrices: { child: current.revenueGuestPrices?.child ?? '', infant: event.target.value },
                                                        }))}
                                                        className={inputBase}
                                                        placeholder="0.00"
                                                    />
                                                </div>
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                                            <div className="space-y-3">
                                                <FormLabel icon={Timer} required>Duration</FormLabel>
                                                <input 
                                                    name="duration" 
                                                    value={formData.duration} 
                                                    onChange={handleChange} 
                                                    className={inputBase} 
                                                    placeholder="e.g., 6 hours" 
                                                    required 
                                                />
                                            </div>
                                            <div className="space-y-3">
                                                <FormLabel icon={Mountain}>Difficulty</FormLabel>
                                                <div className="relative">
                                                    <select
                                                        name="difficulty"
                                                        value={normalizeTourDifficulty(formData.difficulty)}
                                                        onChange={handleChange}
                                                        className={`${inputBase} appearance-none cursor-pointer`}
                                                    >
                                                        {TOUR_DIFFICULTIES.map(level => <option key={level} value={level}>{level}</option>)}
                                                    </select>
                                                    <ChevronDown className="absolute end-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 pointer-events-none" />
                                                </div>
                                            </div>
                                            <div className="space-y-3">
                                                <FormLabel icon={Users}>Max Group Size</FormLabel>
                                                <input 
                                                    name="maxGroupSize" 
                                                    type="number" 
                                                    value={formData.maxGroupSize} 
                                                    onChange={handleChange} 
                                                    className={inputBase} 
                                                    placeholder="10" 
                                                />
                                            </div>
                                            <div className="flex items-center justify-center">
                                                <label className="flex items-center gap-3 cursor-pointer">
                                                    <input 
                                                        id="isPublished" 
                                                        name="isPublished" 
                                                        type="checkbox" 
                                                        checked={formData.isPublished} 
                                                        onChange={handleChange} 
                                                        className="w-5 h-5 rounded-lg border-slate-300 text-indigo-600 focus:ring-indigo-500 focus:ring-2" 
                                                    />
                                                    <div className="flex items-center gap-2">
                                                        <Eye className="h-4 w-4 text-slate-500" />
                                                        <span className="text-sm font-semibold text-slate-700">Published</span>
                                                    </div>
                                                </label>
                                            </div>
                                        </div>

                                        <div className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-5 sm:p-6">
                                            <div className="mb-5">
                                                <h3 className="text-lg font-bold text-slate-900">Availability & scheduling</h3>
                                                <p className="mt-1 text-sm text-slate-600">
                                                    Set operating days and universal time slots here. Each booking option can use all or only some slots and may override a slot price.
                                                </p>
                                            </div>
                                            <BookingCutoffFields value={formData.bookingCutoffMinutes} onChange={bookingCutoffMinutes => setFormData(prev => ({ ...prev, bookingCutoffMinutes }))} />
                                            {formData.availability && (
                                            <AvailabilityManager
                                                availability={formData.availability}
                                                setAvailability={setAvailability}
                                                CurrencyIcon={CurrencyIcon}
                                            />
                                            )}
                                        </div>
                                    </div>
                                )}

                                {/* Media Tab */}
                                {activeTab === 'media' && (
                                    <div className="space-y-8">
                                        {/* Main Image */}
                                        <div className="space-y-4">
                                            <FormLabel icon={ImageIcon}>Main Image</FormLabel>
                                            
                                            {formData.image ? (
                                                <div className="group relative h-64 overflow-hidden rounded-2xl border-2 border-slate-200">
                                                    <Image
                                                        src={formData.image} 
                                                        alt="Main tour preview" 
                                                        fill
                                                        unoptimized
                                                        sizes="(max-width: 768px) 100vw, 768px"
                                                        className="object-cover"
                                                    />
                                                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center">
                                                        <button 
                                                            type="button" 
                                                            onClick={() => setFormData((p) => ({
                                                                ...p,
                                                                image: '',
                                                                imageMetadata: p.imageMetadata.filter((item) => item.url !== p.image),
                                                            }))}
                                                            className="flex items-center gap-2 px-4 py-2 bg-red-500 text-white rounded-xl font-semibold hover:bg-red-600 transition-colors duration-200"
                                                        >
                                                            <Trash2 size={16} />
                                                            Remove Image
                                                        </button>
                                                    </div>
                                                </div>
                                            ) : (
                                                <div className="border-2 border-dashed border-slate-300 rounded-2xl p-8 text-center hover:border-indigo-400 hover:bg-indigo-50/50 transition-all duration-200">
                                                    <div className="space-y-4">
                                                        <div className="flex items-center justify-center w-16 h-16 mx-auto bg-gradient-to-br from-indigo-100 to-purple-100 rounded-2xl">
                                                            <UploadCloud className="h-8 w-8 text-indigo-600" />
                                                        </div>
                                                        
                                                        <div className="space-y-2">
                                                            <div className="flex justify-center">
                                                                <label 
                                                                    htmlFor="main-image-upload" 
                                                                    className="relative cursor-pointer bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-semibold px-6 py-3 rounded-xl hover:from-indigo-700 hover:to-purple-700 transition-all duration-200 transform hover:scale-105"
                                                                >
                                                                    <span>Upload Main Image</span>
                                                                    <input 
                                                                        id="main-image-upload" 
                                                                        name="main-image-upload" 
                                                                        type="file" 
                                                                        className="sr-only" 
                                                                        onChange={(e) => handleImageUpload(e, true)} 
                                                                        accept="image/*" 
                                                                        disabled={isUploading} 
                                                                    />
                                                                </label>
                                                            </div>
                                                            <p className="text-xs text-slate-500">PNG, JPG, GIF up to 10MB</p>
                                                            {isUploading && (
                                                                <div className="flex items-center justify-center gap-2 text-indigo-600">
                                                                    <Loader2 className="h-4 w-4 animate-spin" />
                                                                    <span className="text-sm font-medium">Uploading...</span>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            )}
                                            {formData.image && (
                                                <ImageSeoFields
                                                    url={formData.image}
                                                    value={formData.imageMetadata.find((item) => item.url === formData.image)}
                                                    onChange={updateImageMetadata}
                                                />
                                            )}
                                        </div>

                                        {/* Gallery Images */}
                                        <div className="space-y-4">
                                            <div className="flex items-center justify-between">
                                                <FormLabel icon={Grid3x3}>Gallery Images</FormLabel>
                                                <label 
                                                    htmlFor="gallery-upload" 
                                                    className="flex items-center gap-2 px-4 py-2 text-sm text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer"
                                                >
                                                    <Plus className="h-4 w-4" />
                                                    Add Images
                                                    <input 
                                                        id="gallery-upload" 
                                                        type="file" 
                                                        accept="image/*" 
                                                        multiple
                                                        onChange={(e) => handleImageUpload(e, false)} 
                                                        className="sr-only"
                                                        disabled={isUploading}
                                                    />
                                                </label>
                                            </div>
                                            
                                            {formData.images.length > 0 ? (
                                                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                                                    {formData.images.map((img: string, i: number) => (
                                                        <div key={`${img}-${i}`} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-2">
                                                            <div className="relative group h-32">
                                                                <Image
                                                                    src={img}
                                                                    alt={formData.imageMetadata.find((item) => item.url === img)?.alt || `Gallery ${i + 1}`}
                                                                    title={formData.imageMetadata.find((item) => item.url === img)?.title || undefined}
                                                                    fill
                                                                    unoptimized
                                                                    sizes="(max-width: 768px) 50vw, 25vw"
                                                                    className="object-cover rounded-lg shadow-sm group-hover:shadow-md transition-all"
                                                                />
                                                                <button
                                                                    type="button"
                                                                    onClick={() => removeGalleryImage(img)}
                                                                    className="absolute -top-2 -end-2 bg-red-500 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs hover:bg-red-600 transition-all shadow-lg"
                                                                    aria-label={`Remove gallery image ${i + 1}`}
                                                                >
                                                                    <X className="w-3 h-3" />
                                                                </button>
                                                            </div>
                                                            <ImageSeoFields
                                                                compact
                                                                url={img}
                                                                value={formData.imageMetadata.find((item) => item.url === img)}
                                                                onChange={updateImageMetadata}
                                                            />
                                                        </div>
                                                    ))}
                                                </div>
                                            ) : (
                                                <div className="text-center py-8 text-slate-500">
                                                    <Grid3x3 className="h-12 w-12 mx-auto mb-4 text-slate-300" />
                                                    <p>No gallery images yet. Click "Add Image" to upload photos.</p>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {/* Content Tab */}
                                {activeTab === 'content' && (
                                    <div className="space-y-8">
                                        {/* Highlights & Includes */}
                                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                                            <div className="space-y-4">
                                                <FormLabel icon={Star}>Highlights</FormLabel>
                                                <div className="space-y-3">
                                                    {formData.highlights.map((h: string, i: number) => (
                                                        <div key={i} className="flex items-center gap-3">
                                                            <div className="flex-1 relative">
                                                                <input 
                                                                    value={h} 
                                                                    onChange={(e) => handleListChange(i, e.target.value, 'highlights')} 
                                                                    className={inputBase} 
                                                                    placeholder={`Highlight ${i + 1}`} 
                                                                />
                                                            </div>
                                                            <button 
                                                                type="button" 
                                                                disabled={formData.highlights.length <= 1} 
                                                                onClick={() => removeListItem(i, 'highlights')} 
                                                                className="flex items-center justify-center w-10 h-10 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all duration-200 disabled:opacity-30"
                                                            >
                                                                <Minus className="w-5 h-5" />
                                                            </button>
                                                        </div>
                                                    ))}
                                                    <button 
                                                        type="button" 
                                                        onClick={() => addListItem('highlights')} 
                                                        className="w-full flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-indigo-600 bg-gradient-to-r from-indigo-50 to-purple-50 border-2 border-dashed border-indigo-300 rounded-xl hover:from-indigo-100 hover:to-purple-100 hover:border-indigo-400 transition-all duration-200"
                                                    >
                                                        <Plus className="w-4 h-4" /> Add Highlight
                                                    </button>
                                                </div>
                                            </div>
                                            
                                            <div className="space-y-4">
                                                <FormLabel icon={Check}>What's Included</FormLabel>
                                                <div className="space-y-3">
                                                    {formData.includes.map((it: string, i: number) => (
                                                        <div key={i} className="flex items-center gap-3">
                                                            <div className="flex-1">
                                                                <input 
                                                                    value={it} 
                                                                    onChange={(e) => handleListChange(i, e.target.value, 'includes')} 
                                                                    className={inputBase} 
                                                                    placeholder={`Included item ${i + 1}`} 
                                                                />
                                                            </div>
                                                            <button 
                                                                type="button" 
                                                                disabled={formData.includes.length <= 1} 
                                                                onClick={() => removeListItem(i, 'includes')} 
                                                                className="flex items-center justify-center w-10 h-10 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all duration-200 disabled:opacity-30"
                                                            >
                                                                <Minus className="w-5 h-5" />
                                                            </button>
                                                        </div>
                                                    ))}
                                                    <button 
                                                        type="button" 
                                                        onClick={() => addListItem('includes')} 
                                                        className="w-full flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-indigo-600 bg-gradient-to-r from-indigo-50 to-purple-50 border-2 border-dashed border-indigo-300 rounded-xl hover:from-indigo-100 hover:to-purple-100 hover:border-indigo-400 transition-all duration-200"
                                                    >
                                                        <Plus className="w-4 h-4" /> Add Item
                                                    </button>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Detailed Inclusions */}
                                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                                            <div className="space-y-3">
                                                <FormLabel icon={Check}>What's Included (List)</FormLabel>
                                                <textarea 
                                                    value={formData.whatsIncluded.join('\n')} 
                                                    onChange={(e) => handleTextAreaArrayChange('whatsIncluded', e)}
                                                    rows={6} 
                                                    className={textareaBase} 
                                                    placeholder="Enter each item on a new line"
                                                />
                                                <SmallHint>Each line will be a separate item in the list.</SmallHint>
                                            </div>
                                            <div className="space-y-3">
                                                <FormLabel icon={X}>What's Not Included (List)</FormLabel>
                                                <textarea 
                                                    value={formData.whatsNotIncluded.join('\n')} 
                                                    onChange={(e) => handleTextAreaArrayChange('whatsNotIncluded', e)}
                                                    rows={6} 
                                                    className={textareaBase} 
                                                    placeholder="Enter each item on a new line"
                                                />
                                                <SmallHint>Each line will be a separate item in the list.</SmallHint>
                                            </div>
                                        </div>

                                        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 sm:p-6 space-y-6">
                                            <div>
                                                <h3 className="text-lg font-bold text-slate-900">Practical information</h3>
                                                <p className="mt-1 text-sm text-slate-600">
                                                    These fields replace the generic storefront copy. Leave a field empty to hide that detail.
                                                </p>
                                            </div>
                                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                                                <ContentTextarea
                                                    label="What to Bring"
                                                    value={formData.whatToBring.join('\n')}
                                                    onChange={(value) => setFormData((prev) => ({ ...prev, whatToBring: value.split('\n') }))}
                                                    placeholder="Hat and sunscreen\nValid ID"
                                                    list
                                                    defaultKey="whatToBring"
                                                />
                                                <ContentTextarea
                                                    label="What to Wear"
                                                    value={formData.whatToWear.join('\n')}
                                                    onChange={(value) => setFormData((prev) => ({ ...prev, whatToWear: value.split('\n') }))}
                                                    placeholder="Comfortable shoes\nModest clothing for religious sites"
                                                    list
                                                    defaultKey="whatToWear"
                                                />
                                                <ContentTextarea
                                                    label="Not Suitable For"
                                                    value={formData.notSuitableFor.join('\n')}
                                                    onChange={(value) => setFormData((prev) => ({ ...prev, notSuitableFor: value.split('\n') }))}
                                                    placeholder="Travelers with severe mobility limitations"
                                                    list
                                                    defaultKey="notSuitableFor"
                                                />
                                                <ContentTextarea
                                                    label="Need to Know"
                                                    value={formData.needToKnow.join('\n')}
                                                    onChange={(value) => setFormData((prev) => ({ ...prev, needToKnow: value.split('\n') }))}
                                                    placeholder="Bring the booking confirmation\nPickup time is confirmed the evening before"
                                                    list
                                                    defaultKey="needToKnow"
                                                />
                                                <ContentTextarea
                                                    label="Accessibility Info"
                                                    value={formData.accessibilityInfo.join('\n')}
                                                    onChange={(value) => setFormData((prev) => ({ ...prev, accessibilityInfo: value.split('\n') }))}
                                                    placeholder="Wheelchair access is available with advance notice"
                                                    list
                                                    defaultKey="accessibilityInfo"
                                                />
                                                <ContentTextarea
                                                    label="Health & Safety"
                                                    value={formData.healthSafety.join('\n')}
                                                    onChange={(value) => setFormData((prev) => ({ ...prev, healthSafety: value.split('\n') }))}
                                                    placeholder="First-aid-trained guide\nEmergency procedures in place"
                                                    list
                                                    defaultKey="healthSafety"
                                                />
                                                <ContentTextarea
                                                    label="Cultural Highlights"
                                                    value={formData.culturalInfo.join('\n')}
                                                    onChange={(value) => setFormData((prev) => ({ ...prev, culturalInfo: value.split('\n') }))}
                                                    placeholder="Local history and traditions"
                                                    list
                                                    defaultKey="culturalInfo"
                                                />
                                                <ContentTextarea
                                                    label="Local Customs"
                                                    value={formData.localCustoms.join('\n')}
                                                    onChange={(value) => setFormData((prev) => ({ ...prev, localCustoms: value.split('\n') }))}
                                                    placeholder="Dress respectfully at religious sites"
                                                    list
                                                    defaultKey="localCustoms"
                                                />
                                                <ContentTextarea
                                                    label="Physical Requirements"
                                                    value={formData.physicalRequirements}
                                                    onChange={(value) => setFormData((prev) => ({ ...prev, physicalRequirements: value }))}
                                                    placeholder="Describe walking, stairs, swimming, or fitness requirements"
                                                    defaultKey="physicalRequirements"
                                                />
                                                <ContentTextarea
                                                    label="Meeting Point"
                                                    value={formData.meetingPoint}
                                                    onChange={(value) => setFormData((prev) => ({ ...prev, meetingPoint: value }))}
                                                    placeholder="Exact pickup or meeting location shown on the storefront map"
                                                />
                                                <ContentTextarea
                                                    label="Transportation Details"
                                                    value={formData.transportationDetails}
                                                    onChange={(value) => setFormData((prev) => ({ ...prev, transportationDetails: value }))}
                                                    placeholder="Pickup area, vehicle type, and transfer details"
                                                    defaultKey="transportationDetails"
                                                />
                                                <ContentTextarea
                                                    label="Meal Information"
                                                    value={formData.mealInfo}
                                                    onChange={(value) => setFormData((prev) => ({ ...prev, mealInfo: value }))}
                                                    placeholder="Included meals and dietary options"
                                                    defaultKey="mealInfo"
                                                />
                                                <ContentTextarea
                                                    label="Weather Policy"
                                                    value={formData.weatherPolicy}
                                                    onChange={(value) => setFormData((prev) => ({ ...prev, weatherPolicy: value }))}
                                                    placeholder="What happens in poor weather"
                                                    defaultKey="weatherPolicy"
                                                />
                                                <ContentTextarea
                                                    label="Photography Policy"
                                                    value={formData.photoPolicy}
                                                    onChange={(value) => setFormData((prev) => ({ ...prev, photoPolicy: value }))}
                                                    placeholder="Photography rules and restrictions"
                                                    defaultKey="photoPolicy"
                                                />
                                                <ContentTextarea
                                                    label="Gratuity Policy"
                                                    value={formData.tipPolicy}
                                                    onChange={(value) => setFormData((prev) => ({ ...prev, tipPolicy: value }))}
                                                    placeholder="Whether gratuities are included or optional"
                                                    defaultKey="tipPolicy"
                                                />
                                                <ContentTextarea
                                                    label="Seasonal Variations"
                                                    value={formData.seasonalVariations}
                                                    onChange={(value) => setFormData((prev) => ({ ...prev, seasonalVariations: value }))}
                                                    placeholder="Explain seasonal schedule or experience changes"
                                                    defaultKey="seasonalVariations"
                                                />
                                            </div>
                                        </div>

                                        {/* FAQs */}
                                        <div className="space-y-6">
                                            <FormLabel icon={HelpCircle}>Frequently Asked Questions</FormLabel>
                                            {formData.faqs.map((faq: FAQ, i: number) => (
                                                <div 
                                                    key={i} 
                                                    className={`bg-white border rounded-xl overflow-hidden transition-all duration-200 ${
                                                        expandedFaqIndex === i ? 'border-purple-500 shadow-lg' : 'border-slate-200 hover:border-indigo-300'
                                                    }`}
                                                >
                                                    <button
                                                        type="button"
                                                        onClick={() => toggleFaqItem(i)}
                                                        className="bg-slate-50 w-full text-start px-6 py-4 border-b border-slate-200 flex items-center justify-between transition-colors hover:bg-slate-100"
                                                    >
                                                        <div className="flex items-center gap-3">
                                                            <div className="flex items-center justify-center w-8 h-8 bg-purple-100 text-purple-600 rounded-lg font-bold text-sm">
                                                                {i + 1}
                                                            </div>
                                                            <h4 className="font-semibold text-slate-900">FAQ {i + 1}</h4>
                                                        </div>
                                                        <ChevronDown className={`h-5 w-5 text-slate-500 transform transition-transform duration-200 ${expandedFaqIndex === i ? 'rotate-180' : ''}`} />
                                                    </button>
                                                    <div className={`overflow-hidden transition-all duration-300 ${expandedFaqIndex === i ? 'max-h-[1000px] opacity-100 p-6' : 'max-h-0 opacity-0 p-0'}`}>
                                                        <div className="space-y-4">
                                                            <div className="space-y-2">
                                                                <label className="text-xs font-medium text-slate-500">Question</label>
                                                                <input 
                                                                    value={faq.question} 
                                                                    onChange={(e) => handleFAQChange(i, 'question', e.target.value)}
                                                                    className={inputBase} 
                                                                    placeholder="Question" 
                                                                />
                                                            </div>
                                                            <div className="space-y-2">
                                                                <label className="text-xs font-medium text-slate-500">Answer</label>
                                                                <textarea 
                                                                    value={faq.answer} 
                                                                    onChange={(e) => handleFAQChange(i, 'answer', e.target.value)}
                                                                    className={`${textareaBase} resize-none`} 
                                                                    rows={3}
                                                                    placeholder="Answer" 
                                                                />
                                                            </div>
                                                        </div>
                                                        <div className="mt-4 text-end">
                                                            <button
                                                                type="button"
                                                                disabled={formData.faqs.length <= 1}
                                                                onClick={() => removeFAQ(i)}
                                                                className="inline-flex items-center gap-2 text-red-600 font-medium px-4 py-2 rounded-lg hover:bg-red-50 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                                                            >
                                                                <XCircle className="w-5 h-5" />
                                                                <span>Remove FAQ</span>
                                                            </button>
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                            <button 
                                                type="button" 
                                                onClick={addFAQ} 
                                                className="w-full flex items-center justify-center gap-2 px-4 py-4 text-sm font-semibold text-indigo-600 bg-gradient-to-r from-indigo-50 to-purple-50 border-2 border-dashed border-indigo-300 rounded-xl hover:from-indigo-100 hover:to-purple-100 hover:border-indigo-400 transition-all duration-200"
                                            >
                                                <Plus className="w-4 h-4" /> Add FAQ
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {/* Itinerary Tab */}
                                {activeTab === 'itinerary' && (
                                    <div className="space-y-6">
                                        <FormLabel icon={Map}>Itinerary</FormLabel>
                                        {formData.itinerary.map((day: ItineraryItem, i: number) => (
                                            <div 
                                                key={i} 
                                                className={`bg-white border rounded-xl overflow-hidden transition-all duration-200 ${
                                                    expandedItineraryIndex === i ? 'border-indigo-500 shadow-lg' : 'border-slate-200 hover:border-indigo-300'
                                                }`}
                                            >
                                                <button
                                                    type="button"
                                                    onClick={() => toggleItineraryItem(i)}
                                                    className="bg-slate-50 w-full text-start px-6 py-4 border-b border-slate-200 flex items-center justify-between transition-colors hover:bg-slate-100"
                                                >
                                                    <div className="flex items-center gap-3">
                                                        <div className="flex items-center justify-center w-8 h-8 bg-indigo-100 text-indigo-600 rounded-lg font-bold text-sm">
                                                            {i + 1}
                                                        </div>
                                                        <h4 className="font-semibold text-slate-900">{day.title?.trim() || `Step ${i + 1}`}</h4>
                                                    </div>
                                                    <ChevronDown className={`h-5 w-5 text-slate-500 transform transition-transform duration-200 ${expandedItineraryIndex === i ? 'rotate-180' : ''}`} />
                                                </button>
                                                <div className={`overflow-hidden transition-all duration-300 ${expandedItineraryIndex === i ? 'max-h-[1000px] opacity-100 p-6' : 'max-h-0 opacity-0 p-0'}`}>
                                                   <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
  <div className="space-y-2">
    <label className="text-xs font-medium text-slate-500">Title</label>
    <input 
      value={day.title} 
      onChange={(e) => handleItineraryChange(i, 'title', e.target.value)}
      className={inputBase} 
      placeholder="Itinerary title"
    />
  </div>
  <div className="space-y-2">
    <label className="text-xs font-medium text-slate-500">Icon</label>
    <select 
      value={day.icon || 'location'} 
      onChange={(e) => handleItineraryChange(i, 'icon', e.target.value)}
      className={`${inputBase} appearance-none cursor-pointer`}
    >
      <option value="location">Location</option>
      <option value="transport">Transport</option>
      <option value="monument">Monument</option>
      <option value="camera">Photo Stop</option>
      <option value="food">Food</option>
      <option value="time">Time</option>
    </select>
  </div>
  <div className="space-y-2">
    <label className="text-xs font-medium text-slate-500">Description</label>
    <textarea
      value={day.description}
      onChange={(e) => handleItineraryChange(i, 'description', e.target.value)}
      className={`${textareaBase} resize-none`}
      rows={2}
      placeholder="Itinerary description"
    />
  </div>
  <div className="space-y-2">
    <label className="text-xs font-medium text-slate-500">Start time</label>
    <input
      value={day.time || ''}
      onChange={(e) => handleItineraryChange(i, 'time', e.target.value)}
      className={inputBase}
      placeholder="e.g. 08:00 AM"
    />
  </div>
  <div className="space-y-2">
    <label className="text-xs font-medium text-slate-500">Duration</label>
    <input
      value={day.duration || ''}
      onChange={(e) => handleItineraryChange(i, 'duration', e.target.value)}
      className={inputBase}
      placeholder="e.g. 1.5 hours"
    />
  </div>
  <div className="space-y-2">
    <label className="text-xs font-medium text-slate-500">Location</label>
    <input
      value={day.location || ''}
      onChange={(e) => handleItineraryChange(i, 'location', e.target.value)}
      className={inputBase}
      placeholder="e.g. Egyptian Museum"
    />
  </div>
  <div className="space-y-2">
    <label className="text-xs font-medium text-slate-500">Latitude <span className="font-normal">(map pin)</span></label>
    <input
      type="number"
      inputMode="decimal"
      min="-90"
      max="90"
      step="any"
      value={day.coordinates?.lat ?? ''}
      onChange={(event) => handleItineraryCoordinateChange(i, 'lat', event.target.value)}
      className={inputBase}
      placeholder="e.g. 30.0478"
    />
  </div>
  <div className="space-y-2">
    <label className="text-xs font-medium text-slate-500">Longitude <span className="font-normal">(map pin)</span></label>
    <input
      type="number"
      inputMode="decimal"
      min="-180"
      max="180"
      step="any"
      value={day.coordinates?.lng ?? ''}
      onChange={(event) => handleItineraryCoordinateChange(i, 'lng', event.target.value)}
      className={inputBase}
      placeholder="e.g. 31.2336"
    />
  </div>
  <div className="rounded-lg border border-sky-100 bg-sky-50 px-3 py-2 text-xs leading-relaxed text-sky-900 lg:col-span-3">
    The customer route map is generated automatically. Add both coordinates only when this stage must mark an exact place; otherwise it is shown as approximate. Customer page views do not call a geocoder or a paid map API.
    {' '}
    <a
      href={`https://www.openstreetmap.org/search?query=${encodeURIComponent(day.location || 'Egypt')}`}
      target="_blank"
      rel="noopener noreferrer"
      className="font-semibold underline underline-offset-2"
    >
      Find the place on OpenStreetMap
    </a>
  </div>
  <div className="space-y-2 lg:col-span-3">
    <label className="text-xs font-medium text-slate-500">Includes <span className="font-normal">(one per line)</span></label>
    <textarea
      value={(day.includes || []).join('\n')}
      onChange={(e) => handleItineraryIncludesChange(i, e.target.value)}
      className={`${textareaBase} resize-none`}
      rows={2}
      placeholder={'Transfer\nGuided Tour\nEntry'}
    />
  </div>
</div>
                                                    <div className="mt-4 text-end">
                                                        <button
                                                            type="button"
                                                            disabled={formData.itinerary.length <= 1}
                                                            onClick={() => removeItineraryItem(i)}
                                                            className="inline-flex items-center gap-2 text-red-600 font-medium px-4 py-2 rounded-lg hover:bg-red-50 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                                                        >
                                                            <XCircle className="w-5 h-5" />
                                                            <span>Remove Step</span>
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                        <button 
                                            type="button" 
                                            onClick={addItineraryItem} 
                                            className="w-full flex items-center justify-center gap-2 px-4 py-4 text-sm font-semibold text-indigo-600 bg-gradient-to-r from-indigo-50 to-purple-50 border-2 border-dashed border-indigo-300 rounded-xl hover:from-indigo-100 hover:to-purple-100 hover:border-indigo-400 transition-all duration-200"
                                        >
                                            <Plus className="w-4 h-4" /> Add Step
                                        </button>
                                    </div>
                                )}

                                {/* Booking Options Tab */}
                                {activeTab === 'booking' && (
                                    <div className="space-y-6">
                                        <FormLabel icon={Settings}>Booking Options</FormLabel>
                                        <UnpricedOptionsWarning options={formData.bookingOptions} />
                                        
                                        {/* Booking Options Preview */}
                                        {formData.bookingOptions.length > 0 && (
                                            <div className="bg-gradient-to-br from-blue-50 to-indigo-50 p-6 rounded-xl border border-blue-200">
                                                <h4 className="text-lg font-semibold text-slate-800 mb-4 flex items-center gap-2">
                                                    <Eye className="h-5 w-5 text-blue-500" />
                                                    Preview - How customers see booking options
                                                </h4>
                                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                                    {formData.bookingOptions.map((option: BookingOption, index: number) => (
                                                        <div key={index} className="bg-white p-4 rounded-lg border border-slate-200 hover:border-blue-300 transition-all duration-200">
                                                            <div className="flex items-start justify-between mb-3">
                                                                <div className="flex-1">
                                                                    <h5 className="font-semibold text-slate-900 mb-1">
                                                                        {option.label || `Option ${index + 1}`}
                                                                    </h5>
                                                                    <div className="flex items-center gap-2 text-sm text-slate-500">
                                                                        <Users className="h-4 w-4" />
                                                                        <span>{option.type}</span>
                                                                    </div>
                                                                </div>
                                                                <div className="text-end">
                                                                    <div className="text-lg font-bold text-slate-900">
                                                                        {selectedCurrency.symbol}{option.price?.toFixed(2) || '0.00'}
                                                                    </div>
                                                                    <div className="text-xs text-slate-500">
                                                                        {bookingOptionUnitLabel(option.type)}
                                                                    </div>
                                                                </div>
                                                            </div>
                                                            <div className="pt-2 border-t border-slate-100">
                                                                <div className="flex items-center justify-center w-full py-2 bg-indigo-50 text-indigo-600 rounded-lg text-sm font-medium">
                                                                    Select Option
                                                                </div>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}

                                        {/* Booking Options Editor */}
                                        <div className="space-y-4">
                                            {formData.bookingOptions.map((option: BookingOption, index: number) => (
                                                <div 
                                                    key={index} 
                                                    className={`bg-white border rounded-xl overflow-hidden transition-all duration-200 ${
                                                        expandedOptionIndex === index ? 'border-indigo-500 shadow-lg' : 'border-slate-200 hover:border-indigo-300'
                                                    }`}
                                                >
                                                    {/* Option Header */}
                                                    <button 
                                                        type="button" 
                                                        aria-expanded={expandedOptionIndex === index}
                                                        onClick={() => toggleBookingOption(index)} 
                                                        className="bg-slate-50 w-full text-start px-6 py-4 border-b border-slate-200 flex items-center justify-between transition-colors hover:bg-slate-100"
                                                    >
                                                        <div className="flex items-center gap-3">
                                                            <div className="flex items-center justify-center w-8 h-8 bg-indigo-100 text-indigo-600 rounded-lg font-bold text-sm">
                                                                {index + 1}
                                                            </div>
                                                            <div>
                                                                <h5 className="font-semibold text-slate-900">
                                                                    {option.label || `Booking Option ${index + 1}`}
                                                                </h5>
                                                                <p className="text-sm text-slate-500">
                                                                    {option.type} - {selectedCurrency.symbol}{option.price?.toFixed(2) || '0.00'}
                                                                </p>
                                                            </div>
                                                        </div>
                                                        <ChevronDown className={`h-5 w-5 text-slate-500 transform transition-transform duration-200 ${expandedOptionIndex === index ? 'rotate-180' : ''}`} />
                                                    </button>
                                                    
                                                    {/* Option Configuration */}
                                                    <div className={`overflow-hidden transition-all duration-300 ${expandedOptionIndex === index ? 'max-h-none opacity-100' : 'max-h-0 opacity-0'}`}>
                                                        <div className="p-6 space-y-6">
                                                            <div className="flex flex-col gap-3 rounded-xl border border-indigo-100 bg-indigo-50/60 p-4 sm:flex-row sm:items-center">
                                                                <div className="min-w-0 flex-1">
                                                                    <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
                                                                        Option ID · RevenuePilot
                                                                    </p>
                                                                    <code className="mt-1 block break-all font-mono text-xs text-slate-700">
                                                                        {option.pricingKey || 'Assigned automatically when this tour is saved'}
                                                                    </code>
                                                                </div>
                                                                {option.pricingKey && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            void navigator.clipboard.writeText(option.pricingKey!);
                                                                            toast.success('Option ID copied');
                                                                        }}
                                                                        className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-3 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                                                                    >
                                                                        <Copy className="h-3.5 w-3.5" />
                                                                        Copy ID
                                                                    </button>
                                                                )}
                                                            </div>
                                                            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                                                <div className="space-y-2">
                                                                    <label className="block text-sm font-medium text-slate-700">Option Name *</label>
                                                                    <input 
                                                                        value={option.label || ''} 
                                                                        onChange={(e) => handleBookingOptionChange(index, 'label', e.target.value)}
                                                                        className={inputBase}
                                                                        placeholder="e.g., Standard Tour"
                                                                        required
                                                                    />
                                                                </div>

                                                                <div className="space-y-2">
                                                                    <label className="block text-sm font-medium text-slate-700">Pricing Type *</label>
                                                                    <div className="relative">
                                                                        <Users className="absolute start-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-slate-400" />
                                                                        <select 
                                                                            value={option.type || 'Per Person'} 
                                                                            onChange={(e) => handleBookingOptionChange(index, 'type', e.target.value)}
                                                                            className={`${inputBase} ps-10 appearance-none cursor-pointer`}
                                                                        >
                                                                            <option value="Per Person">Per Person</option>
                                                                            <option value="Per Group">Per Group</option>
                                                                            <option value="Per Couple">Per Couple</option>
                                                                            <option value="Per Family">Per Family (up to 4)</option>
                                                                        </select>
                                                                        <ChevronDown className="absolute end-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 pointer-events-none" />
                                                                    </div>
                                                                </div>

                                                                <div className="space-y-2">
                                                                    <label className="block text-sm font-medium text-slate-700">Price ({selectedCurrency.symbol}) *</label>
                                                                    <div className="relative">
                                                                        <CurrencyIcon className="absolute start-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-slate-400" />
                                                                        <input 
                                                                            type="number" 
                                                                            step="0.01"
                                                                            value={option.price || ''} 
                                                                            onChange={(e) => handleBookingOptionChange(index, 'price', parseFloat(e.target.value) || 0)}
                                                                            className={`${inputBase} ps-10`}
                                                                            placeholder="0.00"
                                                                            min="0"
                                                                            required
                                                                        />
                                                                    </div>
                                                                    <label className="flex items-center gap-2 pt-1 cursor-pointer">
                                                                        <input
                                                                            type="checkbox"
                                                                            checked={Boolean(option.applyTourDiscount)}
                                                                            onChange={(e) => handleBookingOptionChange(index, 'applyTourDiscount', e.target.checked)}
                                                                            className="w-4 h-4 text-indigo-600 border-slate-300 rounded focus:ring-indigo-500"
                                                                        />
                                                                        <span className="text-sm text-slate-700">
                                                                            Apply tour discount
                                                                            {formData.discountPercent ? ` (${formData.discountPercent}% off)` : ''}
                                                                        </span>
                                                                    </label>
                                                                </div>
                                                            </div>

                                                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                                                <div className="space-y-2">
                                                                    <label className="block text-sm font-medium text-slate-700" htmlFor={`option-${index}-duration`}>Duration (optional)</label>
                                                                    <input
                                                                        id={`option-${index}-duration`}
                                                                        type="text"
                                                                        maxLength={50}
                                                                        value={option.duration || ''}
                                                                        onChange={(e) => handleBookingOptionChange(index, 'duration', e.target.value)}
                                                                        className={inputBase}
                                                                        placeholder="e.g. 8 hours"
                                                                    />
                                                                    <p className="text-xs text-slate-500">Shown on this option at checkout. Leave blank to show nothing.</p>
                                                                </div>
                                                                <div className="space-y-2">
                                                                    <label className="block text-sm font-medium text-slate-700" htmlFor={`option-${index}-child-price`}>Child price ({selectedCurrency.symbol})</label>
                                                                    <input
                                                                        id={`option-${index}-child-price`}
                                                                        type="number"
                                                                        step="0.01"
                                                                        min="0"
                                                                        value={option.guestPrices?.child ?? ''}
                                                                        onChange={(event) => handleBookingOptionChange(index, 'guestPrices', {
                                                                            child: event.target.value,
                                                                            infant: option.guestPrices?.infant ?? '',
                                                                        })}
                                                                        className={inputBase}
                                                                        placeholder="Half the adult price"
                                                                    />
                                                                </div>
                                                                <div className="space-y-2">
                                                                    <label className="block text-sm font-medium text-slate-700" htmlFor={`option-${index}-infant-price`}>Infant price ({selectedCurrency.symbol})</label>
                                                                    <input
                                                                        id={`option-${index}-infant-price`}
                                                                        type="number"
                                                                        step="0.01"
                                                                        min="0"
                                                                        value={option.guestPrices?.infant ?? ''}
                                                                        onChange={(event) => handleBookingOptionChange(index, 'guestPrices', {
                                                                            child: option.guestPrices?.child ?? '',
                                                                            infant: event.target.value,
                                                                        })}
                                                                        className={inputBase}
                                                                        placeholder="Free"
                                                                    />
                                                                </div>
                                                            </div>
                                                            <p className="text-xs text-slate-500">
                                                                Adult follows the option price. Enter both child and infant prices to charge them for this option; leave both blank to keep the default (children half price, infants free).
                                                            </p>

                                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                                <div className="space-y-2">
                                                                    <label className="block text-sm font-medium text-slate-700">
                                                                        Minimum capacity{minCapacityRequired(option.type) ? ' *' : ''}
                                                                    </label>
                                                                    <input
                                                                        type="number"
                                                                        inputMode="numeric"
                                                                        min="1"
                                                                        max="100"
                                                                        step="1"
                                                                        value={option.minCapacity ?? ''}
                                                                        onChange={(e) => handleBookingOptionChange(index, 'minCapacity', e.target.value)}
                                                                        className={inputBase}
                                                                        placeholder={option.type === 'Per Couple' ? '2' : option.type === 'Per Family' ? '4' : option.type === 'Per Group' ? 'Required' : '1'}
                                                                        required={minCapacityRequired(option.type)}
                                                                    />
                                                                    <p className="text-xs text-slate-500">
                                                                        {isUnitPricedType(option.type)
                                                                            ? 'Guests one priced unit covers. Larger parties are billed in whole units.'
                                                                            : 'Smallest party this option can be booked for.'}
                                                                    </p>
                                                                </div>
                                                                <div className="space-y-2">
                                                                    <label className="block text-sm font-medium text-slate-700">Maximum capacity</label>
                                                                    <input
                                                                        type="number"
                                                                        inputMode="numeric"
                                                                        min="1"
                                                                        max="1000"
                                                                        step="1"
                                                                        value={option.maxCapacity ?? ''}
                                                                        onChange={(e) => handleBookingOptionChange(index, 'maxCapacity', e.target.value)}
                                                                        className={inputBase}
                                                                        placeholder="No limit"
                                                                    />
                                                                    <p className="text-xs text-slate-500">Largest party allowed on one booking of this option.</p>
                                                                </div>
                                                            </div>

                                                            <div className="space-y-2">
                                                                <label className="block text-sm font-medium text-slate-700">Description</label>
                                                                <textarea
                                                                    value={option.description || ''}
                                                                    onChange={(e) => handleBookingOptionChange(index, 'description', e.target.value)}
                                                                    rows={3}
                                                                    className={textareaBase}
                                                                    placeholder="Describe what's included in this option..."
                                                                />
                                                            </div>

                                                            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                                                                <div>
                                                                    <h6 className="text-sm font-semibold text-slate-800">Available time slots</h6>
                                                                    <p className="text-xs text-slate-500">
                                                                        Choose the universal slots this option uses. Leave the price blank to inherit this option&apos;s base price. Child and infant inherit the option&apos;s guest prices.
                                                                    </p>
                                                                </div>
                                                                {(formData.availability.slots || []).length === 0 ? (
                                                                    <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                                                                        Add at least one time slot under Pricing &amp; Details first.
                                                                    </p>
                                                                ) : (
                                                                    <div className="space-y-2">
                                                                        {(formData.availability.slots || []).map((slot) => {
                                                                            const selectedSlot = (option.timeSlots || []).find((entry) => entry.time === slot.time);
                                                                            const isSelected = Boolean(selectedSlot);
                                                                            return (
                                                                                <div key={slot.time} className="grid grid-cols-[auto_1fr] items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-[auto_minmax(0,1fr)_repeat(3,minmax(7rem,0.6fr))]">
                                                                                    <input
                                                                                        type="checkbox"
                                                                                        checked={isSelected}
                                                                                        onChange={() => handleBookingOptionSlotToggle(index, slot)}
                                                                                        aria-label={`Use ${slot.time} for ${option.label || `option ${index + 1}`}`}
                                                                                        className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                                                                                    />
                                                                                    <div className="min-w-0">
                                                                                        <p className="font-semibold text-slate-800">{slot.time}</p>
                                                                                        <p className="text-xs text-slate-500">Capacity {slot.capacity}</p>
                                                                                    </div>
                                                                                    <div className="col-span-2 sm:col-span-1">
                                                                                        <label className="mb-1 block text-xs font-medium text-slate-500" htmlFor={`option-${index}-slot-${slot.time}-price`}>Adult</label>
                                                                                        <input
                                                                                            id={`option-${index}-slot-${slot.time}-price`}
                                                                                            type="number"
                                                                                            min="0"
                                                                                            step="0.01"
                                                                                            disabled={!isSelected}
                                                                                            value={selectedSlot?.price ?? ''}
                                                                                            onChange={(event) => handleBookingOptionSlotPrice(index, slot.time, event.target.value)}
                                                                                            className={`${inputBase} disabled:cursor-not-allowed disabled:bg-slate-100`}
                                                                                            placeholder={`Use ${selectedCurrency.symbol}${option.price || 0}`}
                                                                                        />
                                                                                    </div>
                                                                                    {(['child', 'infant'] as const).map((guest) => (
                                                                                        <div key={guest} className="col-span-2 sm:col-span-1">
                                                                                            <label className="mb-1 block text-xs font-medium capitalize text-slate-500" htmlFor={`option-${index}-slot-${slot.time}-${guest}`}>{guest}</label>
                                                                                            <input
                                                                                                id={`option-${index}-slot-${slot.time}-${guest}`}
                                                                                                type="number"
                                                                                                min="0"
                                                                                                step="0.01"
                                                                                                disabled={!isSelected}
                                                                                                value={selectedSlot?.guestPrices?.[guest] ?? ''}
                                                                                                onChange={(event) => handleBookingOptionSlotGuestPrice(index, slot.time, guest, event.target.value)}
                                                                                                className={`${inputBase} disabled:cursor-not-allowed disabled:bg-slate-100`}
                                                                                                placeholder={`Use ${guest} base`}
                                                                                            />
                                                                                        </div>
                                                                                    ))}
                                                                                </div>
                                                                            );
                                                                        })}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    
                                                    <div className={`p-4 border-t border-slate-200 flex items-center justify-between ${expandedOptionIndex !== index ? 'hidden' : ''}`}>
                                                        <button
                                                            type="button"
                                                            onClick={() => saveIndividualBookingOption(index)}
                                                            className="inline-flex items-center gap-2 text-indigo-600 font-medium px-4 py-2 rounded-lg hover:bg-indigo-50 transition-colors"
                                                        >
                                                            <Check className="h-5 w-5" />
                                                            <span>Save Option</span>
                                                        </button>
                                                        
                                                        <button
                                                            type="button"
                                                            disabled={formData.bookingOptions.length <= 1}
                                                            onClick={() => removeBookingOption(index)}
                                                            className="inline-flex items-center gap-2 text-red-600 font-medium px-4 py-2 rounded-lg hover:bg-red-50 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                                                        >
                                                            <XCircle className="h-5 w-5" />
                                                            <span>Remove Option</span>
                                                        </button>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>

                                        <button 
                                            type="button" 
                                            onClick={addBookingOption} 
                                            className="w-full flex items-center justify-center gap-3 px-6 py-4 text-sm font-semibold text-indigo-600 bg-gradient-to-r from-indigo-50 to-purple-50 border-2 border-dashed border-indigo-300 rounded-xl hover:from-indigo-100 hover:to-purple-100 hover:border-indigo-400 transition-all duration-200"
                                        >
                                            <Plus className="h-5 w-5" /> 
                                            Add Booking Option
                                        </button>
                                    </div>
                                )}

                                {/* Add-ons Tab */}
                                {activeTab === 'addons' && (
                                    <div className="space-y-6">
                                        <div className="flex flex-wrap items-start justify-between gap-3">
                                            <div>
                                                <FormLabel icon={Zap}>Tour Add-on Groups</FormLabel>
                                                <p className="mt-1 text-sm text-slate-500">Show the right optional extras for all or selected booking options.</p>
                                            </div>
                                            <button type="button" onClick={() => addAddOn()} className="inline-flex items-center gap-2 rounded-xl bg-green-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-green-700">
                                                <Plus className="h-4 w-4" /> Create add-on group
                                            </button>
                                        </div>

                                        {addOnGroups.map((group, groupIndex) => {
                                            const expanded = expandedAddOnGroupKey === group.key;
                                            const appliesToAll = group.bookingOptionKeys.length === 0;
                                            return (
                                                <section key={group.key} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" data-testid={`addon-group-${groupIndex + 1}`}>
                                                    <div className="flex items-center gap-3 bg-slate-50 px-5 py-4">
                                                        <button type="button" onClick={() => setExpandedAddOnGroupKey(expanded ? null : group.key)} className="flex min-w-0 flex-1 items-center gap-3 text-start" aria-expanded={expanded}>
                                                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-green-100 font-bold text-green-700">{groupIndex + 1}</span>
                                                            <span className="min-w-0">
                                                                <span className="block truncate font-semibold text-slate-900">{group.title.trim() || `Add-on Group ${groupIndex + 1}`}</span>
                                                                <span className="block text-xs text-slate-500">{group.entries.length} add-on{group.entries.length === 1 ? '' : 's'} · {appliesToAll ? 'All booking options' : `${group.bookingOptionKeys.length} selected option${group.bookingOptionKeys.length === 1 ? '' : 's'}`}</span>
                                                            </span>
                                                            <ChevronDown className={`ms-auto h-5 w-5 text-slate-500 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                                                        </button>
                                                        <button type="button" onClick={() => removeAddOnGroup(group.key)} className="rounded-lg p-2 text-red-500 hover:bg-red-50" aria-label={`Remove ${group.title || `Add-on Group ${groupIndex + 1}`}`}><XCircle className="h-5 w-5" /></button>
                                                    </div>

                                                    {expanded && (
                                                        <div className="space-y-5 border-t border-slate-200 p-5">
                                                            <div className="grid gap-5 lg:grid-cols-2">
                                                                <div className="space-y-2">
                                                                    <label className="block text-sm font-medium text-slate-700" htmlFor={`addon-group-${groupIndex}-title`}>Group title <span className="font-normal text-slate-400">(optional)</span></label>
                                                                    <input id={`addon-group-${groupIndex}-title`} value={group.title} onChange={(event) => updateAddOnGroup(group.key, { groupTitle: event.target.value })} className={inputBase} placeholder={`Add-on Group ${groupIndex + 1}`} />
                                                                </div>
                                                                <fieldset className="space-y-3">
                                                                    <legend className="text-sm font-medium text-slate-700">Available with</legend>
                                                                    <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-slate-200 px-4">
                                                                        <input type="radio" name={`addon-group-${groupIndex}-scope`} checked={appliesToAll} onChange={() => updateAddOnGroup(group.key, { bookingOptionKeys: [] })} />
                                                                        <span className="text-sm font-medium text-slate-700">All booking options</span>
                                                                    </label>
                                                                    <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-slate-200 px-4">
                                                                        <input type="radio" name={`addon-group-${groupIndex}-scope`} checked={!appliesToAll} onChange={() => updateAddOnGroup(group.key, { bookingOptionKeys: [formData.bookingOptions[0]?.id || ''].filter(Boolean) })} />
                                                                        <span className="text-sm font-medium text-slate-700">Selected booking options</span>
                                                                    </label>
                                                                    {!appliesToAll && (
                                                                        <div className="grid gap-2 sm:grid-cols-2">
                                                                            {formData.bookingOptions.map((option, optionIndex) => {
                                                                                const key = option.id || '';
                                                                                const checked = Boolean(key && group.bookingOptionKeys.includes(key));
                                                                                return (
                                                                                    <label key={key || optionIndex} className="flex cursor-pointer items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
                                                                                        <input type="checkbox" checked={checked} onChange={(event) => updateAddOnGroup(group.key, { bookingOptionKeys: event.target.checked ? [...group.bookingOptionKeys, key] : group.bookingOptionKeys.filter((value) => value !== key) })} />
                                                                                        {option.label.trim() || `Booking option ${optionIndex + 1}`}
                                                                                    </label>
                                                                                );
                                                                            })}
                                                                        </div>
                                                                    )}
                                                                </fieldset>
                                                            </div>

                                                            {group.entries.map(({ addOn, index }, addOnIndex) => (
                                                                <div key={addOn._id || `${group.key}-${index}`} className="rounded-xl border border-slate-200 p-5">
                                                                    <div className="mb-4 flex items-center justify-between">
                                                                        <h5 className="font-semibold text-slate-900">Add-on {addOnIndex + 1}</h5>
                                                                        <button type="button" onClick={() => removeAddOn(index)} className="rounded-lg p-2 text-red-500 hover:bg-red-50" aria-label={`Remove add-on ${addOnIndex + 1}`}><XCircle className="h-5 w-5" /></button>
                                                                    </div>
                                                                    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-5">
                                                                        <div className="space-y-2">
                                                                            <label className="block text-sm font-medium text-slate-700" htmlFor={`addon-${index}-name`}>Add-on name *</label>
                                                                            <input id={`addon-${index}-name`} value={addOn.name || ''} onChange={(event) => handleAddOnChange(index, 'name', event.target.value)} className={inputBase} placeholder="e.g., Professional Photography" required />
                                                                        </div>
                                                                        <div className="space-y-2">
                                                                            <label className="block text-sm font-medium text-slate-700" htmlFor={`addon-${index}-price`}>Price ({selectedCurrency.symbol}) *</label>
                                                                            <div className="relative">
                                                                                <CurrencyIcon className="absolute start-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-slate-400" />
                                                                                <input id={`addon-${index}-price`} type="number" step="0.01" min="0" value={addOn.price ?? ''} onChange={(event) => handleAddOnChange(index, 'price', event.target.value === '' ? 0 : Number(event.target.value))} className={`${inputBase} ps-10`} placeholder="0.00" required />
                                                                            </div>
                                                                        </div>
                                                                        <div className="space-y-2">
                                                                            <label className="block text-sm font-medium text-slate-700" htmlFor={`addon-${index}-max-quantity`}>Maximum units</label>
                                                                            <input
                                                                                id={`addon-${index}-max-quantity`}
                                                                                type="number"
                                                                                min="1"
                                                                                max="50"
                                                                                step="1"
                                                                                value={addOn.maxQuantity ?? ''}
                                                                                onChange={(event) => handleAddOnChange(index, 'maxQuantity', event.target.value === '' ? undefined : Number(event.target.value))}
                                                                                className={inputBase}
                                                                                placeholder={addOn.pricingMethod === 'per_person' ? 'Paying guests' : '1'}
                                                                            />
                                                                            <p className="text-xs text-slate-500">Blank means all paying guests per person, or one unit per booking.</p>
                                                                        </div>
                                                                        <div className="space-y-2">
                                                                            <label className="block text-sm font-medium text-slate-700" htmlFor={`addon-${index}-pricing-method`}>Pricing method *</label>
                                                                            <select id={`addon-${index}-pricing-method`} value={addOn.pricingMethod || 'per_unit'} onChange={(event) => handleAddOnChange(index, 'pricingMethod', event.target.value)} className={`${inputBase} appearance-none cursor-pointer`}>
                                                                                <option value="per_unit">Per unit — price × selected quantity</option>
                                                                                <option value="per_person">Per person — price × each guest</option>
                                                                            </select>
                                                                            <p className="text-xs text-slate-500">
                                                                                {addOn.pricingMethod === 'per_person'
                                                                                    ? 'Charged once per paying guest (adults + children; infants free).'
                                                                                    : 'Charged for each selected unit.'}
                                                                            </p>
                                                                        </div>
                                                                        <div className="space-y-2">
                                                                            <label className="block text-sm font-medium text-slate-700" htmlFor={`addon-${index}-category`}>Category</label>
                                                                            <select id={`addon-${index}-category`} value={addOn.category || 'Experience'} onChange={(event) => handleAddOnChange(index, 'category', event.target.value)} className={`${inputBase} appearance-none cursor-pointer`}>
                                                                                <option value="Experience">Experience</option>
                                                                                <option value="Photography">Photography</option>
                                                                                <option value="Transport">Transport</option>
                                                                                <option value="Food">Food &amp; Drink</option>
                                                                            </select>
                                                                        </div>
                                                                    </div>
                                                                    <div className="mt-5 space-y-2">
                                                                        <label className="block text-sm font-medium text-slate-700" htmlFor={`addon-${index}-description`}>Description <span className="font-normal text-slate-400">(optional)</span></label>
                                                                        <textarea id={`addon-${index}-description`} value={addOn.description || ''} onChange={(event) => handleAddOnChange(index, 'description', event.target.value)} className={textareaBase} rows={3} placeholder="Describe what this add-on includes and why customers would want it..." />
                                                                    </div>
                                                                </div>
                                                            ))}

                                                            <button type="button" onClick={() => addAddOn(group.key)} className="inline-flex items-center gap-2 rounded-xl border border-dashed border-green-300 px-4 py-2.5 text-sm font-semibold text-green-700 hover:bg-green-50"><Plus className="h-4 w-4" /> Add another add-on</button>
                                                        </div>
                                                    )}
                                                </section>
                                            );
                                        })}

                                        {addOnGroups.length === 0 && (
                                            <div className="rounded-2xl border-2 border-dashed border-slate-200 py-10 text-center text-slate-500">
                                                <Zap className="mx-auto mb-3 h-10 w-10 text-slate-300" />
                                                <p>No add-on groups yet. Create a group to configure optional extras.</p>
                                            </div>
                                        )}
                                    </div>
                                )}

                                {/* Settings Tab */}
                                {activeTab === 'settings' && (
                                    <div className="space-y-6">
                                        <FormLabel icon={Settings}>Tour Settings</FormLabel>
                                        
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                            <div className="space-y-4">
                                                <div className="flex items-center gap-3 p-4 bg-gradient-to-r from-yellow-50 to-amber-50 border border-yellow-200 rounded-xl">
                                                    <input
                                                        type="checkbox"
                                                        id="isFeatured"
                                                        name="isFeatured"
                                                        checked={formData.isFeatured}
                                                        onChange={handleChange}
                                                        className="w-5 h-5 text-yellow-600 bg-gray-100 border-gray-300 rounded focus:ring-yellow-500"
                                                    />
                                                    <div className="flex items-center gap-2">
                                                        <Star className="h-5 w-5 text-yellow-500" />
                                                        <div>
                                                            <label htmlFor="isFeatured" className="text-sm font-semibold text-slate-700">Featured Tour</label>
                                                            <p className="text-xs text-slate-500">Show this tour in homepage featured carousel</p>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="space-y-4">
                                                <div className="flex items-center gap-3 p-4 bg-gradient-to-r from-green-50 to-emerald-50 border border-green-200 rounded-xl">
                                                    <input
                                                        type="checkbox"
                                                        id="isPublished"
                                                        name="isPublished"
                                                        checked={formData.isPublished}
                                                        onChange={handleChange}
                                                        className="w-5 h-5 text-green-600 bg-gray-100 border-gray-300 rounded focus:ring-green-500"
                                                    />
                                                    <div className="flex items-center gap-2">
                                                        {formData.isPublished ? (
                                                            <Eye className="h-5 w-5 text-green-500" />
                                                        ) : (
                                                            <Eye className="h-5 w-5 text-red-500" />
                                                        )}
                                                        <div>
                                                            <label htmlFor="isPublished" className="text-sm font-semibold text-slate-700">Published</label>
                                                            <p className="text-xs text-slate-500">Make this tour visible to customers</p>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Tour Status Summary */}
                                        <div className="bg-gradient-to-br from-slate-50 to-slate-100 p-6 rounded-xl border border-slate-200">
                                            <h4 className="text-lg font-semibold text-slate-800 mb-4 flex items-center gap-2">
                                                <Info className="h-5 w-5 text-slate-500" />
                                                Tour Summary
                                            </h4>
                                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
                                                <div className="flex items-center gap-2">
                                                    <Calendar className="h-4 w-4 text-indigo-500" />
                                                    <span className="text-slate-600">Duration:</span>
                                                    <span className="font-medium text-slate-900">{formData.duration || 'Not set'}</span>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <CurrencyIcon className="h-4 w-4 text-green-500" />
                                                    <span className="text-slate-600">Price:</span>
                                                    <span className="font-medium text-slate-900">
                                                        {selectedCurrency.symbol}{formData.discountPrice || '0.00'}
                                                    </span>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <Users className="h-4 w-4 text-blue-500" />
                                                    <span className="text-slate-600">Max Group:</span>
                                                    <span className="font-medium text-slate-900">{formData.maxGroupSize || 10}</span>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <Camera className="h-4 w-4 text-purple-500" />
                                                    <span className="text-slate-600">Images:</span>
                                                    <span className="font-medium text-slate-900">
                                                        {(formData.image ? 1 : 0) + (formData.images?.length || 0)}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Validation Status */}
                                        <div className="space-y-3">
                                            <h5 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                                                <HelpCircle className="h-4 w-4 text-indigo-500" />
                                                Form Validation
                                            </h5>
                                            <div className="space-y-2">
                                                {[
                                                    { field: 'title', label: 'Title', value: formData.title },
                                                    { field: 'description', label: 'Description', value: formData.description },
                                                    { field: 'duration', label: 'Duration', value: formData.duration },
                                                    { field: 'discountPrice', label: 'Price', value: formData.discountPrice },
                                                    { field: 'destination', label: 'Destination', value: formData.destination },
                                                    { field: 'category', label: 'Category', value: formData.category?.length },
                                                ].map((item) => (
                                                    <div key={item.field} className="flex items-center gap-2 text-sm">
                                                        {item.value ? (
                                                            <Check className="h-4 w-4 text-green-500" />
                                                        ) : (
                                                            <X className="h-4 w-4 text-red-500" />
                                                        )}
                                                        <span className={`${item.value ? 'text-slate-600' : 'text-red-600'}`}>
                                                            {item.label} {item.value ? '✓' : '(required)'}
                                                        </span>
                                                    </div>
                                                ))}
                                            </div>
                                    </div>
                                    </div>
                                )}

                                {/* Translations Tab */}
                                {activeTab === 'translations' && (
                                    <div className="space-y-6">
                                        <TourTranslationHelp isDraft={!tourToEdit?._id} />
                                        <TranslationEditor
                                            fields={tourTranslationFields}
                                            value={formData.translations || {}}
                                            onChange={(translations) =>
                                                setFormData(prev => ({ ...prev, translations }))
                                            }
                                            modelType="tour"
                                            entityId={tourToEdit?._id as string}
                                            sourceDraft={{
                                                ...formData,
                                                imageMetadata: ensureImageMetadata(
                                                    formData.imageMetadata,
                                                    [formData.image, ...formData.images].filter(Boolean),
                                                ),
                                            }}
                                        />
                                        <TourStructuredTranslationEditor
                                            value={formData.translations || {}}
                                            onChange={(translations) =>
                                                setFormData(prev => ({ ...prev, translations }))
                                            }
                                            itinerary={formData.itinerary}
                                            faqs={formData.faqs}
                                            bookingOptions={formData.bookingOptions}
                                            addOns={formData.addOns}
                                            imageMetadata={ensureImageMetadata(
                                                formData.imageMetadata,
                                                [formData.image, ...formData.images].filter(Boolean),
                                            )}
                                        />
                                    </div>
                                )}

                                {/* SEO Tab */}
                                {activeTab === 'seo' && (
                                    <div className="space-y-6">
                                        <FormLabel icon={Globe}>SEO Settings</FormLabel>
                                        <div className="space-y-3">
                                            <FormLabel icon={Tag}>Meta Title</FormLabel>
                                            <input 
                                                name="metaTitle" 
                                                value={formData.metaTitle} 
                                                onChange={handleChange} 
                                                className={inputBase} 
                                                placeholder="e.g., Unforgettable Amsterdam Canal Cruise | Book Now" 
                                            />
                                            <SmallHint>The meta title is crucial for SEO and appears in browser tabs and search results.</SmallHint>
                                        </div>
                                        <div className="space-y-3">
                                            <FormLabel icon={FileText}>Meta Description</FormLabel>
                                            <textarea 
                                                name="metaDescription" 
                                                value={formData.metaDescription} 
                                                onChange={handleChange} 
                                                rows={3} 
                                                className={textareaBase} 
                                                placeholder="Briefly describe your tour for search engines." 
                                            />
                                            <SmallHint>A well-written meta description can significantly improve click-through rates from search results.</SmallHint>
                                        </div>
                                        <div className="space-y-3">
                                            <FormLabel icon={Tag}>Keywords (comma separated)</FormLabel>
                                            <input 
                                                name="keywords" 
                                                value={formData.keywords} 
                                                onChange={handleChange} 
                                                className={inputBase} 
                                                placeholder="e.g., amsterdam, canal cruise, sightseeing" 
                                            />
                                            <SmallHint>Keywords help search engines understand what your tour is about.</SmallHint>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </form>

                        {/* Panel Footer */}
                        <div className={`p-8 border-t border-slate-200 bg-gradient-to-r from-slate-50 to-white ${fullPage ? 'rounded-b-2xl' : ''}`}>
                            {activeTab !== 'booking' && (
                                <UnpricedOptionsWarning options={formData.bookingOptions} className="mb-4" />
                            )}
                            <div className="flex items-center gap-4">
                                <button
                                    type="button"
                                    onClick={() => fullPage ? router.push(toursListAddress()) : setIsPanelOpen(false)}
                                    className="flex-1 px-6 py-3 text-slate-700 font-semibold border border-slate-300 rounded-xl hover:bg-slate-50 transition-all duration-200"
                                >
                                    Cancel
                                </button>
                                <button 
                                    type="submit" 
                                    onClick={handleSubmit} 
                                    disabled={
                                        isSubmitting || 
                                        isUploading || 
                                        (!isCutoffOnlyChange && (!formData.title?.trim() ||
                                        !formData.description?.trim() ||
                                        !formData.duration?.trim() ||
                                        !formData.discountPrice ||
                                        !formData.destination ||
                                        !formData.category?.length))
                                    }
                                    className="flex-1 inline-flex justify-center items-center gap-3 px-6 py-3 text-white font-bold bg-gradient-to-r from-indigo-600 to-purple-600 rounded-xl hover:from-indigo-700 hover:to-purple-700 transition-all duration-200 shadow-lg disabled:opacity-50 disabled:cursor-not-allowed transform hover:scale-105 active:scale-95 disabled:transform-none"
                                >
                                    {isSubmitting ? (
                                        <>
                                            <Loader2 className="h-5 w-5 animate-spin" />
                                            <span>Saving...</span>
                                        </>
                                    ) : (
                                        <>
                                            <Check className="h-5 w-5" />
                                            <span>{tourToEdit ? 'Update Tour' : 'Create Tour'}</span>
                                        </>
                                    )}
                                </button>
                            </div>
                            
                            {/* Validation Message */}
                            {!isCutoffOnlyChange && (!formData.title?.trim() || !formData.description?.trim() || !formData.duration?.trim() || !formData.discountPrice || !formData.destination || !formData.category?.length) && (
                                <div className="flex items-start gap-2 mt-4 p-3 bg-amber-50 border border-amber-200 rounded-xl">
                                    <HelpCircle className="h-4 w-4 text-amber-600 mt-0.5 flex-shrink-0" />
                                    <div>
                                        <p className="text-xs text-amber-700 font-medium">Missing required fields:</p>
                                        <p className="text-xs text-amber-600 mt-1">
                                            Please fill in all required fields marked with (*) before saving.
                                        </p>
                                    </div>
                                </div>
                            )}

                            {/* Save Progress Indicator */}
                            {tourToEdit && (
                                <div className="mt-4 text-center text-xs text-slate-500">
                                    Changes are automatically saved when you click "Update Tour"
                                </div>
                            )}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
