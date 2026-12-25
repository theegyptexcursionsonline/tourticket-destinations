/**
 * The row of contact cards. A card is about as wide as one of three in a full
 * row, whatever the number, and a shorter row sits in the middle of the page.
 */
const ROWS: Record<number, string> = {
  1: 'mx-auto max-w-md',
  2: 'mx-auto max-w-4xl md:grid-cols-2',
  3: 'md:grid-cols-3',
};

export function contactCardRow(count: number): string {
  return ROWS[Math.min(3, Math.max(1, count))];
}
