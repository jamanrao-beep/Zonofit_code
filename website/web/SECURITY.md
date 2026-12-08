# Security notes: ZonoFit website

Last full run: 7 Dec 2026.

| Test | Result |
|---|---|
| `npm run typecheck` (TypeScript strict, client + node) | **0 errors** |
| `npm run test:security` (static, header parity, landing section, API, HTTP, function bundles) | **90 / 90 passed** |
| `scripts/e2e-security.py` (real Chrome: XSS, hostile data, CSP, clickjacking, axe, deep links, keyboard, reduced motion) | **30 / 30 passed** |
| `npm audit` | **0 vulnerabilities** (dev-only dependencies: typescript, esbuild, tsx, @types/node; nothing but plain files ships to the browser) |
| axe-core 4.10 (WCAG 2 A/AA + best practice), `/`, `/find-gym`, `/find-gym?q=Jaipur`, `/find-gym?suggest=1` | **0 violations**, after fixes below |
| Lighthouse 12, mobile, local server | Landing: Perf 94 · A11y 100 · Best practices 100 · SEO 100. Find: 99 · 100 · 100 · 100 |

## How the site is defended

### Frontend
- **No innerHTML, document.write or eval anywhere.**
  - All gym data and user text are inserted with `textContent` through a small `h()` element builder (`src/client/lib/dom.ts`).
  - Templates are cloned from `<template>`. Search terms are shown as text only.
- **Strict CSP:** `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; upgrade-insecure-requests`.
  - No `unsafe-inline` and no inline scripts, styles or handlers.
  - Dynamic values such as stagger delays are set with `style.setProperty`, which CSP permits.
- **Headers on every response:**
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy` (camera, mic, geolocation, payment and usb off)
  - `X-Frame-Options: DENY` + `frame-ancestors 'none'`
  - `Strict-Transport-Security: max-age=63072000; includeSubDomains`
  - `COOP` and `CORP: same-origin`

  `src/config/headers.ts` is the single source. `npm run sync-hosting` writes `vercel.json` and `netlify.toml` from it, and the tests check that `vercel.json`, `netlify.toml` and `site/_headers` match it.
- **No third parties:** fonts are self-hosted, there are no analytics and no CDN scripts. External links use `rel="noopener noreferrer"`.
- **Data hygiene:**
  - `data/gyms.json` is built from a column **allow-list**. Phone, owner, prices, GSTIN, bank, UPI, passwords and passkeys never leave the sheet.
  - The browser re-validates every record: string lengths, an `https://` Google Maps link pattern only, and an image index from 1 to 6 only.
  - The raw Sheet URL/ID is not in any shipped file (tested).
- Search input is capped at 60 characters and stripped of `<>"=:{}` before it is used. `?q=` is read with `URLSearchParams` and handled the same way.

### `/api/suggest` endpoint (`src/server/suggest-core.ts`)

| Protection | Behaviour |
|---|---|
| Method | POST only (OPTIONS preflight for the site origin). Others get 405. |
| CORS / CSRF | `Origin` must exactly match `ALLOWED_ORIGINS`. Missing, foreign or look-alike origin gets 403. Content type must be `application/json`, otherwise 415 (blocks "simple" cross-site form posts). |
| Payload size | 4 KB cap, enforced while streaming. Larger gets 413. The body is drained, not reset. |
| Parsing | Malformed JSON gets 400. `null`, strings, arrays, unknown keys and `__proto__` are rejected. |
| Validation | Allow-listed fields. Letters/numbers/basic punctuation only (Unicode aware). Gym and area 2–80 characters, name ≤ 60, contact = phone or Instagram handle ≤ 40, `consent === true`. Fails with 422. |
| Bots | Hidden honeypot field `website` and a time-to-submit check (< 2.5 s or > 2 h). Bots get a fake 200 and nothing is saved. |
| Rate limit | 5 requests / 10 min per IP gets 429 + `Retry-After`. Apps Script also enforces a global 300/day cap. |
| Formula injection | Values starting with `= + - @ TAB CR \|` are prefixed with `'`. Phone is stored as "Phone 98…", Instagram as "Instagram handle" (no leading `+`/`@`). This is repeated in Apps Script (`safe_()`). |
| Privacy | The response is always `{ok:true}` or a generic message. Submitted data and stack traces are never echoed. |
| Secrets | `APPS_SCRIPT_URL` and `APPS_SCRIPT_SECRET` live only in host env vars. The browser never sees the Apps Script URL. Apps Script rejects calls without the shared secret. |
| Backend failure | Generic 502. No env var names are leaked. 8 s timeout. |

### Hosting
- The local dev server only serves an allow-list of public paths from the built `site/` folder. Path traversal (`/%2e%2e/...`), `/scripts/*`, `/src/*`, `_headers`, `.env.example` and `package.json` return 404 (tested).
- Netlify returns 404 for developer files via `netlify.toml`. Vercel excludes them with `.vercelignore`.

## "Try to hack it": what was attempted

### Search box and URL (`?q=`), in real Chrome
- Payloads tried:
  - `<img src=x onerror=alert(1)>`
  - `"><svg/onload=alert(1)>`
  - `javascript:alert(1)`
  - `</script><script>…`
  - `{{constructor.constructor('alert(1)')()}}`
  - `'-alert(1)-'`
  - `=HYPERLINK(...)`
  - a 500-character string
- Result: **no dialog fired, no element was injected, no CSP violation**, and input was truncated to 60 characters.

### Suggestion form
- In the browser, XSS and formula strings are blocked by client validation and **no request is sent**.
- Sent straight to the API, bypassing the browser:
  - Payloads: `<script>`, `img onerror`, quote breakouts, `javascript:`, `=HYPERLINK`, `+cmd`, `@SUM`, `${}`, SQL-ish strings, null bytes.
  - All got **422**, and nothing containing `<` ever reached storage.
- A leading `-` is accepted (e.g. a name like "-Fit-") but stored neutralised as `'-Fit-`.

### Oversized and malformed payloads
- Bodies over 4 KB (including 20 KB over HTTP) got 413. Malformed JSON got 400. `null` and plain strings were handled without a crash.
- Wrong types (array/object), non-boolean consent, unknown fields and prototype-pollution keys got 422.

### Rapid submits
- 12 rapid HTTP submits: **5 saved, 7 got 429**.
- Honeypot filled, 0.3 s submit, or a missing timer: fake success, not saved.

### Cross-site requests
- Foreign origin, a look-alike origin (`https://zonofit.com.evil.tld`) and no origin: all got 403.
- `text/plain` and form-encoded bodies got 415.
- `GET` and `PUT` got 405.

### Hostile or broken `gyms.json` (intercepted in the browser)
- Malformed JSON and a 404 both show a friendly "Couldn't load gyms" state.
- A record with a `javascript:` link and one with a non-Google link were **dropped**.
- HTML in name, address or hours rendered as plain text.
- `img: "../../evil"` was forced to a safe image.

### Clickjacking
- `X-Frame-Options: DENY` + `frame-ancestors 'none'` were verified on every route.

## Issues found during testing and fixed
1. **Oversized bodies killed the connection.** The dev server and Vercel adapter destroyed the socket, so clients saw a network error instead of 413. Both now stop buffering at 4 KB, drain the rest and reply 413.
2. **Instagram handles stored as `'@handle`.** The formula guard is correct but looked ugly. Contact is now stored labelled ("Instagram riya.fit", "Phone 98…"), so it never starts with `@` or `+`.
3. **Colour contrast (axe, 38 nodes).**
   - Green eyebrow labels, the calendar day numbers, the seg-toggle captions, the red "wasted" label and "Closed" hours were 3.3–4.4:1.
   - All were darkened to ≥ 4.5:1 without changing the brand palette.
4. **Lighthouse accessibility and performance.**
   - Play Store and Maps buttons had an aria-label that didn't start with their visible text. Fixed.
   - The first gym card image was lazy-loaded although it is the LCP. It now loads eagerly with `fetchpriority=high`.
   - Credit tile images were distorted. Fixed with `object-fit: contain`.
5. **The sticky WhatsApp bar covered the suggestion form on mobile.** It now hides while the form is on screen.

## Known limitations and recommendations
- **The per-IP rate limit is in-memory**, so it applies per serverless instance (best effort). The Apps Script daily cap is the global backstop. For a hard global limit, use Upstash Redis or Vercel KV. It is about 10 lines in `rateLimited()`.
- **Time-to-submit is client-reported.** It stops naive bots, not a determined attacker. Add Cloudflare Turnstile if spam appears: allow its domain in the CSP `script-src`, `frame-src` and `connect-src`.
- **HSTS is sent without `preload`.** Add it only once every sub-domain serves HTTPS (see README §7).
- The Apps Script web app URL is public by design (Anyone access), but it **rejects requests without the shared secret**. Rotate the secret if it is ever exposed: change both the script property and the env var.
- Lighthouse "text compression" and "cache TTL" notes apply only to the local dev server. Vercel and Netlify compress automatically, and `/assets/*` is cached for 1 year (immutable).
- Lighthouse and axe were run locally. Re-run Lighthouse on the production URL after DNS goes live.

## What the automated tests cover (`npm run test:security`, 90 checks)
1. **Static code checks (15):** no innerHTML / document.write / eval (source *and* built JS), no inline handlers, inline styles or inline scripts, every `target=_blank` has `rel="noopener noreferrer"`, no third-party scripts or fonts, raw Sheet link absent, preview switches compiled out of the real site, `gyms.json` allow-listed fields only and no private data, Maps-only links, no gym prices on the find page, no CSV or `.env` in the project.
2. **Header config (10):** each of the 8 security headers identical in `vercel.json`, `netlify.toml` and `site/_headers`; CSP has `frame-ancestors 'none'` and no `unsafe-*`; both hosts run `npm run build` and publish `site/`.
3. **Landing "Find a partner gym" section (6):** live count equals the real gym count, search bar → `/find-gym#search`, "Suggest" → `/find-gym?suggest=1`, every coming-soon chip → `/find-gym?q=City`, old mini-search gone, credits-for-other-cities still explained.
4. **`/api/suggest` unit tests (44):** XSS, formula injection, SQL-ish, null bytes, wrong types, unknown and prototype-pollution keys, malformed JSON, oversize, honeypot, too-fast submit, foreign / missing / look-alike origin, bad method and content type, CORS preflight, rate limit with `Retry-After`, generic errors, nothing with `<` stored, missing backend config.
5. **HTTP tests on the dev server (13):** security headers on every response, `/scripts/*`, `/src/*`, `_headers`, `.env.example`, `package.json` and path traversal return 404, 20 KB body gets 413, cross-origin POST gets 403, rapid-fire submits are rate limited.
6. **Function bundles (2):** `api/suggest.ts` and `netlify/functions/suggest.ts` still bundle with esbuild.

The browser tests (`scripts/e2e-security.py`, 30 checks) add: search-box and `?q=` payloads inert, client-side form blocking, broken and hostile `gyms.json`, no CSP violations, clickjacking, axe on 4 pages, and for the landing section the live line, chip links, keyboard Enter on the search bar, `?suggest=1`, chip → coming-soon page, reduced motion and no horizontal scroll at 390 px.

## Re-running
```bash
npm run typecheck && npm run test:security
npm run dev & python3 scripts/e2e-security.py --axe axe.min.js   # needs Playwright + axe.min.js (see README §8)
npm i --package-lock-only && npm audit
```
