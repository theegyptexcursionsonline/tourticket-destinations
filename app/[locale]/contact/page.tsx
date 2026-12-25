import { pageWords } from '@/lib/seo/pageWords';
import React from 'react';
import { Metadata } from 'next';
import ContactClientPage from './ContactClientPage';
import { getTenantFromRequest, getTenantPublicConfig } from '@/lib/tenant';
import OrganizationSchema from '@/components/schema/OrganizationSchema';
import WebSiteSchema from '@/components/schema/WebSiteSchema';
import { answeringTime } from '@/lib/content/answeringTime';

export const dynamic = 'force-dynamic';

// Generate dynamic metadata based on tenant
export async function generateMetadata(): Promise<Metadata> {
  try {
    const tenantId = await getTenantFromRequest();
    const tenant = await getTenantPublicConfig(tenantId);
    
    if (tenant) {
      const words = await pageWords('contact', tenant.name);
      return {
        title: words.title,
        description: words.description,
        openGraph: {
          title: words.shareTitle,
          description: words.description,
          type: 'website',
          siteName: tenant.name,
          images: [tenant.seo.ogImage || '/about.png'],
        },
      };
    }
  } catch (error) {
    console.error('Error generating contact page metadata:', error);
  }
  
  return {
    title: 'Contact Us - Get in Touch',
    description: `Have a question? Contact us for expert travel advice. ${answeringTime('en').short}.`,
  };
}

export default function ContactPage() {
  return (
    <>
      <OrganizationSchema />
      <WebSiteSchema pageName="Contact Us - Egypt Excursions Online" pageDescription={`Get in touch with Egypt Excursions Online. ${answeringTime('en').full}`} pageUrl="/contact" breadcrumbs={[{ name: 'Home', url: '/' }, { name: 'Contact', url: '/contact' }]} />
      <ContactClientPage />
    </>
  );
}
