import { withProvenScore } from '@/lib/tours/ratingDisplay';
import { atSellingPrice, OPTION_PRICE_FIELDS } from '@/lib/pricing/displayPrice';
import dbConnect from '@/lib/dbConnect';
import Blog, { type IBlog } from '@/lib/models/Blog';
import { buildStrictTenantQuery } from '@/lib/tenant';
import { localizeEntityFields, localizeStructuredEntries } from '@/lib/i18n/contentLocalization';
import { listPublicBlogPosts } from '@/lib/content/publicBlogListing';

export const BLOG_TRANSLATION_FIELDS = [
  'title', 'excerpt', 'content', 'metaTitle', 'metaDescription',
];

export function localizeBlogRecord<T extends Record<string, unknown>>(blog: T, locale: string): T {
  return localizeEntityFields(
    localizeStructuredEntries(blog, locale, [{ key: 'faqs', fields: ['question', 'answer'] }]),
    locale,
    BLOG_TRANSLATION_FIELDS,
  );
}

export async function getTenantAuthorBlogRecords(
  tenantId: string,
  locale: string = 'en',
  authorSlug?: string,
): Promise<Record<string, unknown>[]> {
  const page = await listPublicBlogPosts({ tenantId, locale, authorSlug, limit: 24 });
  return page.posts as unknown as Record<string, unknown>[];
}

export async function getTenantAuthorBlogPage(
  tenantId: string,
  locale: string,
  authorSlug: string,
  cursor?: string | null,
) {
  return listPublicBlogPosts({ tenantId, locale, authorSlug, cursor, limit: 24 });
}

export async function getLocalizedBlogPost(slug: string, tenantId: string, locale: string): Promise<{
  blog: IBlog | null;
  relatedPosts: IBlog[];
}> {
  await dbConnect(tenantId);
  const blog = await Blog.findOne(buildStrictTenantQuery({ slug, status: 'published' }, tenantId))
    .populate({
      path: 'relatedDestinations',
      select: 'name slug image translations',
      match: buildStrictTenantQuery({}, tenantId),
    })
    .populate({
      path: 'relatedTours',
      select: `title slug image discountPrice originalPrice ${OPTION_PRICE_FIELDS} translations`,
      match: buildStrictTenantQuery({}, tenantId),
    })
    .lean();
  if (!blog) return { blog: null, relatedPosts: [] };
  if (Array.isArray(blog.relatedTours)) {
    (blog as any).relatedTours = (blog.relatedTours as any[]).map((tour) => withProvenScore(atSellingPrice(tour)));
  }

  // The selector remains tenant-scoped even though _id is globally unique; it
  // prevents a stale/cross-tenant document from being mutated through this path.
  void Blog.updateOne(
    buildStrictTenantQuery({ _id: blog._id }, tenantId),
    { $inc: { views: 1 } },
  ).catch((error) => console.error('increment view error:', error));

  const relatedPosts = await Blog.find(buildStrictTenantQuery({
    status: 'published',
    category: blog.category,
    _id: { $ne: blog._id },
  }, tenantId))
    .limit(3)
    .sort({ publishedAt: -1 })
    .select('title slug excerpt featuredImage imageMetadata author publishedAt readTime translations')
    .lean();

  const serializedBlog = JSON.parse(JSON.stringify(blog)) as Record<string, unknown>;
  const serializedRelated = JSON.parse(JSON.stringify(relatedPosts)) as Array<Record<string, unknown>>;
  return {
    blog: localizeBlogRecord(serializedBlog, locale) as unknown as IBlog,
    relatedPosts: serializedRelated.map((post) =>
      localizeBlogRecord(post, locale)) as unknown as IBlog[],
  };
}
