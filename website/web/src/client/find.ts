/**
 * find.ts — the "Find a partner gym" page (find-gym.html).
 *
 * WHAT IT DOES
 *   The visitor types a city or area (or arrives with ?q=Jaipur in the link). We decide what to show:
 *     • Udaipur / an Udaipur area with partner gyms   → filterable gym cards
 *     • an Udaipur area with no partner gym yet        → all Udaipur gyms + a small note
 *     • any other city                                  → "Coming soon to <city>" + the Suggest-a-gym form
 *   The form sends the suggestion to POST /api/suggest and shows an animated "thank you".
 *
 * LINKS THAT OPEN THIS PAGE (made on the landing page, see config/site.ts → LINKS)
 *   /find-gym#search     → search box focused
 *   /find-gym?q=Jaipur   → "Coming soon to Jaipur" + form
 *   /find-gym?suggest=1  → straight into the Suggest-a-gym form
 *
 * SECURITY (please keep): every string from data/gyms.json, the URL or the visitor is written with
 * textContent / setAttribute, never innerHTML. Gym links are checked against a Google-Maps-only allow-list.
 *
 * CHANGE HERE: how searching/filtering works. Words are in src/content/find.ts. Cities in src/config/site.ts.
 */
import './main';
import { $, $$, h, text, clear, fromTemplate, must } from './lib/dom';
import { reducedMotion, wait } from './lib/motion';
import { LIVE_CITIES, COMING_SOON_CITIES, type LiveCity } from '../config/site';
import { FIND as F } from '../content/find';
import type { Gym, SuggestPayload } from '../types';

const LIVE_DATA_URL = '/api/gyms';
const DATA_URL = '/data/gyms.json';
const API_URL = '/api/suggest';
const IMAGE_COUNT = 6; // assets/img/gyms/gym-1..6-*.webp
/** Words that don't help find a gym ("gyms near me in the city"). */
const STOP_WORDS = new Set(['gym', 'gyms', 'near', 'me', 'in', 'at', 'the', 'fitness', 'best', 'udaipur', 'rajasthan', 'city']);
/** Only Google Maps links are allowed on gym cards. */
const SAFE_LINK = /^https:\/\/(maps\.google\.com\/\?cid=\d{5,25}|www\.google\.com\/maps\/[\w\-./?=&%+,:@]*|maps\.app\.goo\.gl\/[\w-]+|goo\.gl\/maps\/[\w-]+)$/;
const SAFE_IMG_PATH = /^\/(assets\/img\/gyms\/[a-z0-9\-]+\.webp|api\/gyms\/image\?id=[A-Za-z0-9_-]{4,80})$/;

// ------------------------------------------------------------ types
/** A gym plus a lower-case search string we build once. */
interface ViewGym extends Gym { text: string }
interface GymData { gyms: ViewGym[] }
type Resolved =
  | { kind: 'results'; title: string; gyms: ViewGym[]; near?: boolean; note?: string; suggestArea?: string }
  | { kind: 'soon'; city: string };
/** 'soon' = coming soon to a city · 'help' = a live city asking for more gyms · 'open' = form with no city yet. */
type SoonMode = 'soon' | 'help' | 'open';
interface Filter { id: 'all' | 'hiranMagri' | 'h24' | 'sunday'; label: string; test: (g: ViewGym) => boolean }

const FILTERS: Filter[] = [
  { id: 'all', label: F.filters.all, test: () => true },
  { id: 'hiranMagri', label: F.filters.hiranMagri, test: g => g.tags.hiranMagri },
  { id: 'h24', label: F.filters.h24, test: g => g.tags.h24 },
  { id: 'sunday', label: F.filters.sunday, test: g => g.tags.sunday },
];

// ------------------------------------------------------------ page elements
const root = must('[data-state-root]');
const statesEl = must('[data-states]');
const form = must<HTMLFormElement>('[data-search]');
const input = must<HTMLInputElement>('#q');
let DATA: GymData | null = null;
const current = { kind: '', query: '', filter: 'all' as Filter['id'] };
/** The city we call "live" by default (first in config/site.ts → LIVE_CITIES). */
const MAIN_CITY: LiveCity = LIVE_CITIES[0] ?? { key: 'udaipur', label: 'Udaipur', aliases: ['udaipur'], localities: [] };

// ------------------------------------------------------------ helpers
/** Keep letters (any language), digits and a few safe marks; max 60 characters. Used for everything typed or in the URL. */
export const cleanQuery = (s: unknown): string => String(s ?? '').normalize('NFKC')
  .replace(/[^\p{L}\p{M}\p{N} .,'&()\-/]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
const fold = (s: string): string => cleanQuery(s).toLowerCase();
const titleCase = (s: string): string => s.replace(/\S+/g, w => w.charAt(0).toUpperCase() + w.slice(1));
const isStr = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const lower = (list: string[]): string[] => list.map(x => x.toLowerCase());

/** Where a gym picture lives (or the inlined picture in the single-file preview). */
function setGymImage(img: HTMLImageElement, g: ViewGym): void {
  if (__PREVIEW__) { img.setAttribute('src', __PREVIEW_IMAGES__[g.img] ?? __PREVIEW_IMAGES__[1] ?? ''); return; }
  if (g.imgPath && SAFE_IMG_PATH.test(g.imgPath)) {
    img.setAttribute('src', g.imgPath);
    img.removeAttribute('srcset');
    return;
  }
  const idSlug = g.id.toLowerCase();
  const base = /^zf-\d{3}$/.test(idSlug) ? `/assets/img/gyms/${idSlug}` : `/assets/img/gyms/gym-${g.img}`;
  img.setAttribute('src', `${base}-800.webp`);
  img.setAttribute('srcset', `${base}-480.webp 480w, ${base}-800.webp 800w`);
}

/** Check the gym list defensively and drop anything unexpected (so a broken or tampered file can't hurt the page). */
function sanitizeData(raw: unknown): GymData {
  const r = raw as { gyms?: unknown } | null;
  if (!r || typeof r !== 'object' || !Array.isArray(r.gyms)) throw new Error('bad data');
  const gyms = (r.gyms as Array<Partial<Gym> | null>)
    .filter((g): g is Partial<Gym> => !!g && isStr(g.name, 120) && isStr(g.address, 300) && isStr(g.link, 500) && SAFE_LINK.test(g.link))
    .slice(0, 500)
    .map((g): ViewGym => {
      const name = g.name as string; const address = g.address as string;
      const area = isStr(g.area, 120) ? g.area : '';
      return {
        id: isStr(g.id, 20) ? g.id : '',
        name, address, area, link: g.link as string,
        city: isStr(g.city, 30) ? g.city : MAIN_CITY.key,
        hours: Array.isArray(g.hours) ? g.hours.filter(x => !!x && typeof x.t === 'string' && x.t.length <= 80 && typeof x.d === 'string' && x.d.length <= 30).slice(0, 6) : [],
        img: Number.isInteger(g.img) && (g.img as number) >= 1 && (g.img as number) <= IMAGE_COUNT ? (g.img as number) : 1,
        imgPath: typeof g.imgPath === 'string' && SAFE_IMG_PATH.test(g.imgPath) ? g.imgPath : undefined,
        tags: { h24: !!g.tags?.h24, sunday: !!g.tags?.sunday, hiranMagri: !!g.tags?.hiranMagri },
        text: `${name} ${area} ${address}`.toLowerCase(),
      };
    });
  return { gyms };
}

/** Decide what to show for what the visitor typed. */
function resolve(q: string): Resolved {
  if (!DATA) throw new Error('no data');
  const gymsOf = (c: LiveCity): ViewGym[] => DATA!.gyms.filter(g => g.city === c.key);
  const f = fold(q);
  if (!f) return { kind: 'results', title: MAIN_CITY.label, gyms: gymsOf(MAIN_CITY) };

  const city = LIVE_CITIES.find(c => lower([...c.aliases]).some(a => f === a || f.includes(a)));
  const tokens = f.split(' ').filter(t => t && !STOP_WORDS.has(t) && t.length > 1);
  if (!tokens.length && city) return { kind: 'results', title: city.label, gyms: gymsOf(city) };

  // A city on the "coming soon" list (landing-page chips) always opens its Coming-soon screen,
  // even when its name is part of an Udaipur place name (e.g. "Delhi" vs the "Delhi Gate" area).
  if (!city && COMING_SOON_CITIES.some(c => fold(c) === f)) return { kind: 'soon', city: titleCase(cleanQuery(q)) };

  const matches = DATA.gyms.filter(g => tokens.every(t => g.text.includes(t)));
  if (matches.length) return { kind: 'results', title: titleCase(cleanQuery(q)), gyms: matches, near: true };

  // A known neighbourhood of a live city, but no partner gym there yet: show the whole city.
  const place = city ?? LIVE_CITIES.find(c => lower([...c.localities]).some(l => f.includes(l) || l.includes(f)));
  if (place) {
    const area = titleCase(cleanQuery(q));
    return { kind: 'results', title: place.label, gyms: gymsOf(place), note: F.results.areaNote(area, place.label), suggestArea: area };
  }
  return { kind: 'soon', city: titleCase(cleanQuery(q)) };
}

// ------------------------------------------------------------ switching between screens (animated)
async function show(node: HTMLElement): Promise<void> {
  const old = root.firstElementChild;
  if (old && !reducedMotion()) { old.classList.add('is-out'); await wait(200); }
  clear(root).append(node);
}

// ------------------------------------------------------------ results
function gymCard(g: ViewGym, i: number): HTMLElement {
  const li = fromTemplate('tpl-gym');
  li.style.setProperty('--i', String(Math.min(i, 12))); // stagger
  const img = must<HTMLImageElement>('img', li);
  // The first two cards are usually visible straight away → load them eagerly for a fast first paint.
  if (i < 2) { img.setAttribute('loading', 'eager'); img.setAttribute('fetchpriority', i === 0 ? 'high' : 'auto'); }
  setGymImage(img, g);
  img.addEventListener('load', () => img.classList.add('is-loaded'), { once: true });
  if (img.complete) img.classList.add('is-loaded');

  must('[data-name]', li).textContent = g.name;
  must('[data-address]', li).textContent = g.address;
  const hoursEl = must('[data-hours]', li);
  if (!g.hours.length) hoursEl.append(h('li', { text: F.results.noHours }));
  for (const row of g.hours) {
    hoursEl.append(h('li', {}, [row.d ? h('b', { text: row.d }) : null, h('span', { text: row.t, class: row.t === 'Closed' ? 'closed' : '' })]));
  }
  const a = must('[data-link]', li);
  a.setAttribute('href', g.link);
  a.setAttribute('aria-label', F.results.mapsLabel(g.name));
  li.style.cursor = 'pointer';
  li.addEventListener('click', (e) => {
    if ((e.target as HTMLElement | null)?.closest('a, button')) return;
    window.location.href = `/plans?gym=${encodeURIComponent(g.id)}`;
  });
  return li;
}

function renderList(listEl: HTMLElement, gyms: ViewGym[]): void {
  clear(listEl);
  const test = FILTERS.find(f => f.id === current.filter)?.test ?? (() => true);
  const filtered = gyms.filter(test);
  filtered.forEach((g, i) => listEl.append(gymCard(g, i)));
  if (!filtered.length) listEl.append(h('li', { class: 'results-note', text: F.results.noMatch }));
}

function renderResults(res: Extract<Resolved, { kind: 'results' }>): HTMLElement {
  const node = fromTemplate('tpl-results');
  const title = must('[data-title]', node);
  title.append(
    h('span', { class: 'count', text: res.gyms.length }),
    text(` ${res.gyms.length === 1 ? F.results.gym : F.results.gyms} ${res.near ? F.results.near : F.results.in} ${res.title}`),
  );
  if (res.note) { const n = must('[data-note]', node); n.textContent = res.note; n.hidden = false; }

  const listEl = must('[data-list]', node);
  const filtersEl = must('[data-filters]', node);
  current.filter = 'all';
  for (const f of FILTERS) {
    const n = res.gyms.filter(f.test).length;
    if (f.id !== 'all' && n === 0) continue; // hide filters that would show nothing
    const b = h('button', { attrs: { type: 'button', 'aria-pressed': String(f.id === 'all') } }, [text(f.label + ' '), h('span', { class: 'n', text: n })]);
    b.addEventListener('click', () => {
      current.filter = f.id;
      $$('button', filtersEl).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      renderList(listEl, res.gyms);
    });
    filtersEl.append(b);
  }
  renderList(listEl, res.gyms);
  must('[data-open-suggest]', node).addEventListener('click', () => { void renderSoon({ city: res.suggestArea ?? MAIN_CITY.label, mode: 'help' }); });
  return node;
}

// ------------------------------------------------------------ coming soon + suggest form
/** Show the "Coming soon" / "Suggest a gym" screen. Resolves once it is on screen. */
async function renderSoon({ city, mode }: { city: string; mode: SoonMode }): Promise<void> {
  const node = fromTemplate('tpl-soon');
  const title = must('[data-title]', node);
  const eyebrow = must('[data-eyebrow]', node);
  const lead = must('[data-lead]', node);
  if (mode === 'help') {
    eyebrow.textContent = F.soon.helpEyebrow;
    title.append(text(F.soon.helpTitle), h('span', { class: 'city', text: city }), text(F.soon.helpTitleEnd));
    lead.textContent = F.soon.helpLead;
  } else if (mode === 'open') {
    eyebrow.textContent = F.soon.helpEyebrow;
    title.textContent = F.soon.openTitle;
    lead.textContent = F.soon.openLead;
  } else {
    title.append(text(F.soon.title), h('span', { class: 'city', text: city }));
    lead.textContent = F.soon.lead(MAIN_CITY.label, city);
  }
  const f = must<HTMLFormElement>('[data-suggest-form]', node);
  must<HTMLInputElement>('[name="area"]', f).value = city;
  setupForm(f);
  current.kind = 'soon';
  await show(node);
  if (!reducedMotion()) statesEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/**
 * Form rules. They mirror the server rules in src/server/suggest-core.ts (the server is the real gatekeeper;
 * these only give friendly, instant feedback). Letters in any language are allowed, but not < > " = etc.
 */
const TEXT = /^[\p{L}\p{M}\p{N} .,'&()\-/#]{2,80}$/u;
const RULES: Record<'gymName' | 'area' | 'name' | 'contact', { re: RegExp; msg: string; optional?: boolean }> = {
  gymName: { re: TEXT, msg: F.form.errors.gymName },
  area: { re: TEXT, msg: F.form.errors.area },
  name: { re: /^[\p{L}\p{M}\p{N} .,'&()\-/#]{0,60}$/u, msg: F.form.errors.name, optional: true },
  contact: { re: /^(\+?[0-9][0-9 -]{8,15}|@?[A-Za-z0-9._]{1,30})$/, msg: F.form.errors.contact, optional: true },
};
type FieldName = keyof typeof RULES;
const isField = (n: string): n is FieldName => n in RULES;

function setError(f: HTMLFormElement, name: FieldName, msg: string): void {
  const el = f.elements.namedItem(name) as HTMLInputElement;
  const err = must(`#${el.getAttribute('aria-describedby')}`, f);
  el.setAttribute('aria-invalid', msg ? 'true' : 'false');
  err.textContent = msg;
  err.hidden = !msg;
}

class SendError extends Error { constructor(readonly status: number) { super('send failed'); } }

function setupForm(f: HTMLFormElement): void {
  const shownAt = performance.now(); // how long the form was on screen (a bot-detection hint for the server)
  const errBox = must('[data-form-error]', f);
  const btn = must<HTMLButtonElement>('[data-submit]', f);
  const value = (n: string): string => String((f.elements.namedItem(n) as HTMLInputElement).value || '').normalize('NFKC').replace(/\s+/g, ' ').trim();

  f.addEventListener('input', (e) => {
    const name = (e.target as HTMLInputElement).name;
    if (isField(name)) setError(f, name, '');
  });

  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    errBox.hidden = true;
    const data = { gymName: value('gymName'), area: value('area'), name: value('name'), contact: value('contact') };

    // 1) check every field, show the messages, focus the first problem
    let firstBad: FieldName | null = null;
    for (const key of Object.keys(RULES) as FieldName[]) {
      const rule = RULES[key];
      const bad = !(rule.optional && !data[key]) && !rule.re.test(data[key]);
      setError(f, key, bad ? rule.msg : '');
      if (bad && !firstBad) firstBad = key;
    }
    const consent = f.elements.namedItem('consent') as HTMLInputElement;
    const consentErr = must('#e-consent', f);
    consent.setAttribute('aria-invalid', String(!consent.checked));
    consentErr.textContent = consent.checked ? '' : F.form.errors.consent;
    consentErr.hidden = consent.checked;
    if (firstBad) { (f.elements.namedItem(firstBad) as HTMLInputElement).focus(); return; }
    if (!consent.checked) { consent.focus(); return; }

    // 2) send it
    btn.disabled = true;
    const label = btn.textContent ?? F.form.submit;
    clear(btn).append(h('span', { class: 'spinner', attrs: { 'aria-hidden': 'true' } }), text(F.form.sending));
    try {
      if (__PREVIEW__) {
        // Single-file preview only: pretend it worked so the success animation can be shown. Nothing is sent.
        await wait(550);
      } else {
        const payload: SuggestPayload = { ...data, consent: true, website: (f.elements.namedItem('website') as HTMLInputElement).value, t: Math.round(performance.now() - shownAt) };
        const r = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), credentials: 'same-origin' });
        const out = await r.json().catch(() => ({})) as { ok?: boolean };
        if (!r.ok || out.ok !== true) throw new SendError(r.status);
      }
      void renderSuccess(data.gymName);
    } catch (err) {
      const status = err instanceof SendError ? err.status : 0;
      errBox.textContent = status === 429 ? F.form.errors.tooMany : status === 422 ? F.form.errors.invalid : F.form.errors.generic;
      errBox.hidden = false;
      btn.disabled = false; btn.textContent = label;
    }
  });
}

// ------------------------------------------------------------ success screen
/** A burst of little leaves and coins around the tick. Skipped for people who prefer reduced motion. */
function burst(el: HTMLElement): void {
  if (reducedMotion() || !el.animate) return;
  const colors = ['#b6e86a', '#3e8a2a', '#65a82e', '#1d4a17'];
  const count = 28;
  for (let i = 0; i < count; i++) {
    const isCoin = i % 3 === 0;
    const p = h('span', { class: `particle ${isCoin ? 'coin' : 'leaf'}` });
    if (!isCoin) p.style.backgroundColor = colors[i % colors.length] ?? '#3e8a2a';
    el.append(p);
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.3;
    const dist = 90 + Math.random() * 90;
    const x = Math.cos(angle) * dist; const y = Math.sin(angle) * dist;
    const rot = Math.random() * 540 - 270;
    p.animate([
      { transform: 'translate(0,0) scale(.3) rotate(0deg)', opacity: 1 },
      { transform: `translate(${x}px, ${y}px) scale(1) rotate(${rot / 2}deg)`, opacity: 1, offset: 0.6 },
      { transform: `translate(${x * 1.15}px, ${y * 1.15 + 50}px) scale(.6) rotate(${rot}deg)`, opacity: 0 },
    ], { duration: 1100 + Math.random() * 400, delay: 180, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'forwards' }).onfinish = () => p.remove();
  }
}

async function renderSuccess(gymName: string): Promise<void> {
  const node = fromTemplate('tpl-success');
  must('[data-gym]', node).textContent = gymName;
  must('[data-again]', node).addEventListener('click', () => { void renderSoon({ city: MAIN_CITY.label, mode: 'help' }); });
  const live = must<HTMLAnchorElement>('[data-see-live]', node);
  live.textContent = F.success.seeLive(MAIN_CITY.label);
  live.setAttribute('href', `/find-gym?q=${encodeURIComponent(MAIN_CITY.label)}`);
  // In the single-file preview there is no second page, so just run the search here.
  if (__PREVIEW__) live.addEventListener('click', (e) => { e.preventDefault(); run(MAIN_CITY.label, { push: false }); });
  await show(node);
  node.focus({ preventScroll: true });
  if (!reducedMotion()) statesEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
  burst(must('[data-burst]', node));
}

// ------------------------------------------------------------ search wiring
/** Search for `q` and show the result screen. `push` also writes ?q= into the address bar. */
function run(q: string, { push = true }: { push?: boolean } = {}): void {
  const query = cleanQuery(q);
  input.value = query;
  if (push) {
    try {
      const url = new URL(location.href);
      if (query) url.searchParams.set('q', query); else url.searchParams.delete('q');
      history.replaceState(null, '', url);
    } catch { /* some sandboxed previews don't allow changing the address */ }
  }
  const res = resolve(query);
  current.query = query; current.kind = res.kind;
  if (res.kind === 'soon') { void renderSoon({ city: res.city, mode: 'soon' }); return; }
  void show(renderResults(res));
}

form.addEventListener('submit', (e) => { e.preventDefault(); run(input.value); input.blur(); });
$$('[data-quick]').forEach(b => b.addEventListener('click', () => run(b.dataset.quick ?? '')));

/**
 * Landing-page links can ask this page to focus something once the page-change animation has finished:
 *   #search → the search box.   ?suggest=1 → the first field of the Suggest form (done in init()).
 */
function focusAfterTransition(el: HTMLElement | null): void {
  if (!el) return;
  const go = (): void => { try { el.focus({ preventScroll: true }); } catch { /* ignore */ } };
  const afterReveal = (e: Event): void => {
    const vt = (e as Event & { viewTransition?: { finished: Promise<unknown> } }).viewTransition;
    if (vt) void vt.finished.then(go, go); else go();
  };
  if ('onpagereveal' in window) {
    window.addEventListener('pagereveal', afterReveal, { once: true });
    setTimeout(go, reducedMotion() ? 0 : 650); // safety net if the event already fired
  } else {
    setTimeout(go, reducedMotion() ? 0 : 80);
  }
}

async function init(): Promise<void> {
  statesEl.setAttribute('aria-busy', 'true');
  try {
    // In the single-file preview the gym list is baked in; on the real site we fetch data/gyms.json.
    if (__PREVIEW__) DATA = sanitizeData(__PREVIEW_DATA__);
    else {
      let rawPayload: unknown = null;
      try {
        const liveRes = await fetch(LIVE_DATA_URL, { headers: { Accept: 'application/json' } });
        if (liveRes.ok) rawPayload = await liveRes.json();
      } catch { /* fall back to static JSON when /api/gyms is unavailable */ }
      if (!rawPayload) {
        const r = await fetch(DATA_URL, { headers: { Accept: 'application/json' } });
        if (!r.ok) throw new Error('http');
        rawPayload = await r.json();
      }
      DATA = sanitizeData(rawPayload);
    }
  } catch {
    void show(fromTemplate('tpl-error'));
    statesEl.setAttribute('aria-busy', 'false');
    return;
  }
  statesEl.setAttribute('aria-busy', 'false');

  const params = new URLSearchParams(location.search);
  const q = cleanQuery(params.get('q') ?? '');
  if (params.get('suggest') === '1') {
    // Opened from "Suggest a gym": go straight to the form.
    input.value = q;
    await renderSoon({ city: q, mode: q ? 'help' : 'open' });
    focusAfterTransition($<HTMLInputElement>('[name="gymName"]', root));
    return;
  }
  run(q || MAIN_CITY.label, { push: false });
  if (location.hash === '#search') focusAfterTransition(input);
}
void init();
