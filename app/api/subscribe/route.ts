import { NextResponse } from 'next/server';

/** No newsletter service is connected, so no address may be accepted (see lib/newsletter.ts). */
export async function POST() {
  return NextResponse.json(
    { success: false, error: 'The newsletter is not available. Nothing was saved.' },
    { status: 503, headers: { 'Cache-Control': 'no-store' } },
  );
}
