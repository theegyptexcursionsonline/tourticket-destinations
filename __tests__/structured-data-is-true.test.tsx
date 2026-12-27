import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';

jest.mock('@/lib/seo/requestBaseUrl', () => ({ requestBaseUrl: async () => 'https://brand.example' }));
jest.mock('@/lib/tenant', () => ({ getTenantFromRequest: async () => 'brand', getTenantPublicConfig: async () => ({ name: 'Brand Tours' }) }));

import TourSchema from '@/components/schema/TourSchema';
import ToursListSchema from '@/components/schema/ToursListSchema';

const trip = { title: 'Boat trip', slug: 'boat-trip', originalPrice: 60, discountPrice: 45, rating: 4.9, reviewCount: 312 };
const data = async (element: Promise<React.ReactElement | null>) => {
  const html = renderToStaticMarkup((await element)!);
  return html.slice(html.indexOf('>') + 1, html.lastIndexOf('<'));
};
const product = (json: string) => JSON.parse(json)['@graph'].find((node: { '@type': string }) => node['@type'] === 'Product');

it('a trip nobody has reviewed claims no rating, whatever number the trip itself carries', async () => {
  const json = await data(TourSchema({ tour: trip, reviews: [] }));
  expect(json).not.toMatch(/aggregateRating|reviewCount|"Review"|4\.9|312/);
});

it('real reviews give their own count and average', async () => {
  const reviews = [5, 4, 4].map((rating) => ({ rating, comment: 'Lovely', user: { name: 'Guest' } }));
  expect(product(await data(TourSchema({ tour: trip, reviews }))).aggregateRating).toMatchObject({ ratingValue: '4.3', reviewCount: '3' });
});

it('trip lists claim no ratings', async () => {
  expect(await data(ToursListSchema({ tours: [trip] }))).not.toMatch(/aggregateRating|reviewCount/);
});

it('names the brand and the address the trip really has', async () => {
  for (const json of [await data(TourSchema({ tour: trip })), await data(ToursListSchema({ tours: [trip] }))]) {
    expect(json).toContain('https://brand.example/boat-trip');
    expect(json).not.toMatch(/\/tour\/|Egypt Excursions Online/);
  }
  expect(product(await data(TourSchema({ tour: trip }))).brand.name).toBe('Brand Tours');
});

it('only the trip page’s own component tells search engines about reviews', () => {
  const files = (folder: string): string[] => fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => (
    entry.isDirectory() ? (entry.name === '__tests__' ? [] : files(path.join(folder, entry.name))) : /\.tsx?$/.test(entry.name) ? [path.join(folder, entry.name)] : []));
  const found = [...files('app/[locale]'), ...files('components')].filter((file) => /'@type': '(Review|AggregateRating)'|your-domain\.com/.test(fs.readFileSync(file, 'utf8')));
  expect(found).toEqual(['components/schema/TourSchema.tsx']);
});
