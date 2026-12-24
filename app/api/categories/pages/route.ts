import { NextRequest, NextResponse } from 'next/server';
import dbConnect from '@/lib/dbConnect';
import { listPublicAttractionPages } from '@/lib/attractionPages/publicList';
import { getTenantFromRequest } from '@/lib/tenant';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const tenantId = await getTenantFromRequest();
    await dbConnect(tenantId);
    const list = await listPublicAttractionPages(tenantId, request.nextUrl.searchParams, { pageType: 'category' });
    return NextResponse.json({ success: true, ...list });
  } catch (error) {
    console.error('Error fetching category pages:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch category pages' }, { status: 500 });
  }
}
