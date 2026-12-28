/** @jest-environment node */
import { NextRequest } from 'next/server';

const mockConnect = jest.fn();
const mockIndexes = jest.fn();
jest.mock('@/lib/dbConnect', () => ({ __esModule: true, default: () => mockConnect() }));
jest.mock('@/lib/db/liveIndexes', () => ({ ensureLiveIndexesOnce: () => mockIndexes() }));
import { GET } from '@/app/api/cron/housekeeping/route';

const SECRET = 'unit-test-only-housekeeping-secret';
const before = process.env.CRON_SECRET;
const ask = (given?: string) => GET(new NextRequest('https://dashboard.example/api/cron/housekeeping', { headers: given ? { authorization: `Bearer ${given}` } : {} }));
beforeEach(() => { process.env.CRON_SECRET = SECRET; mockConnect.mockReset().mockResolvedValue({}); mockIndexes.mockReset().mockResolvedValue([]); });
afterAll(() => { if (before === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = before; });

it('does nothing without the job secret', async () => {
  expect((await ask()).status).toBe(401);
  expect((await ask('wrong')).status).toBe(401);
  delete process.env.CRON_SECRET;
  expect((await ask(SECRET)).status).toBe(503);
  expect(mockConnect).not.toHaveBeenCalled();
});

it('says how many indexes were refused, and never which', async () => {
  mockIndexes.mockResolvedValue(['Tour: IndexOptionsConflict']);
  expect(await (await ask(SECRET)).json()).toEqual({ success: true, refused: 1 });
});

it('answers 503 when the database is away', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  mockConnect.mockRejectedValue(new Error('mongodb://somebody:secret@example'));
  const answer = await ask(SECRET);
  expect([answer.status, await answer.json()]).toEqual([503, { success: false }]);
});
