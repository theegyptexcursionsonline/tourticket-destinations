'use client';

import { useLocale, useTranslations } from 'next-intl';
import { faqsFor, type FaqCategory } from '@/lib/content/faqs';
import React, { useState } from "react";
import { 
  Plus, Minus
} from "lucide-react";
import Image from "next/image";
import { Link } from '@/i18n/navigation';

// Import reusable components
import Header from "@/components/Header";
import Footer from "@/components/Footer";

// =================================================================
// --- DARK HERO SECTION COMPONENT ---
// =================================================================
function DarkHero() {
  const t = useTranslations('sitePages');
  return (
    <div className="relative h-96 bg-slate-900 flex items-center justify-center text-white text-center px-4 overflow-hidden">
      <div className="absolute inset-0 z-0 opacity-20">
        <Image
          src="/about.png" // Placeholder for a dark, stylish background image
          alt="Abstract dark background"
          layout="fill"
          objectFit="cover"
        />
      </div>
      <div className="relative z-10">
        <h1 className="text-4xl sm:text-5xl md:text-6xl font-extrabold tracking-tight">
          {t('heroTitle')}
        </h1>
        <p className="mt-4 text-lg sm:text-xl max-w-2xl mx-auto opacity-80">
          {t('heroText')}
        </p>
      </div>
    </div>
  );
}

// =================================================================
// --- FAQs DATA (EXPANDED) ---
// =================================================================


const FaqItem = ({ item }: { item: FaqCategory['faqs'][number] }) => {
    const [isOpen, setIsOpen] = useState(false);

    return (
        <div className="border-b border-slate-200 py-6 group">
            <button
                onClick={() => setIsOpen(!isOpen)}
                className="w-full flex justify-between items-center text-start hover:text-red-600 transition-colors"
            >
                <h3 className="text-lg font-semibold text-slate-800 group-hover:text-red-600 transition-colors">{item.question}</h3>
                {isOpen ? (
                    <Minus className="w-6 h-6 text-red-500 transition-transform duration-300 transform rotate-180" />
                ) : (
                    <Plus className="w-6 h-6 text-slate-500 transition-transform duration-300" />
                )}
            </button>
            <div
                className={`grid transition-all duration-500 ease-in-out ${
                    isOpen ? 'grid-rows-[1fr] opacity-100 pt-4' : 'grid-rows-[0fr] opacity-0'
                }`}
            >
                <div className="overflow-hidden">
                    <p className="text-slate-600">
                        {item.answer}
                    </p>
                </div>
            </div>
        </div>
    );
};

// =================================================================
// --- FAQs PAGE COMPONENT ---
// =================================================================
export default function FAQsPage() {
  const ui = useTranslations('ui');
  const faqs = faqsFor(useLocale());
  return (
    <div className="bg-white text-slate-800 min-h-screen flex flex-col">
      <DarkHero />
      <Header />

      <main className="container mx-auto px-4 py-12 flex-grow">
        <div className="max-w-4xl mx-auto">
          <section className="text-center mb-12">
            <h1 className="text-4xl sm:text-5xl font-extrabold text-slate-900 mb-4">
              {ui('faqTitle')}
            </h1>
            <p className="text-lg text-slate-600 max-w-2xl mx-auto">
              {ui('faqText')}
            </p>
          </section>

          {faqs.categories.map((category, catIndex) => (
            // Questions exist in English and German only, so the block reads left to right on every page.
            // `text-start` would follow the page around it (right on Arabic), not this block.
            <div key={catIndex} lang={faqs.language} dir="ltr" className="mb-12 text-left">
              <h2 className="text-2xl font-bold text-slate-900 mb-6 border-b-2 border-red-600 pb-2 inline-block">
                {category.category}
              </h2>
              <div className="space-y-4">
                {category.faqs.map((faq, faqIndex) => (
                  <FaqItem key={faqIndex} item={faq} />
                ))}
              </div>
            </div>
          ))}

          <section className="text-center mt-12">
            <p className="text-lg text-slate-700">
              {ui('faqMore')}
            </p>
            <Link
              href="/contact" 
              className="mt-4 inline-block px-8 py-3 bg-red-600 text-white font-semibold rounded-md hover:bg-red-700 transition-colors"
            >
              {ui('contactUs')}
            </Link>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
