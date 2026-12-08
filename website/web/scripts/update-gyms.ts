/**
 * scripts/update-gyms.ts — rebuilds data/gyms.json from a CSV export of the gym master sheet.
 *
 * HOW TO USE
 *   1. In Google Sheets open the "Gym Master Draft" tab → File → Download → Comma-separated values (.csv)
 *   2. npm run update-gyms -- path/to/export.csv
 *   3. Read the "Data warnings" it prints, then run `npm run build` (or deploy). Delete the CSV afterwards.
 *
 * PRIVACY: the sheet also holds private columns (phone, owner, prices, bank, passwords...).
 * This script only reads the columns listed in COL below. Nothing else is ever copied to the website.
 * Never commit the raw CSV (*.csv is git-ignored).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIVE_CITIES } from '../src/config/site';
import type { Gym, GymHours, GymsFile } from '../src/types';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'data/gyms.json');
const IMAGE_COUNT = 6; // src/assets/img/gyms/gym-1..6-*.webp
/** Gyms from this sheet belong to this city key (see LIVE_CITIES in src/config/site.ts). */
const CITY_KEY = LIVE_CITIES[0]?.key ?? 'udaipur';

/** The ONLY sheet columns the website may use (left = our name, right = the column title in the sheet). */
const COL = {
  id: 'Gym ID',
  name: 'Gym Name',
  area: 'Branch / Area',
  address: 'Full Address',
  weekday: 'Weekday Hours',
  weekend: 'Weekend Hours',
  profile: 'Google Profile Link',
  maps: 'Google Maps Link',
} as const;
type ColKey = keyof typeof COL;

// ---------------------------------------------------------------- CSV reader
/** Minimal CSV parser that understands quotes, commas and line breaks inside quotes. */
function parseCSV(textIn: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = []; let cell = ''; let quoted = false;
  for (let i = 0; i < textIn.length; i++) {
    const c = textIn[i];
    if (quoted) {
      if (c === '"' && textIn[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && textIn[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(v => v.trim()));
}

// ---------------------------------------------------------------- cleaners
const clean = (s: unknown): string => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
/** Remove sheet notes such as "(user-provided)". */
const stripNotes = (s: unknown): string => clean(s).replace(/\((?:user-provided|single listing|locality to confirm)[^)]*\)/gi, '').trim();

function cleanArea(rawArea: string): string {
  return stripNotes(rawArea)
    .replace(/^Branch\s*\d+\s*(\([^)]*\))?\s*[–-]\s*/i, '')
    .replace(/\s+branch$/i, '')
    .trim();
}

/** "06:00" → "6 AM", "16:30" → "4:30 PM" */
function to12h(hm: string): string {
  const [h = 0, m = 0] = hm.split(':').map(Number);
  if (h === 0 && m === 0) return '12 AM';
  const ap = h >= 12 && h < 24 ? 'PM' : 'AM';
  const hh = h % 12 === 0 ? 12 : h % 12;
  return m ? `${hh}:${String(m).padStart(2, '0')} ${ap}` : `${hh} ${ap}`;
}
const prettyTimes = (s: string): string =>
  s.replace(/(\d{1,2}:\d{2})\s*[–-]\s*(\d{1,2}:\d{2})/g, (_m, a: string, b: string) => `${to12h(a)} – ${to12h(b)}`).replace(/,\s*/g, ', ');

const DAY = '(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)';
const DAY_LABEL = new RegExp(`^(${DAY}(?:\\s*[–-]\\s*${DAY})?(?:\\s*&\\s*${DAY})?)\\s+(.+)$`, 'i');

/** Turn the two hours columns into [{d:'Mon–Fri', t:'6 AM – 11 AM, 4 PM – 10 PM'}, ...] */
function parseHours(weekday: string, weekend: string, warn: (m: string) => void): GymHours[] {
  const out: GymHours[] = [];
  const segs = [...stripNotes(weekday).split(';'), ...stripNotes(weekend).split(';')].map(clean).filter(Boolean);
  for (const seg of segs) {
    const m = seg.match(DAY_LABEL);
    let d = m ? (m[1] ?? '').replace(/\s*-\s*/g, '–') : '';
    let t = m ? (m[2] ?? '') : seg;
    if (/not listed/i.test(t)) { warn(`hours "${seg}" not listed — hidden`); continue; }
    t = /open 24 hours/i.test(t) ? 'Open 24 hours' : /closed/i.test(t) ? 'Closed' : prettyTimes(t);
    t = t.charAt(0).toUpperCase() + t.slice(1);
    if (!d && /^open 24 hours$/i.test(t)) d = 'Every day';
    // skip a weekend line that repeats a day already covered (e.g. "Mon–Sat" then "Sat ...")
    if (d && out.some(o => o.d === d && o.t === t)) continue;
    if (d === 'Sat' && out.some(o => /–Sat$/.test(o.d) && o.t === t)) continue;
    out.push({ d, t });
  }
  const [a, b] = out;
  // "Mon–Fri X" + "Sat X" → "Mon–Sat X"
  if (a && b && out.length >= 2 && a.d === 'Mon–Fri' && b.d === 'Sat' && a.t === b.t) out.splice(0, 2, { d: 'Mon–Sat', t: a.t });
  // "Mon–Fri X" + "Sat–Sun X" → "Every day X"
  if (a && b && out.length === 2 && a.t === b.t && a.d === 'Mon–Fri' && b.d === 'Sat–Sun') return [{ d: 'Every day', t: a.t }];
  return out;
}

/** Only Google Maps style links are accepted. */
const SAFE_MAPS = /^https:\/\/(maps\.google\.com\/\?cid=\d{5,25}|www\.google\.com\/maps\/[\w\-./?=&%+,:@]*|maps\.app\.goo\.gl\/[\w-]+|goo\.gl\/maps\/[\w-]+)$/;
const safeLink = (u: unknown): string => (SAFE_MAPS.test(clean(u)) ? clean(u) : '');

// ---------------------------------------------------------------- main
const file = process.argv[2];
if (!file) { console.error('Usage: npm run update-gyms -- <export.csv>'); process.exit(1); }
const rows = parseCSV(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const header = (rows.shift() ?? []).map(clean);
const idx = Object.fromEntries((Object.keys(COL) as ColKey[]).map(k => [k, header.indexOf(COL[k])])) as Record<ColKey, number>;
for (const k of Object.keys(idx) as ColKey[]) {
  if (idx[k] < 0 && k !== 'maps') { console.error(`Missing column "${COL[k]}"`); process.exit(1); }
}

const warnings: string[] = [];
const gyms: Array<Gym & { displayName: string }> = [];
for (const r of rows) {
  const get = (k: ColKey): string => (idx[k] >= 0 ? r[idx[k]] ?? '' : '');
  const id = clean(get('id')); const name = clean(get('name'));
  const warn = (msg: string): void => { warnings.push(`${id || '?'} ${name}: ${msg}`); };
  if (!name) continue;
  const address = stripNotes(get('address'));
  const link = safeLink(get('profile')) || safeLink(get('maps'));
  if (!address) { warn('no address — NOT published'); continue; }
  if (!link) { warn('no valid Google profile/maps link — NOT published'); continue; }
  if (!safeLink(get('profile'))) warn('no Google profile link — using maps search link');
  if (/to confirm|not identified/i.test(get('area'))) warn(`area flagged in sheet: "${clean(get('area'))}"`);
  const hours = parseHours(get('weekday'), get('weekend'), warn);
  if (!hours.length) warn('no timings');
  const area = cleanArea(get('area'));
  const text = `${name} ${area} ${address} ${hours.map(h => h.t).join(' ')}`.toLowerCase();
  gyms.push({
    id, name, displayName: name, area, address, hours, link,
    city: CITY_KEY,
    img: (gyms.length % IMAGE_COUNT) + 1,
    tags: {
      h24: /24 hours/i.test(text),
      sunday: hours.some(h => /sun|every day/i.test(h.d) && h.t !== 'Closed'),
      hiranMagri: /hiran magri/i.test(text),
    },
  });
}
// The same gym name twice (two branches) → add the area so people can tell them apart.
const counts = gyms.reduce((m, g) => m.set(g.name, (m.get(g.name) ?? 0) + 1), new Map<string, number>());
for (const g of gyms) g.displayName = (counts.get(g.name) ?? 0) > 1 && g.area ? `${g.name} · ${g.area}` : g.name;

const out: GymsFile = {
  _note: 'Generated by scripts/update-gyms.ts — public fields only. Do not edit by hand; re-run the script.',
  updated: new Date().toISOString().slice(0, 10),
  cities: Object.fromEntries(LIVE_CITIES.map(c => [c.key, { label: c.label, aliases: [...c.aliases], localities: [...c.localities] }])),
  gyms: gyms.map(({ id, displayName, area, address, hours, link, city, img, tags }) => ({ id, name: displayName, area, address, hours, link, city, img, tags })),
};
writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n');
console.log(`✓ wrote ${gyms.length} gyms to data/gyms.json`);
if (warnings.length) { console.log('\nData warnings:'); warnings.forEach(w => console.log('  • ' + w)); }
