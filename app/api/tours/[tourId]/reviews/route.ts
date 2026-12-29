// app/api/tours/[tourId]/reviews/route.ts
import { bookingsOfAccount } from '@/lib/bookings/accountBookings';
import { isRecordId } from '@/lib/utils/recordId';
import dbConnect from '@/lib/dbConnect';
import Booking, { type BookingStatus } from '@/lib/models/Booking';
import Review from '@/lib/models/Review';
import Tour from '@/lib/models/Tour';
import { NextResponse, NextRequest } from 'next/server';
import { authenticateCustomerSession } from '@/lib/auth/customerSession';
import mongoose from 'mongoose';
import { buildStrictTenantQuery, getTenantFromRequest } from '@/lib/tenant';

interface Params {
  tourId: string;
}

// Older bookings can still hold lowercase statuses, which the database matches as
// stored, so this list deliberately reaches beyond the model's status type.
const REVIEW_ELIGIBLE_STATUSES = ['Confirmed', 'Completed', 'confirmed', 'completed'] as string[] as BookingStatus[];

// POST - Create a new review
export async function POST(
  request: NextRequest, 
  { params }: { params: Promise<Params> }
) {
  await dbConnect();
  
  try {
    // Await params in NextJS 15
    const { tourId } = await params;
    
    // Validate tourId
    if (!isRecordId(tourId)) {
      return NextResponse.json({ error: 'Invalid Tour ID' }, { status: 400 });
    }

    // Only a customer session for an active customer account may review
    const authentication = await authenticateCustomerSession(request);
    if (!authentication.success) {
      return NextResponse.json({ error: authentication.error }, { status: authentication.statusCode });
    }
    const user = authentication.user;
    const userId = String(user._id);

    // Check if tour exists
    const tenantId = await getTenantFromRequest();
    const tour = await Tour.findOne(buildStrictTenantQuery({ _id: tourId, isPublished: true }, tenantId));
    if (!tour) {
      return NextResponse.json({ error: 'Tour not found' }, { status: 404 });
    }

    // Parse request body
    const body = await request.json();
    const { rating, comment, title } = body;

    // Validate required fields
    if (!rating || rating < 1 || rating > 5) {
      return NextResponse.json({ error: 'Valid rating (1-5) is required' }, { status: 400 });
    }

    // Comment is optional, but if provided, must be at least 10 characters
    if (comment && comment.trim() && comment.trim().length < 10) {
      return NextResponse.json({ error: 'Review comment must be at least 10 characters if provided' }, { status: 400 });
    }

    // Check if user already reviewed this tour
    const existingReview = await Review.findOne({ 
      tour: new mongoose.Types.ObjectId(tourId), 
      user: new mongoose.Types.ObjectId(userId) 
    });

    if (existingReview) {
      return NextResponse.json({ error: 'You have already reviewed this tour' }, { status: 409 });
    }

    const eligibleBooking = await Booking.findOne({
      tour: new mongoose.Types.ObjectId(tourId),
      ...bookingsOfAccount(user),
      tenantId: (tour as any).tenantId,
      status: { $in: REVIEW_ELIGIBLE_STATUSES },
      date: { $lt: new Date() },
    })
      .select('_id')
      .lean();

    if (!eligibleBooking) {
      return NextResponse.json({
        error: 'Only customers with a completed booking can leave a review.'
      }, { status: 403 });
    }

    const review = await Review.create({
      tenantId: (tour as any).tenantId || 'default',
      tour: new mongoose.Types.ObjectId(tourId),
      user: new mongoose.Types.ObjectId(userId),
      userName: [user.firstName, user.lastName].filter(Boolean).join(' ').trim() || (user as any).name || user.email,
      userEmail: user.email,
      rating: Number(rating),
      title: title?.trim() || undefined,
      comment: comment?.trim() || undefined,
      verified: true,
      helpful: 0
    });

    // Populate user data for response
    const populatedReview = await Review.findById(review._id)
      .populate({
        path: 'user',
        model: 'User',
        select: 'firstName lastName'
      });

    // Update tour's average rating (optional - you might want to do this in background)
    try {
      const reviewStats = await Review.aggregate([
        { $match: { tour: new mongoose.Types.ObjectId(tourId) } },
        { $group: { 
          _id: null, 
          avgRating: { $avg: '$rating' },
          totalReviews: { $sum: 1 }
        }}
      ]);

      if (reviewStats.length > 0) {
        await Tour.findByIdAndUpdate(tourId, {
          rating: Math.round(reviewStats[0].avgRating * 10) / 10,
          // Lists show a score only when the trip names the reviews behind it.
          $addToSet: { reviews: review._id },
        });
      }
    } catch (updateError) {
      console.error('Error updating tour rating:', updateError);
      // Don't fail the review creation if rating update fails
    }

    return NextResponse.json({
      success: true,
      message: 'Review submitted successfully!',
      data: populatedReview ? {
        _id: populatedReview._id,
        rating: populatedReview.rating,
        title: populatedReview.title,
        comment: populatedReview.comment,
        createdAt: populatedReview.createdAt,
        user: {
          _id: (populatedReview.user as any)?._id,
          name: populatedReview.userName,
        }
      } : null
    }, { status: 201 });

  } catch (error: any) {
    console.error('Review submission error:', error);
    
    // Handle duplicate key error specifically
    if (error.code === 11000) {
      return NextResponse.json({ 
        error: 'You have already reviewed this tour' 
      }, { status: 409 });
    }

    // Handle validation errors
    if (error.name === 'ValidationError') {
      const messages = Object.values(error.errors).map((err: any) => err.message);
      return NextResponse.json({ 
        error: `Validation failed: ${messages.join(', ')}` 
      }, { status: 400 });
    }

    return NextResponse.json({ 
      error: 'Failed to submit review. Please try again.' 
    }, { status: 500 });
  }
}

// GET - Get reviews for a specific tour
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<Params> }
) {
  await dbConnect();
  
  try {
    const { tourId } = await params;
    
    if (!isRecordId(tourId)) {
      return NextResponse.json({ error: 'Invalid Tour ID' }, { status: 400 });
    }

    const tenantId = await getTenantFromRequest();
    const tour = await Tour.findOne(buildStrictTenantQuery({ _id: tourId, isPublished: true }, tenantId)).select('_id').lean();
    if (!tour) return NextResponse.json({ error: 'Tour not found' }, { status: 404 });
    const reviews = await Review.find({ tour: tourId, tenantId })
      .populate({
        path: 'user',
        model: 'User',
        select: 'firstName lastName'
      })
      .sort({ createdAt: -1 })
      .lean();

    // Transform the data for frontend consumption
    const transformedReviews = reviews.map(review => ({
      _id: review._id,
      rating: review.rating,
      title: review.title,
      comment: review.comment,
      createdAt: review.createdAt,
      user: {
        _id: (review.user as any)?._id,
        name: review.userName,
      }
    }));

    return NextResponse.json({
      success: true,
      data: transformedReviews
    });

  } catch (error: any) {
    console.error('Get reviews error:', error);
    return NextResponse.json({ 
      error: 'Failed to fetch reviews' 
    }, { status: 500 });
  }
}
