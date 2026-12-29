import React from 'react';
import { cleanup, render, waitFor } from '@testing-library/react';
import EEOSearchConcierge from '@/components/EEOSearchConcierge';

let pathname = '/en';
let locale = 'en';
let aiSearchEnabled = true;

jest.mock('next/navigation', () => ({ usePathname: () => pathname }));
jest.mock('next-intl', () => ({ useLocale: () => locale }));
jest.mock('@/contexts/TenantContext', () => ({
  useTenant: () => ({ tenant: { tenantId: 'default', features: { enableAISearch: aiSearchEnabled } } }),
}));

describe('EEOSearchConcierge', () => {
  beforeEach(() => {
    pathname = '/en';
    locale = 'en';
    aiSearchEnabled = true;
  });

  afterEach(() => {
    cleanup();
    document.getElementById('eeo-search-concierge-script')?.remove();
    document.getElementById('foxes-launcher-host')?.remove();
  });

  it('loads the same hosted AI Search Agent launcher and widget used on EEO', async () => {
    render(<EEOSearchConcierge />);
    await waitFor(() => {
      const script = document.getElementById('eeo-search-concierge-script') as HTMLScriptElement;
      expect(script.dataset.widgetId).toBe('wgt_6JW5umlfasNQfJywtFPs6g');
      expect(script.dataset.style).toBe('searchbar');
      expect(script.dataset.color).toBe('#4385F6');
      expect(script.src).toContain(
        'https://search.foxestechnology.com/widget/foxes-launcher.js?v=20260814-load-recovery-v1',
      );
    });
  });

  it.each(['/en/checkout', '/de/booking/reference', '/en/admin'])('stays off sensitive route %s', async (route) => {
    pathname = route;
    render(<EEOSearchConcierge />);
    await waitFor(() => expect(document.getElementById('eeo-search-concierge-script')).toBeNull());
  });

  it('opens collapsed so it never covers the page on arrival', async () => {
    render(<EEOSearchConcierge />);
    await waitFor(() => {
      const script = document.getElementById('eeo-search-concierge-script') as HTMLScriptElement;
      expect(script.dataset.defaultCollapsed).toBe('true');
    });
  });

  it.each(['/en/tour/pyramids-day-trip', '/de/tour/luxor'])(
    'stays off the transactional tour route %s',
    async (route) => {
      pathname = route;
      render(<EEOSearchConcierge />);
      await waitFor(() => expect(document.getElementById('eeo-search-concierge-script')).toBeNull());
    },
  );

  it('hides itself on a tour that renders at the site root', async () => {
    // The slug resolves to a tour, so only the rendered page identifies it.
    pathname = '/en/pyramids-day-trip';
    render(<EEOSearchConcierge />);
    const host = document.createElement('div');
    host.id = 'foxes-launcher-host';
    document.body.appendChild(host);

    const bookingBar = document.createElement('div');
    bookingBar.setAttribute('data-mobile-booking-bar', 'true');
    document.body.appendChild(bookingBar);

    await waitFor(() => expect(host.hidden).toBe(true));
    bookingBar.remove();
  });

  it('honors a tenant that disables AI Search', async () => {
    aiSearchEnabled = false;
    render(<EEOSearchConcierge />);
    await waitFor(() => expect(document.getElementById('eeo-search-concierge-script')).toBeNull());
  });

  it('destroys the hosted overlay before unmounting its host', async () => {
    const destroyListener = jest.fn();
    window.addEventListener('foxes:search:destroy', destroyListener);
    const view = render(<EEOSearchConcierge />);
    await waitFor(() => expect(document.getElementById('eeo-search-concierge-script')).toBeInTheDocument());
    destroyListener.mockClear();
    view.unmount();
    expect(destroyListener).toHaveBeenCalledTimes(1);
    window.removeEventListener('foxes:search:destroy', destroyListener);
  });

  it('closes the hosted overlay before hiding it for a first-party modal', async () => {
    const closeListener = jest.fn();
    window.addEventListener('foxes:search:close', closeListener);
    render(<EEOSearchConcierge />);
    const host = document.createElement('div');
    host.id = 'foxes-launcher-host';
    document.body.appendChild(host);
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.getClientRects = () => [{ width: 320, height: 200 }] as unknown as DOMRectList;
    document.body.appendChild(dialog);
    await waitFor(() => expect(host.hidden).toBe(true));
    expect(closeListener).toHaveBeenCalled();
    dialog.remove();
    window.removeEventListener('foxes:search:close', closeListener);
  });

  it('uses the RTL-safe position and Arabic copy', async () => {
    pathname = '/ar/tours';
    locale = 'ar';
    render(<EEOSearchConcierge />);
    await waitFor(() => {
      const script = document.getElementById('eeo-search-concierge-script') as HTMLScriptElement;
      expect(script.dataset.position).toBe('left');
      expect(script.dataset.dir).toBe('rtl');
      expect(script.dataset.placeholder).toBe('ابحث عن رحلات مصر...');
    });
  });
});
