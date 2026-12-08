/**
 * scripts/dev-server.ts — your local copy of the website.    Run: npm run dev   → http://localhost:5173
 *
 * What it does
 *   • builds the site into site/ (quick, un-minified) and REBUILDS whenever you save a file in src/ or data/
 *     (refresh the browser to see the change)
 *   • serves site/ with the SAME security headers as production (minus HTTPS-only ones)
 *   • answers POST /api/suggest using the same code as the real serverless function; suggestions are
 *     written to .dev-suggestions.jsonl unless you set APPS_SCRIPT_URL + APPS_SCRIPT_SECRET
 *
 * Environment: PORT (default 5173). ZF_NO_BUILD=1 skips the build/watch and just serves what is in site/
 * (the security tests use that).
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { watch } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { SECURITY_HEADERS } from '../src/config/headers';
import { handleSuggest, LIMITS, type Env } from '../src/server/suggest-core';
import { buildSite, ROOT, OUT_DIR } from './build';

const PORT = Number(process.env.PORT || 5173);
const ORIGIN = `http://localhost:${PORT}`;
const env: Env = {
  ...process.env,
  ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS || `${ORIGIN},http://127.0.0.1:${PORT}`,
  SUGGEST_DEV_LOG: process.env.SUGGEST_DEV_LOG || join(ROOT, '.dev-suggestions.jsonl'),
};
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml',
};
/** Only these paths are served (so _headers or anything else in site/ is never exposed). */
const PUBLIC = /^\/(index\.html|find-gym\.html|404\.html|robots\.txt|sitemap\.xml|site\.webmanifest|(css|js|data|assets)\/.+)$/;
// http://localhost can't use "upgrade-insecure-requests" or HSTS.
const devHeaders: Record<string, string> = { ...SECURITY_HEADERS, 'Content-Security-Policy': (SECURITY_HEADERS['Content-Security-Policy'] ?? '').replace('; upgrade-insecure-requests', '') };
delete devHeaders['Strict-Transport-Security'];

if (!process.env.ZF_NO_BUILD) {
  await buildSite({ minify: false });
  // rebuild on save (debounced); watching a whole folder tree works on macOS, Windows and modern Linux
  let timer: NodeJS.Timeout | undefined;
  for (const dir of ['src', 'data']) {
    watch(resolve(ROOT, dir), { recursive: true }, () => {
      clearTimeout(timer);
      timer = setTimeout(() => { buildSite({ minify: false }).catch(e => console.error('✗ build failed:', e instanceof Error ? e.message : e)); }, 150);
    });
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', ORIGIN);

  // ---- the API ----
  if (url.pathname === '/api/suggest') {
    let size = 0; const chunks: Buffer[] = []; let tooLarge = false;
    for await (const c of req) { size += (c as Buffer).length; if (size > LIMITS.maxBody) tooLarge = true; else chunks.push(c as Buffer); } // drain, keep only up to the cap
    const out = await handleSuggest({ method: req.method ?? 'GET', headers: req.headers, ip: req.socket.remoteAddress ?? '', rawBody: Buffer.concat(chunks).toString('utf8'), bodyTooLarge: tooLarge }, env);
    res.writeHead(out.status, { ...devHeaders, ...out.headers });
    res.end(out.body);
    return;
  }

  // ---- static files ----
  let p = decodeURIComponent(url.pathname);
  if (p === '/') p = '/index.html';
  if (!extname(p)) p += '.html'; // clean URLs: /find-gym → /find-gym.html
  p = normalize(p).replace(/\\/g, '/');
  const send404 = async (): Promise<void> => {
    res.writeHead(404, { ...devHeaders, 'Content-Type': TYPES['.html'] as string });
    res.end(await readFile(join(OUT_DIR, '404.html')));
  };
  if (!PUBLIC.test(p) || p.includes('..')) return send404();
  try {
    const f = join(OUT_DIR, p);
    if (!(await stat(f)).isFile()) return send404();
    res.writeHead(200, { ...devHeaders, 'Content-Type': TYPES[extname(f)] ?? 'application/octet-stream' });
    res.end(await readFile(f));
  } catch { return send404(); }
}).listen(PORT, () => console.log(`ZonoFit dev server → ${ORIGIN}   (edit files in src/ and refresh)`));
