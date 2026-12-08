/**
 * landing.ts — the interactive parts of the home page (index.html):
 *   1. hero parallax (the arcs and the characters move at slightly different speeds when you scroll)
 *   2. compare cards: missed-day dots, coins flying into the credits counter, number count-ups
 *   3. the 30-day strip with the "Months 1–4 / Months 5–12" toggle
 *   4. the savings calculator: slider → animated numbers + dot strip
 *
 * CHANGE HERE: the animation behaviour. To change the NUMBERS (price, visits per month) edit src/config/plan.ts.
 * To change the WORDS edit src/content/landing.ts. The "Find a partner gym" section is plain links (no script).
 */
import './main';
import { $, $$, h, must } from './lib/dom';
import { reducedMotion, countTo, tween, wait } from './lib/motion';
import { PLAN, PER_DAY, formatINR, wastedAt, creditsAt } from '../config/plan';

/** Fixed visits for the selected plan stage. Shared by the 30-day strip and the calculator. */
let fixedVisits: number = PLAN.stages[0].visits;

// ------------------------------------------------------------ 1. hero parallax
const stage = $('[data-parallax]');
if (stage && !reducedMotion()) {
  let frame = 0;
  const update = (): void => {
    frame = 0;
    const y = Math.min(window.scrollY, 900);
    stage.style.setProperty('--p1', `${(y * 0.16).toFixed(1)}px`);
    stage.style.setProperty('--p2', `${(y * 0.09).toFixed(1)}px`);
    stage.style.setProperty('--p3', `${(y * -0.05).toFixed(1)}px`);
  };
  window.addEventListener('scroll', () => { if (!frame && window.scrollY < 1000) frame = requestAnimationFrame(update); }, { passive: true });
}

// ------------------------------------------------------------ 2. compare cards
/** Fill the card with one dot per day: "used" dots first, then the missed ones. */
function buildDots(card: HTMLElement): void {
  const box = $('[data-dots]', card);
  if (!box) return;
  for (let i = 0; i < PLAN.daysInMonth; i++) {
    const dot = h('i', { class: i < PLAN.daysInMonth - PLAN.missedExample ? 'u' : 'm' });
    dot.style.setProperty('--i', String(Math.max(0, i - 15))); // stagger the pop-in
    box.append(dot);
  }
}

/** "Normal gym" card: the wasted amount simply counts up. */
async function playBad(card: HTMLElement): Promise<void> {
  const num = must('.num', card);
  await wait(450);
  countTo(num, wastedAt(PLAN.daysInMonth - PLAN.missedExample), 1100);
}

/** "ZonoFit" card: a coin flies from every missed day into the credits number, which ticks up as they land. */
async function playGood(card: HTMLElement): Promise<void> {
  const num = must('[data-coin-target]', card);
  const missed = $$('.dots i.m', card);
  const total = PLAN.missedExample * PER_DAY;
  await wait(650); // let the dots pop in first
  if (reducedMotion()) { countTo(num, total, 0); return; }

  const cardRect = card.getBoundingClientRect();
  const target = num.getBoundingClientRect();
  const tx = target.left - cardRect.left + 24;
  const ty = target.top - cardRect.top + target.height / 2 - 7;
  let landed = 0;

  missed.forEach((dot, i) => {
    const r = dot.getBoundingClientRect();
    const x0 = r.left - cardRect.left + r.width / 2 - 7;
    const y0 = r.top - cardRect.top + r.height / 2 - 7;
    const coin = h('span', { class: 'coin', attrs: { 'aria-hidden': 'true' } });
    card.append(coin);
    const midX = (x0 + tx) / 2 + (Math.random() * 40 - 20);
    const midY = Math.min(y0, ty) - 30 - Math.random() * 30;
    const anim = coin.animate([
      { transform: `translate(${x0}px, ${y0}px) scale(.4)`, opacity: 0 },
      { transform: `translate(${x0}px, ${y0 - 10}px) scale(1)`, opacity: 1, offset: 0.18 },
      { transform: `translate(${midX}px, ${midY}px) scale(.9)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${tx}px, ${ty}px) scale(.5)`, opacity: 0.2 },
    ], { duration: 820, delay: i * 55, easing: 'cubic-bezier(.5, 0, .3, 1)', fill: 'forwards' });
    anim.onfinish = () => {
      coin.remove();
      landed++;
      num.classList.remove('bump'); void num.offsetWidth; num.classList.add('bump'); // re-trigger the little "bump"
      countTo(num, (landed / missed.length) * total, 120);
    };
  });
}

$$('[data-compare]').forEach(card => {
  buildDots(card);
  const num = $('.num', card);
  if (num && !reducedMotion()) { num.textContent = formatINR(0); num.dataset.value = '0'; }
  const play = card.dataset.compare === 'good' ? playGood : playBad;
  const big = $('.big', card);
  if (!big || !('IntersectionObserver' in window)) { void play(card); return; }
  // Start when the big number is fully on screen (above the phone's sticky bar) so people see the coins land.
  const io = new IntersectionObserver(([entry]) => {
    if (entry?.isIntersecting) { io.disconnect(); card.classList.add('is-in'); void play(card); }
  }, { threshold: 1, rootMargin: '0px 0px -90px 0px' });
  io.observe(big);
});

// ------------------------------------------------------------ 3. 30-day strip + stage toggle
const grid = $('[data-grid30]');
const seg = $('[data-seg]');
if (grid && seg) {
  for (let i = 1; i <= PLAN.daysInMonth; i++) grid.append(h('i', { text: i }));
  const cells = Array.from(grid.children) as HTMLElement[];
  const commitLabel = $('[data-commit-n]');
  const paint = (): void => {
    cells.forEach((c, i) => {
      const was = c.classList.contains('c');
      const now = i < fixedVisits;
      c.style.setProperty('--i', String(i));
      c.classList.toggle('c', now);
      if (was !== now && !reducedMotion()) { c.classList.add('pop'); setTimeout(() => c.classList.remove('pop'), 220 + i * 18); }
    });
    if (commitLabel) commitLabel.textContent = String(fixedVisits);
    grid.setAttribute('aria-label', `${fixedVisits} of ${PLAN.daysInMonth} days are fixed visits; the other days become credits if you skip them`);
  };
  const buttons = $$<HTMLButtonElement>('button', seg);
  buttons.forEach((btn, idx) => btn.addEventListener('click', () => {
    fixedVisits = Number(btn.dataset.commit);
    seg.dataset.active = String(idx);
    buttons.forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
    paint();
    updateCalc(false);
  }));
  paint();
}

// ------------------------------------------------------------ 4. calculator
const range = $<HTMLInputElement>('[data-range]');
const daysEl = $('[data-days]');
const wastedEl = $('[data-wasted]');
const creditsEl = $('[data-credits]');
const calcDots = $('[data-calc-dots]');
if (calcDots) for (let i = 0; i < PLAN.daysInMonth; i++) calcDots.append(h('i'));

/** Re-draw the calculator for the slider's current value. `instant` skips the animation (first paint). */
function updateCalc(instant: boolean): void {
  if (!range || !daysEl || !wastedEl || !creditsEl || !calcDots) return;
  const d = Number(range.value);
  range.style.setProperty('--p', `${(d / PLAN.daysInMonth) * 100}%`);
  tween(daysEl, Number(daysEl.textContent) || 0, d, instant ? 0 : 220, v => { daysEl.textContent = String(Math.round(v)); });
  const wasted = wastedAt(d);
  const credits = creditsAt(d, fixedVisits);
  countTo(wastedEl, wasted, instant ? 0 : 420);
  countTo(creditsEl, credits, instant ? 0 : 420);
  range.setAttribute('aria-valuetext', `${d} days. Normal gym wastes ${formatINR(wasted)}. ZonoFit gives ${formatINR(credits)} as credits.`);
  Array.from(calcDots.children).forEach((dot, i) => {
    dot.className = i < d ? 'went' : i < fixedVisits ? 'fixed' : 'credit';
  });
}
if (range && wastedEl && creditsEl) {
  // the HTML already shows the starting numbers; remember them so the first count-up starts from there
  wastedEl.dataset.value = String(wastedAt(Number(range.value)));
  creditsEl.dataset.value = String(creditsAt(Number(range.value), fixedVisits));
  range.addEventListener('input', () => updateCalc(false));
  updateCalc(true);
}

// ------------------------------------------------------------ 5. live partner count sync
const liveList = $('[data-live-cities]');
if (liveList && typeof location !== 'undefined' && location.protocol.startsWith('http')) {
  void fetch('/api/gyms', { headers: { Accept: 'application/json' } })
    .then(r => (r.ok ? r.json() : null))
    .then((payload: { cities?: Record<string, { label?: string }>; gyms?: Array<{ city?: string }> } | null) => {
      if (!payload || !Array.isArray(payload.gyms) || !payload.gyms.length) return;
      const counts = new Map<string, number>();
      for (const g of payload.gyms) {
        const key = (typeof g.city === 'string' && g.city.trim()) ? g.city.trim() : 'udaipur';
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      const items = Array.from(counts.entries()).map(([key, n]) => {
        const label = payload.cities?.[key]?.label || key.replace(/\b\w/g, c => c.toUpperCase());
        return h('li', {}, [
          h('i', { attrs: { 'aria-hidden': 'true' } }),
          document.createTextNode(`Live in ${label} · ${n} partner ${n === 1 ? 'gym' : 'gyms'}`),
        ]);
      });
      if (items.length) liveList.replaceChildren(...items);
    })
    .catch(() => { /* static pre-rendered count stays visible */ });
}
