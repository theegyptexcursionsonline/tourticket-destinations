// components/reviews/ReviewForm.tsx
'use client';

import React, { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { Star, Loader2, User, Edit2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { Link } from '@/i18n/navigation';
import { useTranslations } from 'next-intl';
import Image from 'next/image';

interface ReviewFormProps {
  tourId: string;
  onReviewSubmitted: (newReview: any) => void;
  onBookNow?: () => void;
}

const ReviewForm: React.FC<ReviewFormProps> = ({ tourId, onReviewSubmitted, onBookNow }) => {
  const { user, isAuthenticated, token, isLoading } = useAuth();
  const t = useTranslations();
  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState('');
  const [title, setTitle] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [hasExistingReview, setHasExistingReview] = useState<any>(null);
  const [canReview, setCanReview] = useState(false);
  const [checkFailed, setCheckFailed] = useState(false);
  const [asked, setAsked] = useState(0);
  const [eligibilityReason, setEligibilityReason] = useState<string | null>(null);
  const [isCheckingExisting, setIsCheckingExisting] = useState(false);

  // Check if user has already reviewed this tour
  useEffect(() => {
    let isMounted = true;
    const controller = new AbortController();
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const checkExistingReview = async () => {
      if (!isAuthenticated || !user || !token) {
        if (isMounted) {
          setHasExistingReview(null);
          setCanReview(false);
          setEligibilityReason('verified_booking_required');
          setIsCheckingExisting(false);
        }
        return;
      }

      if (isMounted) {
        setIsCheckingExisting(true);
        setCheckFailed(false);
      }

      timeoutId = setTimeout(() => {
        controller.abort();
      }, 8000);

      try {
        const response = await fetch(`/api/tours/${tourId}/reviews/check`, {
          headers: {
            'Authorization': `Bearer ${token}`,
          },
          signal: controller.signal,
        });

        if (response.ok) {
          const data = await response.json();
          if (isMounted) {
            setHasExistingReview(data.hasReview ? data.review : null);
            setCanReview(Boolean(data.canReview));
            setEligibilityReason(data.reason || null);
          }
        } else {
          throw new Error(`HTTP ${response.status}`);
        }
      } catch (error) {
        // Also when it took too long: "no booking" would be a wrong answer here.
        console.error('Error checking existing review:', error);
        if (isMounted) setCheckFailed(true);
      } finally {
        if (timeoutId) {
          clearTimeout(timeoutId);
        }

        if (isMounted) {
          setIsCheckingExisting(false);
        }
      }
    };

    checkExistingReview();

    return () => {
      isMounted = false;
      controller.abort();
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    };
  }, [isAuthenticated, user, token, tourId, asked]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Validation
    if (rating === 0) {
      toast.error('Please select a rating.');
      return;
    }

    // Comment is optional, but if provided, must be at least 10 characters
    if (comment.trim() && comment.trim().length < 10) {
      toast.error('Review comment must be at least 10 characters if provided.');
      return;
    }

    if (!token) {
      toast.error('Authentication error. Please log in again.');
      return;
    }

    if (!canReview) {
      toast.error('Only customers with a completed booking can leave a review.');
      return;
    }

    setIsSubmitting(true);

    try {
      const response = await fetch(`/api/tours/${tourId}/reviews`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ 
          rating, 
          comment: comment.trim(),
          title: title.trim() || 'Great experience!'
        }),
      });

      let data;
      try {
        const responseText = await response.text();
        if (!responseText) {
          throw new Error('Empty response from server');
        }
        data = JSON.parse(responseText);
      } catch (parseError) {
        console.error('Failed to parse response:', parseError);
        throw new Error('Server returned an invalid response. Please try again.');
      }

      if (!response.ok) {
        if (response.status === 409) {
          // User already has a review - this shouldn't happen with our check, but just in case
          setIsCheckingExisting(true);
          // Re-check for existing review
          const checkResponse = await fetch(`/api/tours/${tourId}/reviews/check`, {
            headers: { 'Authorization': `Bearer ${token}` },
          });
          if (checkResponse.ok) {
            const checkData = await checkResponse.json();
            if (checkData.hasReview) {
              setHasExistingReview(checkData.review);
            }
          }
          setIsCheckingExisting(false);
          throw new Error('You have already reviewed this tour. Please edit your existing review above.');
        } else if (response.status === 401) {
          throw new Error('Please log in to submit a review.');
        } else if (response.status === 404) {
          throw new Error('Tour not found.');
        } else {
          throw new Error(data?.error || `Server error (${response.status})`);
        }
      }

      if (data.success) {
        toast.success(data.message || 'Thank you for your review!');
        
        if (data.data) {
          onReviewSubmitted(data.data);
        }
        
        // Reset form
        setRating(0);
        setHoverRating(0);
        setComment('');
        setTitle('');
      } else {
        throw new Error(data.error || 'Failed to submit review');
      }

    } catch (error: any) {
      console.error('Review submission error:', error);
      toast.error(error.message || 'An unexpected error occurred. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // While checking for existing review or auth state
  if (isLoading || isCheckingExisting) {
    return (
      <div className="mt-8 p-6 bg-white rounded-2xl shadow-lg border border-gray-100">
        <div className="animate-pulse">
          <div className="h-6 bg-gray-200 rounded w-1/3 mb-4"></div>
          <div className="space-y-4">
            <div className="h-4 bg-gray-200 rounded w-1/4"></div>
            <div className="flex space-x-2">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="h-8 w-8 bg-gray-200 rounded"></div>
              ))}
            </div>
            <div className="h-4 bg-gray-200 rounded w-1/4"></div>
            <div className="h-24 bg-gray-200 rounded"></div>
            <div className="h-12 bg-gray-200 rounded"></div>
          </div>
        </div>
      </div>
    );
  }

  // If user already has a review, show a message pointing to the existing review
  if (hasExistingReview) {
    return (
      <div className="mt-8 p-6 bg-gradient-to-r from-blue-50 to-indigo-50 rounded-2xl border border-blue-200">
        <div className="text-center">
          <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <Edit2 className="w-8 h-8 text-blue-600" />
          </div>
          <h3 className="text-xl font-semibold text-gray-800 mb-2">{t('reviews.reviewSubmitted')}</h3>
          <p className="text-gray-600 mb-4">
            You submitted a review on {new Date(hasExistingReview.createdAt).toLocaleDateString()}.
          </p>
          <div className="bg-white p-4 rounded-lg border border-blue-200 mb-4">
            <div className="flex items-center gap-1 justify-center mb-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <Star
                  key={star}
                  className={`h-5 w-5 ${
                    star <= hasExistingReview.rating ? 'text-yellow-400 fill-current' : 'text-gray-300'
                  }`}
                />
              ))}
              <span className="ms-2 font-semibold text-gray-700">{hasExistingReview.rating}/5</span>
            </div>
            {hasExistingReview.title && (
              <h4 className="font-semibold text-gray-800 mb-1">{hasExistingReview.title}</h4>
            )}
            <p className="text-sm text-gray-700 italic">"{hasExistingReview.comment}"</p>
          </div>
          <div className="flex items-center justify-center gap-2 text-blue-600">
            <Edit2 size={16} />
            <p className="text-sm font-medium">
              To edit or delete your review, use the edit button next to your review above.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // If not authenticated, explain the verified-review policy
  if (!isAuthenticated) {
    return (
      <div className="mt-8 p-6 bg-gradient-to-r from-blue-50 to-indigo-50 rounded-2xl border border-blue-200">
        <div className="text-center">
          <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <User className="w-8 h-8 text-blue-600" />
          </div>
          <h3 className="text-xl font-semibold text-gray-800 mb-2">{t('reviews.writeReview')}</h3>
          <p className="text-gray-600">
            Reviews are only available to customers who completed this tour. Eligible guests receive a post-trip review email automatically.
          </p>
          {onBookNow && (
            <div className="mt-6 flex flex-col items-center gap-3">
              <button
                type="button"
                onClick={onBookNow}
                className="inline-flex items-center justify-center rounded-full bg-red-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-red-700"
              >
                {t('tour.bookThisTour')}
              </button>
              <p className="text-sm text-blue-700 max-w-md">
                {t('reviews.bookNowHint')}
              </p>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (checkFailed && !canReview) {
    return (
      <div role="alert" className="mt-8 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
        <h3 className="mb-2 text-xl font-semibold text-gray-800">{t('reviews.writeReview')}</h3>
        <p className="text-gray-700">{t('common.somethingWentWrong')}</p>
        <button type="button" onClick={() => setAsked((n) => n + 1)} className="mt-4 rounded-full bg-red-700 px-6 py-3 text-sm font-semibold text-white hover:bg-red-800">{t('common.retry')}</button>
      </div>
    );
  }

  if (!canReview) {
    return (
      <div className="mt-8 p-6 bg-gradient-to-r from-amber-50 to-orange-50 rounded-2xl border border-amber-200">
        <div className="text-center">
          <div className="w-16 h-16 bg-amber-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <Edit2 className="w-8 h-8 text-amber-600" />
          </div>
          <h3 className="text-xl font-semibold text-gray-800 mb-2">{t('reviews.writeReview')}</h3>
          <p className="text-gray-600">
            Only customers with a completed booking can leave a review. Once you finish this tour, we&apos;ll send your review link by email.
          </p>
          {onBookNow && (
            <div className="mt-6 flex flex-col items-center gap-3">
              <button
                type="button"
                onClick={onBookNow}
                className="inline-flex items-center justify-center rounded-full bg-red-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-red-700"
              >
                {t('tour.bookThisTour')}
              </button>
              <p className="text-sm text-amber-700 max-w-md">
                {t('reviews.completeTourHint')}
              </p>
            </div>
          )}
          {eligibilityReason && (
            <p className="mt-3 text-xs text-amber-700 uppercase tracking-wide">
              {eligibilityReason.replaceAll('_', ' ')}
            </p>
          )}
        </div>
      </div>
    );
  }

  // Show the review form for new reviews
  return (
    <div className="mt-8 p-6 bg-white rounded-2xl shadow-lg border border-gray-100">
      <div className="flex items-center gap-3 mb-6">
        <div className="relative w-10 h-10 rounded-full overflow-hidden bg-gray-100 flex items-center justify-center">
          {user?.picture ? (
            <Image
              src={user.picture} 
              alt={user.name || 'User'} 
              fill
              unoptimized
              sizes="40px"
              className="object-cover"
            />
          ) : (
            <User className="w-6 h-6 text-gray-400" />
          )}
        </div>
        <div>
          <h3 className="text-xl font-bold text-gray-800">{t('reviews.writeReview')}</h3>
          <p className="text-sm text-gray-500">
            Writing as {user?.name || `${user?.firstName} ${user?.lastName}`}
          </p>
        </div>
      </div>

      <form method="post" onSubmit={handleSubmit} className="space-y-6">
        {/* Rating Section */}
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-3">
            {t('reviews.yourRating')} *
          </label>
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                className={`p-1 transition-all duration-200 ${
                  (hoverRating || rating) >= star 
                    ? 'text-yellow-400 scale-110' 
                    : 'text-gray-300 hover:text-yellow-300'
                }`}
                onMouseEnter={() => setHoverRating(star)}
                onMouseLeave={() => setHoverRating(0)}
                onClick={() => setRating(star)}
                disabled={isSubmitting}
              >
                <Star
                  className={`h-8 w-8 transition-all ${
                    (hoverRating || rating) >= star ? 'fill-current' : ''
                  }`}
                />
              </button>
            ))}
            {rating > 0 && (
              <span className="ms-3 text-sm font-medium text-gray-600">
                {rating === 1 && t('reviews.terrible')}
                {rating === 2 && t('reviews.poor')}
                {rating === 3 && t('reviews.average')}
                {rating === 4 && t('reviews.veryGood')}
                {rating === 5 && t('reviews.excellent')}
              </span>
            )}
          </div>
        </div>

        {/* Title Section */}
        <div>
          <label htmlFor="title" className="block text-sm font-semibold text-gray-700 mb-2">
            Review Title (Optional)
          </label>
          <input
            type="text"
            id="title"
            name="title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="block w-full px-4 py-3 border border-gray-300 rounded-lg shadow-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
            placeholder="Summarize your experience..."
            maxLength={100}
            disabled={isSubmitting}
          />
          <p className="mt-1 text-xs text-gray-500">
            {title.length}/100 characters
          </p>
        </div>

        {/* Comment Section */}
        <div>
          <label htmlFor="comment" className="block text-sm font-semibold text-gray-700 mb-2">
            {t('reviews.yourReview')} ({t('common.optional')})
          </label>
          <textarea
            id="comment"
            name="comment"
            rows={4}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            className="block w-full px-4 py-3 border border-gray-300 rounded-lg shadow-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors resize-none"
            placeholder={t('reviews.reviewPlaceholder')}
            maxLength={1000}
            disabled={isSubmitting}
          />
          <div className="mt-1 flex justify-between items-center">
            <p className="text-xs text-gray-500">Optional - minimum 10 characters if provided</p>
            <p className="text-xs text-gray-500">{comment.length}/1000 characters</p>
          </div>
        </div>

        {/* Submit Button */}
        <div>
          <button
            type="submit"
            disabled={isSubmitting || rating === 0 || (comment.trim().length > 0 && comment.trim().length < 10)}
            className="w-full flex items-center justify-center px-6 py-3 border border-transparent text-base font-medium rounded-lg shadow-sm text-white bg-red-600 hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="me-2 h-5 w-5 animate-spin" />
                {t('common.loading')}
              </>
            ) : (
              t('reviews.submitReview')
            )}
          </button>
        </div>

        {/* Terms Notice */}
        <div className="text-center">
          <p className="text-xs text-gray-500">
            By submitting a review, you agree to our{' '}
            <Link href="/terms" className="text-blue-600 hover:underline">
              Terms of Service
            </Link>{' '}
            and{' '}
            <Link href="/privacy" className="text-blue-600 hover:underline">
              Privacy Policy
            </Link>
          </p>
        </div>
      </form>
    </div>
  );
};

export default ReviewForm;
