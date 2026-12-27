import { NextResponse } from 'next/server';

/**
 * The remembered language is what the visitor's last opened page was in, nothing else.
 *
 * The site's links are fetched ahead of a click. After a change from Arabic to English such a
 * fetch for an Arabic page still under way came back last, wrote "Arabic" again, and the next
 * link opened in Arabic. A fetch in the background therefore never writes the language; the
 * browser says which kind a request is (older ones that do not are treated as before).
 */
export function withoutLanguageCookieInBackground(request: Request, response: NextResponse): NextResponse {
  const kind = request.headers.get('sec-fetch-dest');
  if (!kind || kind === 'document' || !response.headers.has('set-cookie')) return response;

  const headers = new Headers(response.headers);
  // next-intl's language is the only cookie a response carries this early.
  headers.delete('set-cookie');
  headers.delete('x-middleware-set-cookie');
  return new NextResponse(null, { status: response.status, headers });
}
