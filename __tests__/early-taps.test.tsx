/**
 * A language or currency tapped before the page's code has arrived must count (#3300), and the
 * code every page waits for must not carry the search and chat libraries again.
 */
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockReplace = jest.fn();
let mockPath = '/tours';
let mockLocale = 'en';
jest.mock('next-intl', () => ({
  useLocale: () => mockLocale,
  useTranslations: () => (key: string) => key,
}));
jest.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ replace: mockReplace }),
  usePathname: () => mockPath,
  getPathname: ({ href }: { href: string }) => href,
}));
jest.mock('@/hooks/useSettings', () => ({
  useSettings: () => ({
    selectedCurrency: { code: 'USD', symbol: '$', name: 'US Dollar' },
    setSelectedCurrency: jest.fn(),
    isLoading: false,
  }),
}));
const mockSend = jest.fn();
jest.mock('@ai-sdk/react', () => ({
  useChat: () => ({ messages: mockMessages, status: 'ready', sendMessage: mockSend, stop: jest.fn() }),
}));
const mockMessages: unknown[] = [];
jest.mock('ai', () => ({ DefaultChatTransport: class {} }));

import CurrencyLanguageSwitcher from '@/components/shared/CurrencyLanguageSwitcher';
import { routing } from '@/i18n/routing';
import { useTravelChat } from '@/hooks/useTravelChat';
import { EARLY_TAPS_BOOTSTRAP } from '@/lib/earlyTaps';

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const click = (element: Element, init: MouseEventInit = {}) => {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init });
  element.dispatchEvent(event);
  return event;
};
// jsdom does not follow links; stop its "not implemented" notice once our script has had its say.
const stayHere = (event: Event) => event.preventDefault();

beforeAll(() => {
  // The head script, as the page runs it: once, before anything else listens.
  new Function(EARLY_TAPS_BOOTSTRAP)();
});
beforeEach(() => {
  mockPath = '/tours';
  mockLocale = 'en';
  mockReplace.mockClear();
  mockSend.mockClear();
  window.__earlyTap = null;
  window.__languageChoice = null;
  document.cookie = 'NEXT_LOCALE=; path=/; max-age=0';
  document.body.innerHTML = '';
});

describe('the page as the server sends it, with no code yet', () => {
  const serverPage = () => {
    const host = document.createElement('div');
    host.innerHTML = renderToString(<CurrencyLanguageSwitcher variant="header" />);
    document.body.append(host);
    return host;
  };

  it('has the languages as links in a list the browser opens by itself', () => {
    const list = serverPage().querySelector('details')!;
    expect(list.querySelector('summary')).toHaveTextContent('EN');
    const links = [...list.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(links).toEqual(routing.locales.map((language) => `/${language}/tours`));
  });

  it('names the language in every address, on the home page too', () => {
    mockPath = '/';
    mockLocale = 'ar';
    const links = [...serverPage().querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(links.slice(0, 2)).toEqual(['/en', '/ar']);
  });

  it('remembers the chosen language and rests the other links until it arrives', () => {
    const host = serverPage();
    const other = Object.assign(document.createElement('a'), { href: '/contact' });
    const outside = Object.assign(document.createElement('a'), { href: 'https://example.com/' });
    host.append(other, outside);
    host.addEventListener('click', stayHere);
    const reached = jest.fn();
    host.addEventListener('click', reached);

    click(host.querySelector('a[hreflang="ar"]')!);
    expect(document.cookie).toContain('NEXT_LOCALE=ar');
    expect(reached).toHaveBeenCalledTimes(1);

    expect(click(other).defaultPrevented).toBe(true);
    expect(reached).toHaveBeenCalledTimes(1);
    click(outside);
    expect(reached).toHaveBeenCalledTimes(2);

    window.__languageChoice!.until = Date.now() - 1;
    click(other);
    expect(reached).toHaveBeenCalledTimes(3);
  });

  it('leaves a click for a new tab alone', () => {
    const host = serverPage();
    host.addEventListener('click', stayHere);
    click(host.querySelector('a[hreflang="ar"]')!, { metaKey: true });
    expect(document.cookie).not.toContain('NEXT_LOCALE=ar');
    expect(window.__languageChoice).toBeNull();
  });

  it('keeps a tap on the currency button and opens the list when the code arrives', async () => {
    const host = serverPage();
    click(host.querySelector('[data-early-tap="currency-header"]')!);
    expect(window.__earlyTap?.name).toBe('currency-header');
    host.remove();

    render(<><CurrencyLanguageSwitcher variant="footer" /><CurrencyLanguageSwitcher variant="header" /></>);
    expect(await screen.findAllByText('currency.title')).toHaveLength(1);
    expect(window.__earlyTap).toBeNull();
  });
});

describe('the ready page', () => {
  it('changes language inside the page, closes the list and frees the links again', async () => {
    const { container } = render(<CurrencyLanguageSwitcher variant="header" />);
    const list = container.querySelector('details')!;
    list.open = true;
    fireEvent.click(container.querySelector('a[hreflang="ar"]')!);
    expect(mockReplace).toHaveBeenCalledWith('/tours', { locale: 'ar' });
    expect(list.open).toBe(false);
    await waitFor(() => expect(window.__languageChoice).toBeNull());
  });

  it('closes on Escape with the focus back on the button, and on a click elsewhere', () => {
    const { container } = render(<CurrencyLanguageSwitcher variant="header" />);
    const list = container.querySelector('details')!;
    list.open = true;
    container.querySelector<HTMLElement>('a')!.focus();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(list.open).toBe(false);
    expect(list.querySelector('summary')).toHaveFocus();
    list.open = true;
    fireEvent.mouseDown(document.body);
    expect(list.open).toBe(false);
  });

  it('opens the currencies once for one tap, with nothing left over', () => {
    render(<CurrencyLanguageSwitcher variant="header" />);
    expect(screen.queryByText('currency.title')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /USD/ }));
    expect(screen.getByText('currency.title')).toBeInTheDocument();
    expect(window.__earlyTap).toBeNull();
  });
});

it('a question asked while the assistant is on its way is sent once it is there', async () => {
  function Assistant() {
    const chat = useTravelChat(false);
    return <>{chat.engine}<button onClick={() => chat.sendMessage({ text: 'Boats?' })}>ask</button><i>{chat.status}</i></>;
  }
  render(<Assistant />);
  fireEvent.click(screen.getByText('ask'));
  expect(screen.getByText('submitted')).toBeInTheDocument();
  await waitFor(() => expect(mockSend).toHaveBeenCalledWith({ text: 'Boats?' }));
  await act(async () => undefined);
  expect(mockSend).toHaveBeenCalledTimes(1);
});

describe('what every page waits for', () => {
  const heavy = /^import (?!type).*from '(react-instantsearch|algoliasearch\/lite|@ai-sdk\/react|ai|react-markdown|remark-gfm|rehype-raw|@\/components\/search\/(HeaderSearchPanel|HeroPlaceResults|TravelChatEngine|ChatMarkdown))'/m;

  it.each(['components/Header.tsx', 'components/HeroSection.tsx', 'components/search/HeaderSearch.tsx', 'hooks/useTravelChat.tsx'])(
    '%s leaves the search and chat code for later', (file) => {
      expect(read(file)).not.toMatch(heavy);
    });

  it('does not fetch the coming-soon page\'s fonts on every page', () => {
    const page = read('components/ComingSoonPage.tsx');
    expect(page.match(/preload: false/g)).toHaveLength(2);
  });

  it('runs the early-tap script in the head of every guest page', () => {
    expect(read('app/[locale]/layout.tsx')).toContain('__html: EARLY_TAPS_BOOTSTRAP');
  });
});
