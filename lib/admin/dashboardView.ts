import type { AdminPermission } from '@/lib/constants/adminPermissions';

type Viewer = { role?: string; permissions: readonly string[] };

/** A new booking as the shared, cached answer keeps it: the words are put together per colleague. */
export interface RecentBooking {
  id: string;
  tour: string;
  /** The name given with the booking, or empty. Never the mail address. */
  guest: string;
  createdAt?: string | Date;
}

interface DashboardAnswer {
  totalRevenue: number;
  trends?: { revenue: unknown };
  recentActivities: RecentBooking[];
}

/**
 * The front page is open to every colleague with `manageDashboard`. What it shows follows the
 * same permissions as the pages behind it: guests with bookings, money with reports. Without
 * the permission the money is absent, not zero. The answer is kept for a minute for all
 * colleagues together, so this has to run after the cache, never inside it.
 */
export function dashboardFor<T extends DashboardAnswer>(viewer: Viewer, answer: T) {
  const maySee = (permission: AdminPermission) => viewer.role === 'super_admin' || viewer.permissions.includes(permission);
  const seesGuests = maySee('manageBookings');
  const { totalRevenue, trends, recentActivities, ...counts } = answer;
  const { revenue, ...countTrends } = trends ?? { revenue: undefined };
  const seesRevenue = maySee('manageReports');
  return {
    ...counts,
    ...(seesRevenue ? { totalRevenue } : {}),
    ...(trends ? { trends: seesRevenue ? { ...countTrends, revenue } : countTrends } : {}),
    recentActivities: recentActivities.map(({ id, tour, guest, createdAt }) => ({
      id,
      text: `New booking for "${tour}"${seesGuests && guest ? ` by ${guest}` : ''}`,
      createdAt,
    })),
  };
}
