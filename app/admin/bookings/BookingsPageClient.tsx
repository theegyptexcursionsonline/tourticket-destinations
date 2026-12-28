// app/admin/bookings/page.tsx
'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import CouldNotLoad from '@/components/admin/CouldNotLoad';
import withAuth from '@/components/admin/withAuth';
import { useRouter } from 'next/navigation';
import { Search, Calendar, Users, DollarSign, RefreshCw, Eye, Download, AlertTriangle, Loader2, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import { pageFrom, privateSearch, readListAddress, useFirstPageOnChange, writeListAddress } from '@/lib/admin/listAddress';
import { useAdminTenant } from '@/contexts/AdminTenantContext';
import PaidWithoutBooking from '@/components/admin/PaidWithoutBooking';
import RefundsToSend, { REFUNDS_CHANGED } from '@/components/admin/RefundsToSend';
import { useAdminAuth } from '@/contexts/AdminAuthContext';
import { BOOKING_STATUS, toBookingStatusCode } from '@/lib/constants/bookingStatus';
import { toSafeCsvCell } from '@/lib/admin/csv';

interface BookingUser {
  _id: string;
  firstName?: string;
  lastName?: string;
  name?: string;
  email: string;
}

interface BookingTour {
  _id: string;
  title: string;
  image?: string;
  duration?: string;
  destination?: {
    _id?: string;
    name?: string;
    slug?: string;
  } | null;
}

interface Booking {
  _id: string;
  tenantId?: string;
  bookingReference?: string;
  source?: 'online' | 'manual' | 'app';
  paymentStatus?: 'paid' | 'pending' | 'pay_on_arrival';
  tour: BookingTour | null;
  user: BookingUser | null;
  date: string;
  dateString?: string;
  time: string;
  guests: number;
  totalPrice: number;
  status: 'Confirmed' | 'Pending' | 'Completed' | 'Cancelled' | 'Refunded' | 'Partial Refunded' | string;
  adultGuests?: number;
  childGuests?: number;
  infantGuests?: number;
  paymentMethod?: string;
  specialRequests?: string;
  createdAt: string;
  updatedAt: string;
}

interface BookingsResponse {
  success: boolean;
  data: Booking[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

interface TourOption {
  id: string;
  title: string;
  tenantId?: string;
}

// Helper to format dates consistently and avoid timezone issues
const formatDisplayDate = (dateString: string | undefined, options?: Intl.DateTimeFormatOptions): string => {
  if (!dateString) return '';

  // Extract just the date part (YYYY-MM-DD) to avoid timezone issues
  const match = String(dateString).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const [, year, month, day] = match;
    const localDate = new Date(parseInt(year), parseInt(month) - 1, parseInt(day));
    return localDate.toLocaleDateString('en-US', options || {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  }

  // Fallback
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', options || {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
};

const formatBookedDate = (dateString: string | undefined): string => {
  return formatDisplayDate(dateString, {
    month: 'short',
    day: 'numeric',
  });
};

const PER_PAGE_CHOICES = [10, 20, 50];
const VIEW_DEFAULTS = { status: 'all', tour: 'all', sort: 'createdAt_desc', show: 10, page: 1 };

const BookingsPage = () => {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [totalBookings, setTotalBookings] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [opened] = useState(readListAddress);
  const [searchTerm, setSearchTerm] = useState(() => privateSearch.read('bookings', opened));
  const [statusFilter, setStatusFilter] = useState<string>(opened.get('status') || VIEW_DEFAULTS.status);
  const [tourId, setTourId] = useState<string>(opened.get('tour') || VIEW_DEFAULTS.tour);
  const [purchaseFrom, setPurchaseFrom] = useState<string>(opened.get('purchaseFrom') || ''); // createdAt
  const [purchaseTo, setPurchaseTo] = useState<string>(opened.get('purchaseTo') || '');
  const [activityFrom, setActivityFrom] = useState<string>(opened.get('activityFrom') || ''); // booking date
  const [activityTo, setActivityTo] = useState<string>(opened.get('activityTo') || '');
  const [sort, setSort] = useState<string>(opened.get('sort') || VIEW_DEFAULTS.sort);

  // Pagination
  const [page, setPage] = useState(() => pageFrom(opened));
  const [perPage, setPerPage] = useState<number>(() => {
    const show = Number(opened.get('show'));
    return PER_PAGE_CHOICES.includes(show) ? show : VIEW_DEFAULTS.show;
  });

  useEffect(() => {
    writeListAddress({
      search: privateSearch.write('bookings', searchTerm.trim()),
      status: statusFilter, tour: tourId, purchaseFrom, purchaseTo, activityFrom, activityTo, sort, show: perPage, page,
    }, VIEW_DEFAULTS);
  }, [activityFrom, activityTo, page, perPage, purchaseFrom, purchaseTo, searchTerm, sort, statusFilter, tourId]);

  // Product options (lightweight list)
  const [tourOptions, setTourOptions] = useState<TourOption[]>([]);
  const [tourOptionsLoading, setTourOptionsLoading] = useState(false);
  const [tourOptionsFailed, setTourOptionsFailed] = useState(false);

  const router = useRouter();
  const { token } = useAdminAuth();

  // Get tenant filter from context
  const { selectedTenantId, getSelectedTenant, isAllTenantsSelected, isBrandRestored, tenants } = useAdminTenant();
  const selectedTenant = getSelectedTenant();
  const tenantQuery = selectedTenantId && selectedTenantId !== 'all' ? `?tenantId=${encodeURIComponent(selectedTenantId)}` : '';

  // Tracks which booking row is mid-delete (for the per-row spinner/disable).

  const fetchTourOptions = useCallback(async () => {
    if (!token) return;
    setTourOptionsLoading(true);
    setTourOptionsFailed(false);
    try {
      const params = new URLSearchParams();
      if (selectedTenantId && selectedTenantId !== 'all') params.set('tenantId', selectedTenantId);
      params.set('limit', '1000');
      const url = `/api/admin/tours/options?${params.toString()}`;
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok || !data?.success) throw new Error(data?.error || `HTTP ${response.status}`);
      setTourOptions(data.data || []);
    } catch (e) {
      // The bookings still show; only this filter is missing its tours.
      console.warn('Failed to load tour options:', e);
      setTourOptionsFailed(true);
    } finally {
      setTourOptionsLoading(false);
    }
  }, [selectedTenantId, token]);

  const buildBookingsUrl = useCallback((effectiveSearch: string) => {
    const params = new URLSearchParams();
    if (selectedTenantId && selectedTenantId !== 'all') params.set('tenantId', selectedTenantId);
    params.set('page', String(page));
    params.set('limit', String(perPage));
    if (effectiveSearch) params.set('search', effectiveSearch);
    if (statusFilter && statusFilter !== 'all') params.set('status', statusFilter);
    if (tourId && tourId !== 'all') params.set('tourId', tourId);
    if (purchaseFrom) params.set('purchaseFrom', purchaseFrom);
    if (purchaseTo) params.set('purchaseTo', purchaseTo);
    if (activityFrom) params.set('activityFrom', activityFrom);
    if (activityTo) params.set('activityTo', activityTo);
    if (sort) params.set('sort', sort);
    return `/api/admin/bookings?${params.toString()}`;
  }, [activityFrom, activityTo, page, perPage, purchaseFrom, purchaseTo, selectedTenantId, sort, statusFilter, tourId]);

  const fetchBookings = useCallback(async (effectiveSearch: string) => {
    if (!token) return;
    const requestUrl = buildBookingsUrl(effectiveSearch);
    // Stale-while-revalidate keyed by the exact filter view (tenant included
    // in the URL): revisiting the page paints the last-known rows instantly
    // while the fresh list loads behind it. sessionStorage: per tab, contains
    // customer names so it must not outlive the browser session.
    const cacheKey = `admin-bookings-cache:${requestUrl}`;
    let hasCached = false;
    try {
      const cached = sessionStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        setBookings(parsed.bookings || []);
        setTotalBookings(parsed.total || 0);
        setTotalPages(parsed.totalPages || 1);
        hasCached = true;
      }
    } catch { /* ignore corrupt cache */ }
    setLoading(!hasCached);
    setError(null);
    try {
      // Cache-buster + no-store: the admin list must never serve a stale
      // (edge-cached) page, otherwise a just-deleted booking reappears.
      const url = `${requestUrl}&_t=${Date.now()}`;
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (!response.ok) throw new Error('Failed to fetch bookings');
      const data: BookingsResponse = await response.json();
      if (!data?.success) throw new Error('Failed to fetch bookings');

      setBookings(data.data || []);
      setTotalBookings(data.meta?.total || 0);
      setTotalPages(data.meta?.totalPages || 1);
      // The list is shorter than when this view was left.
      setPage((current) => Math.min(current, data.meta?.totalPages || 1));
      try {
        sessionStorage.setItem(cacheKey, JSON.stringify({
          bookings: data.data || [],
          total: data.meta?.total || 0,
          totalPages: data.meta?.totalPages || 1,
        }));
      } catch { /* ignore storage quota */ }
    } catch (err) {
      setError((err as Error).message);
      console.error('Error fetching bookings:', err);
    } finally {
      setLoading(false);
    }
  }, [buildBookingsUrl, token]);

  // Load tour options when tenant changes
  useEffect(() => {
    fetchTourOptions();
  }, [fetchTourOptions]);

  // Debounced fetch when filters change
  useEffect(() => {
    const t = setTimeout(() => {
      fetchBookings(searchTerm.trim());
    }, 250);
    return () => clearTimeout(t);
  }, [fetchBookings, searchTerm, statusFilter, tourId, purchaseFrom, purchaseTo, activityFrom, activityTo, sort, page, perPage]);

  // Reset page + selection when filters (not page) change
  const filtersKey = useMemo(
    () => [selectedTenantId, statusFilter, tourId, purchaseFrom, purchaseTo, activityFrom, activityTo, sort, searchTerm.trim()].join('|'),
    [activityFrom, activityTo, purchaseFrom, purchaseTo, searchTerm, selectedTenantId, sort, statusFilter, tourId]
  );

  useFirstPageOnChange(filtersKey, () => setPage(1), isBrandRestored);

  const handleRowClick = (id: string) => {
    router.push(`/admin/bookings/${id}`);
  };

  const formatUserName = (user: BookingUser | null | undefined) => {
    if (!user) return 'Deleted User';
    if (user?.name) return user.name;
    if (user?.firstName && user?.lastName) {
      return `${user.firstName} ${user.lastName}`;
    }
    return user?.firstName || user?.email || 'Unknown User';
  };

  const formatGuestBreakdown = (booking: Booking) => {
    const parts = [];
    if (booking.adultGuests) parts.push(`${booking.adultGuests}A`);
    if (booking.childGuests) parts.push(`${booking.childGuests}C`);
    if (booking.infantGuests) parts.push(`${booking.infantGuests}I`);

    if (parts.length > 0) {
      return `${booking.guests} (${parts.join(', ')})`;
    }
    return booking.guests.toString();
  };

  const getTourTitle = (booking: Booking): string => {
    if (!booking || !booking.tour) return 'Deleted Tour';
    return booking.tour?.title || 'Deleted Tour';
  };

  const getDestinationName = (booking: Booking): string | null => {
    if (!booking || !booking.tour) return null;
    if (!booking.tour.destination) return null;
    return booking.tour.destination?.name || null;
  };

  const tenantNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const t of tenants) {
      map[t.tenantId] = t.name;
    }
    return map;
  }, [tenants]);

  const getBrandName = (booking: Booking): string => {
    const tid = booking.tenantId || (booking.tour as any)?.tenantId;
    if (!tid) return 'Default';
    return tenantNameMap[tid] || tid;
  };

  const StatusDropdown = ({ booking, onStatusChange }: {
    booking: Booking;
    onStatusChange: (bookingId: string, newStatus: string) => Promise<void>;
  }) => {
    const [isUpdating, setIsUpdating] = useState(false);

    const handleChange = async (newStatus: string) => {
      setIsUpdating(true);
      await onStatusChange(booking._id, newStatus);
      setIsUpdating(false);
    };

    return (
      <div className="relative">
        <select
          aria-label={`Change status for booking ${booking.bookingReference || booking._id}`}
          value={booking.status}
          onChange={(e) => handleChange(e.target.value)}
          disabled={isUpdating}
          className={`appearance-none text-xs font-semibold px-3 py-2 pe-8 rounded-full border-0 focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all duration-200 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
            (() => {
              const code = toBookingStatusCode(booking.status) || BOOKING_STATUS.CONFIRMED;
              if (code === BOOKING_STATUS.CONFIRMED) return 'bg-green-100 text-green-800';
              if (code === BOOKING_STATUS.PENDING) return 'bg-yellow-100 text-yellow-800';
              if (code === BOOKING_STATUS.COMPLETED) return 'bg-emerald-100 text-emerald-800';
              if (code === BOOKING_STATUS.REFUNDED) return 'bg-orange-100 text-orange-800';
              if (code === BOOKING_STATUS.PARTIAL_REFUNDED) return 'bg-orange-50 text-orange-700';
              if (code === BOOKING_STATUS.CANCELLED) return 'bg-red-100 text-red-800';
              return 'bg-gray-100 text-gray-800';
            })()
          }`}
        >
          <option value="Pending">Pending</option>
          <option value="Confirmed">Confirmed</option>
          <option value="Completed">Completed</option>
          <option value="Cancelled">Cancelled</option>
          <option value="Refunded">Refunded</option>
          <option value="Partial Refunded">Partial Refunded</option>
        </select>
        <div className="absolute inset-y-0 end-0 flex items-center px-2 pointer-events-none">
          {isUpdating ? (
            <Loader2 className="h-3 w-3 animate-spin text-slate-400" />
          ) : (
            <svg className="w-3 h-3 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
            </svg>
          )}
        </div>
      </div>
    );
  };

  // Cached list views are stale after a mutation — drop them so old rows or
  // statuses can't flash back on the next visit.
  const clearBookingsCache = () => {
    try {
      for (let i = sessionStorage.length - 1; i >= 0; i--) {
        const key = sessionStorage.key(i);
        if (key && key.startsWith('admin-bookings-cache:')) sessionStorage.removeItem(key);
      }
    } catch { /* storage unavailable */ }
  };

  const handleStatusChange = async (bookingId: string, newStatus: string) => {
    try {
      const response = await fetch(`/api/admin/bookings/${bookingId}${tenantQuery}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: newStatus }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.message || data?.error || 'Failed to update booking status');
      }

      const updatedBooking = await response.json();
      const savedStatus = updatedBooking?.status || newStatus;

      setBookings(prevBookings =>
        prevBookings.map(booking =>
          booking._id === bookingId
            ? { ...booking, status: savedStatus }
            : booking
        )
      );

      clearBookingsCache();
      window.dispatchEvent(new Event(REFUNDS_CHANGED));
      toast.success(`Booking status updated to ${savedStatus}`);
      if (updatedBooking?.refundListed) {
        toast('The guest paid. The refund is now on the list above and has to be sent by hand.', { duration: 10000 });
      }
      // "Nothing silent": tell the admin when a notification email failed.
      if (updatedBooking?.notifications?.customer === 'failed') {
        toast.error('Status saved, but the CUSTOMER email failed to send — notify them manually.', { duration: 8000 });
      }
      if (updatedBooking?.notifications?.operator === 'failed') {
        toast.error('Status saved, but the operator notification email failed to send.', { duration: 8000 });
      }
    } catch (error) {
      console.error('Error updating booking status:', error);
      toast.error((error as Error).message || 'Failed to update booking status');
    }
  };


  // Export the currently loaded bookings (respecting the active filters) to a
  // CSV file. Was a dead placeholder button before.
  const handleExport = () => {
    if (!bookings.length) {
      toast.error('No bookings to export');
      return;
    }
    const headers = [
      'Reference', 'Brand', 'Tour', 'Customer', 'Email', 'Tour Date', 'Time',
      'Guests', 'Total', 'Status', 'Payment', 'Source', 'Booked At',
    ];
    const rows = bookings.map((b) => [
      b.bookingReference || b._id,
      getBrandName(b),
      b.tour?.title || '',
      b.user?.name || `${b.user?.firstName || ''} ${b.user?.lastName || ''}`.trim(),
      b.user?.email || '',
      b.dateString || (b.date ? String(b.date).slice(0, 10) : ''),
      b.time || '',
      b.guests ?? '',
      b.totalPrice ?? '',
      b.status || '',
      b.paymentStatus || b.paymentMethod || '',
      b.source || '',
      b.createdAt ? new Date(b.createdAt).toISOString() : '',
    ]);
    const csv = [headers, ...rows].map((r) => r.map(toSafeCsvCell).join(',')).join('\r\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 10);
    const brand = isAllTenantsSelected() ? 'all-brands' : (selectedTenantId || 'brand');
    link.href = url;
    link.download = `bookings-${brand}-${stamp}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(`Exported ${bookings.length} booking${bookings.length === 1 ? '' : 's'}`);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await fetchBookings(searchTerm.trim());
      toast.success('Bookings refreshed');
    } finally {
      setRefreshing(false);
    }
  };

  const showingFrom = totalBookings === 0 ? 0 : (page - 1) * perPage + 1;
  const showingTo = Math.min(totalBookings, (page - 1) * perPage + bookings.length);

  if (loading) {
    return (
      <div className="p-6">
        <div className="h-9 w-1/4 bg-gray-200 rounded animate-pulse mb-6"></div>
        <div className="bg-white p-6 rounded-full shadow-sm">
          <div className="space-y-4">
            {[...Array(8)].map((_, i) => (
              <div key={i} className="h-16 bg-gray-200 rounded animate-pulse"></div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6">
        <div className="bg-red-50 border border-red-200 rounded-full p-4">
          <h3 className="text-red-800 font-semibold">Error loading bookings</h3>
          <p className="text-red-600 mt-1">{error}</p>
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="mt-3 px-4 py-2 bg-red-600 text-white rounded-full hover:bg-red-700 transition-colors"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-6">
        <div>
          <h1 className="text-3xl font-bold text-slate-800">Bookings Management</h1>
          <p className="text-slate-600 mt-1">
            {isAllTenantsSelected() ? (
              <>Showing bookings from <span className="font-semibold text-slate-700">all brands</span>. </>
            ) : (
              <>Showing bookings for <span className="font-semibold text-indigo-600">{selectedTenant?.name || selectedTenantId}</span>. </>
            )}
            Showing <span className="font-semibold text-slate-700">{showingFrom}-{showingTo}</span> of{' '}
            <span className="font-semibold text-slate-700">{totalBookings}</span> bookings
          </p>
        </div>
        <div className="flex items-center gap-3 mt-4 sm:mt-0">
          <button
            onClick={() => router.push('/admin/bookings/create')}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-full hover:bg-indigo-700 transition-colors"
          >
            <Plus size={16} />
            Create Booking
          </button>
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-full hover:bg-blue-700 transition-colors disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} />
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
          <button
            onClick={handleExport}
            className="flex items-center gap-2 px-4 py-2 border border-slate-300 rounded-full hover:bg-slate-50 transition-colors"
          >
            <Download size={16} />
            Export
          </button>
        </div>
      </div>

      <RefundsToSend tenantId={selectedTenantId} />
      <PaidWithoutBooking tenantId={selectedTenantId} />

      <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200 mb-6">
        {/* Row 1: Search */}
        <div className="relative mb-4">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
          <input
            type="text"
            placeholder="Search name, email, or reference…"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full h-11 ps-10 pe-4 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          />
        </div>

        {/* Row 2: Status, Tour filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
          {/* Status */}
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">Status</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full h-10 px-3 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white cursor-pointer"
            >
              <option value="all">All</option>
              <option value={BOOKING_STATUS.PENDING}>Pending</option>
              <option value={BOOKING_STATUS.CONFIRMED}>Confirmed</option>
              <option value={BOOKING_STATUS.COMPLETED}>Completed</option>
              <option value={BOOKING_STATUS.CANCELLED}>Cancelled</option>
              <option value={BOOKING_STATUS.REFUNDED}>Refunded</option>
              <option value={BOOKING_STATUS.PARTIAL_REFUNDED}>Partial Refunded</option>
            </select>
          </div>

          {/* Tour */}
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">Tour</label>
            <select
              value={tourId}
              onChange={(e) => setTourId(e.target.value)}
              className="w-full h-10 px-3 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white cursor-pointer"
            >
              <option value="all">All tours</option>
              {tourOptionsLoading && <option value="loading" disabled>Loading…</option>}
              {tourOptions.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
            {tourOptionsFailed && <div className="mt-2"><CouldNotLoad line what="The tour list" onRetry={() => void fetchTourOptions()} /></div>}
          </div>
        </div>

        {/* Row 3: Date Ranges */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
          {/* Purchase date range */}
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">Purchase date</label>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={purchaseFrom}
                onChange={(e) => setPurchaseFrom(e.target.value)}
                className="flex-1 h-10 px-3 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
              <span className="text-slate-400 text-sm shrink-0">to</span>
              <input
                type="date"
                value={purchaseTo}
                onChange={(e) => setPurchaseTo(e.target.value)}
                className="flex-1 h-10 px-3 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>
          </div>

          {/* Activity date range */}
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">Activity date</label>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={activityFrom}
                onChange={(e) => setActivityFrom(e.target.value)}
                className="flex-1 h-10 px-3 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
              <span className="text-slate-400 text-sm shrink-0">to</span>
              <input
                type="date"
                value={activityTo}
                onChange={(e) => setActivityTo(e.target.value)}
                className="flex-1 h-10 px-3 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>
          </div>
        </div>

        {/* Row 4: Sort, Per page, Clear */}
        <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-slate-100">
          {/* Sort */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-slate-500">Sort</span>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="h-9 px-3 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white cursor-pointer"
            >
              <option value="createdAt_desc">Purchase date (newest)</option>
              <option value="createdAt_asc">Purchase date (oldest)</option>
              <option value="activityDate_desc">Activity date (newest)</option>
              <option value="activityDate_asc">Activity date (oldest)</option>
            </select>
          </div>

          {/* Per page */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-slate-500">Per page</span>
            <select
              value={perPage}
              onChange={(e) => {
                setPerPage(Number(e.target.value));
                setPage(1);
              }}
              className="h-9 px-3 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white cursor-pointer"
            >
              {PER_PAGE_CHOICES.map((count) => <option key={count} value={count}>{count}</option>)}
            </select>
          </div>

          {/* Spacer */}
          <div className="flex-1"></div>

          {/* Clear Filters button - right aligned */}
          {(searchTerm || statusFilter !== 'all' || tourId !== 'all' || purchaseFrom || purchaseTo || activityFrom || activityTo) && (
            <button
              onClick={() => {
                setSearchTerm('');
                setStatusFilter('all');
                setTourId('all');
                setPurchaseFrom('');
                setPurchaseTo('');
                setActivityFrom('');
                setActivityTo('');
              }}
              className="h-9 px-4 text-sm font-medium text-slate-600 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 transition-colors"
            >
              Clear Filters
            </button>
          )}
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        {bookings.length === 0 ? (
          <div className="p-8 text-center">
            <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <Calendar className="w-8 h-8 text-slate-400" />
            </div>
            <h3 className="text-lg font-semibold text-slate-700 mb-2">No bookings found</h3>
            <p className="text-slate-500">
              {searchTerm || statusFilter !== 'all' || tourId !== 'all' || purchaseFrom || purchaseTo || activityFrom || activityTo
                ? 'Try adjusting your filters'
                : 'No bookings have been made yet'
              }
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-6 py-3 text-start text-xs font-medium text-slate-500 uppercase tracking-wider">
                    Tour & Customer
                  </th>
                  {isAllTenantsSelected() && (
                    <th className="px-6 py-3 text-start text-xs font-medium text-slate-500 uppercase tracking-wider">
                      Brand
                    </th>
                  )}
                  <th className="px-6 py-3 text-start text-xs font-medium text-slate-500 uppercase tracking-wider">
                    Date & Time
                  </th>
                  <th className="px-6 py-3 text-start text-xs font-medium text-slate-500 uppercase tracking-wider">
                    Guests
                  </th>
                  <th className="px-6 py-3 text-start text-xs font-medium text-slate-500 uppercase tracking-wider">
                    Status
                  </th>
                  <th className="px-6 py-3 text-start text-xs font-medium text-slate-500 uppercase tracking-wider">
                    Total
                  </th>
                  <th className="px-6 py-3 text-start text-xs font-medium text-slate-500 uppercase tracking-wider">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-slate-200">
                {bookings.map((booking) => {
                  const tourTitle = getTourTitle(booking);
                  const userName = formatUserName(booking.user);
                  const destinationName = getDestinationName(booking);
                  const isDeleted = !booking.tour;

                  return (
                    <tr
                      key={booking._id}
                      className="hover:bg-slate-50 transition-colors"
                    >
                      <td className="px-6 py-4">
                        <div>
                          <div className={`text-sm font-medium truncate max-w-xs flex items-center gap-2 ${
                            isDeleted ? 'text-orange-600' : 'text-slate-900'
                          }`}>
                            {isDeleted && <AlertTriangle size={14} />}
                            {tourTitle}
                            {booking.source === 'manual' && (
                              <span className="px-2 py-0.5 text-[10px] font-bold bg-emerald-100 text-emerald-700 rounded-full">
                                Manual
                              </span>
                            )}
                            {booking.source === 'app' && (
                              <span className="px-2 py-0.5 text-[10px] font-bold bg-indigo-100 text-indigo-700 rounded-full">
                                App booking
                              </span>
                            )}
                          </div>
                          <div className="text-sm text-slate-500">
                            {userName}
                          </div>
                          {destinationName && (
                            <div className="text-xs text-slate-400">
                              {destinationName}
                            </div>
                          )}
                        </div>
                      </td>
                      {isAllTenantsSelected() && (
                        <td className="px-6 py-4">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700">
                            {getBrandName(booking)}
                          </span>
                        </td>
                      )}
                      <td className="px-6 py-4">
                        <div className="text-sm text-slate-900">
                          {formatDisplayDate(booking.dateString || booking.date)}
                        </div>
                        <div className="text-sm text-slate-500">{booking.time}</div>
                        {booking.createdAt && (
                          <div className="text-xs text-slate-400 mt-1">
                            Booked: {formatBookedDate(booking.createdAt)}
                          </div>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center text-sm text-slate-900">
                          <Users size={14} className="me-1 text-slate-400" />
                          {formatGuestBreakdown(booking)}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <StatusDropdown booking={booking} onStatusChange={handleStatusChange} />
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center text-sm font-semibold text-slate-900">
                          <DollarSign size={14} className="me-1 text-green-600" />
                          {booking.totalPrice.toFixed(2)}
                        </div>
                        {booking.paymentMethod && (
                          <div className="text-xs text-slate-500 capitalize">
                            {booking.paymentMethod}
                          </div>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleRowClick(booking._id)}
                            className="flex items-center gap-1 px-3 py-1 text-xs font-medium text-blue-600 bg-blue-50 rounded-full hover:bg-blue-100 transition-colors"
                          >
                            <Eye size={12} />
                            View
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pagination */}
      {totalBookings > 0 && (
        <div className="mt-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="text-sm text-slate-600">
            Showing <span className="font-semibold text-slate-700">{showingFrom}-{showingTo}</span> of{' '}
            <span className="font-semibold text-slate-700">{totalBookings}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage(1)}
              disabled={page <= 1}
              className="h-10 w-10 rounded-full border border-slate-300 flex items-center justify-center hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
              aria-label="First page"
            >
              <ChevronsLeft size={16} />
            </button>
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="h-10 w-10 rounded-full border border-slate-300 flex items-center justify-center hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
              aria-label="Previous page"
            >
              <ChevronLeft size={16} />
            </button>

            <div className="px-3 text-sm text-slate-700">
              Page <span className="font-semibold">{page}</span> of <span className="font-semibold">{totalPages}</span>
          </div>

            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="h-10 w-10 rounded-full border border-slate-300 flex items-center justify-center hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
              aria-label="Next page"
            >
              <ChevronRight size={16} />
            </button>
            <button
              onClick={() => setPage(totalPages)}
              disabled={page >= totalPages}
              className="h-10 w-10 rounded-full border border-slate-300 flex items-center justify-center hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
              aria-label="Last page"
            >
              <ChevronsRight size={16} />
            </button>
          </div>
        </div>
      )}

    </div>
  );
};

export default withAuth(BookingsPage, { permissions: ['manageBookings'] });
