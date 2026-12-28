import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import UnsubscribeClient from '@/app/[locale]/unsubscribe/[token]/UnsubscribeClient';

let mockLocale = 'en';
jest.mock('next-intl', () => ({
  useTranslations: (space: string) => (key: string) =>
    key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], jest.requireActual(`../messages/${mockLocale}.json`)[space]) ?? `MISSING ${key}`,
}));
jest.mock('@/i18n/navigation', () => ({ Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const words = (locale: string) => jest.requireActual(`../messages/${locale}.json`).unsubscribePage as Record<"ask" | "stopped" | "restarted" | "invalid", { title: string }> & Record<"stop" | "again" | "failed", string>;
const fetchMock = jest.fn();
beforeEach(() => { global.fetch = fetchMock as never; fetchMock.mockReset().mockResolvedValue({ ok: true }); });

describe.each(['en', 'ar', 'de', 'fr', 'es', 'ru'])('unsubscribe page in %s', (locale) => {
  beforeEach(() => { mockLocale = locale; });

  it('asks first, stops, and can be undone', async () => {
    const w = words(locale);
    render(<UnsubscribeClient token="abc" initialState="on" />);
    expect(screen.getByRole('heading')).toHaveTextContent(w.ask.title);
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: String(w.stop) }));
    await waitFor(() => expect(screen.getByRole('heading')).toHaveTextContent(w.stopped.title));
    expect(fetchMock).toHaveBeenCalledWith('/api/unsubscribe/abc', expect.objectContaining({ method: 'POST', body: '{"again":false}' }));
    fireEvent.click(screen.getByRole('button', { name: String(w.again) }));
    await waitFor(() => expect(screen.getByRole('heading')).toHaveTextContent(w.restarted.title));
    expect(document.body.textContent).not.toContain('MISSING');
  });

  it('shows a wrong link and a failed save for what they are', async () => {
    const w = words(locale);
    const { unmount } = render(<UnsubscribeClient token="abc" initialState={null} />);
    expect(screen.getByRole('heading')).toHaveTextContent(w.invalid.title);
    expect(screen.queryByRole('button')).toBeNull();
    unmount();
    fetchMock.mockResolvedValue({ ok: false });
    render(<UnsubscribeClient token="abc" initialState="on" />);
    fireEvent.click(screen.getByRole('button'));
    expect(await screen.findByRole('alert')).toHaveTextContent(String(w.failed));
    expect(screen.getByRole('heading')).toHaveTextContent(w.ask.title);
  });
});
