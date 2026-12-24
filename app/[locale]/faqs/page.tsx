import { pageWords } from '@/lib/seo/pageWords';
import { Metadata } from 'next';
import FAQsClientPage from './FAQsClientPage';
import { getSeoAlternates } from '@/lib/seo';
import { getTenantFromRequest, getTenantPublicConfig } from '@/lib/tenant';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  try {
    const tenantId = await getTenantFromRequest();
    const tenant = await getTenantPublicConfig(tenantId);

    if (tenant) {
      const words = await pageWords('faqs', tenant.name);
      return {
        title: words.title,
        description: words.description,
        openGraph: {
          title: words.shareTitle,
          description: words.description,
          type: 'website',
          siteName: tenant.name,
        },
        alternates: getSeoAlternates('/faqs'),
      };
    }
  } catch (error) {
    console.error('Error generating FAQs metadata:', error);
  }

  return {
    title: 'Frequently Asked Questions | Egypt Excursions Online',
    description: 'Find answers to common questions about booking tours and excursions.',
    alternates: getSeoAlternates('/faqs'),
  };
}

export default function FAQsPage() {
  return <FAQsClientPage />;
}
