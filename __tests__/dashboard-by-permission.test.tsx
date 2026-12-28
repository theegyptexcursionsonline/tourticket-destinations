import { render, screen, waitFor } from '@testing-library/react';

let mockUser = { id: 'one' };
let mockMay = ['manageTours', 'manageBookings', 'manageContent'];
jest.mock('@/components/admin/withAuth', () => (page: unknown) => page);
jest.mock('@/contexts/AdminAuthContext', () => ({ useAdminAuth: () => ({ user: mockUser, hasPermission: (wanted: string) => mockMay.includes(wanted) }) }));
jest.mock('@/contexts/AdminTenantContext', () => ({ useAdminTenant: () => ({ selectedTenantId: 'all', getSelectedTenant: () => null, isAllTenantsSelected: () => true }) }));
jest.mock('next/dynamic', () => () => () => null);

import AdminDashboard from '@/app/admin/AdminDashboardClient';

const counts = { totalBookings: 20, totalTours: 12, totalUsers: 2, recentBookingsCount: 0 };
const guests = [{ id: 'b1', text: 'New booking for "Nile Cruise" by Amira Hassan' }];
let answer: Promise<unknown>;
const gives = (data: unknown) => { answer = Promise.resolve({ ok: true, json: async () => ({ success: true, data }) }); };
beforeEach(() => {
  localStorage.clear();
  mockUser = { id: 'one' };
  mockMay = ['manageTours', 'manageBookings', 'manageContent'];
  global.fetch = jest.fn(() => answer) as never;
});

it('leaves the money cards out when the answer has no money', async () => {
  gives({ ...counts, recentActivities: [{ id: 'b1', text: 'New booking for "Nile Cruise"' }] });
  render(<AdminDashboard />);
  await screen.findByText('New booking for "Nile Cruise"');
  expect(screen.queryByText('Total Revenue')).toBeNull();
  expect(screen.queryByText('Revenue Analytics')).toBeNull();
  expect(screen.getByText('Total Bookings')).toBeInTheDocument();
});

it('keeps no guest in the browser, and shows nothing of one colleague to the next', async () => {
  localStorage.setItem('admin-dashboard-cache:all', JSON.stringify({ stats: { ...counts, totalRevenue: 900, recentActivities: guests } }));
  gives({ ...counts, totalRevenue: 900, recentActivities: guests, monthlyRevenue: [] });
  const first = render(<AdminDashboard />);
  await screen.findByText(/Amira Hassan/);
  expect(screen.getByText('Total Revenue')).toBeInTheDocument();
  await waitFor(() => expect(Object.keys(localStorage)).toEqual(['admin-dashboard-cache:v2:one:all']));
  expect(JSON.stringify(localStorage)).not.toMatch(/Amira/);
  first.unmount();

  // The same computer, the next colleague, before any answer has come.
  mockUser = { id: 'two' };
  answer = new Promise(() => undefined);
  const second = render(<AdminDashboard />);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(document.body.textContent).not.toMatch(/Revenue|900|Amira/);
  second.unmount();

  // The first one again: the figures at once, the guests with the answer.
  mockUser = { id: 'one' };
  render(<AdminDashboard />);
  expect(await screen.findByText('Total Revenue')).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Loading the latest bookings');
});

it.each([
  [[], []],
  [['manageBookings'], ['/admin/bookings']],
  [['manageTours'], ['/admin/tours/new', '/admin/tours']],
  [['manageContent'], ['/admin/blog']],
  [['manageTours', 'manageBookings', 'manageContent'], ['/admin/tours/new', '/admin/bookings', '/admin/tours', '/admin/blog']],
])('offers only the pages a colleague with %j may open', async (may, pages) => {
  mockMay = may;
  gives({ ...counts, recentActivities: [] });
  render(<AdminDashboard />);
  await screen.findByText('Total Bookings');
  expect(screen.queryAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(pages);
  expect(Boolean(screen.queryByText('Quick Actions'))).toBe(may.length > 0);
});

it('shows how long ago each booking was made', async () => {
  const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
  gives({ ...counts, recentActivities: [{ id: 'a', text: 'First', createdAt: ago(2) }, { id: 'b', text: 'Second', createdAt: ago(24 * 9) }] });
  render(<AdminDashboard />);
  await screen.findByText('First');
  expect(screen.getByText('2h ago')).toBeInTheDocument();
  expect(screen.getByText('1w ago')).toBeInTheDocument();
  expect(screen.queryByText('Just now')).toBeNull();
});
