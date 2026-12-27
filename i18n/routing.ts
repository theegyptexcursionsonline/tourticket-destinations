import { defineRouting } from 'next-intl/routing';
import { locales, defaultLocale, rtlLocales } from './config';

export const routing = defineRouting({
  locales: [...locales],
  defaultLocale,
  localePrefix: 'as-needed',
  // The pages name their languages themselves (lib/seo/fixedPages.ts). Left on, this sends
  // a second list in the answer's header that claims every language for every page.
  alternateLinks: false,
});

export type { Locale } from './config';

export const RTL_LOCALES = rtlLocales;

export function isRtlLocale(locale: string): boolean {
  return RTL_LOCALES.includes(locale as any);
}
