/**
 * server/suggest-core.ts — the brain of POST /api/suggest ("Suggest a gym").
 *
 * It knows nothing about Vercel or Netlify: it just takes a plain request object and returns a plain response
 * object. The thin adapters call it:
 *     api/suggest.ts (Vercel) · netlify/functions/suggest.ts (Netlify) · scripts/dev-server.ts (your laptop)
 *
 * WHAT HAPPENS TO EVERY REQUEST (in order)
 *   1. Origin check  – only our own website may call this (CORS / CSRF protection)
 *   2. Method, content-type and size checks
 *   3. Rate limit    – max 5 requests per 10 minutes per visitor
 *   4. Bot traps     – hidden "website" field must be empty; the form must not be sent instantly
 *   5. Strict validation of every field (letters/numbers only, length limits, unknown fields refused)
 *   6. Spreadsheet-formula protection (values starting with = + - @ get a leading ')
 *   7. Save – forward to the Google Apps Script web app (which appends a row to a Google Sheet)
 *             or to the configured ZonoFit backend API (SUGGEST_API_URL)
 *
 * ENVIRONMENT VARIABLES (see .env.example)
 *   ALLOWED_ORIGINS     e.g. "https://zonofit.com,https://www.zonofit.com"
 *   APPS_SCRIPT_URL     the /exec URL of apps-script/Code.gs once deployed
 *   APPS_SCRIPT_SECRET  long random string, must equal SHARED_SECRET in Code.gs
 *   SUGGEST_API_URL     optional fallback API endpoint (e.g. https://api.zonofit.com/api/feedback/gym-suggestion)
 *   SUGGEST_DEV_LOG     (local only) write to this .jsonl file instead of Google
 *
 * Responses never echo what the visitor typed, and error messages are generic on purpose.
 *
 * NOTE for developers: this file must not import other project files. The hosting platforms bundle each
 * function separately, and keeping it self-contained avoids path problems.
 */
import { appendFile } from 'node:fs/promises';

/** The numbers that control abuse protection. Safe to tweak. */
export const LIMITS = {
  maxBody: 4 * 1024,          // bytes: bigger requests are refused (413)
  minFillMs: 2500,            // a human needs at least ~2.5 seconds to fill the form
  maxFillMs: 2 * 60 * 60e3,   // ...and a form open for 2 hours is stale
  ratePerWindow: 5,           // requests per visitor...
  windowMs: 10 * 60e3,        // ...per 10 minutes
} as const;

// ---------------------------------------------------------------- types
export interface SuggestRequest {
  method: string;
  headers: Record<string, string | string[] | undefined>;
  ip: string;
  rawBody: string | null;
  bodyTooLarge?: boolean;
}
export interface SuggestResponse { status: number; headers: Record<string, string>; body: string }
export type Env = Record<string, string | undefined>;
export interface CleanSuggestion { gymName: string; area: string; name: string; contact: string }

const GENERIC = 'Something went wrong. Please try again in a moment.';
const respond = (status: number, body: object, extra: Record<string, string> = {}): SuggestResponse => ({
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra },
  body: JSON.stringify(body),
});

// ---------------------------------------------------------------- rate limiting
// Kept in memory, so it is per server instance ("best effort"). The Google Apps Script adds a global daily cap.
// For a hard global limit, swap this function for Upstash Redis or Vercel KV.
const hits = new Map<string, number[]>();
/** Records a request from `ip` and tells you whether that visitor is over the limit. */
export function rateLimited(ip: string, now = Date.now()): boolean {
  const recent = (hits.get(ip) ?? []).filter(t => now - t < LIMITS.windowMs);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (now - (v[v.length - 1] ?? 0) > LIMITS.windowMs) hits.delete(k); // tidy up
  return recent.length > LIMITS.ratePerWindow;
}

// ---------------------------------------------------------------- validation
// Letters/marks in any language (Hindi too), digits, spaces and a few punctuation marks. No < > " ` { } ; = etc.
const TEXT_RE = /^[\p{L}\p{M}\p{N} .,'&()\-/#]+$/u;
const PHONE_RE = /^\+?[0-9][0-9 -]{8,15}$/;
const INSTA_RE = /^@?[A-Za-z0-9._]{1,30}$/;
const ALLOWED_KEYS = new Set(['gymName', 'area', 'name', 'contact', 'consent', 'website', 't']);

const norm = (v: unknown): string | null => (typeof v === 'string' ? v.normalize('NFKC').replace(/\s+/g, ' ').trim() : null);

/** Returns the cleaned fields, or null if anything is wrong. */
export function validate(input: unknown): CleanSuggestion | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const obj = input as Record<string, unknown>;
  for (const k of Object.keys(obj)) if (!ALLOWED_KEYS.has(k)) return null; // unknown field → refuse

  const gymName = norm(obj.gymName);
  const area = norm(obj.area);
  const name = obj.name == null || obj.name === '' ? '' : norm(obj.name);
  const contact = obj.contact == null || obj.contact === '' ? '' : norm(obj.contact);

  if (!gymName || gymName.length < 2 || gymName.length > 80 || !TEXT_RE.test(gymName)) return null;
  if (!area || area.length < 2 || area.length > 80 || !TEXT_RE.test(area)) return null;
  if (name === null || name.length > 60 || (name && !TEXT_RE.test(name))) return null;
  if (contact === null || contact.length > 40) return null;
  if (contact && !PHONE_RE.test(contact) && !INSTA_RE.test(contact)) return null;
  if (obj.consent !== true) return null;
  return { gymName, area, name, contact };
}

/** Stops "formula injection": a cell starting with = + - @ would run as a formula in Google Sheets. */
export function neutralise(v: unknown): string {
  const s = String(v ?? '');
  return /^[=+\-@\t\r|]/.test(s) ? `'${s}` : s;
}

function normalizeHeaders(rawHeaders: SuggestRequest['headers'] | undefined): Record<string, string> {
  return Object.fromEntries(
    Object.entries(rawHeaders ?? {}).map(([k, v]) => [
      k.toLowerCase(),
      Array.isArray(v) ? String(v[0] ?? '') : v == null ? '' : String(v),
    ])
  );
}

// ---------------------------------------------------------------- the handler
/** Handle one request. `env` defaults to process.env (tests pass their own). */
export async function handleSuggest(req: SuggestRequest, env: Env = process.env): Promise<SuggestResponse> {
  const headers = normalizeHeaders(req.headers);
  const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean);
  const origin = headers.origin ?? '';
  const cors: Record<string, string> = origin && allowed.includes(origin)
    ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' }
    : { Vary: 'Origin' };

  // 1. Browsers always send Origin on POST fetches. Missing or foreign origin → refuse.
  if (!origin || !allowed.includes(origin)) return respond(403, { ok: false, error: GENERIC }, cors);
  // 2. method / type / size
  if (req.method === 'OPTIONS') return { status: 204, headers: cors, body: '' };
  if (req.method !== 'POST') return respond(405, { ok: false, error: GENERIC }, { ...cors, Allow: 'POST, OPTIONS' });
  if (!(headers['content-type'] ?? '').toLowerCase().startsWith('application/json')) return respond(415, { ok: false, error: GENERIC }, cors);
  if (req.bodyTooLarge || Number(headers['content-length'] ?? 0) > LIMITS.maxBody || (req.rawBody ?? '').length > LIMITS.maxBody) {
    return respond(413, { ok: false, error: GENERIC }, cors);
  }
  // 3. rate limit
  if (rateLimited(req.ip || 'unknown')) {
    return respond(429, { ok: false, error: 'Too many tries. Please wait a few minutes.' }, { ...cors, 'Retry-After': '600' });
  }

  let data: unknown;
  try { data = JSON.parse(req.rawBody ?? ''); } catch { return respond(400, { ok: false, error: GENERIC }, cors); }

  // 4. Bot traps: hidden field filled, or sent impossibly fast / absurdly late.
  // We answer "ok" so bots learn nothing, but we do NOT save anything.
  const body = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  const t = Number(body.t);
  if (body.website || !Number.isFinite(t) || t < LIMITS.minFillMs || t > LIMITS.maxFillMs) return respond(200, { ok: true }, cors);

  // 5. validation
  const clean = validate(data);
  if (!clean) return respond(422, { ok: false, error: 'Please check the form and try again.' }, cors);

  // 6. Label the contact so it reads well in the sheet and never starts with "+" or "@".
  const contact = !clean.contact ? '' : PHONE_RE.test(clean.contact)
    ? `Phone ${clean.contact.replace(/[ -]/g, '')}` : `Instagram ${clean.contact.replace(/^@/, '')}`;
  const row = {
    gymName: neutralise(clean.gymName),
    area: neutralise(clean.area),
    name: neutralise(clean.name),
    contact: neutralise(contact),
  };

  // 7. save
  try {
    const appsScriptUrl = (env.APPS_SCRIPT_URL ?? '').trim();
    const appsScriptSecret = (env.APPS_SCRIPT_SECRET ?? '').trim();
    const suggestApiUrl = (env.SUGGEST_API_URL ?? '').trim();
    const hasAppsScript = Boolean(appsScriptUrl && appsScriptSecret && !appsScriptUrl.includes('XXXXXXXXXXXX'));

    if (env.SUGGEST_DEV_LOG && !hasAppsScript && !suggestApiUrl) {
      await appendFile(env.SUGGEST_DEV_LOG, JSON.stringify({ at: new Date().toISOString(), ...row }) + '\n');
    } else {
      let saved = false;
      if (hasAppsScript) {
        try {
          const r = await fetch(appsScriptUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ secret: appsScriptSecret, ...row }),
            redirect: 'follow',
            signal: AbortSignal.timeout(8000),
          });
          const out = await r.json().catch(() => ({})) as { ok?: boolean };
          if (r.ok && out.ok === true) saved = true;
          else console.error('[suggest] apps script rejected, status:', r.status);
        } catch (err) {
          console.error('[suggest] apps script request failed:', err instanceof Error ? err.message : 'unknown');
        }
      }

      if (!saved && suggestApiUrl) {
        const r = await fetch(suggestApiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            gymName: clean.gymName,
            area: clean.area,
            name: clean.name,
            contact: clean.contact,
            consent: true,
          }),
          signal: AbortSignal.timeout(8000),
        });
        const out = await r.json().catch(() => ({})) as { ok?: boolean };
        if (!r.ok || out.ok !== true) throw new Error(`api rejected (${r.status})`);
        saved = true;
      }

      if (!saved) {
        throw new Error(hasAppsScript ? 'apps script rejected' : 'backend not configured');
      }
    }
  } catch (e) {
    console.error('[suggest] save failed:', e instanceof Error ? e.message : 'unknown'); // never log user data
    return respond(502, { ok: false, error: GENERIC }, cors);
  }
  return respond(200, { ok: true }, cors);
}

/** Best-effort visitor IP from proxy headers (Vercel/Netlify/Cloudflare/Hostinger set these; left-most is the visitor). */
export function clientIp(headers: SuggestRequest['headers'], fallback = ''): string {
  const h = normalizeHeaders(headers);
  const candidates = [
    h['x-nf-client-connection-ip'],
    h['cf-connecting-ip'],
    h['true-client-ip'],
    h['x-real-ip'],
    h['x-client-ip'],
    (h['x-forwarded-for'] ?? '').split(',')[0],
    fallback,
  ];
  return (candidates.find((c) => typeof c === 'string' && c.trim().length > 0) ?? '').trim();
}
