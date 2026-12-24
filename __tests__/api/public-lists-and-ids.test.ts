/** @jest-environment node */
import { NextRequest } from 'next/server';

const mockChain = (rows: unknown[]) => {
  const chain: Record<string, jest.Mock> = {};
  for (const method of ['select', 'populate', 'sort', 'skip', 'limit']) chain[method] = jest.fn(() => chain);
  chain.lean = jest.fn(async () => rows);
  return chain;
};
const mockPageFind = jest.fn();
const mockPageCount = jest.fn();
const mockCategoryFind = jest.fn();
const mockTourFind = jest.fn();
const mockConnect = jest.fn(async () => undefined);
jest.mock('@/lib/dbConnect', () => ({ __esModule: true, default: () => mockConnect() }));
jest.mock('@/lib/tenant', () => ({
  getTenantFromRequest: async () => 'brand-one',
  getTenantConfigCached: async () => null,
  buildStrictTenantQuery: (filter: Record<string, unknown>, tenantId: string) => ({ ...filter, tenantId }),
}));
jest.mock('@/lib/models/AttractionPage', () => ({ __esModule: true, default: { find: (...a: unknown[]) => mockPageFind(...a), countDocuments: (...a: unknown[]) => mockPageCount(...a) } }));
jest.mock('@/lib/models/Category', () => ({ __esModule: true, default: { find: (...a: unknown[]) => mockCategoryFind(...a) } }));
jest.mock('@/lib/models/Tour', () => ({ __esModule: true, default: { find: (...a: unknown[]) => mockTourFind(...a), distinct: jest.fn(async () => []) } }));
jest.mock('@/lib/models/StopSale', () => ({ __esModule: true, default: {} }));
jest.mock('@/lib/models/SpecialOffer', () => ({ __esModule: true, default: {} }));

const get = (path: string) => new NextRequest(`https://brand-one.example${path}`);
const category = 'a'.repeat(24);

beforeEach(() => {
  jest.clearAllMocks();
  mockPageFind.mockReturnValue(mockChain([{ _id: 'p1', title: 'One', categoryId: category }, { _id: 'p2', title: 'Two', categoryId: 'b'.repeat(24) }]));
  mockPageCount.mockResolvedValue(5);
  mockCategoryFind.mockReturnValue(mockChain([{ _id: category, name: 'Boats', slug: 'boats' }]));
  mockTourFind.mockReturnValue(mockChain([]));
});

describe('public page lists', () => {
  it.each([
    ['attraction-pages', undefined],
    ['attractions', 'attraction'],
    ['categories/pages', 'category'],
  ])('/api/%s lists this brand only, as cards, with paging', async (route, pageType) => {
    const { GET } = await import(`@/app/api/${route}/route`);
    const body = await (await GET(get(`/api/${route}?limit=2&page=2`))).json();
    const [query, fields] = mockPageFind.mock.calls[0];
    expect(query).toEqual({ isPublished: true, archivedAt: null, tenantId: 'brand-one', ...(pageType ? { pageType } : {}) });
    expect(fields).toMatchObject({ title: 1, slug: 1, isPublished: 1 });
    expect(fields).not.toHaveProperty('translations');
    expect(mockCategoryFind.mock.calls[0][0]).toMatchObject({ tenantId: 'brand-one' });
    expect(body.data.map((page: { categoryId: { name?: string } | null }) => page.categoryId?.name ?? null)).toEqual(['Boats', null]);
    expect(body.pagination).toEqual({ page: 2, limit: 2, total: 5, totalPages: 3, hasMore: true });
  });
});

describe('attraction and interest names', () => {
  it.each([['', 'brand-one'], ['?tenantId=all', 'brand-one'], ['?tenantId=brand-two', 'brand-two']])('%s answers for one brand', async (query, tenantId) => {
    const { GET } = await import('@/app/api/attractions-interests/route');
    expect((await GET(get(`/api/attractions-interests${query}`))).status).toBe(200);
    expect(mockPageFind.mock.calls[0][0]).toEqual({ isPublished: true, archivedAt: null, tenantId });
  });
});

describe('malformed ids', () => {
  it.each(['not-an-id', 'twelve-chars', '1'])('answer 400 before any lookup: %s', async (id) => {
    const params = { params: Promise.resolve({ tourId: id }) };
    const availability = await import('@/app/api/availability/[tourId]/route');
    const offers = await import('@/app/api/offers/tour/[tourId]/route');
    expect((await availability.GET(get(`/api/availability/${id}?month=1&year=2027`), params)).status).toBe(400);
    expect((await offers.GET(get(`/api/offers/tour/${id}`), params)).status).toBe(400);
    expect(mockConnect).not.toHaveBeenCalled();
  });
});

describe('tour search', () => {
  const search = async (query: string) => (await import('@/app/api/search/tours/route')).GET(get(`/api/search/tours${query}`));
  const cards = (body: unknown) => (Array.isArray(body) ? body : (body as { data: unknown[] }).data);

  it('sends cards in the visitor language, without the translations or staff fields', async () => {
    const chain = mockChain([{ _id: 't1', title: 'Dive', duration: '2 hours', translations: { ru: { title: 'Дайвинг', duration: ' ' } } }]);
    mockTourFind.mockReturnValue(chain);
    const body = await (await search('?locale=ru')).json();
    expect(cards(body)).toEqual([{ _id: 't1', title: 'Дайвинг', duration: '2 hours' }]);
    const fields = String(chain.select.mock.calls[0][0]).split(' ');
    expect(fields).toEqual(expect.arrayContaining(['title', 'pricingSummaries', 'bookingOptions.timeSlots.price', 'translations.ru.title']));
    expect(fields).not.toEqual(expect.arrayContaining(['translations']));
    expect(fields.some((field) => /createdBy|updatedBy|longDescription/.test(field))).toBe(false);
    expect(chain.sort.mock.calls[0][0]).toMatchObject({ _id: 1 });
  });

  it('refuses a price that is not a number, and never widens a filter with a bad id', async () => {
    expect((await search('?minPrice=abc')).status).toBe(400);
    expect(mockTourFind).not.toHaveBeenCalled();
    expect((await search('?categories=bad')).status).toBe(200);
    expect(mockTourFind.mock.calls[0][0]).toMatchObject({ category: { $in: [] }, tenantId: 'brand-one' });
  });

  it('treats search text as text, and one letter still searches', async () => {
    await search('?q=(');
    expect(JSON.stringify(mockTourFind.mock.calls[1][0])).toContain('\\\\(');
    expect((mockTourFind.mock.calls[1][0] as { $and: Array<{ $or: unknown[] }> }).$and[0].$or).toHaveLength(1);
  });
});
