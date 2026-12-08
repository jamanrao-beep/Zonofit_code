/**
 * main.ts — behaviour shared by EVERY page (it is also imported by landing.ts and find.ts):
 *   • adds <html class="js"> so the CSS can prepare the scroll-reveal animation
 *   • shows the sticky "Chat on WhatsApp" bar on phones once the hero buttons scroll away
 *   • scroll-reveal: elements with data-reveal fade/slide in; children with data-reveal-child stagger
 *   • page-change fallback for browsers that can't do cross-page View Transitions
 *
 * CHANGE HERE: nothing usually. To add a reveal animation to an element, just give it `data-reveal` in the HTML.
 */
import { $, $$ } from './lib/dom';
import { reducedMotion } from './lib/motion';

document.documentElement.classList.add('js');

// ---- footer year (the HTML already has it; this keeps it fresh for old cached pages) ----
$$('[data-year]').forEach(el => { el.textContent = String(new Date().getFullYear()); });

// ---- nav border + sticky WhatsApp bar ----
const nav = $('.nav');
const sticky = $('[data-sticky-wa]');
const heroCtas = $('[data-hero-ctas]') ?? $('[data-search]');
let ticking = false;

function onScroll(): void {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => {
    nav?.classList.toggle('is-scrolled', window.scrollY > 8);
    if (sticky) {
      const pastHero = heroCtas ? heroCtas.getBoundingClientRect().bottom < 0 : window.scrollY > 400;
      // Never cover the form while someone is filling it in (the "Suggest a gym" form).
      const form = $('form[data-suggest-form]');
      let formInView = false;
      if (form && form.offsetParent !== null) {
        const r = form.getBoundingClientRect();
        formInView = r.top < window.innerHeight && r.bottom > 0;
      }
      sticky.classList.toggle('is-visible', pastHero && !formInView);
    }
    ticking = false;
  });
}
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

// ---- scroll reveal ----
/** Fade in every [data-reveal] element when it scrolls into view. Call again after adding new ones. */
export function observeReveals(root: ParentNode = document): void {
  const items = $$('[data-reveal]', root);
  // number the children so they appear one after another
  items.forEach(el => $$('[data-reveal-child]', el).forEach((c, i) => c.style.setProperty('--i', String(i))));
  if (reducedMotion() || !('IntersectionObserver' in window)) { items.forEach(el => el.classList.add('is-in')); return; }
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
  }, { rootMargin: '0px 0px -10% 0px', threshold: 0.12 });
  items.forEach(el => io.observe(el));
}
observeReveals();

// ---- page-change animation: ignore "skipped" errors ----
// If someone taps a second link while the first page-change animation is still running, the browser cancels the
// first animation and reports it as an error in the console. That is harmless, so we swallow it here.
type PageTransition = { ready: Promise<unknown>; finished: Promise<unknown>; updateCallbackDone: Promise<unknown> };
for (const name of ['pagereveal', 'pageswap']) {
  window.addEventListener(name, (e) => {
    const vt = (e as Event & { viewTransition?: PageTransition | null }).viewTransition;
    if (vt) for (const p of [vt.ready, vt.finished, vt.updateCallbackDone]) p.catch(() => undefined);
  });
}

// ---- page transitions fallback ----
// Chrome/Edge 126+ and Safari 18.2+ animate same-site page changes by themselves (CSS @view-transition in base.css).
// Everywhere else we fade the page out for a moment before going to the next one.
const supportsCrossDocumentTransitions = 'CSSViewTransitionRule' in window;
if (!supportsCrossDocumentTransitions && !reducedMotion()) {
  document.addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest<HTMLAnchorElement>('a[href]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target === '_blank') return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || (url.pathname === location.pathname && url.hash)) return;
    e.preventDefault();
    document.documentElement.classList.add('is-leaving');
    setTimeout(() => { location.href = url.href; }, 190);
  });
  // if the page comes back from the browser's back/forward cache, undo the fade-out
  window.addEventListener('pageshow', () => document.documentElement.classList.remove('is-leaving'));
}
