import type { Types } from 'mongoose';
import { NextRequest, NextResponse } from 'next/server';
import dbConnect from '@/lib/dbConnect';
import Blog from '@/lib/models/Blog';
import { buildStrictTenantQuery, getTenantFromRequest } from '@/lib/tenant';
import { requestVisitor } from '@/lib/security/requestVisitor';
import { limitKeyFor } from '@/lib/security/visitorAddress';

// Simple in-memory rate limiter to prevent like abuse
// Key: IP address, Value: { count, resetTime }
const rateLimitMap = new Map<string, { count: number; resetTime: number }>();
const RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minute
const MAX_LIKES_PER_WINDOW = 10; // Max 10 likes per minute per IP

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(ip);

  if (!entry || now > entry.resetTime) {
    rateLimitMap.set(ip, { count: 1, resetTime: now + RATE_LIMIT_WINDOW_MS });
    return false;
  }

  if (entry.count >= MAX_LIKES_PER_WINDOW) {
    return true;
  }

  entry.count += 1;
  return false;
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const tenantId = await getTenantFromRequest();
    // Rate limit by IP
    // The visitor as the site's edge vouched for it (lib/security/visitorAddress.ts),
    // never a forwarding header the client wrote; an IPv6 visitor counts by their /64.
    const ip = limitKeyFor(requestVisitor(request.headers)?.address) || 'unknown';

    if (isRateLimited(`${tenantId}:${ip}`)) {
      return NextResponse.json({
        success: false,
        error: 'Too many requests. Please try again later.'
      }, { status: 429 });
    }

    await dbConnect(tenantId);
    
    const { slug } = await params;
    
    const blog = await Blog.findOneAndUpdate(
      buildStrictTenantQuery({ slug, status: 'published' }, tenantId),
      { $inc: { likes: 1 } },
      { returnDocument: 'after' },
    );
    
    if (!blog) {
      return NextResponse.json({ 
        success: false, 
        error: 'Blog post not found' 
      }, { status: 404 });
    }
    
    return NextResponse.json({ 
      success: true, 
      message: 'Blog post liked successfully' 
    });
  } catch (error) {
    console.error('Error liking blog post:', error);
    return NextResponse.json({ 
      success: false, 
      error: 'Failed to like blog post' 
    }, { status: 500 });
  }
}
