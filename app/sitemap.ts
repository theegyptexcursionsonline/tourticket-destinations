// app/sitemap.ts
// Dynamic sitemap generation per tenant

import { MetadataRoute } from 'next';
import { siteOrigin } from '@/lib/seo/siteOrigin';
import dbConnect from '@/lib/dbConnect';
import Tour from '@/lib/models/Tour';
import Destination from '@/lib/models/Destination';
import Category from '@/lib/models/Category';
import Blog from '@/lib/models/Blog';
import AttractionPage from '@/lib/models/AttractionPage';
import { getTenantFromRequest, getTenantConfig, getTenantByDomain, getTenantDomainFromRequest } from '@/lib/tenant';
import { PUBLIC_CONTENT_FILTER } from '@/lib/content/publicContentFilter';

// The sitemap is tenant/domain-specific and therefore depends on request
// headers. Declare that explicitly so Next.js does not attempt static output.
export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  try {
    await dbConnect();
    
    // Get tenant from request, falling back to the host that was actually
    // requested. Without this, a tenant whose header never reached the sitemap
    // published another brand's URLs — telling search engines to index that
    // brand instead of itself.
    const requestHost = (await getTenantDomainFromRequest()).split(':')[0];
    let tenantId = await getTenantFromRequest();
    let tenantConfig = await getTenantConfig(tenantId);

    if (!tenantConfig && requestHost && requestHost !== 'localhost') {
      const byDomain = await getTenantByDomain(requestHost);
      if (byDomain) {
        tenantConfig = byDomain;
        tenantId = byDomain.tenantId;
      }
    }

    // The host that served this request is always the right host to publish.
    const baseUrl = await siteOrigin(tenantConfig?.domain);

    // Build tenant filter
    const tenantFilter = tenantId ? { tenantId } : {};
    
    // Static pages
    const staticPages: MetadataRoute.Sitemap = [
      {
        url: baseUrl,
        lastModified: new Date(),
        changeFrequency: 'daily',
        priority: 1,
      },
      {
        url: `${baseUrl}/about`,
        lastModified: new Date(),
        changeFrequency: 'monthly',
        priority: 0.8,
      },
      {
        url: `${baseUrl}/contact`,
        lastModified: new Date(),
        changeFrequency: 'monthly',
        priority: 0.8,
      },
      {
        url: `${baseUrl}/destinations`,
        lastModified: new Date(),
        changeFrequency: 'weekly',
        priority: 0.9,
      },
      {
        url: `${baseUrl}/search`,
        lastModified: new Date(),
        changeFrequency: 'daily',
        priority: 0.7,
      },
      {
        url: `${baseUrl}/blog`,
        lastModified: new Date(),
        changeFrequency: 'daily',
        priority: 0.8,
      },
      {
        url: `${baseUrl}/faqs`,
        lastModified: new Date(),
        changeFrequency: 'monthly',
        priority: 0.6,
      },
      {
        url: `${baseUrl}/terms`,
        lastModified: new Date(),
        changeFrequency: 'yearly',
        priority: 0.3,
      },
      {
        url: `${baseUrl}/privacy`,
        lastModified: new Date(),
        changeFrequency: 'yearly',
        priority: 0.3,
      },
    ];
    
    // Fetch dynamic content
    const [tours, destinations, categories, blogs, attractionPages] = await Promise.all([
      Tour.find({ ...tenantFilter, ...PUBLIC_CONTENT_FILTER })
        .select('slug updatedAt category destination')
        .lean()
        .catch(() => null),
      Destination.find({ ...tenantFilter, ...PUBLIC_CONTENT_FILTER })
        .select('slug updatedAt')
        .lean()
        .catch(() => []),
      Category.find({ ...tenantFilter, ...PUBLIC_CONTENT_FILTER })
        .select('slug updatedAt')
        .lean()
        .catch(() => []),
      Blog.find({ ...tenantFilter, status: 'published' })
        .select('slug updatedAt')
        .lean()
        .catch(() => []),
      AttractionPage.find({ ...tenantFilter, ...PUBLIC_CONTENT_FILTER })
        .select('slug updatedAt pageType')
        .lean()
        .catch(() => []),
    ]);
    
    // A place or a kind with nothing on sale is not offered to search engines. If the trips
    // could not be read, nothing is concluded from that and every page stays listed.
    const sold = tours && new Set(tours.flatMap((tour: any) => [tour.destination, ...[tour.category].flat()]).filter(Boolean).map(String));
    const hasTrips = (record: any) => !sold || sold.has(String(record._id));

    // Tour pages (highest priority for booking sites)
    const tourPages: MetadataRoute.Sitemap = (tours ?? []).map((tour: any) => ({
      url: `${baseUrl}/${tour.slug}`,
      lastModified: tour.updatedAt || new Date(),
      changeFrequency: 'daily' as const,
      priority: 0.9,
    }));
    
    // Destination pages
    const destinationPages: MetadataRoute.Sitemap = destinations.filter(hasTrips).map((dest: any) => ({
      url: `${baseUrl}/destinations/${dest.slug}`,
      lastModified: dest.updatedAt || new Date(),
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    }));
    
    // Category pages
    const categoryPages: MetadataRoute.Sitemap = categories.filter(hasTrips).map((cat: any) => ({
      url: `${baseUrl}/categories/${cat.slug}`,
      lastModified: cat.updatedAt || new Date(),
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    }));
    
    // Blog posts
    const blogPages: MetadataRoute.Sitemap = blogs.map((blog: any) => ({
      url: `${baseUrl}/blog/${blog.slug}`,
      lastModified: blog.updatedAt || new Date(),
      changeFrequency: 'weekly' as const,
      priority: 0.6,
    }));
    
    // Attraction pages
    const attractionPagesMap: MetadataRoute.Sitemap = attractionPages
      .filter((page: any) => page.pageType === 'attraction')
      .map((page: any) => ({
        url: `${baseUrl}/attraction/${page.slug}`,
        lastModified: page.updatedAt || new Date(),
        changeFrequency: 'weekly' as const,
        priority: 0.7,
      }));
    
    // Interest pages
    const interestPages: MetadataRoute.Sitemap = attractionPages
      .filter((page: any) => page.pageType === 'interest')
      .map((page: any) => ({
        url: `${baseUrl}/interests/${page.slug}`,
        lastModified: page.updatedAt || new Date(),
        changeFrequency: 'weekly' as const,
        priority: 0.7,
      }));
    
    // Combine all pages
    return [
      ...staticPages,
      ...tourPages,
      ...destinationPages,
      ...categoryPages,
      ...blogPages,
      ...attractionPagesMap,
      ...interestPages,
    ];
    
  } catch (error) {
    console.error('Error generating sitemap:', error);
    
    // Return minimal sitemap on error
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://egypt-excursionsonline.com';
    return [
      {
        url: baseUrl,
        lastModified: new Date(),
        changeFrequency: 'daily',
        priority: 1,
      },
    ];
  }
}
