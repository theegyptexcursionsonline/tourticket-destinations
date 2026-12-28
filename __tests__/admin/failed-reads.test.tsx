import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import toast from 'react-hot-toast';
import AvailabilityPage from '@/app/admin/availability/page';
import InternalLinksPage from '@/app/admin/pages/internal-links/page';
import PagesPage from '@/app/admin/pages/page';
import SpecialOffersPage from '@/app/admin/special-offers/page';
import SecurityPage from '@/app/admin/security/page';
import DestinationManager from '@/app/admin/destinations/DestinationManager';
import ListingPicker from '@/components/admin/ListingPicker';
import { withoutNames } from '@/lib/admin/pickedNames';
import TeamPage from '@/app/admin/team/page';
import AttractionPageForm from '@/components/admin/AttractionPageForm';

/** A read that failed is not an empty list, and never the ground for a Save (28 Dec 2026, #3343). */
jest.mock('@/components/admin/withAuth', () => ({ __esModule: true, default: (Component: React.ComponentType) => Component }));
jest.mock('@/contexts/AdminTenantContext', () => ({ useAdminTenant: () => ({ selectedTenantId: 'brand', tenants: [], getSelectedTenant: () => ({ tenantId: 'brand', name: 'Selected brand' }), isAllTenantsSelected: () => false }) }));
jest.mock('@/contexts/AdminAuthContext', () => ({ useAdminAuth: () => ({ token: 'cookie', isAuthenticated: true, user: { role: 'super_admin' }, hasAnyPermission: () => true, refreshSession: jest.fn() }) }));
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), back: jest.fn() }), usePathname: () => '/admin', useSearchParams: () => new URLSearchParams(), useParams: () => ({}) }));

type Answer = { status?: number; body: unknown };
const originalFetch = global.fetch;
let answers: Array<[RegExp, Answer]>;
let sent: Array<{ method: string; url: string; body: unknown }>;
beforeEach(() => {
  answers = []; sent = [];
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'log').mockImplementation(() => {});
  window.matchMedia = window.matchMedia ?? (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList);
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input), method = init?.method ?? 'GET';
    if (method !== 'GET') sent.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : null });
    const { status = 200, body } = answers.find(([rule]) => rule.test(url))?.[1] ?? { body: { success: true, data: [] } };
    return { ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) } as Response;
  }) as unknown as typeof fetch;
});
afterEach(() => { global.fetch = originalFetch; jest.restoreAllMocks(); });
const fails: Answer = { status: 500, body: { success: false, error: 'internal words' } };
const again = async (name: RegExp) => within((await screen.findByText(name)).closest('[role=alert]') as HTMLElement).getByRole('button', { name: 'Try again' });

test('special offers: says so instead of "No offers found", and shows them after another try', async () => {
  answers = [[/special-offers/, fails]];
  render(<SpecialOffersPage />);
  const button = await again(/Special offers could not be loaded/);
  expect(screen.queryByText('No offers found')).toBeNull();
  answers = [];
  fireEvent.click(button);
  expect(await screen.findByText('No offers found')).toBeInTheDocument();
});

test('a new offer is not saved for every tour because the tour list could not be read', async () => {
  answers = [[/tours\/options/, fails]];
  render(<SpecialOffersPage />);
  fireEvent.click((await screen.findAllByRole('button', { name: /create offer|new offer|add offer/i }))[0]);
  await again(/The tour list could not be loaded/);
  const form = document.querySelector('form') as HTMLFormElement;
  fireEvent.submit(form);
  expect(await screen.findByText(/then save/)).toBeInTheDocument();
  expect(sent).toEqual([]);
});

test('pages: says so instead of "No pages found"', async () => {
  answers = [[/admin\/pages\?/, fails]];
  render(<PagesPage />);
  await screen.findByText(/Pages could not be loaded/, undefined, { timeout: 8000 });
  expect(screen.queryByText('No pages found')).toBeNull();
}, 15000);

test('internal links: no editor and no Save until the saved links are there', async () => {
  answers = [[/internal-link-block/, fails]];
  render(<InternalLinksPage />);
  const button = await again(/The internal links of this brand could not be loaded/);
  expect(screen.queryByRole('button', { name: /save/i })).toBeNull();
  answers = [[/internal-link-block/, { body: { success: true, data: { enabled: true, heading: { en: 'Explore Egypt' }, groups: [] } } }]];
  fireEvent.click(button);
  expect(await screen.findByRole('button', { name: /save/i })).toBeInTheDocument();
});

test('security: a protected account is not offered its first setup when its state is unknown', async () => {
  answers = [[/admin\/2fa/, fails]];
  render(<SecurityPage />);
  await again(/Your security settings could not be loaded/);
  expect(screen.queryByText(/Two-step verification is required/)).toBeNull();
});

describe('availability', () => {
  const tour = { _id: 'tour-1', title: 'Boat trip', tenantId: 'brand' };
  test('no day can be opened or saved while the stored month is unknown', async () => {
    answers = [[/admin\/tours\?/, { body: { success: true, data: [tour] } }], [/admin\/availability/, fails]];
    render(<AvailabilityPage />);
    const button = await again(/The availability of this month could not be loaded/);
    expect(screen.queryByText('Sun')).toBeNull();
    answers = [[/admin\/tours\?/, { body: { success: true, data: [tour] } }]];
    fireEvent.click(button);
    expect(await screen.findByText('Sun')).toBeInTheDocument();
  });

  test('"some options" with none chosen is never sent: the server reads it as all of them', async () => {
    const complain = jest.spyOn(toast, 'error').mockImplementation(() => '');
    answers = [[/admin\/tours\?/, { body: { success: true, data: [tour] } }], [/tours\/tour-1\/options/, fails]];
    render(<AvailabilityPage />);
    await screen.findByText('Sun');
    fireEvent.click(screen.getByRole('button', { name: 'Stop Sale' }));
    fireEvent.click(await screen.findByLabelText('All Options'));
    await again(/The options of this tour could not be loaded/);
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(complain).toHaveBeenCalledTimes(2);
    expect(sent).toEqual([]);
  });
});

test('destinations: a failed list is not "No destinations yet"', async () => {
  answers = [[/admin\/destinations/, fails]];
  render(<DestinationManager />);
  await again(/Destinations could not be loaded/);
  expect(screen.queryByText('No destinations yet')).toBeNull();
});

test('a destination is saved without touching its tours when those could not be read', async () => {
  const place = { _id: 'place-1', tenantId: 'brand', name: 'Dahab', slug: 'dahab', country: 'Egypt', image: 'https://example.com/a.jpg', description: 'A town on the Red Sea, long enough for the form.', isPublished: true, coordinates: { lat: 1, lng: 1 }, bestDealTourIds: [], topTourIds: [] };
  answers = [[/admin\/destinations\/place-1/, { body: { success: true, data: place } }], [/admin\/destinations/, { body: { success: true, data: [place] } }], [/admin\/tours\?/, fails]];
  render(<DestinationManager />);
  fireEvent.click((await screen.findAllByRole('button', { name: /edit/i }))[0]);
  const form = await waitFor(() => { const found = document.querySelector('form'); if (!found) throw new Error('no form'); return found; });
  await act(async () => { fireEvent.submit(form); });
  await waitFor(() => expect(sent.length).toBeGreaterThan(0));
  expect(sent.map(({ url }) => url)).toEqual(['/api/admin/destinations/place-1']);
});

describe('page editor', () => {
  test('a page that could not be read never opens as an empty form', async () => {
    answers = [[/attraction-pages\/page-1/, fails]];
    render(<AttractionPageForm pageId="page-1" />);
    await again(/This page could not be loaded/);
    expect(document.querySelector('form')).toBeNull();
  });
});

test('chosen listings stay in the picker when their names or the search could not be read', async () => {
  answers = [[/pages\/options/, fails]];
  const onChange = jest.fn();
  const chosen = [...withoutNames(['p1'], 'Page'), ...withoutNames(['c1'], 'Category', 'category')];
  expect(chosen.map(({ id, kind }) => [id, kind])).toEqual([['p1', undefined], ['c1', 'category']]);
  render(<ListingPicker label="Pages" hint="" placeholder="Search pages" optionsKind="pages" tenantId="brand" selected={chosen} onChange={onChange} />);
  expect(screen.getAllByText(/name could not be loaded/)).toHaveLength(2);
  fireEvent.change(screen.getByPlaceholderText('Search pages'), { target: { value: 'Blue Hole' } });
  const button = await again(/The search could not be loaded/);
  expect(screen.queryByText('No matches')).toBeNull();
  answers = [[/pages\/options/, { body: { success: true, data: [{ id: 'p2', title: 'Blue Hole', kind: 'attraction' }] } }]];
  fireEvent.click(button);
  fireEvent.click(await screen.findByRole('button', { name: /Blue Hole/ }));
  expect(onChange.mock.calls[0][0].map((one: { id: string }) => one.id)).toEqual(['p1', 'c1', 'p2']);
});

test('team: an impatient second press on "Revoke access" does not give the access back', async () => {
  const member = { _id: 'm1', firstName: 'Sample', lastName: 'Colleague', email: 'colleague@example.test', role: 'support', permissions: ['manageDashboard'], isActive: true, tenantIds: ['brand'], createdAt: '2026-12-01T00:00:00Z' };
  answers = [[/admin\/team\/m1/, { body: { success: true } }], [/admin\/team/, { body: { success: true, data: [member] } }]];
  render(<TeamPage />);
  fireEvent.click(await screen.findByRole('button', { name: /revoke access/i }));
  fireEvent.click(await screen.findByRole('button', { name: 'Restore' }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0].body).toEqual({ isActive: false });
  await act(async () => { await Promise.resolve(); });
  fireEvent.click(await screen.findByRole('button', { name: 'Restore' }));
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[1].body).toEqual({ isActive: true });
});
