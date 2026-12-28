import { NextRequest, NextResponse } from 'next/server';
import dbConnect from '@/lib/dbConnect';
import { ensureLiveIndexesOnce } from '@/lib/db/liveIndexes';
import { requireCronSecret } from '@/lib/security/cronAuth';

/** Asked every five minutes by keep-warm: opens the database and, once per release, asks for its indexes. */
export async function GET(request: NextRequest) {
  const authError = requireCronSecret(request);
  if (authError) return authError;
  try {
    await dbConnect();
    const refused = await ensureLiveIndexesOnce();
    return NextResponse.json({ success: true, refused: refused.length });
  } catch (error) {
    console.error('Housekeeping failed:', error instanceof Error ? error.name : 'error');
    return NextResponse.json({ success: false }, { status: 503 });
  }
}
