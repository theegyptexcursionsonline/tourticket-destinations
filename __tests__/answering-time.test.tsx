/** @jest-environment node */
// One answering time everywhere. The sites used to promise 24/7, "instant", 5 minutes,
// 1 hour and 24 hours on the same page as office hours with a closed Sunday.
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

let mockLocale = 'en';
const mockTenant = { tenantId: 'brand', contact: { email: 'info@luxorexcursions.com', phone: '+20 122 000 1234', whatsapp: '' } };
jest.mock('@/contexts/TenantContext', () => ({ useTenant: () => ({ tenant: mockTenant, getLogo: () => '/l.png', getSiteName: () => 'Brand', isFeatureEnabled: () => true }) }));
jest.mock('next-intl', () => ({
  useLocale: () => mockLocale,
  useTranslations: (space?: string) => {
    const all = JSON.parse(jest.requireActual('node:fs').readFileSync(`${process.cwd()}/messages/${mockLocale}.json`, 'utf8'));
    const t = (key: string) => {
      const word = (space ? `${space}.${key}` : key).split('.').reduce((at, part) => at?.[part], all);
      if (typeof word !== 'string') throw new Error(`missing ${mockLocale} ${space ?? ''} ${key}`);
      return word;
    };
    return Object.assign(t, { rich: t, raw: t, has: () => true });
  },
}));
jest.mock('@/i18n/navigation', () => ({ Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={String(href)}>{children}</a>, useRouter: () => ({ push: jest.fn() }), usePathname: () => '/' }));
jest.mock('@/components/Header', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/Footer', () => ({ __esModule: true, default: () => null }));
jest.mock('@/lib/seo/requestBaseUrl', () => ({ requestBaseUrl: async () => 'https://brand.example' }));
jest.mock('@/lib/tenant', () => ({ getTenantFromRequest: async () => 'brand', getTenantConfigCached: async () => ({ name: 'Brand', ...mockTenant }) }));

import { answeringTime } from '@/lib/content/answeringTime';
import OrganizationSchema from '@/components/schema/OrganizationSchema';
import ContactClientPage from '@/app/[locale]/contact/ContactClientPage';

const LANGUAGES = ['en', 'de', 'es', 'fr', 'ru', 'ar'];
const PROMISE = new RegExp([
  String.raw`24\s*/\s*7`, 'round[- ]the[- ]clock', 'rund[- ]um[- ]die[- ]uhr', 'круглосуточ', 'على مدار الساعة', '24 horas al día', String.raw`24 h/24`,
  'instant support', 'sofortiger support', 'support instantané', 'soporte instantáneo', 'мгновенная поддержка', 'دعم فوري',
  String.raw`(repl(y|ies)|respon(se|ds?)|get back to you|respond to)[^.\n]{0,40}\b(hours?|minutes)\b`, String.raw`antwort(zeit|en)?\b[^.\n]{0,60}\b(stunden?|minuten)\b`,
  String.raw`(réponse|répond)[^.\n]{0,50}\b(heures?|minutes)\b`, String.raw`(respuesta|respond)[^.\n]{0,50}\b(horas?|minutos)\b`, String.raw`(ответ|отвечаем)[^.\n]{0,40}(час(а|ов)?(?![а-я])|минут)`, String.raw`(يرد|سنرد|نرد|رد)[^.\n]{0,40}(ساعة|دقائق)`,
  'planner answers fast',
].join('|'), 'iu');

it.each(LANGUAGES)('states the same days, hours and two working days in %s', (locale) => {
  const { hours, short, full } = answeringTime(locale);
  expect(hours).toMatch(/8:30.*17:00/);
  expect(full.startsWith(hours)).toBe(true);
  expect(locale === 'ar' ? short : short.match(/\d+/)?.[0]).toBe(locale === 'ar' ? 'الرد خلال يومي عمل' : '2');
  for (const words of [hours, short, full]) expect(words).not.toMatch(PROMISE);
});

it('gives a regional language its own words, and an unknown one English', () => {
  expect(answeringTime('de-AT')).toBe(answeringTime('de'));
  expect(answeringTime('it')).toBe(answeringTime('en'));
});

it.each(LANGUAGES)('is what the contact page says in %s, with no other hours beside it', (locale) => {
  mockLocale = locale;
  const page = renderToStaticMarkup(<ContactClientPage />).replace(/&#x27;/g, "'");
  const { hours, short, full } = answeringTime(locale);
  for (const words of [hours, short, full]) expect(page).toContain(words);
  expect(page).toContain('<span dir="ltr" class="font-bold text-white">8:30 - 17:00</span>');
  expect(page).not.toMatch(/9:00 AM|10:00 AM/);
  expect(page.replace(/<[^>]+>/g, '\n')).not.toMatch(PROMISE);
});

it('tells search engines the same office hours', async () => {
  const page = renderToStaticMarkup(await OrganizationSchema());
  expect(page).toContain('"dayOfWeek":["Monday","Tuesday","Wednesday","Thursday","Friday"],"opens":"08:30","closes":"17:00"');
});

it('has no other answering promise in any page, mail, text for search engines or language', () => {
  const found: string[] = [];
  const walk = (dir: string) => fs.readdirSync(path.join(process.cwd(), dir), { withFileTypes: true }).forEach((entry) => {
    const at = `${dir}/${entry.name}`;
    if (/^(__tests__|admin|node_modules)$/.test(entry.name)) return;
    if (entry.isDirectory()) return walk(at);
    if (!/\.(tsx?|json|html)$/.test(entry.name) || /\.test\./.test(entry.name) || at === 'lib/content/answeringTime.ts') return;
    fs.readFileSync(path.join(process.cwd(), at), 'utf8').split('\n').forEach((line, index) => {
      if (/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(line)) return;
      const hit = PROMISE.exec(line);
      if (hit) found.push(`${at}:${index + 1} ${hit[0]}`);
    });
  });
  ['app', 'components', 'lib', 'contexts', 'messages'].forEach(walk);
  expect(found).toEqual([]);
});
