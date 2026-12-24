import AttractionPage from '@/lib/models/AttractionPage';
import Category from '@/lib/models/Category';
import { buildStrictTenantQuery } from '@/lib/tenant';
import { PUBLIC_CONTENT_FILTER } from '@/lib/content/publicContentFilter';

// What a card in a list needs. The page body and its translations belong to
// /api/attraction-pages/[slug], which also answers in the visitor's language.
const CARD_FIELDS = {
  tenantId: 1, title: 1, slug: 1, urlType: 1, parentPage: 1, pageType: 1, categoryId: 1, isPublished: 1,
  description: 1, gridTitle: 1, gridSubtitle: 1, heroImage: 1, images: { $slice: 1 },
  featured: 1, createdAt: 1, updatedAt: 1,
} as const;

// The ceiling bounds growth; `pagination.hasMore` says when it is reached.
export const DEFAULT_LIST_LIMIT = 500;

function wholeNumber(value: string | null, fallback: number, maximum: number): number {
  if (value === null || !/^\d{1,6}$/.test(value)) return fallback;
  return Math.min(Math.max(Number(value), 1), maximum);
}

/** Published pages of one brand only: a list without the brand's own filter shows every site's pages. */
export async function listPublicAttractionPages(
  tenantId: string,
  searchParams: URLSearchParams,
  scope: { pageType?: 'attraction' | 'category' } = {},
) {
  const limit = wholeNumber(searchParams.get('limit'), DEFAULT_LIST_LIMIT, DEFAULT_LIST_LIMIT);
  const page = wholeNumber(searchParams.get('page'), 1, 100_000);
  const query = buildStrictTenantQuery({ ...PUBLIC_CONTENT_FILTER, ...scope }, tenantId);

  const [pages, total] = await Promise.all([
    AttractionPage.find(query, CARD_FIELDS)
      // `_id` settles ties, so no page is repeated or skipped between requests.
      .sort({ featured: -1, createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    AttractionPage.countDocuments(query),
  ]);

  const categoryIds = [...new Set(pages.flatMap((item) => (item.categoryId ? [String(item.categoryId)] : [])))];
  const categories = categoryIds.length
    ? await Category.find(buildStrictTenantQuery({ _id: { $in: categoryIds } }, tenantId)).select('name slug').lean()
    : [];
  const categoryById = new Map(categories.map((category) => [String(category._id), category]));

  return {
    data: pages.map((item) => ({
      ...item,
      categoryId: item.categoryId ? categoryById.get(String(item.categoryId)) ?? null : item.categoryId,
    })),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit), hasMore: page * limit < total },
  };
}
