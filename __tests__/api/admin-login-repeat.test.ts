/** @jest-environment node */
// On the German sites one ready-made refusal was handed out every time; its body can be read once, so
// the second wrong password failed. This network builds a new one each time, and must keep doing so.
import { NextRequest } from 'next/server';

jest.mock('@/lib/dbConnect', () => ({ __esModule: true, default: async () => undefined }));
jest.mock('@/lib/jwt', () => ({ signToken: async () => 'token' }));
jest.mock('@/lib/auth/userSecondFactor', () => ({ verifyAndConsumeUserSecondFactor: async () => false }));
jest.mock('@/lib/auth/loginAudit', () => new Proxy({ __esModule: true }, { get: (target, name) => (name in target ? Reflect.get(target, name) : async () => undefined) }));
const mockQuery = (row: unknown) => { const query: Record<string, unknown> = {}; query.select = () => query; query.lean = async () => row; query.then = (done: (value: unknown) => unknown) => Promise.resolve(row).then(done); return query; };
jest.mock('@/lib/models/user', () => ({ __esModule: true, default: { findOne: () => mockQuery(mockAccount) } }));
let mockAccount: unknown = null;

const attempt = () => new NextRequest('https://staff.example/api/admin/login', { method: 'POST', body: JSON.stringify({ username: 'staff@example.com', email: 'staff@example.com', password: 'wrong-password' }) });

it('a wrong password is refused every time, each with its own readable answer', async () => {
  const { POST } = await import('@/app/api/admin/login/route');
  const answers = [await POST(attempt()), await POST(attempt()), await POST(attempt())];
  for (const answer of answers) {
    expect(answer.status).toBe(401);
    await expect(answer.json()).resolves.toEqual({ success: false, error: 'Invalid credentials' });
  }
  expect(new Set(answers).size).toBe(3);
});

it('a deactivated account is refused like any other, so nobody learns that it exists', async () => {
  const { POST } = await import('@/app/api/admin/login/route');
  mockAccount = { isActive: false, password: 'x', role: 'admin' };
  const answer = await POST(attempt());
  mockAccount = null;
  expect(answer.status).toBe(401);
  await expect(answer.json()).resolves.toEqual({ success: false, error: 'Invalid credentials' });
});

it('no address keeps one ready-made answer for everybody', () => {
  const { execFileSync } = jest.requireActual('node:child_process') as typeof import('node:child_process');
  const files = execFileSync('git', ['ls-files', 'app/**/*.ts', 'lib/**/*.ts', 'proxy.ts'], { encoding: 'utf8' }).split('\n').filter((file) => file && !/test/.test(file));
  const { existsSync, readFileSync } = jest.requireActual('node:fs') as typeof import('node:fs');
  const shared = files.filter((file) => existsSync(file) && /^(export )?(const|let) \w+(\s*:[^=]+)?\s*=\s*(NextResponse\.|Response\.|new (Next)?Response\()/m.test(readFileSync(file, 'utf8')));
  expect(files.length).toBeGreaterThan(100);
  expect(shared).toEqual([]);
});
