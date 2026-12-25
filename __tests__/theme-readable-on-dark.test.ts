/** @jest-environment node */
import fs from 'node:fs';
import { contrast, DARK_PANEL, readableOnDark } from '@/lib/theme/readableOnDark';

it.each(['#0f73ba', '#dc2626', '#b89b7a', '#000000', '#1f2937', '#0a5', '#2563eb', '#065f46'])('%s reads on the dark theme’s panels', (color) => {
  expect(contrast(readableOnDark(color), DARK_PANEL)).toBeGreaterThanOrEqual(4.5);
});
it('leaves a colour alone that already reads, and never fails on a bad one', () => {
  expect(readableOnDark('#fbbf24')).toBe('#fbbf24');
  expect(contrast(readableOnDark('nonsense'), DARK_PANEL)).toBeGreaterThan(10);
});
it('is what brand-coloured words use in the dark theme only', () => {
  expect(fs.readFileSync('app/[locale]/layout.tsx', 'utf8')).toContain('--primary-on-dark: ${readableOnDark(pc)};');
  const uses = fs.readFileSync('app/globals.css', 'utf8').split('}').filter((rule) => rule.includes('var(--primary-on-dark'));
  expect(uses).toHaveLength(1);
  expect(uses[0]).toContain('html[data-storefront-theme="dark"]');
});
