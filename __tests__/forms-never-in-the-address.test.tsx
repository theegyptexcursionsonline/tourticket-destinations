/** @jest-environment node */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';

// A form that is sent before the page's script has loaded is sent by the browser itself. Without
// `method="post"` that puts every named field, the password too, into the address, the history and the host's logs.
jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key, useLocale: () => 'en' }));
jest.mock('@/i18n/navigation', () => ({ Link: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>, useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ signup: jest.fn(), login: jest.fn(), sessionError: null }) }));
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }), useSearchParams: () => new URLSearchParams() }));

import SignupClient from '@/app/[locale]/signup/SignupClient';

it('the sign-up form the server sends posts, with the password in it', () => {
  const html = renderToStaticMarkup(<SignupClient />);
  const [form] = html.match(/<form\b[^>]*>/g)!;
  expect(html).toMatch(/name="password"/);
  expect(form).toMatch(/method="post"/);
});

const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'app', 'components'], { encoding: 'utf8' })
  .split('\n').filter((file) => file.endsWith('.tsx') && !/__tests__|\.test\./.test(file));

/** The opening tag, whatever stands between its braces. */
function openingTags(source: string): string[] {
  return [...source.matchAll(/<(?:motion\.)?form(?=[\s>])/g)].map(({ index }) => {
    let depth = 0;
    for (let at = index; at < source.length; at += 1) {
      if (source[at] === '{') depth += 1;
      else if (source[at] === '}') depth -= 1;
      else if (source[at] === '>' && depth === 0) return source.slice(index, at + 1);
    }
    return '';
  });
}

// Every form, not only those with a password: a booking reference opens a booking, and a new
// field is added to an old form without anybody thinking of this. A search that is meant to be
// in the address says method="get" and is named here.
const MEANT_FOR_THE_ADDRESS = ['app/[locale]/blog/BlogClientPage.tsx'];
it('every form says how it is sent, and only a search may use the address', () => {
  const forms = files.flatMap((file) => openingTags(readFileSync(file, 'utf8')).map((tag) => ({ file, tag })));
  expect(forms.length).toBeGreaterThan(30);
  const wrong = forms.filter(({ file, tag }) => !tag.includes('method="post"') && !(MEANT_FOR_THE_ADDRESS.includes(file) && tag.includes('method="get"')));
  expect(wrong.map(({ file }) => file)).toEqual([]);
});

it('no form thanks a guest for a subscription nobody keeps', () => {
  const pretending = files.filter((file) => /success\(['"`](Successfully s|S)ubscribed/.test(readFileSync(file, 'utf8')) && !readFileSync(file, 'utf8').includes('/api/subscribe'));
  expect(pretending).toEqual([]);
});
