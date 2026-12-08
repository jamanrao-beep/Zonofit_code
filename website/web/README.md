# ZonoFit website

The marketing site for **ZonoFit** (Udaipur) and the **Find a partner gym** page. Written in **TypeScript (strict)**.

- **How it is built:** the HTML pages are *generated at build time* from typed content and config files (`src/content`, `src/config`) by small TypeScript templates (`src/templates`). The browser scripts are TypeScript bundled by esbuild. Nothing ships to the browser except plain HTML, CSS and JS, with no framework.
- **Not hard-coded:** all visible text, links (Instagram / WhatsApp / Play Store), calculator numbers, live cities, coming-soon cities and which sections show (and in what order) live in a few config files. See the cheat sheet in section 3.
- One small serverless endpoint, `/api/suggest`, saves "Suggest a gym" entries to a Google Sheet through Google Apps Script.
- Strict security headers (CSP without `unsafe-inline`), self-hosted fonts, WebP images, `prefers-reduced-motion` respected.

| Page | Built file | URL |
|---|---|---|
| Landing | `site/index.html` | `/` |
| Find a partner gym | `site/find-gym.html` | `/find-gym` (`/find` redirects here) |
| Not found | `site/404.html` | (any missing path) |

> **Why is the output called `site/` and not `dist/` or `build/`?** Folders with those names can be wiped on some dev machines and sandboxes. `site/` is generated: never edit it, and it is git-ignored.

---

## 1. Folder structure

```
zonofit-web/
├── src/                          ← EVERYTHING you edit lives here
│   ├── config/
│   │   ├── site.ts               ← brand, links (Instagram, WhatsApp, Play Store), LIVE cities, COMING-SOON cities, section order/toggles
│   │   ├── plan.ts               ← calculator numbers (₹100/day, 10 visits months 1-4, 15 visits months 5-12) + formatINR()
│   │   └── headers.ts            ← security headers + cache rules (single source of truth)
│   ├── content/
│   │   ├── shared.ts             ← nav links, buttons, footer text, 404 text
│   │   ├── landing.ts            ← every sentence on the landing page (incl. the "Find a partner gym" section)
│   │   └── find.ts               ← every sentence on /find-gym (results, coming soon, suggest form, errors)
│   ├── templates/                ← TypeScript that turns config + content into HTML (build time)
│   │   ├── html.ts               ← tiny safe `html` tag: escapes text automatically
│   │   ├── layout.ts             ← <head>, nav, footer, icons shared by every page
│   │   ├── landing.ts            ← one function per landing section
│   │   ├── find.ts               ← the find page + its <template> blocks
│   │   └── index.ts              ← lists the pages to build
│   ├── client/                   ← browser TypeScript (bundled to site/js/*.js)
│   │   ├── main.ts               ← every page: nav, sticky WhatsApp bar, scroll reveals, page-transition fallback
│   │   ├── landing.ts            ← hero parallax, coin flow, 30-day strip, savings calculator
│   │   ├── find.ts               ← search → results / coming soon, filters, suggest form, success burst
│   │   └── lib/                  ← dom.ts (safe element builder, no innerHTML) · motion.ts (tween, count-up, reduced motion)
│   ├── server/suggest-core.ts    ← ALL validation / rate-limit / forwarding logic (shared by every host)
│   ├── styles/                   ← base.css (colours, fonts, nav, footer) · landing.css · find.css
│   ├── assets/                   ← fonts, brand, illustrations, gym images (copied to site/assets)
│   ├── static/                   ← robots.txt, sitemap.xml, site.webmanifest
│   └── types/index.ts            ← shared TypeScript types (Gym, GymsFile, SuggestPayload...)
├── data/gyms.json                ← PUBLIC gym list (name, area, address, timings, Maps link). Generated, see section 4.
├── api/suggest.ts                ← Vercel function (thin adapter around src/server/suggest-core.ts)
├── netlify/functions/suggest.ts  ← Netlify function (same core)
├── apps-script/Code.gs           ← Google Apps Script that appends suggestions to a sheet (plain .gs, see section 5)
├── scripts/
│   ├── build.ts                  ← `npm run build`: src/ → site/
│   ├── dev-server.ts             ← `npm run dev`: local server, rebuilds when you save
│   ├── sync-hosting.ts           ← regenerates vercel.json + netlify.toml from src/config/headers.ts
│   ├── update-gyms.ts            ← CSV export → data/gyms.json (privacy allow-list)
│   ├── security-test.ts          ← automated security tests (`npm run test:security`)
│   ├── e2e-security.py           ← browser XSS / hostile-data / CSP / axe / deep-link tests (Playwright)
│   └── e2e-audit.py              ← clicks EVERY link / button / FAQ / slider / form on every page at phone + desktop size (Playwright)
├── site/                         ← GENERATED output (deploy this). Not committed.
├── tsconfig.*.json · package.json · vercel.json · netlify.toml · .env.example
├── docs/screenshots/             ← screenshots + GIFs (not deployed)
└── README.md · SECURITY.md
```

## 2. Run locally

```bash
node -v              # 20 or newer
npm install          # once
npm run dev          # http://localhost:5173   (rebuilds on save: edit src/, refresh the browser)
npm run typecheck    # TypeScript, must say nothing (0 errors)
npm run build        # minified production build into site/
npm test             # typecheck + the security tests
```

Locally, suggestions are written to `.dev-suggestions.jsonl` (git-ignored) and are not sent to Google. Set `APPS_SCRIPT_URL` and `APPS_SCRIPT_SECRET` in your shell to test the real sheet.

## 3. Editing: "How do I change X?" cheat sheet

| I want to change... | Edit this file | What to change |
|---|---|---|
| Any sentence on the landing page | `src/content/landing.ts` | The text next to the key you see on the page. `\n` = line break, `*word*` = highlighted word, `**word**` = bold. |
| Any sentence on the find page | `src/content/find.ts` | Same idea. |
| Nav links, footer text, button labels | `src/content/shared.ts` | |
| Instagram / WhatsApp number / Play Store | `src/config/site.ts` → `SITE.contact` | Every button and link updates. |
| WhatsApp pre-filled messages | `src/config/site.ts` → `SITE.whatsappMessages` | |
| Where cards link on the "Find a partner gym" section | `src/config/site.ts` → `LINKS` | `findSearch`, `suggest`, `find(city)` |
| **Cities that are live** (their aliases + localities) | `src/config/site.ts` → `LIVE_CITIES` | Add an object. Then add that city's gyms to `data/gyms.json`. |
| **Coming-soon cities** (the chips) | `src/config/site.ts` → `COMING_SOON_CITIES` | Add or remove a name. Each chip links to `/find-gym?q=City`. |
| Show, hide or reorder landing sections | `src/config/site.ts` → `LANDING_SECTIONS` | `show: false` hides a section (and its nav link). Reorder the list to reorder the page. |
| Calculator numbers (₹100/day, 10/15 visits...) | `src/config/plan.ts` | Texts and the calculator pick the new numbers up automatically. |
| Add / change gyms | `data/gyms.json` via `npm run update-gyms` | See section 4. |
| Colours and fonts | `src/styles/base.css` → `:root` | `--green`, `--deep`, `--lime`, `--cream`... Check contrast after. |
| Security headers | `src/config/headers.ts` | Then `npm run sync-hosting`. |

External links need `rel="noopener noreferrer"`: the templates add it for you, and the tests check it.

### How a page is made (for a new developer)
1. `scripts/build.ts` copies assets, bundles `src/client/*.ts` and builds the HTML.
2. HTML comes from `src/templates/*.ts`. Each is a function returning text built with the safe `html` tag: ``html`<h2>${title}</h2>` ``. Values you put in `${}` are escaped automatically. Use `raw()` only for trusted markup and `rich()` for text with the `*em*` / `**bold**` / `\n` marks.
3. The words and numbers come from `src/content/*` and `src/config/*`, **never typed into templates**. If you need new copy, add it to a content file first.
4. In the browser, `src/client/*.ts` only adds behaviour (search, animation, form). Data is inserted with `textContent` only, never `innerHTML`.

### The "Find a partner gym" section on the landing page
It answers three things at a glance: **look up partner gyms**, **suggest one if yours isn't there**, **more cities are coming soon**.
- Search bar → `/find-gym#search` (opens the find page with the box focused).
- Step 3 / "Your city?" → `/find-gym?suggest=1` (opens straight into the suggest form).
- Coming-soon chips → `/find-gym?q=City` (a "Coming soon to City" screen + the suggest form).
- "Live in Udaipur · N partner gyms": N is counted from `data/gyms.json` when you build.
- It uses the same View-Transition morph as before; browsers without it get a quick fade, and `prefers-reduced-motion` turns the motion off.

### Animations
- Every animation honours `prefers-reduced-motion`: CSS has `@media (prefers-reduced-motion: reduce)` blocks, and the scripts use `reducedMotion()` from `src/client/lib/motion.ts`.
- Only `transform` and `opacity` are animated.
- To make an element reveal on scroll, add `data-reveal` to it. Add `data-reveal-child` to its children for a stagger.

## 4. Updating the gym list (from the Google Sheet)

The master sheet holds private data (phones, owners, prices, bank details, passwords). **The website never reads the sheet.** It only reads `data/gyms.json`, which is built from an explicit allow-list of columns:

`Gym ID, Gym Name, Branch / Area, Full Address, Weekday Hours, Weekend Hours, Google Profile Link (fallback: Google Maps Link)`

1. In Google Sheets, open the **Gym Master Draft** tab and choose File → Download → **Comma-separated values (.csv)**.
2. `npm run update-gyms -- ~/Downloads/your-export.csv   # then: npm run build`
3. Read the **Data warnings** it prints. Rows with no address or link are skipped. Hours marked "not listed" are hidden.
4. **Delete the CSV** (`*.csv` is git-ignored anyway). Then commit and deploy `data/gyms.json` (the build copies it into `site/`).

The script also:
- converts 24-hour times to "6 AM – 10 PM";
- merges identical days ("Mon–Sat");
- adds the area to duplicate names ("The Gym Zone · University Road");
- accepts only `https://` Google Maps links.

The page validates the JSON again in the browser.

**The "Live in Udaipur · N partner gyms" line** on the landing page counts the gyms in `data/gyms.json` **at build time**, so run `npm run build` (or just deploy: the host builds) after updating the list.

**Card images** are 6 consistent *illustrations* (`src/assets/img/gyms/gym-1..6`), assigned round-robin. They are not photos of the actual gyms. To use real photos, add `src/assets/img/gyms/gym-7-800.webp` (and a `-480` copy), raise `IMAGE_COUNT` in `scripts/update-gyms.ts`, or set `img` per gym.

## 5. "Suggest a gym" backend (make it live)

```
Browser ──POST /api/suggest──▶ Serverless function (validation, rate limit, CORS) ──POST + secret──▶ Apps Script ──▶ "Suggestions" sheet
```

1. **Create the sheet + Apps Script.** Follow the header of `apps-script/Code.gs` (it stays a plain `.gs` file: Google's editor runs it directly and it can't import our TypeScript. If you prefer TypeScript there too, use [clasp](https://github.com/google/clasp) with `@types/google-apps-script`):
   - Create a *new* Google Sheet. Do not use the gym master sheet.
   - Choose Extensions → Apps Script and paste `Code.gs`.
   - Add the script property `SHARED_SECRET`.
   - Deploy as a Web app (Execute as: *Me*, Access: *Anyone*) and copy the `/exec` URL.
2. **Set environment variables** in your host (see `.env.example`):

   | Variable | Value |
   |---|---|
   | `ALLOWED_ORIGINS` | `https://zonofit.com,https://www.zonofit.com` (add the preview URL while testing) |
   | `APPS_SCRIPT_URL` | the `/exec` URL |
   | `APPS_SCRIPT_SECRET` | the same long random string as `SHARED_SECRET` |

   Generate a secret with: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
3. Redeploy. Then send a test suggestion from `/find-gym?suggest=1`. A row should appear in the **Suggestions** tab.

If the env vars are missing in production, the endpoint returns a generic error. Nothing is lost silently: the visitor sees "Something went wrong. Please try again, or message us on WhatsApp.".

## 6. Deploying

The host **runs the build**: `npm run build` → publishes `site/`. Both configs already say so.

### Vercel (recommended)
1. Push this folder to a GitHub repo (or run `npx vercel` inside it).
2. In Vercel choose New Project → import the repo. Framework preset **Other**. Build command `npm run build`, output directory `site` (already set in `vercel.json`).
3. Add the 3 env vars (Production + Preview) and deploy.

`vercel.json` adds the headers, clean URLs and caching. `api/suggest.ts` becomes the function. `.vercelignore` keeps docs and Apps Script out of the deployment but must keep `src/`, `scripts/` and `data/`, because the build needs them.

### Netlify
1. Choose New site → import the repo. `netlify.toml` already sets the build command (`npm run build`), publish directory (`site`) and Node 22.
2. It routes `/api/suggest` to `netlify/functions/suggest.ts` (bundled with esbuild), sets the headers and returns 404 for developer files.
3. Add the env vars under Site settings → Environment variables, then redeploy.

### Plain static host (cPanel, S3, GitHub Pages...)
- Run `npm run build` and upload the contents of `site/`.
- Copy the headers from `site/_headers` into your server config.
- The suggestion form needs a serverless function. Host `api/` on Vercel or Netlify, or a Cloudflare Worker using `src/server/suggest-core.ts`, and keep it **same-origin** under `/api/suggest`. The CSP allows only `connect-src 'self'`.

If you change `src/config/headers.ts`, run `npm run sync-hosting` to refresh `vercel.json` and `netlify.toml` (the test fails if they drift apart).

## 7. Pointing zonofit.com at the new site

1. In Vercel go to Project → Settings → **Domains**. (On Netlify: Domain management.)
2. Add `zonofit.com` and `www.zonofit.com`. Choose which one redirects to the other.
3. At your domain registrar's DNS, set the records Vercel shows. Usually:
   - `A  @  76.76.21.21`
   - `CNAME  www  cname.vercel-dns.com`

   (Netlify: `A @ 75.2.60.5` and `CNAME www <site>.netlify.app`.) Remove old A/CNAME records for @ and www. **Keep MX/TXT records**, or email will break.
4. Wait for SSL to issue (minutes to a few hours). Check that `https://zonofit.com/find-gym` loads.
5. The old site's policy pages are linked from the footer as `https://zonofit.com/privacy-policy`, `/terms-and-conditions`, `/refund-policy`, `/partner-agreement` and `/support`.
   - **Before switching DNS**, bring those pages into this site, or move them to a sub-domain and update the footer links. Otherwise they will 404.
   - Keep the Play Store listing's privacy URL working.
6. After a week on HTTPS with no problems, you can add `; preload` to HSTS in `src/config/headers.ts`, then `npm run sync-hosting`, then submit the domain to hstspreload.org. This is optional and hard to undo.

## 8. Tests

```bash
npm run typecheck           # TypeScript strict, 0 errors expected
npm run test:security       # builds, then runs the static + header + content + API + HTTP + bundle tests
npm run dev                 # in another terminal, then:
pip install playwright && playwright install chromium
curl -sLo axe.min.js https://cdn.jsdelivr.net/npm/axe-core@4.10.2/axe.min.js
python3 scripts/e2e-security.py --axe axe.min.js     # browser tests: XSS, hostile data, CSP, axe, deep links, reduced motion
python3 scripts/e2e-audit.py audit.json                  # click-through audit: every link, button, FAQ, slider, form path, keyboard focus, console errors
# different port? BASE=http://localhost:5174 python3 scripts/e2e-security.py ...
```

Results and known limitations are in `SECURITY.md`.

## 8b. Single-file preview (for pasting into Claude.ai)
The preview HTML files inline the CSS, fonts, images and JS. They come from the same `src/` code compiled with three build switches (`__PREVIEW__`, `__PREVIEW_DATA__`, `__PREVIEW_IMAGES__`). These are "off" in the real site, and the code that uses them is removed from `site/js`. In the preview, they load gyms from inside the file and fake the form submit.

## 9. Credits & licences
- Fonts: Bricolage Grotesque and Plus Jakarta Sans, under the SIL Open Font License 1.1 (free for commercial use, self-hosted).
- Logo and icons: ZonoFit.
- Illustrations were generated for ZonoFit.
