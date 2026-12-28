import { NextRequest, NextResponse } from 'next/server';
import { setTripMails } from '@/lib/email/tripMailOptOut';
import { getTenantFromRequest } from '@/lib/tenant';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ token: string }> };
const HEADERS = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };

/** Opening the link changes nothing: it leads to the page with the button. */
export async function GET(_request: NextRequest, { params }: Context) {
  const { token } = await params;
  return new NextResponse(null, { status: 303, headers: { ...HEADERS, Location: `/unsubscribe/${encodeURIComponent(token)}` } });
}

/**
 * The page's button, and the mail program's own (RFC 8058: a form with
 * `List-Unsubscribe=One-Click`). The signed link is the permission, so there is no sign-in and
 * no limit per address: mail programs send all their readers' requests from a few servers.
 */
export async function POST(request: NextRequest, { params }: Context) {
  const { token } = await params;
  const again = request.headers.get('content-type')?.startsWith('application/json')
    && (await request.json().catch(() => null))?.again === true;
  try {
    const state = await setTripMails(await getTenantFromRequest(), token, again ? 'on' : 'off');
    return state
      ? NextResponse.json({ success: true, state }, { headers: HEADERS })
      : NextResponse.json({ success: false }, { status: 404, headers: HEADERS });
  } catch (error) {
    console.error('Unsubscribe failed:', error instanceof Error ? error.name : 'error');
    return NextResponse.json({ success: false }, { status: 503, headers: HEADERS });
  }
}
