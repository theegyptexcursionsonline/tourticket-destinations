/**
 * @jest-environment node
 *
 * Only an opened page may write the remembered language (lib/i18n/languageCookie.ts).
 */
import { NextRequest } from 'next/server';
import { proxy } from '@/proxy';

// As next-intl 4 does (middleware/syncCookie.js): write the language of the address when the
// remembered one differs.
jest.mock('next-intl/middleware', () => {
  const { NextResponse } = jest.requireActual('next/server');
  return {
    __esModule: true,
    default: () => (incoming: NextRequest) => {
      const response = NextResponse.next({ request: { headers: new Headers(incoming.headers) } });
      const language = incoming.nextUrl.pathname.split('/')[1];
      if (incoming.cookies.get('NEXT_LOCALE')?.value !== language) response.cookies.set('NEXT_LOCALE', language, { path: '/' });
      return response;
    },
  };
});

const open = async (kind?: string) => {
  const headers: Record<string, string> = { host: 'hurghadaspeedboat.com', cookie: 'NEXT_LOCALE=en' };
  if (kind) headers['sec-fetch-dest'] = kind;
  return proxy(new NextRequest('https://hurghadaspeedboat.com/ar/tours', { headers }));
};
const written = (response: Response) => response.headers.getSetCookie().filter((cookie) => cookie.startsWith('NEXT_LOCALE='));

it('a page fetched in the background leaves the remembered language alone', async () => {
  const response = await open('empty');
  expect(written(response)).toEqual([]);
  // Everything else on the response stays: the brand's cookie and the words for the server.
  expect(response.headers.getSetCookie().some((cookie) => cookie.startsWith('tenantId='))).toBe(true);
  expect(response.headers.get('x-middleware-override-headers')).toContain('x-tenant-id');
});

it.each([['document'], [undefined]])('an opened page (%s) is remembered', async (kind) => {
  expect(written(await open(kind))).toHaveLength(1);
});
