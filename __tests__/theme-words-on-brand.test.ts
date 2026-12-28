/** @jest-environment node */
import fs from 'node:fs';
import { contrast } from '@/lib/theme/readableOnDark';
import { brandFillHover, KEEPS_WHITE, wordsOnBrand } from '@/lib/theme/wordsOnBrand';

const BRANDS = {
  speedboat: '#00CED1', hurghada: '#EA2B16', cairo: '#0F73BA', makadi: '#FF7105', luxor: '#BA9C7E',
  sharm: '#109D58', aswan: '#8C827C', marsaAlam: '#599345', elGouna: '#35CBFE', dahab: '#9ABBDE',
};

// Every brand but the one named exception. A new colour under 4.5 fails here.
it.each(Object.entries(BRANDS).filter(([name]) => name !== 'hurghada'))('%s: the words on a button read, at rest and under the pointer', (_name, color) => {
  const words = wordsOnBrand(color);
  expect(contrast(words, color)).toBeGreaterThanOrEqual(4.5);
  if (words !== '#ffffff') expect(contrast(words, brandFillHover(color, '#000000'))).toBeGreaterThanOrEqual(4.5);
});

it('keeps white on one red by name, recorded as just under the line, and on no other', () => {
  expect(KEEPS_WHITE).toEqual({ 'hurghada-excursions-online': BRANDS.hurghada });
  expect(BRANDS.hurghada).toBe('#EA2B16');
  const white = contrast('#ffffff', BRANDS.hurghada);
  expect([white, contrast('#111827', BRANDS.hurghada), contrast('#000000', BRANDS.hurghada)].map((ratio) => ratio.toFixed(2))).toEqual(['4.32', '4.10', '4.86']);
  expect(white).toBeLessThan(4.5);
  expect(contrast('#ffffff', '#E42A15')).toBeGreaterThanOrEqual(4.5);

  expect(wordsOnBrand('#EA2B16', 'hurghada-excursions-online')).toBe('#ffffff');
  expect(wordsOnBrand('#ea2b16', 'hurghada-excursions-online')).toBe('#ffffff');
  expect(brandFillHover('#EA2B16', 'usual', 'hurghada-excursions-online')).toBe('usual');
  // The same red on another brand, and another red on this one, follow the rule.
  for (const [color, brand] of [['#EA2B16', 'dahab-excursions'], ['#EA2B16', undefined], ['#EA2B17', 'hurghada-excursions-online'], ['#9ABBDE', 'hurghada-excursions-online']] as const) {
    expect(contrast(wordsOnBrand(color, brand), color)).toBeGreaterThanOrEqual(4.5);
  }
});

it('keeps white, and the usual hover shade, on the one brand where white reads', () => {
  expect(Object.entries(BRANDS).filter(([, color]) => wordsOnBrand(color) === '#ffffff').map(([name]) => name)).toEqual(['cairo']);
  expect(brandFillHover('#0F73BA', 'usual')).toBe('usual');
});

it('has readable words for every colour there is', () => {
  for (let red = 0; red < 256; red += 15) for (let green = 0; green < 256; green += 15) for (let blue = 0; blue < 256; blue += 15) {
    const color = `#${[red, green, blue].map((part) => part.toString(16).padStart(2, '0')).join('')}`;
    expect(contrast(wordsOnBrand(color), color)).toBeGreaterThanOrEqual(4.5);
  }
});

it.each([undefined, null, '', 'red', '#12345', 'url(x)'])('keeps white on a colour it cannot read (%s)', (color) => {
  expect(wordsOnBrand(color)).toBe('#ffffff');
});

it('reads a short colour like the long one', () => {
  expect(wordsOnBrand('#fff')).toBe('#111827');
  expect(brandFillHover('#0af', 'x')).toBe(brandFillHover('#00aaff', 'x'));
});

it('changes nothing for a brand without the mark', () => {
  const css = fs.readFileSync('app/globals.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = css.split('}').filter((rule) => /var\(--(on-primary|primary-fill-hover)\)/.test(rule));
  expect(rules.length).toBeGreaterThan(3);
  for (const rule of rules) for (const selector of rule.split('{')[0].split(/,\s*\n/)) {
    expect(selector.trim()).toMatch(/^html\[data-brand-words="dark"\] /);
  }
  expect(fs.readFileSync('app/[locale]/layout.tsx', 'utf8')).toContain("data-brand-words={darkWords ? 'dark' : undefined}");
});

it('gives the buttons in the mails readable words too', () => {
  for (const file of fs.readdirSync('lib/email/templates')) {
    const html = fs.readFileSync(`lib/email/templates/${file}`, 'utf8');
    expect(html).not.toMatch(/background:\{\{primaryColor\}\}; color:#ffffff/);
  }
});
