/** @jest-environment node */
// The live search dropped every letter outside a-z before looking: "Wüste" looked for "ste",
// and Arabic or Russian words looked for nothing at all.
const mockFind = jest.fn();
let mockRows: Array<Record<string, unknown>> = [];
jest.mock('@/lib/dbConnect', () => ({ __esModule: true, default: async () => undefined }));
jest.mock('@/lib/tenant', () => ({ getTenantFromRequest: async () => 'brand', buildStrictTenantQuery: (query: object, tenantId: string) => ({ ...query, tenantId }) }));
jest.mock('@/lib/models/Tour', () => ({ __esModule: true, default: { find: (query: unknown) => { mockFind(query); const chain: Record<string, unknown> = {}; for (const step of ['select', 'populate', 'sort', 'limit']) chain[step] = () => chain; chain.lean = async () => mockRows; return chain; } } }));

import { NextRequest } from 'next/server';
import { GET } from '@/app/api/search/live/route';

const wordsLookedFor = async (text: string) => {
  mockFind.mockClear();
  await GET(new NextRequest(`https://brand.example/api/search/live?q=${encodeURIComponent(text)}`));
  const conditions = mockFind.mock.calls[0]?.[0].$and[1].$or ?? [];
  return conditions.map((condition: { $or: Array<{ title?: { $regex: string } }> }) => condition.$or[0].title?.$regex);
};

it.each([
  ['Wüste', ['wüste']],
  ['Ausflüge nach Ägypten', ['ausflüge', 'nach', 'ägypten']],
  ['الأهرامات', ['الأهرامات']],
  ['Пирамиды', ['пирамиды']],
  ['safari', ['safari']],
])('looks for the whole words of %s', async (text, words) => {
  await expect(wordsLookedFor(text)).resolves.toEqual(words);
});

it('still takes nothing but letters and digits from a guest', async () => {
  await expect(wordsLookedFor('sa.*(fari)+$ [x]{9}')).resolves.toEqual(['sa', 'fari']);
  await expect(wordsLookedFor('.*')).resolves.toEqual([]);
});

it('gives every language the number its reading-time sentence asks for', () => {
  const page = jest.requireActual('node:fs').readFileSync(`${process.cwd()}/app/[locale]/blog/BlogClientPage.tsx`, 'utf8') as string;
  expect(page.match(/t\('readTime', \{ count: /g)).toHaveLength((page.match(/t\('readTime'/g) ?? []).length);
});

describe('trips translated into the page’s language', () => {
  const ask = async (text: string, locale: string) => {
    mockFind.mockClear();
    const answer = await GET(new NextRequest(`https://brand.example/api/search/live?q=${encodeURIComponent(text)}&locale=${encodeURIComponent(locale)}`));
    return { looked: mockFind.mock.calls[0][0].$and[1].$or[0].$or.flatMap((part: object) => Object.keys(part)), data: (await answer.json()).data };
  };
  afterEach(() => { mockRows = []; });

  it('are looked for, and shown, by the title the guest reads', async () => {
    mockRows = [{ _id: '1', slug: 'abu-simbel', title: 'Abu Simbel Day Trip', translations: { ar: { fields: { title: 'رحلة إلى أبو سمبل' } } } }, { _id: '2', slug: 'edfu', title: 'Edfu' }];
    const { looked, data } = await ask('سمبل', 'ar');
    expect(looked).toEqual(['title', 'translations.ar.fields.title', 'translations.ar.title', 'location', 'tags']);
    expect(data).toEqual([{ _id: '1', slug: 'abu-simbel', title: 'رحلة إلى أبو سمبل' }, { _id: '2', slug: 'edfu', title: 'Edfu' }]);
  });

  it.each(['xx', '$where', 'ar.fields', ''])('an unknown language %p never reaches the database', async (locale) => {
    expect((await ask('luxor', locale)).looked).toEqual(['title', 'location', 'tags']);
  });
});
