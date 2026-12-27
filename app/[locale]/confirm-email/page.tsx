import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { customerAccountsEnabled } from '@/lib/auth/customerAccounts';
import ConfirmEmailClient from './ConfirmEmailClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  if (!customerAccountsEnabled()) return { title: 'Not Found' };
  const t = await getTranslations('auth.confirmAddress');
  return { title: t('pageTitle'), robots: { index: false, follow: false }, referrer: 'no-referrer' };
}

/** Where the mailed link opens. No link is sent while accounts are paused, so there is no page either. */
export default function ConfirmEmailPage() {
  if (!customerAccountsEnabled()) notFound();
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <Header startSolid />
      <main className="flex-grow px-4 pb-24 pt-28 sm:pt-36"><ConfirmEmailClient /></main>
      <Footer />
    </div>
  );
}
