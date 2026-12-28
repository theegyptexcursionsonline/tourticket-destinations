import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ToursListClient } from '@/app/admin/tours/ToursListClient';

jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn() }),
}));
jest.mock('@/hooks/useSettings', () => ({ useSettings: () => ({ selectedCurrency: { code: 'USD', symbol: '$' } }) }));
jest.mock('@/app/admin/tours/TourActions', () => ({ TourActions: () => null }));

const tours = Array.from({ length: 30 }, (_, i) => ({
  _id: `t${i}`, title: `${i % 2 ? 'Luxor' : 'Cairo'} trip ${i}`, slug: `trip-${i}`, isPublished: true, discountPrice: i + 1,
  createdAt: new Date(2026, 0, i + 1).toISOString(),
})) as never;
const search = () => screen.getByPlaceholderText(/Search tours, destinations/);
const open = (address: string) => {
  window.history.replaceState(null, '', address);
  return render(<ToursListClient tours={tours} />);
};

describe('the tours list keeps its view in the address', () => {
  it('finds the same search, order, size and page after coming back from a trip', async () => {
    const first = open('/admin/tours');
    fireEvent.change(search(), { target: { value: 'luxor' } });
    fireEvent.change(screen.getByDisplayValue(/Newest First/), { target: { value: 'price-asc' } });
    fireEvent.change(screen.getByDisplayValue('12'), { target: { value: '6' } });
    await waitFor(() => expect(window.location.search).toBe('?q=luxor&sort=price-asc&show=6'));
    first.unmount();

    open('/admin/tours?q=luxor&sort=price-asc&show=6&page=2');
    await waitFor(() => expect(search()).toHaveValue('luxor'));
    // Luxor trips by price: 1, 3, 5, 7, 9, 11 on the first page, so 13 opens the second.
    expect(screen.getAllByText(/Luxor trip/)[0]).toHaveTextContent('Luxor trip 13');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(window.location.search).toContain('page=2');
  });

  it('starts at the first page again when a filter changes', async () => {
    open('/admin/tours?page=2');
    fireEvent.change(search(), { target: { value: 'cairo' } });
    await waitFor(() => expect(window.location.search).toBe('?q=cairo'));
  });

  it.each(['?page=99', '?page=-4', '?page=x', '?show=7&sort=nonsense'])('shows trips for a wrong address (%s)', (address) => {
    open(`/admin/tours${address}`);
    expect(screen.getAllByText(/trip \d+/).length).toBeGreaterThan(0);
  });
});
