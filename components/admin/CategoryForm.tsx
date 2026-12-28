'use client';

import React, { useState, useEffect, useCallback } from 'react';
import CouldNotLoad from '@/components/admin/CouldNotLoad';
import { withoutNames } from '@/lib/admin/pickedNames';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import {
    Loader2, X, Plus, Check, ChevronDown, Camera, Grid3x3, Info, Globe,
    UploadCloud, Trash2, Eye, Tag, FileText, Sparkles, ArrowLeft,
    Minus, HelpCircle, Palette, LayoutGrid
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import Image from 'next/image';
import TranslationEditor from '@/components/admin/TranslationEditor';
import ContentStructuredTranslationEditor from '@/components/admin/ContentStructuredTranslationEditor';
import { categoryTranslationFields, normalizeTranslations } from '@/lib/i18n/translationFields';
import { URL_TYPE_LABELS, contentPath, selectableUrlTypes, type UrlType } from '@/lib/content/contentUrl';
import ImageSeoFields from '@/components/admin/ImageSeoFields';
import { FaqEditor, TravelTipsEditor } from '@/components/admin/StructuredContentEditor';
import { uploadImageFiles } from '@/lib/admin/uploadImages';
import { ensureImageMetadata } from '@/lib/content/imageMetadata';
import type { ContentFaq, ContentTravelTip, ImageMetadata } from '@/types';
import ContentNavigationFields from '@/components/admin/ContentNavigationFields';
import type { ParentPageValue } from '@/lib/content/contentNavigation';
import { PAGE_TEMPLATES, PAGE_TEMPLATE_LABELS, normalizePageTemplate, type PageTemplate } from '@/lib/content/pageTemplate';
import { useAdminTenant } from '@/contexts/AdminTenantContext';
import PageTypeConversionActions from '@/app/admin/pages/PageTypeConversionActions';
import ListingPicker, { type PickerOption } from '@/components/admin/ListingPicker';
import { normalizeCategoryKeywords } from '@/lib/content/categoryKeywords';

interface CategoryFormData {
  name: string;
  slug: string;
  pageTemplate: PageTemplate;
  urlType: UrlType;
  breadcrumbLabel: string;
  parentPage: ParentPageValue | null;
  cityDestination: string;
  description: string;
  longDescription: string;
  heroImage: string;
  images: string[];
  imageMetadata: ImageMetadata[];
  highlights: string[];
  features: string[];
  faqs: ContentFaq[];
  travelTips: ContentTravelTip[];
  popularDestinationIds: string[];
  linkedPageIds: string[];
  linkedCategoryIds: string[];
  linkedPagesTitle: string;
  linkedPagesSubtitle: string;
  metaTitle: string;
  metaDescription: string;
  keywords: string[];
  color: string;
  icon: string;
  order: number;
  isPublished: boolean;
  featured: boolean;
  translations: Record<string, Record<string, unknown>>;
}

interface CategoryFormProps {
  categoryId?: string;
}

const defaultFormData: CategoryFormData = {
  name: '',
  slug: '',
  pageTemplate: 'classic',
  urlType: 'direct',
  breadcrumbLabel: '',
  parentPage: null,
  cityDestination: '',
  description: '',
  longDescription: '',
  heroImage: '',
  images: [],
  imageMetadata: [],
  highlights: [],
  features: [],
  faqs: [],
  travelTips: [],
  popularDestinationIds: [],
  linkedPageIds: [],
  linkedCategoryIds: [],
  linkedPagesTitle: '',
  linkedPagesSubtitle: '',
  metaTitle: '',
  metaDescription: '',
  keywords: [],
  color: '#3B82F6',
  icon: '',
  order: 0,
  isPublished: true,
  featured: false,
  translations: {},
};

// Helper Components
const FormLabel = ({ children, icon: Icon, required = false }: {
  children: React.ReactNode;
  icon?: LucideIcon;
  required?: boolean;
}) => (
  <div className="flex items-center gap-2 mb-3">
    {Icon && <Icon className="h-4 w-4 text-indigo-500" />}
    <label className="text-sm font-semibold text-slate-700">
      {children}
      {required && <span className="text-red-500 text-xs ml-1">*</span>}
    </label>
  </div>
);

const SmallHint = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
  <p className={`mt-2 text-xs text-slate-500 ${className}`}>{children}</p>
);

const inputBase = "block w-full px-4 py-3 border border-slate-300 rounded-xl shadow-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent sm:text-sm disabled:bg-slate-50 disabled:cursor-not-allowed transition-all duration-200 font-medium text-slate-700";
const textareaBase = "block w-full px-4 py-3 border border-slate-300 rounded-xl shadow-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent sm:text-sm disabled:bg-slate-50 disabled:cursor-not-allowed transition-all duration-200 font-medium text-slate-700 resize-vertical min-h-[100px]";

export default function CategoryForm({ categoryId }: CategoryFormProps) {
  const router = useRouter();
  const { selectedTenantId } = useAdminTenant();
  const [entityTenantId, setEntityTenantId] = useState('');
  const activeTenantId = entityTenantId || (selectedTenantId !== 'all' ? selectedTenantId : '');
  const [selectedPages, setSelectedPages] = useState<PickerOption[]>([]);
  const isPanelOpen = true;
  const [isSlugManuallyEdited, setIsSlugManuallyEdited] = useState(false);
  const [activeTab, setActiveTab] = useState('basic');
  // The urlType the category was loaded with — keeps a legacy shape selectable
  // for that record while new categories only ever offer Direct.
  const [savedUrlType, setSavedUrlType] = useState<string | null>(null);
  
  const [formData, setFormData] = useState<CategoryFormData>(defaultFormData);
  const [keywordDraft, setKeywordDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pageFailed, setPageFailed] = useState(false);
  const [listsFailed, setListsFailed] = useState(false);
  const [listsAsked, setListsAsked] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const [destinations, setDestinations] = useState<Array<{ _id: string; name: string; slug?: string }>>([]);

  useEffect(() => {
    let cancelled = false;
    if (!activeTenantId) return;
    fetch(`/api/admin/tours/destinations?tenantId=${encodeURIComponent(activeTenantId)}`)
      .then((response) => response.json())
      .then((data) => {
        if (!data.success || !Array.isArray(data.data)) throw new Error('not loaded');
        if (!cancelled) {
          setDestinations(data.data.map((destination: { _id: unknown; name?: unknown; slug?: unknown }) => ({
            _id: String(destination._id),
            name: String(destination.name || 'Untitled destination'),
            slug: destination.slug ? String(destination.slug) : undefined,
          })));
        }
      })
      .catch(() => { if (!cancelled) setListsFailed(true); });
    return () => { cancelled = true; };
  }, [activeTenantId, listsAsked]);

  const fetchCategoryData = useCallback(async () => {
    if (!categoryId) return;
    
    setLoading(true);
    try {
      const response = await fetch(`/api/categories/${categoryId}`);
      const data = await response.json();
      
      if (data.success) {
        const category = data.data;
        setEntityTenantId(String(category.tenantId || ''));

        setSavedUrlType((category.urlType as UrlType) || 'default');
        setFormData({
          name: category.name || '',
          slug: category.slug || '',
          pageTemplate: normalizePageTemplate(category.pageTemplate),
          urlType: (category.urlType as UrlType) || 'default',
          breadcrumbLabel: category.breadcrumbLabel || '',
          parentPage: category.parentPage || null,
          cityDestination: category.cityDestination
            ? String((category.cityDestination as { _id?: unknown })._id || category.cityDestination)
            : '',
          description: category.description || '',
          longDescription: category.longDescription || '',
          heroImage: category.heroImage || '',
          images: Array.isArray(category.images) ? category.images : [],
          imageMetadata: ensureImageMetadata(
            category.imageMetadata,
            [category.heroImage || '', ...(category.images || [])],
          ),
          highlights: Array.isArray(category.highlights) ? category.highlights : [],
          features: Array.isArray(category.features) ? category.features : [],
          faqs: Array.isArray(category.faqs) ? category.faqs : [],
          travelTips: Array.isArray(category.travelTips) ? category.travelTips : [],
          popularDestinationIds: Array.isArray(category.popularDestinationIds) ? category.popularDestinationIds.map(String) : [],
          linkedPageIds: Array.isArray(category.linkedPageIds) ? category.linkedPageIds.map(String) : [],
          linkedCategoryIds: Array.isArray(category.linkedCategoryIds) ? category.linkedCategoryIds.map(String) : [],
          linkedPagesTitle: category.linkedPagesTitle || '',
          linkedPagesSubtitle: category.linkedPagesSubtitle || '',
          metaTitle: category.metaTitle || '',
          metaDescription: category.metaDescription || '',
          keywords: Array.isArray(category.keywords) ? category.keywords : [],
          color: category.color || '#3B82F6',
          icon: category.icon || '',
          order: category.order || 0,
          isPublished: category.isPublished !== false,
          featured: category.featured || false,
          translations: normalizeTranslations(category.translations),
        });
        setKeywordDraft('');

        // Show the saved curation in the picker, in the stored order, so an
        // editor opening the tab sees what is live rather than an empty box.
        const linkedRefIds = [
          ...(Array.isArray(category.linkedPageIds) ? category.linkedPageIds.map(String) : []),
          ...(Array.isArray(category.linkedCategoryIds) ? category.linkedCategoryIds.map(String) : []),
        ];
        if (linkedRefIds.length > 0 && activeTenantId) {
          fetch(`/api/admin/pages/options?kind=pages&ids=${linkedRefIds.join(',')}&tenantId=${encodeURIComponent(activeTenantId)}`)
            .then((res) => res.json())
            .then((json) => {
              if (!json.success) throw new Error('not loaded');
              const byId = new Map((json.data as PickerOption[]).map((option) => [option.id, option]));
              setSelectedPages(linkedRefIds.map((refId) => byId.get(refId)).filter(Boolean) as PickerOption[]);
            })
            .catch(() => setSelectedPages([
              ...withoutNames((category.linkedPageIds ?? []).map(String), 'Page'),
              ...withoutNames((category.linkedCategoryIds ?? []).map(String), 'Category', 'category'),
            ]));
        }

        setIsSlugManuallyEdited(Boolean(category.slug));
      } else {
        setPageFailed(true);
      }
    } catch {
      setPageFailed(true);
    } finally {
      setLoading(false);
    }
  }, [activeTenantId, categoryId]);

  useEffect(() => {
    if (categoryId) queueMicrotask(() => void fetchCategoryData());
  }, [categoryId, fetchCategoryData]);

  const generateSlug = (name: string) => {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .trim();
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const target = e.target as HTMLInputElement;
    const { name, value, type } = target;
    
    if (type === 'checkbox') {
      setFormData(prev => ({ ...prev, [name]: target.checked }));
      return;
    }
    
    if (type === 'number') {
      setFormData(prev => ({ ...prev, [name]: parseFloat(value) || 0 }));
      return;
    }
    
    setFormData(prev => ({ ...prev, [name]: value }));
    
    if (name === 'name' && !isSlugManuallyEdited) {
      const newSlug = generateSlug(value);
      setFormData(prev => ({ ...prev, slug: newSlug }));
    }
    
    if (name === 'slug') {
      setIsSlugManuallyEdited(true);
    }
  };

  const removeFromArray = (field: 'highlights' | 'features' | 'images' | 'keywords', index: number) => {
    setFormData(prev => ({
      ...prev,
      [field]: prev[field].filter((_, i) => i !== index),
      ...(field === 'images' ? {
        imageMetadata: prev.imageMetadata.filter((item) => item.url !== prev.images[index]),
      } : {}),
    }));
  };

  const commitKeywordDraft = () => {
    const { keywords, invalidKeywords } = normalizeCategoryKeywords(formData.keywords, keywordDraft);
    if (invalidKeywords.length > 0) {
      const message = 'Each SEO keyword must be 50 characters or fewer.';
      setError(message);
      toast.error(message);
      return false;
    }

    setFormData((prev) => ({ ...prev, keywords }));
    setKeywordDraft('');
    setError(null);
    return true;
  };

  const updateImageMetadata = (value: ImageMetadata) => {
    setFormData((prev) => ({
      ...prev,
      imageMetadata: [...prev.imageMetadata.filter((item) => item.url !== value.url), value],
    }));
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>, isMainImage = true) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    setIsUploading(true);
    const promise = uploadImageFiles(isMainImage ? files.slice(0, 1) : files)
      .then((urls) => {
        setFormData((prev) => {
          const heroImage = isMainImage ? urls[0] : prev.heroImage;
          const images = isMainImage ? prev.images : [...prev.images, ...urls];
          return {
            ...prev,
            heroImage,
            images,
            imageMetadata: ensureImageMetadata(prev.imageMetadata, [heroImage, ...images]),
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTenantId) {
      setError('Select one brand before creating a category.');
      toast.error('Select one brand first.');
      return;
    }
    if (formData.urlType === 'city' && !formData.cityDestination) {
      setError('The City URL type needs an owning city — pick one under URL Type.');
      toast.error('Pick the owning city for the City URL type.');
      return;
    }
    const { keywords: keywordsForSave, invalidKeywords } = normalizeCategoryKeywords(
      formData.keywords,
      keywordDraft,
    );
    if (invalidKeywords.length > 0) {
      const message = 'Each SEO keyword must be 50 characters or fewer.';
      setError(message);
      toast.error(message);
      return;
    }
    setSaving(true);
    setError(null);

    try {
      const url = categoryId
        ? `/api/categories/${categoryId}`
        : '/api/categories';
      
      const method = categoryId ? 'PUT' : 'POST';

      const { translations, ...rest } = formData;
      const hasTranslations = Object.keys(translations).length > 0;

      const payload = {
        ...rest,
        tenantId: activeTenantId,
        highlights: Array.isArray(formData.highlights) ? formData.highlights.filter(item => item && item.trim() !== '') : [],
        features: Array.isArray(formData.features) ? formData.features.filter(item => item && item.trim() !== '') : [],
        images: Array.isArray(formData.images) ? formData.images.filter(item => item && item.trim() !== '') : [],
        imageMetadata: ensureImageMetadata(formData.imageMetadata, [formData.heroImage, ...formData.images].filter(Boolean)),
        faqs: formData.faqs.filter((item) => item.question.trim() && item.answer.trim()),
        travelTips: formData.travelTips.filter((item) => item.title.trim() && item.content.trim()),
        popularDestinationIds: formData.popularDestinationIds,
        linkedPageIds: formData.linkedPageIds,
        linkedCategoryIds: formData.linkedCategoryIds,
        linkedPagesTitle: formData.linkedPagesTitle,
        linkedPagesSubtitle: formData.linkedPagesSubtitle,
        keywords: keywordsForSave,
        cityDestination: formData.urlType === 'city' ? formData.cityDestination || undefined : undefined,
        ...(hasTranslations ? { translations } : {}),
      };

      const scopedUrl = `${url}${url.includes('?') ? '&' : '?'}tenantId=${encodeURIComponent(activeTenantId)}`;
      const response = await fetch(scopedUrl, {
        method,
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (data.success) {
        setFormData((prev) => ({ ...prev, keywords: keywordsForSave }));
        setKeywordDraft('');
        toast.success(`Category ${categoryId ? 'updated' : 'created'} successfully!`);
        if (!categoryId && data.data?._id) {
          router.replace(`/admin/categories/${data.data._id}/edit`);
        }
        router.refresh();
      } else {
        setError(data.error || 'Failed to save category');
        toast.error(data.error || 'Failed to save category');
      }
    } catch (err) {
      const errorMessage =
        err instanceof Error
          ? err.message
          : 'Network error occurred while saving the category';
      setError(errorMessage);
      toast.error(errorMessage);
      console.error('Submit error:', err);
    } finally {
      setSaving(false);
    }
  };

  const tabs = [
    { id: 'basic', label: 'Basic Info', icon: Info },
    { id: 'media', label: 'Media', icon: Camera },
    { id: 'content', label: 'Content', icon: Sparkles },
    { id: 'listings', label: 'Listings', icon: LayoutGrid },
    { id: 'translations', label: 'Translations', icon: Globe },
    { id: 'seo', label: 'SEO', icon: Globe },
    { id: 'settings', label: 'Settings', icon: Eye }
  ];

  // Never the empty form in place of a stored page: Save would write it over the page.
  if (pageFailed && !loading) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <CouldNotLoad what="This category" onRetry={() => { setPageFailed(false); void fetchCategoryData(); }} />
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-indigo-50">
        <div className="flex items-center justify-center min-h-screen">
          <div className="text-center space-y-4">
            <div className="flex items-center justify-center">
              <Loader2 className="h-8 w-8 text-indigo-500 animate-spin" />
            </div>
            <div className="space-y-2">
              <h3 className="text-lg font-semibold text-slate-800">Loading category data</h3>
              <p className="text-slate-500 text-sm">Please wait while we fetch your category details...</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-indigo-50">
      <div className="max-w-7xl mx-auto px-6 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-4 mb-6">
            <button
              onClick={() => router.push('/admin/pages')}
              className="flex items-center justify-center w-10 h-10 bg-white border border-slate-200 rounded-xl hover:border-indigo-300 hover:bg-indigo-50 transition-all duration-200 group"
            >
              <ArrowLeft className="h-5 w-5 text-slate-600 group-hover:text-indigo-600" />
            </button>
            <div className="flex-1">
              <div className="flex items-center gap-3">
                <h1 className="text-4xl font-bold bg-gradient-to-r from-slate-800 via-slate-700 to-slate-600 bg-clip-text text-transparent">
                  {categoryId ? 'Edit Category' : 'Create Category'}
                </h1>
                <div className="px-3 py-1 bg-gradient-to-r from-indigo-100 to-purple-100 border border-indigo-200 rounded-full text-xs font-semibold text-indigo-700">
                  {categoryId ? 'EDITING' : 'CREATING'}
                </div>
              </div>
              <p className="text-slate-500 mt-2">
                {categoryId ? `Editing: ${formData.name || 'Category'}` : 'Fill out the form to create your category'}
              </p>
            </div>
          </div>
        </div>

        {listsFailed && (
          <div className="mb-6"><CouldNotLoad line what="Some of the lists on this page" onRetry={() => { setListsFailed(false); setListsAsked((n) => n + 1); }} /></div>
        )}
        <div className="space-y-8">
          {/* Panel */}
          <AnimatePresence>
            {isPanelOpen && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 20 }}
                className="bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
              >
                {/* Tab Navigation */}
                <div className="flex border-b border-slate-200 bg-slate-50 px-8 overflow-x-auto">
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
                <form method="post" onSubmit={handleSubmit} className="flex-1">
                  <div className="p-8 space-y-8">
                    
                    {/* Basic Info Tab */}
                    {activeTab === 'basic' && (
                      <div className="space-y-6">
                        <PageTypeConversionActions pageId={categoryId} currentKind="category" />
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                          <div className="space-y-3">
                            <FormLabel icon={Tag} required>Category Name</FormLabel>
                            <input 
                              name="name" 
                              value={formData.name} 
                              onChange={handleChange} 
                              className={`${inputBase} text-lg font-medium`} 
                              placeholder="e.g., Adventure Tours" 
                              required 
                            />
                            <SmallHint>This will be the main name of your category</SmallHint>
                          </div>
                          <div className="space-y-3">
                            <FormLabel icon={Tag} required>URL Slug</FormLabel>
                            <input 
                              name="slug" 
                              value={formData.slug} 
                              onChange={handleChange} 
                              className={inputBase} 
                              placeholder="adventure-tours" 
                              required 
                            />
                            <div className="flex items-center gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg">
                              <span className="text-xs font-medium text-slate-500">Preview:</span>
                              <span className="text-xs font-mono text-slate-700 bg-white px-2 py-1 rounded border">
                                {contentPath(
                                  'category',
                                  formData.slug || 'your-slug',
                                  formData.urlType,
                                  formData.urlType === 'city'
                                    ? destinations.find(d => d._id === formData.cityDestination)?.slug || '{destination}'
                                    : undefined,
                                  formData.parentPage?.slug,
                                )}
                              </span>
                            </div>
                          </div>
                          <div className="space-y-3">
                            <FormLabel icon={Globe}>URL Type</FormLabel>
                            <div className="relative">
                              <Globe className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-slate-400" />
                              <select
                                name="urlType"
                                value={formData.urlType || 'default'}
                                onChange={handleChange}
                                className={`${inputBase} pl-10 appearance-none cursor-pointer`}
                              >
                                {selectableUrlTypes(savedUrlType ?? 'direct').map((ut) => (
                                  <option key={ut} value={ut}>{URL_TYPE_LABELS[ut]}</option>
                                ))}
                              </select>
                              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 pointer-events-none" />
                            </div>
                            <p className="text-xs text-slate-500">Choose the public URL shape. Changing it 301-redirects the old URL.</p>
                            {formData.urlType === 'city' && (
                              <div className="space-y-2">
                                <FormLabel icon={Globe}>City (destination)</FormLabel>
                                <select
                                  name="cityDestination"
                                  value={formData.cityDestination}
                                  onChange={handleChange}
                                  className={`${inputBase} appearance-none cursor-pointer`}
                                  required
                                >
                                  <option value="">Select the owning city…</option>
                                  {destinations.map(d => (
                                    <option key={d._id} value={d._id}>{d.name}</option>
                                  ))}
                                </select>
                                <p className="text-xs text-slate-500">The category will live under this city&apos;s slug.</p>
                              </div>
                            )}
                          </div>
                        </div>

                        <ContentNavigationFields
                          tenantId={activeTenantId || undefined}
                          breadcrumbLabel={formData.breadcrumbLabel}
                          parentPage={formData.parentPage}
                          onBreadcrumbLabelChange={(breadcrumbLabel) => setFormData((prev) => ({ ...prev, breadcrumbLabel }))}
                          onParentPageChange={(parentPage) => setFormData((prev) => ({ ...prev, parentPage }))}
                          excludeId={categoryId}
                        />

                        <div className="space-y-3">
                          <FormLabel icon={Grid3x3}>Landing page template</FormLabel>
                          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                            {PAGE_TEMPLATES.map((template) => {
                              const selected = formData.pageTemplate === template;
                              const preview = template === 'classic'
                                ? 'grid grid-cols-3 gap-1'
                                : template === 'editorial'
                                  ? 'grid grid-cols-[1.15fr_.85fr] gap-1'
                                  : 'grid grid-cols-2 grid-rows-2 gap-1';
                              return (
                                <button
                                  key={template}
                                  type="button"
                                  onClick={() => setFormData((current) => ({ ...current, pageTemplate: template }))}
                                  aria-pressed={selected}
                                  className={`rounded-2xl border p-3 text-left transition ${selected ? 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-100' : 'border-slate-200 bg-white hover:border-slate-400'}`}
                                >
                                  <div className={`${preview} h-20 overflow-hidden rounded-xl bg-slate-100 p-1.5`} aria-hidden="true">
                                    {template === 'classic' ? <><span className="col-span-3 rounded bg-slate-700" /><span className="rounded bg-white" /><span className="rounded bg-white" /><span className="rounded bg-white" /></> : null}
                                    {template === 'editorial' ? <><span className="row-span-2 rounded bg-white" /><span className="rounded bg-slate-700" /><span className="rounded bg-slate-300" /></> : null}
                                    {template === 'immersive' ? <><span className="row-span-2 rounded bg-slate-700" /><span className="rounded bg-slate-300" /><span className="rounded bg-white" /></> : null}
                                  </div>
                                  <p className="mt-3 text-sm font-bold text-slate-900">{PAGE_TEMPLATE_LABELS[template].title}</p>
                                  <p className="mt-1 text-xs leading-5 text-slate-600">{PAGE_TEMPLATE_LABELS[template].description}</p>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="space-y-3">
                          <FormLabel icon={FileText}>Short Description</FormLabel>
                          <textarea 
                            name="description" 
                            value={formData.description} 
                            onChange={handleChange} 
                            rows={3} 
                            className={`${textareaBase} resize-none`} 
                            placeholder="Brief description for category cards and listings" 
                          />
                        </div>

                        <div className="space-y-3">
                          <FormLabel icon={FileText}>Long Description</FormLabel>
                          <textarea 
                            name="longDescription" 
                            value={formData.longDescription} 
                            onChange={handleChange} 
                            rows={5} 
                            className={textareaBase} 
                            placeholder="Detailed description for the category page" 
                          />
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                          <div className="space-y-3">
                            <FormLabel icon={Palette}>Color</FormLabel>
                            <div className="flex items-center gap-3">
                              <input 
                                type="color" 
                                name="color" 
                                value={formData.color} 
                                onChange={handleChange} 
                                className="h-12 w-20 rounded-xl border border-slate-300 cursor-pointer"
                              />
                              <input 
                                type="text" 
                                value={formData.color} 
                                onChange={(e) => setFormData(prev => ({ ...prev, color: e.target.value }))}
                                className={inputBase}
                                placeholder="#3B82F6"
                              />
                            </div>
                          </div>

                          <div className="space-y-3">
                            <FormLabel icon={Grid3x3}>Display Order</FormLabel>
                            <input 
                              type="number" 
                              name="order" 
                              value={formData.order} 
                              onChange={handleChange} 
                              className={inputBase}
                              min="0"
                              placeholder="0"
                            />
                            <SmallHint>Lower numbers appear first</SmallHint>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Media Tab */}
                    {activeTab === 'media' && (
                      <div className="space-y-8">
                        {/* Hero Image */}
                        <div className="space-y-4">
                          <FormLabel icon={Camera}>Hero Image</FormLabel>
                          
                          {formData.heroImage ? (
                            <div className="group relative overflow-hidden rounded-2xl border-2 border-slate-200">
                              <div className="relative w-full h-64">
                                <Image 
                                  src={formData.heroImage} 
                                  alt="Hero preview" 
                                  fill
                                  className="object-cover" 
                                />
                              </div>
                              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center">
                                <button 
                                  type="button" 
                                  onClick={() => setFormData(prev => ({
                                    ...prev,
                                    heroImage: '',
                                    imageMetadata: prev.imageMetadata.filter((item) => item.url !== prev.heroImage),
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
                                      htmlFor="hero-image-upload" 
                                      className="relative cursor-pointer bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-semibold px-6 py-3 rounded-xl hover:from-indigo-700 hover:to-purple-700 transition-all duration-200 transform hover:scale-105"
                                    >
                                      <span>Upload Hero Image</span>
                                      <input 
                                        id="hero-image-upload" 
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
                          {formData.heroImage && (
                            <ImageSeoFields
                              url={formData.heroImage}
                              value={formData.imageMetadata.find((item) => item.url === formData.heroImage)}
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
                              {formData.images.map((img, i) => (
                                <div key={`${img}-${i}`} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-2">
                                  <div className="relative w-full h-32 group">
                                    <Image
                                      src={img}
                                      alt={formData.imageMetadata.find((item) => item.url === img)?.alt || `Gallery ${i + 1}`}
                                      title={formData.imageMetadata.find((item) => item.url === img)?.title || undefined}
                                      fill
                                      className="object-cover rounded-lg shadow-sm group-hover:shadow-md transition-all"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => removeFromArray('images', i)}
                                      className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs hover:bg-red-600 transition-all shadow-lg"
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
                              <p>No gallery images yet. Click &quot;Add Images&quot; to upload one or more photos.</p>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Content Tab */}
                    {activeTab === 'content' && (
                      <div className="space-y-8">
                        {/* Highlights */}
                        <div className="space-y-4">
                          <FormLabel icon={Sparkles}>Highlights <span className="font-normal text-slate-500">(What to Expect)</span></FormLabel>
                          <div className="space-y-3">
                            {formData.highlights.map((highlight, i) => (
                              <div key={i} className="flex items-center gap-3">
                                <div className="flex-1">
                                  <input 
                                    value={highlight}
                                    onChange={(e) => {
                                      setFormData(prev => {
                                        const newHighlights = [...(prev.highlights || [])];
                                        newHighlights[i] = e.target.value;
                                        return { ...prev, highlights: newHighlights };
                                      });
                                    }}
                                    className={inputBase} 
                                    placeholder={`Highlight ${i + 1}`} 
                                  />
                                </div>
                                <button 
                                  type="button" 
                                  onClick={() => removeFromArray('highlights', i)}
                                  className="flex items-center justify-center w-10 h-10 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all duration-200"
                                >
                                  <Minus className="w-5 h-5" />
                                </button>
                              </div>
                            ))}
                            <button 
                              type="button" 
                              onClick={() => setFormData(prev => ({ ...prev, highlights: [...prev.highlights, ''] }))}
                              className="w-full flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-indigo-600 bg-gradient-to-r from-indigo-50 to-purple-50 border-2 border-dashed border-indigo-300 rounded-xl hover:from-indigo-100 hover:to-purple-100 hover:border-indigo-400 transition-all duration-200"
                            >
                              <Plus className="w-4 h-4" /> Add Highlight
                            </button>
                          </div>
                        </div>

                        {/* Features */}
                        <div className="space-y-4">
                          <FormLabel icon={Check}>Features <span className="font-normal text-slate-500">(Perfect For)</span></FormLabel>
                          <div className="space-y-3">
                            {formData.features.map((feature, i) => (
                              <div key={i} className="flex items-start gap-3">
                                <div className="flex-1">
                                  <textarea 
                                    value={feature}
                                    onChange={(e) => {
                                      setFormData(prev => {
                                        const newFeatures = [...(prev.features || [])];
                                        newFeatures[i] = e.target.value;
                                        return { ...prev, features: newFeatures };
                                      });
                                    }}
                                    className={`${textareaBase} resize-none`}
                                    rows={2}
                                    placeholder={`Feature ${i + 1}`} 
                                  />
                                </div>
                                <button 
                                  type="button" 
                                  onClick={() => removeFromArray('features', i)}
                                  className="flex items-center justify-center w-10 h-10 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all duration-200"
                                >
                                  <Minus className="w-5 h-5" />
                                </button>
                              </div>
                            ))}
                            <button 
                              type="button" 
                              onClick={() => setFormData(prev => ({ ...prev, features: [...prev.features, ''] }))}
                              className="w-full flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-indigo-600 bg-gradient-to-r from-indigo-50 to-purple-50 border-2 border-dashed border-indigo-300 rounded-xl hover:from-indigo-100 hover:to-purple-100 hover:border-indigo-400 transition-all duration-200"
                            >
                              <Plus className="w-4 h-4" /> Add Feature
                            </button>
                          </div>
                        </div>

                        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
                          <div>
                            <h3 className="text-sm font-bold text-slate-800">Popular Destinations</h3>
                            <p className="mt-1 text-xs text-slate-500">Choose the destinations displayed on this catalogue page.</p>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto">
                            {destinations.map((destination) => {
                              const selected = formData.popularDestinationIds.includes(destination._id);
                              return (
                                <label key={destination._id} className="flex items-center gap-3 rounded-lg border border-slate-200 px-3 py-2 hover:bg-slate-50">
                                  <input
                                    type="checkbox"
                                    checked={selected}
                                    onChange={() => setFormData((prev) => ({
                                      ...prev,
                                      popularDestinationIds: selected
                                        ? prev.popularDestinationIds.filter((id) => id !== destination._id)
                                        : [...prev.popularDestinationIds, destination._id],
                                    }))}
                                    className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                                  />
                                  <span className="text-sm text-slate-700">{destination.name}</span>
                                </label>
                              );
                            })}
                          </div>
                        </div>

                        <FaqEditor value={formData.faqs} onChange={(faqs) => setFormData((prev) => ({ ...prev, faqs }))} />
                        <TravelTipsEditor value={formData.travelTips} onChange={(travelTips) => setFormData((prev) => ({ ...prev, travelTips }))} />
                      </div>
                    )}

                    {/* Translations Tab */}
                    {activeTab === 'listings' && (
                      <div className="space-y-8">
                        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
                          <h2 className="text-lg font-bold text-slate-900">Other Page Listings</h2>
                          <p className="mt-1 text-sm text-slate-600">
                            Hand-pick attraction pages, catalogues and categories to show as a card grid beneath the tours on this page.
                          </p>
                        </div>
                        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                          <div className="space-y-3">
                            <label className="text-sm font-semibold text-slate-700">Section title</label>
                            <input
                              name="linkedPagesTitle"
                              value={formData.linkedPagesTitle}
                              onChange={handleChange}
                              maxLength={200}
                              className={inputBase}
                              placeholder="Explore more"
                            />
                            <p className="mt-2 text-xs text-slate-500">Shown above the cards. Leave empty to use “Explore more”.</p>
                          </div>
                          <div className="space-y-3">
                            <label className="text-sm font-semibold text-slate-700">Section subtitle</label>
                            <textarea
                              name="linkedPagesSubtitle"
                              value={formData.linkedPagesSubtitle}
                              onChange={handleChange}
                              maxLength={500}
                              rows={3}
                              className={inputBase}
                              placeholder="Hand-picked guides and collections related to this page"
                            />
                            <p className="mt-2 text-xs text-slate-500">Clear this to show the cards with no subtitle at all.</p>
                          </div>
                        </div>
                        <ListingPicker
                          label="Pages and categories"
                          hint="Cards appear in this order: selected pages first, then selected categories. Unpublished pages never reach the public site."
                          placeholder="Search pages and categories…"
                          optionsKind="pages"
                          tenantId={activeTenantId}
                          excludeId={categoryId}
                          selected={selectedPages}
                          onChange={(next) => {
                            setSelectedPages(next);
                            setFormData((current) => ({
                              ...current,
                              linkedPageIds: next.filter((item) => item.kind !== 'category').map((item) => item.id),
                              linkedCategoryIds: next.filter((item) => item.kind === 'category').map((item) => item.id),
                            }));
                          }}
                        />
                      </div>
                    )}

                    {activeTab === 'translations' && (
                      <div className="space-y-6">
                        <TranslationEditor
                          fields={categoryTranslationFields}
                          value={formData.translations}
                          onChange={(translations) => setFormData(prev => ({ ...prev, translations }))}
                          modelType="category"
                          entityId={categoryId}
                          sourceDraft={{
                            ...formData,
                            imageMetadata: ensureImageMetadata(
                              formData.imageMetadata,
                              [formData.heroImage, ...formData.images].filter(Boolean),
                            ),
                          }}
                        />
                        <ContentStructuredTranslationEditor
                          value={formData.translations}
                          onChange={(translations) => setFormData(prev => ({ ...prev, translations }))}
                          faqs={formData.faqs}
                          travelTips={formData.travelTips}
                          imageMetadata={ensureImageMetadata(
                            formData.imageMetadata,
                            [formData.heroImage, ...formData.images].filter(Boolean),
                          )}
                        />
                      </div>
                    )}

                    {/* SEO Tab */}
                    {activeTab === 'seo' && (
                      <div className="space-y-6">
                        <div className="space-y-3">
                          <FormLabel icon={Tag}>Meta Title</FormLabel>
                          <input 
                            name="metaTitle" 
                            value={formData.metaTitle} 
                            onChange={handleChange} 
                            maxLength={60} 
                            className={inputBase} 
                            placeholder="SEO title for search engines" 
                          />
                          <div className="text-xs text-gray-500">
                            {formData.metaTitle.length}/60 characters
                          </div>
                        </div>

                        <div className="space-y-3">
                          <FormLabel icon={FileText}>Meta Description</FormLabel>
                          <textarea 
                            name="metaDescription" 
                            value={formData.metaDescription} 
                            onChange={handleChange} 
                            rows={3} 
                            maxLength={160} 
                            className={textareaBase} 
                            placeholder="Brief description for search results" 
                          />
                          <div className="text-xs text-gray-500">
                            {formData.metaDescription.length}/160 characters
                          </div>
                        </div>

                        <div className="space-y-3">
                          <FormLabel icon={Tag}>Keywords</FormLabel>
                          <div className="flex gap-2 mb-2">
                            <input
                              type="text"
                              id="keyword-input"
                              placeholder="Add a keyword"
                              value={keywordDraft}
                              onChange={(event) => setKeywordDraft(event.target.value)}
                              className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  commitKeywordDraft();
                                }
                              }}
                            />
                            <button
                              type="button"
                              onClick={commitKeywordDraft}
                              aria-label="Add SEO keyword"
                              className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                          
                          <div className="flex flex-wrap gap-2">
                            {formData.keywords.map((keyword, index) => (
                              <span
                                key={index}
                                className="inline-flex items-center gap-1 px-3 py-1 bg-purple-100 text-purple-800 rounded-full text-sm"
                              >
                                {keyword}
                                <button
                                  type="button"
                                  onClick={() => removeFromArray('keywords', index)}
                                  className="text-purple-600 hover:text-purple-800"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                          <SmallHint>
                            Press Enter, use +, or save the page directly. Commas add multiple keywords.
                          </SmallHint>
                        </div>
                      </div>
                    )}

                    {/* Settings Tab */}
                    {activeTab === 'settings' && (
                      <div className="space-y-6">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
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
                                <Eye className="h-5 w-5 text-green-500" />
                                <div>
                                  <label htmlFor="isPublished" className="text-sm font-semibold text-slate-700">Published</label>
                                  <p className="text-xs text-slate-500">Make this category visible to visitors</p>
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="space-y-4">
                            <div className="flex items-center gap-3 p-4 bg-gradient-to-r from-yellow-50 to-amber-50 border border-yellow-200 rounded-xl">
                              <input
                                type="checkbox"
                                id="featured"
                                name="featured"
                                checked={formData.featured}
                                onChange={handleChange}
                                className="w-5 h-5 text-yellow-600 bg-gray-100 border-gray-300 rounded focus:ring-yellow-500"
                              />
                              <div className="flex items-center gap-2">
                                <Sparkles className="h-5 w-5 text-yellow-500" />
                                <div>
                                  <label htmlFor="featured" className="text-sm font-semibold text-slate-700">Featured</label>
                                  <p className="text-xs text-slate-500">Show in featured sections</p>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Form Validation */}
                        <div className="space-y-3">
                          <h5 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                            <HelpCircle className="h-4 w-4 text-indigo-500" />
                            Form Validation
                          </h5>
                          <div className="space-y-2">
                            {[
                              { field: 'name', label: 'Category Name', value: formData.name },
                              { field: 'slug', label: 'URL Slug', value: formData.slug },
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
                  </div>

                  {/* Form Footer */}
                  <div className="p-8 border-t border-slate-200 bg-gradient-to-r from-slate-50 to-white">
                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        onClick={() => router.push('/admin/pages')}
                        className="flex-1 px-6 py-3 text-slate-700 font-semibold border border-slate-300 rounded-xl hover:bg-slate-50 transition-all duration-200"
                      >
                        Cancel
                      </button>
                      <button 
                        type="submit" 
                        disabled={
                          saving || isUploading || 
                          !formData.name?.trim() || 
                          !formData.slug?.trim()
                        } 
                        className="flex-1 inline-flex justify-center items-center gap-3 px-6 py-3 text-white font-bold bg-gradient-to-r from-indigo-600 to-purple-600 rounded-xl hover:from-indigo-700 hover:to-purple-700 transition-all duration-200 shadow-lg disabled:opacity-50 disabled:cursor-not-allowed transform hover:scale-105 active:scale-95 disabled:transform-none"
                      >
                        {saving ? (
                          <>
                            <Loader2 className="h-5 w-5 animate-spin" />
                            <span>Saving...</span>
                          </>
                        ) : (
                          <>
                            <Check className="h-5 w-5" />
                            <span>{categoryId ? 'Update Category' : 'Create Category'}</span>
                          </>
                        )}
                      </button>
                    </div>
                    
                    {/* Validation Message */}
                    {(!formData.name?.trim() || !formData.slug?.trim()) && (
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
                  </div>
                </form>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {error && (
          <div className="fixed bottom-4 right-4 p-4 bg-red-50 border border-red-200 text-red-700 rounded-lg shadow-lg z-50">
            {error}
          </div>
        )}
      </div>
    </div>
  );
}
