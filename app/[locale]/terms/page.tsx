import { pageWords } from '@/lib/seo/pageWords';
import { Metadata } from 'next';
import TermsClientPage from './TermsClientPage';
import WebSiteSchema from '@/components/schema/WebSiteSchema';
import { getTenantFromRequest, getTenantPublicConfig } from '@/lib/tenant';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  try {
    const tenantId = await getTenantFromRequest();
    const tenant = await getTenantPublicConfig(tenantId);

    if (tenant) {
      const words = await pageWords('terms', tenant.name);
      return {
        title: words.title,
        description: words.description,
        openGraph: {
          title: words.shareTitle,
          description: words.description,
          type: 'website',
          siteName: tenant.name,
        },
      };
    }
  } catch (error) {
    console.error('Error generating terms metadata:', error);
  }

  return {
    title: 'Terms & Conditions | Egypt Excursions Online',
    description: 'Terms and conditions for booking tours and excursions.',
  };
}

export default function TermsPage() {
  return (
    <>
      <WebSiteSchema pageName="Terms & Conditions" />
      <TermsClientPage />
    </>
  );
}
