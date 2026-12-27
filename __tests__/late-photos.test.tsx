/**
 * On a slow phone the home page's photos below the screen were fetched together with its code,
 * and the menus stayed dead for 13 seconds instead of 8 (app/globals.css, PageReady).
 */
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import HeroSection from '@/components/HeroSection';
import PageReady from '@/components/PageReady';

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

it('leaves far sections out only until the page is ready', () => {
  const rule = read('app/globals.css').match(/([^{}]*)\{\s*content-visibility: auto;[^}]*\}/);
  expect(rule).not.toBeNull();
  const selectors = rule![1].replace(/\/\*[\s\S]*?\*\//g, '').split(',').map((part) => part.trim());
  // Without this start a booking panel that opens inside a section would be cut off by it.
  for (const selector of selectors) expect(selector).toMatch(/^html:not\(\[data-page-ready\]\) main\[data-tenant\] >/);
  // The first section is what the visitor sees; it never waits.
  expect(selectors).not.toContain('html:not([data-page-ready]) main[data-tenant] > section');
  expect(rule![0]).toContain('contain-intrinsic-size');
});

it('says the page is ready once its code runs, on every guest page', () => {
  document.documentElement.removeAttribute('data-page-ready');
  render(<PageReady />);
  expect(document.documentElement).toHaveAttribute('data-page-ready');
  expect(read('app/[locale]/layout.tsx')).toContain('<PageReady />');
  expect(read('app/[locale]/HomePageServer.tsx')).toContain('<main data-tenant=');
});

it('the server sends only the first of the opening photos; the others join when the page is ready', () => {
  const settings = {
    backgroundImages: ['/one.jpg', '/two.jpg', '/three.jpg'].map((desktop, i) => ({ desktop, alt: `photo ${i + 1}`, isActive: true })),
    currentActiveImage: '/one.jpg',
    title: { main: 'Sea', highlight: '' },
    searchSuggestions: ['Boats'],
    trustIndicators: { travelers: '', rating: '', ratingText: '', isVisible: false },
    overlaySettings: { opacity: 0.5, gradientType: 'dark' as const },
    animationSettings: { slideshowSpeed: 6, fadeSpeed: 900, enableAutoplay: true },
  };
  const sent = document.createElement('div');
  sent.innerHTML = renderToString(<HeroSection initialSettings={settings} />);
  expect([...sent.querySelectorAll('section img')].map((img) => img.getAttribute('alt'))).toEqual(['photo 1']);
  const { container } = render(<HeroSection initialSettings={settings} />);
  expect(container.querySelectorAll('section img')).toHaveLength(3);
});
