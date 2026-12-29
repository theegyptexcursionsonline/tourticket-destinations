'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { useLocale } from 'next-intl';
import { useTenant } from '@/contexts/TenantContext';
import { assistantWidgetFor } from '@/lib/search/assistantWidget';

const SEARCH_ORIGIN = process.env.NEXT_PUBLIC_FOXES_SEARCH_ORIGIN || 'https://search.foxestechnology.com';
const SCRIPT_ID = 'eeo-search-concierge-script';
const HOST_ID = 'foxes-launcher-host';
const CLOSE_EVENT = 'foxes:search:close';
const DESTROY_EVENT = 'foxes:search:destroy';
const EEO_BRAND_BLUE = '#4385F6';
const MOBILE_BOOKING_BAR_SELECTOR = '[data-mobile-booking-bar="true"]';
const MOBILE_ACTION_GAP_PX = 12;
const LAUNCHER_RELEASE = '20260814-load-recovery-v1';

const copy: Record<string, { label: string; kicker: string; placeholder: string }> = {
  en: { label: 'Search Egypt tours with AI', kicker: 'AI trip search', placeholder: 'Search Egypt tours...' },
  ar: { label: 'ابحث عن رحلات مصر بالذكاء الاصطناعي', kicker: 'بحث ذكي للرحلات', placeholder: 'ابحث عن رحلات مصر...' },
  de: { label: 'Ägypten-Touren mit KI suchen', kicker: 'KI-Reisesuche', placeholder: 'Ägypten-Touren suchen...' },
  fr: { label: 'Rechercher des excursions en Égypte avec l’IA', kicker: 'Recherche voyage IA', placeholder: 'Excursions en Égypte...' },
  es: { label: 'Buscar tours por Egipto con IA', kicker: 'Búsqueda de viajes con IA', placeholder: 'Buscar tours en Egipto...' },
};

// Conversion-critical or transactional surfaces own their own call to action;
// a floating search launcher there competes with it or leaks the customer away.
// Tour pages are the destination this feature exists to drive traffic to, so
// the launcher stops at their door.
const HIDDEN_ROUTES = ['/admin', '/checkout', '/booking', '/payment', '/login', '/signup', '/offer', '/tour'];

// A tour also renders at the site root when its slug resolves there, so the
// path alone cannot identify one. The booking bar is present in the markup of
// every tour page at every width (it is only hidden by CSS above `md`), which
// makes it the reliable signal after the page has rendered.
const TOUR_PAGE_SELECTOR = '[data-mobile-booking-bar="true"]';

export default function EEOSearchConcierge() {
  const pathname = usePathname() || '';
  const locale = useLocale();
  const { tenant } = useTenant();
  const widgetId = tenant?.features?.enableAISearch === false ? null : assistantWidgetFor(tenant?.tenantId);

  useEffect(() => {
    const normalizedPath = pathname.replace(/^\/(en|ar|de|fr|es)(?=\/|$)/, '') || '/';
    const hidden = HIDDEN_ROUTES.some((route) => normalizedPath === route || normalizedPath.startsWith(`${route}/`));
    let observer: MutationObserver | null = null;
    let syncFrame: number | null = null;

    const sync = () => {
      const host = document.getElementById(HOST_ID);
      if (!host) return;
      const launcher = host.shadowRoot?.querySelector<HTMLElement>('.launcher');
      const modalOpen = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]'))
        .some((dialog) => !dialog.closest('.gm-style') && dialog.getClientRects().length > 0);
      const onTourPage = Boolean(document.querySelector(TOUR_PAGE_SELECTOR));
      const suppressed = modalOpen || onTourPage;
      if (suppressed) window.dispatchEvent(new CustomEvent(CLOSE_EVENT));
      host.hidden = suppressed;
      if (!launcher) return;
      const bookingBar = document.querySelector<HTMLElement>(MOBILE_BOOKING_BAR_SELECTOR);
      const bookingBarHeight = bookingBar?.getBoundingClientRect().height ?? 0;
      if (!suppressed && bookingBarHeight > 0) {
        launcher.style.setProperty('bottom', `${Math.ceil(bookingBarHeight) + MOBILE_ACTION_GAP_PX}px`, 'important');
      } else {
        launcher.style.removeProperty('bottom');
      }
    };

    const scheduleSync = () => {
      if (syncFrame !== null) return;
      syncFrame = window.requestAnimationFrame(() => {
        syncFrame = null;
        sync();
      });
    };

    const removeWidget = () => {
      observer?.disconnect();
      if (syncFrame !== null) window.cancelAnimationFrame(syncFrame);
      syncFrame = null;
      window.dispatchEvent(new CustomEvent(DESTROY_EVENT));
      document.getElementById(SCRIPT_ID)?.remove();
      document.getElementById(HOST_ID)?.remove();
    };

    if (hidden || !widgetId) {
      removeWidget();
      return removeWidget;
    }

    removeWidget();
    const localizedCopy = copy[locale] || copy.en;
    const script = document.createElement('script');
    script.id = SCRIPT_ID;
    script.src = `${SEARCH_ORIGIN}/widget/foxes-launcher.js?v=${LAUNCHER_RELEASE}`;
    script.async = true;
    script.dataset.widgetId = widgetId;
    script.dataset.apiUrl = SEARCH_ORIGIN;
    script.dataset.style = 'searchbar';
    script.dataset.label = localizedCopy.label;
    script.dataset.kicker = localizedCopy.kicker;
    script.dataset.placeholder = localizedCopy.placeholder;
    script.dataset.color = EEO_BRAND_BLUE;
    script.dataset.position = locale === 'ar' ? 'left' : 'right';
    script.dataset.dir = locale === 'ar' ? 'rtl' : 'ltr';
    script.dataset.locale = locale;
    script.dataset.rememberDismiss = 'false';
    // The bar opens collapsed so it never covers page content on arrival; the
    // visitor's own expand/collapse choice is remembered from then on.
    script.dataset.defaultCollapsed = 'true';
    document.body.appendChild(script);

    observer = new MutationObserver(scheduleSync);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'hidden', 'aria-modal', 'aria-hidden', 'open'],
    });
    window.addEventListener('resize', scheduleSync);
    sync();

    return () => {
      window.removeEventListener('resize', scheduleSync);
      removeWidget();
    };
  }, [widgetId, locale, pathname]);

  return null;
}
