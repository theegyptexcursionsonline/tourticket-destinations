import { render, screen, waitFor } from '@testing-library/react';

let mockUser = { id: 'one' };
jest.mock('@/components/admin/withAuth', () => (page: unknown) => page);
jest.mock('@/contexts/AdminAuthContext', () => ({ useAdminAuth: () => ({ user: mockUser }) }));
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
