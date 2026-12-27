import { pageWords } from '@/lib/seo/pageWords';
import { Metadata } from 'next';
import CheckoutClientPage from './CheckoutClientPage';
import { getTenantFromRequest, getTenantPublicConfig } from '@/lib/tenant';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  try {
    const tenantId = await getTenantFromRequest();
    const tenant = await getTenantPublicConfig(tenantId);

    if (tenant) {
      const words = await pageWords('checkout', tenant.name);
      return {
        title: words.title,
        description: words.description,
        openGraph: {
          title: words.shareTitle,
          description: words.description,
          type: 'website',
          siteName: tenant.name,
        },
        robots: { index: false, follow: false },
      };
    }
  } catch (error) {
    console.error('Error generating checkout metadata:', error);
  }

  return {
    title: 'Checkout | Egypt Excursions Online',
    description: 'Complete your booking securely.',
    robots: { index: false, follow: false },
  };
}

export default function CheckoutPage() {
  return <CheckoutClientPage />;
}
