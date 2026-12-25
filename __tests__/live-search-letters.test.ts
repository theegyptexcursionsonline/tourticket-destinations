/** @jest-environment node */
// The live search dropped every letter outside a-z before looking: "Wüste" looked for "ste",
// and Arabic or Russian words looked for nothing at all.
const mockFind = jest.fn();
jest.mock('@/lib/dbConnect', () => ({ __esModule: true, default: async () => undefined }));
jest.mock('@/lib/tenant', () => ({ getTenantFromRequest: async () => 'brand', buildStrictTenantQuery: (query: object, tenantId: string) => ({ ...query, tenantId }) }));
jest.mock('@/lib/models/Tour', () => ({ __esModule: true, default: { find: (query: unknown) => { mockFind(query); const chain: Record<string, unknown> = {}; for (const step of ['select', 'populate', 'sort', 'limit']) chain[step] = () => chain; chain.lean = async () => []; return chain; } } }));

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
