import { act, fireEvent, render } from '@testing-library/react';

const mockPush = jest.fn((to: string) => window.history.replaceState(null, '', to));
let mockLogin: () => Promise<void>;
jest.mock('@/i18n/navigation', () => ({ useRouter: () => ({ push: mockPush }), Link: () => null }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null, isAuthenticated: false, isLoading: false, login: () => mockLogin(), loginWithGoogle: jest.fn() }) }));

import LoginClient from '@/app/[locale]/login/LoginClient';

async function signIn(address: string, during: () => void = () => undefined) {
  mockPush.mockClear();
  window.history.replaceState(null, '', address);
  mockLogin = async () => during();
  const { container, unmount } = render(<LoginClient />);
  fireEvent.change(container.querySelector('#email')!, { target: { value: 'guest@example.test' } });
  fireEvent.change(container.querySelector('#password')!, { target: { value: 'Local-only-1' } });
  jest.useFakeTimers();
  await act(async () => { fireEvent.submit(container.querySelector('form')!); });
  await act(async () => { jest.advanceTimersByTime(200); });
  jest.useRealTimers();
  unmount();
  return mockPush.mock.calls.map(([to]) => to);
}

it('signing in leads back to the page that asked for it, even when the page has already moved', async () => {
  expect(await signIn('/login?redirect=/confirm-email', () => window.history.replaceState(null, '', '/confirm-email'))).toEqual(['/confirm-email']);
});

it('without one it leads to the dashboard, and never to another site', async () => {
  expect(await signIn('/login')).toEqual(['/user/dashboard']);
  expect(await signIn('/login?redirect=//evil.example')).toEqual(['/user/dashboard']);
  expect(await signIn('/login?redirect=https://evil.example')).toEqual(['/user/dashboard']);
});
