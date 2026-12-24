import { pageWords } from '@/lib/seo/pageWords';
import { Metadata } from 'next';
import PrivacyClientPage from './PrivacyClientPage';
import WebSiteSchema from '@/components/schema/WebSiteSchema';
import { getSeoAlternates } from '@/lib/seo';
import { getTenantFromRequest, getTenantPublicConfig } from '@/lib/tenant';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  try {
    const tenantId = await getTenantFromRequest();
    const tenant = await getTenantPublicConfig(tenantId);

    if (tenant) {
      const words = await pageWords('privacy', tenant.name);
      return {
        title: words.title,
        description: words.description,
        openGraph: {
          title: words.shareTitle,
          description: words.description,
          type: 'website',
          siteName: tenant.name,
        },
        alternates: getSeoAlternates('/privacy'),
      };
    }
  } catch (error) {
    console.error('Error generating privacy metadata:', error);
  }

  return {
    title: 'Privacy Policy | Egypt Excursions Online',
    description: 'Read our privacy policy. We are committed to protecting your personal data.',
    alternates: getSeoAlternates('/privacy'),
  };
}

export default function PrivacyPage() {
  return (
    <>
      <WebSiteSchema pageName="Privacy Policy" />
      <PrivacyClientPage />
    </>
  );
}
