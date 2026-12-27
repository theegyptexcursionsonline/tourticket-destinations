/**
 * Taps made before the page's code has arrived.
 *
 * The header shows long before its code is there: on a slow phone that gap is several seconds.
 * A small script in the page's head (EARLY_TAPS_BOOTSTRAP) listens from the first moment:
 *
 * - `data-early-tap="name"` on a button: the last such tap is kept and the button breathes, so
 *   the guest sees it was heard. `useEarlyTap(name, open)` then opens what was asked for.
 * - `data-language-choice="ar"` on a link: the language is remembered at once, and other links of
 *   this site rest until the chosen page arrives, so a quick second click cannot open the old
 *   language.
 */
export const LANGUAGE_COOKIE = 'NEXT_LOCALE';
/** After this long the other links work again, whatever became of the language page. */
export const LANGUAGE_WAIT_MS = 10_000;

declare global {
  interface Window {
    __earlyTap?: { name: string; stop: () => void } | null;
    __languageChoice?: { to: string; until: number } | null;
  }
}

/** True once for a tap on `name` that nobody has answered yet. */
export function takeEarlyTap(name: string): boolean {
  const tap = window.__earlyTap;
  if (!tap || tap.name !== name) return false;
  tap.stop();
  window.__earlyTap = null;
  return true;
}

export function endLanguageChoice(): void {
  window.__languageChoice = null;
}

export const EARLY_TAPS_BOOTSTRAP = `(function(){var w=window,d=document;
d.addEventListener('click',function(e){var t=e.target;
if(!t||!t.closest||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
var l=t.closest('a[data-language-choice]');
if(l){var to=l.getAttribute('data-language-choice');d.cookie='${LANGUAGE_COOKIE}='+to+'; path=/; SameSite=Lax';w.__languageChoice={to:to,until:Date.now()+${LANGUAGE_WAIT_MS}};return;}
var a=t.closest('a[href]'),c=w.__languageChoice;
if(a&&c&&Date.now()<c.until&&a.origin===location.origin&&!a.target){e.preventDefault();e.stopImmediatePropagation();return;}
var b=t.closest('[data-early-tap]');
if(b){if(w.__earlyTap)w.__earlyTap.stop();var m=null;try{m=b.animate([{opacity:1},{opacity:.35}],{duration:600,iterations:Infinity,direction:'alternate'});}catch(x){}
w.__earlyTap={name:b.getAttribute('data-early-tap'),stop:function(){if(m)m.cancel();}};}
},true);
w.addEventListener('pageshow',function(e){if(e.persisted)w.__languageChoice=null;});})();`;
