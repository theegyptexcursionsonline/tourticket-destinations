import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { tripMailState } from '@/lib/email/tripMailOptOut';
import { getTenantFromRequest } from '@/lib/tenant';
import UnsubscribeClient from './UnsubscribeClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('unsubscribePage');
  return { title: t('metaTitle'), robots: { index: false, follow: false }, referrer: 'no-referrer' };
}

/** Where the link in a reminder or after-trip mail opens. Opening it changes nothing. */
export default async function UnsubscribePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const state = await tripMailState(await getTenantFromRequest(), token);
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <Header startSolid />
      <main className="flex-grow px-4 pb-24 pt-28 sm:pt-36"><UnsubscribeClient token={token} initialState={state} /></main>
      <Footer />
    </div>
  );
}
