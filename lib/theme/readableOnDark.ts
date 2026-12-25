/** The lightest panel the dark theme puts brand-coloured words on (Tailwind gray-800). */
export const DARK_PANEL = '#1f2937';

function channels(hex: string): [number, number, number] | null {
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(hex);
  const full = short ? `#${short.slice(1).map((digit) => digit + digit).join('')}` : hex.slice(0, 7);
  if (!/^#[0-9a-f]{6}$/i.test(full)) return null;
  const value = Number.parseInt(full.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
}

function luminance(rgb: readonly number[]): number {
  const [red, green, blue] = rgb.map((part) => {
    const share = part / 255;
    return share <= 0.03928 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function contrast(first: string, second: string): number {
  const [a, b] = [channels(first), channels(second)].map((rgb) => luminance(rgb ?? [0, 0, 0]));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/**
 * A brand colour chosen for white pages is often too dark to read on the dark
 * theme's panels (3.5:1 for the Cairo blue, on prices). This keeps its hue and
 * mixes in just enough white for 4.5:1. A colour that already reads is unchanged.
 */
export function readableOnDark(color: string): string {
  const rgb = channels(color);
  if (!rgb) return '#f8fafc';
  for (let white = 0; white <= 100; white += 4) {
    const mixed = `#${rgb.map((part) => Math.round(part + ((255 - part) * white) / 100).toString(16).padStart(2, '0')).join('')}`;
    if (contrast(mixed, DARK_PANEL) >= 4.5) return white === 0 ? color : mixed;
  }
  return '#ffffff';
}
