/**
 * On a slow phone the home page's photos below the screen were fetched together with its code,
 * and the menus stayed dead for 13 seconds instead of 8 (app/globals.css, PageReady).
 */
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { render } from '@testing-library/react';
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
