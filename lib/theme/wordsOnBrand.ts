import { contrast } from './readableOnDark';

/** WCAG AA for ordinary words. */
const READABLE = 4.5;
const isColour = (color: unknown): color is string =>
  typeof color === 'string' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(color);

/**
 * Hurghada Excursions Online, decided 28 Dec 2026: its red buttons keep white words. White reads at
 * 4.32:1, just UNDER the 4.5 line; slate reaches 4.10, and black 4.86 but looks worse on this
 * red. Holds for this brand and this red only: another colour is measured like any other. The
 * nearest red on which white passes is #E42A15 (4.52); changing the brand's colour is the owner's.
 */
export const KEEPS_WHITE: Readonly<Record<string, string>> = { 'hurghada-excursions-online': '#EA2B16' };

/**
 * The words that go on a button or badge filled with the brand's colour. White
 * where it reads; otherwise slate, or black where slate is not dark enough. One
 * of the three always reads: no colour is too dark for white and for black. `brand` is only
 * for the exception above.
 */
export function wordsOnBrand(color: unknown, brand?: string | null): '#ffffff' | '#111827' | '#000000' {
  if (!isColour(color) || contrast('#ffffff', color) >= READABLE) return '#ffffff';
  if (brand && Object.hasOwn(KEEPS_WHITE, brand) && KEEPS_WHITE[brand] === color.toUpperCase()) return '#ffffff';
  return contrast('#111827', color) >= READABLE ? '#111827' : '#000000';
}

/**
 * The fill of such a button under the pointer. The brand's own hover shade is
 * darker, which would take dark words below the line, so there it goes lighter.
 */
export function brandFillHover(color: string, usualHover: string, brand?: string | null): string {
  if (wordsOnBrand(color, brand) === '#ffffff') return usualHover;
  const hex = color.length === 4 ? color.slice(1).replace(/./g, '$&$&') : color.slice(1, 7);
  return `#${[0, 2, 4].map((at) => {
    const part = Number.parseInt(hex.slice(at, at + 2), 16);
    return Math.round(part + (255 - part) * 0.18).toString(16).padStart(2, '0');
  }).join('')}`;
}
