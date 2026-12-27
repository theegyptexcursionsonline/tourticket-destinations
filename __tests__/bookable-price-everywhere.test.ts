/**
 * A trip that keeps an older stored price (57) beside options from 123 was told to search engines
 * at 57 and could only be booked from 123 (#1751). Every list takes the price from lib/pricing/displayPrice.ts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { atSellingPrice, bookableTripPrice } from '@/lib/pricing/displayPrice';

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

describe('atSellingPrice', () => {
  it('leads with what the cheapest option sells at, higher or lower than the stored price', () => {
    const low = { discountPrice: 80, originalPrice: 120, bookingOptions: [{ price: 120 }] };
    expect(atSellingPrice(low)).toMatchObject({ discountPrice: 120, originalPrice: 120 });
    const high = { discountPrice: 140, originalPrice: 180, bookingOptions: [{ price: 125 }, { price: 200 }] };
    expect(atSellingPrice(high)).toMatchObject({ discountPrice: 125, originalPrice: 125 });
  });

  it('keeps a real reduction visible', () => {
    const tour = { discountPrice: 50, discountPercent: 25, bookingOptions: [{ price: 100, applyTourDiscount: true }] };
    expect(atSellingPrice(tour)).toMatchObject({ discountPrice: 75, originalPrice: 100 });
  });

  it('leaves every other trip exactly as it is', () => {
    for (const tour of [
      { discountPrice: 120, originalPrice: 160, bookingOptions: [{ price: 120 }] },
      { discountPrice: 45, originalPrice: 60, bookingOptions: [] },
      { discountPrice: 45 },
      { discountPrice: 45, discountPercent: 20 },
      { discountPrice: 45, bookingOptions: [{ price: 0 }] },
    ]) expect(atSellingPrice(tour)).toBe(tour);
  });

  it('agrees with the trip page', () => {
    const tour = { discountPrice: 80, bookingOptions: [{ price: 150, timeSlots: [{ price: 110 }] }] };
    expect(atSellingPrice(tour).discountPrice).toBe(bookableTripPrice(tour)?.price);
    // And it stays so when a page works it out once more, with a percentage off as well.
    const reduced = { discountPrice: 80, discountPercent: 25, bookingOptions: [{ price: 100, applyTourDiscount: true }] };
    expect(bookableTripPrice(atSellingPrice(reduced))).toEqual(bookableTripPrice(reduced));
  });
});

it.each([
  'app/[locale]/HomePageServer.tsx',
  'app/[locale]/tours/page.tsx',
  'app/[locale]/egypt/page.tsx',
  'app/[locale]/destinations/[slug]/page.tsx',
  'app/[locale]/[slug]/TourDetailContent.tsx',
  'app/[locale]/category/[category-name]/page.tsx',
  'app/[locale]/attraction/[slug]/page.tsx',
  'app/api/tours/public/route.ts',
  'app/api/search/live/route.ts',
  'app/api/search/tours/route.ts',
  'app/api/interests/[slug]/route.ts',
  'lib/content/blogReader.ts',
])('%s prepares its trips at the bookable price', (file) => {
  expect(read(file).match(/atSellingPrice\(/g)?.length ?? 0).toBeGreaterThan(0);
});
