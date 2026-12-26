/** @jest-environment node */
import sanitizeHtml from 'sanitize-html';
import { sanitizeRichHtml } from '@/lib/security/sanitizeRichHtml';

describe('page and blog text is cleaned before it is shown', () => {
  it.each([
    ['a script', '<p>Hi</p><script>alert(1)</script>'],
    ['an event', '<img src="https://e.test/a.jpg" onerror="alert(1)">'],
    ['a script link', '<a href="java&#10;script:alert(1)">x</a>'],
    // The named case of GHSA-8g6g-w2rq-xcmc.
    ['a link rewritten by an animation', '<svg><a href="https://e.test"><set attributeName="xlink:href:x" to="javascript:alert(1)"></set>x</a></svg>'],
    ['a list of links in an animation', '<svg><a><animate attributeName="href" values="https://e.test;javascript:alert(1)"/>x</a></svg>'],
    ['a text box closed early', '<textarea></textarea/><img src=x onerror=alert(1)></textarea>'],
    ['a style block closed early', '<style><style/><img src=x onerror=alert(1)></style>'],
    ['a page refresh', '<meta http-equiv="refresh" content="0;url=javascript:alert(1)">'],
  ])('drops %s', (_name, html) => {
    expect(sanitizeRichHtml(html)).not.toMatch(/javascript|alert|onerror|<script|<svg|<set|<animate|<meta|<style|<textarea/i);
  });

  it('keeps ordinary text, links and pictures', () => {
    expect(sanitizeRichHtml('<h2 class="a">Giza</h2><p>See <a href="/tours" target="_blank">all</a></p><img src="https://e.test/a.jpg" alt="Giza">'))
      .toBe('<h2 class="a">Giza</h2><p>See <a href="/tours" target="_blank" rel="noopener noreferrer nofollow">all</a></p><img src="https://e.test/a.jpg" alt="Giza" loading="lazy" />');
  });

  it('the cleaner itself drops the named case even where drawings are allowed', () => {
    const clean = sanitizeHtml('<svg><a href="https://e.test"><set attributeName="xlink:href:x" to="javascript:alert(1)"></set>x</a></svg>', {
      allowedTags: ['svg', 'a', 'set'],
      allowedAttributes: { a: ['href'], set: ['attributename', 'attributeName', 'to'] },
    });
    expect(clean).not.toContain('javascript');
  });
});
