"""
e2e-security.py — browser-level security + accessibility checks with Playwright (Python).
  pip install playwright && playwright install chromium
  npm run dev            # in another terminal (http://localhost:5173)
  python3 scripts/e2e-security.py [--axe path/to/axe.min.js]

Also checks the landing "Find a partner gym" section: live count, chip links, deep links
(?suggest=1, ?q=City, #search), keyboard use and reduced motion.

Checks: XSS payloads via search box and ?q= URL never execute or create elements; suggestion form rejects
payloads client-side; malformed / hostile gyms.json is handled; no CSP violations; optional axe-core audit.
"""
import asyncio, sys, json
from playwright.async_api import async_playwright

import os
BASE = os.environ.get('BASE', 'http://localhost:5173')
AXE = sys.argv[sys.argv.index('--axe') + 1] if '--axe' in sys.argv else None
PAYLOADS = ['<img src=x onerror=alert(1)>', '"><svg/onload=alert(1)>', "javascript:alert(1)", "</script><script>alert(1)</script>",
            "{{constructor.constructor('alert(1)')()}}", "'-alert(1)-'", '=HYPERLINK("http://evil")', 'A' * 500]
results = []
def check(cond, name): results.append((bool(cond), name)); print(('  ✓ ' if cond else '  ✗ ') + name)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**({'executable_path': sys.argv[sys.argv.index('--chrome') + 1]} if '--chrome' in sys.argv else {}))
        ctx = await b.new_context(viewport={'width': 390, 'height': 844})
        dialogs, csp = [], []
        ctx.on('page', lambda pg: None)
        pg = await ctx.new_page()
        pg.on('dialog', lambda d: (dialogs.append(d.message), asyncio.ensure_future(d.dismiss())))
        await pg.add_init_script("document.addEventListener('securitypolicyviolation', e => (window.__csp = (window.__csp||[])).push(e.violatedDirective + ' ' + e.blockedURI))")
        await pg.goto(BASE + '/find-gym'); await pg.wait_for_timeout(1200)
        for pl in PAYLOADS:
            await pg.fill('#q', pl); await pg.press('#q', 'Enter'); await pg.wait_for_timeout(450)
            injected = await pg.evaluate("() => document.querySelectorAll('[data-state-root] img[src=x], [data-state-root] svg[onload], [data-state-root] script').length")
            val = await pg.input_value('#q')
            check(injected == 0 and len(val) <= 60, f'search payload {pl[:28]!r} → inert (input now {val[:30]!r})')
        for pl in PAYLOADS[:4]:
            from urllib.parse import quote
            await pg.goto(BASE + '/find-gym?q=' + quote(pl)); await pg.wait_for_timeout(700)
            injected = await pg.evaluate("() => document.querySelectorAll('img[src=x], svg[onload]').length")
            check(injected == 0, f'URL ?q={pl[:24]!r} → inert')
        # form payloads (client validation)
        await pg.goto(BASE + '/find-gym?q=Jaipur'); await pg.wait_for_timeout(900)
        await pg.fill('#s-gym', '<script>alert(1)</script>'); await pg.fill('#s-contact', '=cmd|calc'); await pg.check('input[name=consent]')
        sent = []
        pg.on('request', lambda r: sent.append(r.url) if '/api/suggest' in r.url else None)
        await pg.click('[data-submit]'); await pg.wait_for_timeout(500)
        inval = await pg.evaluate("() => [...document.querySelectorAll('[aria-invalid=true]')].map(e=>e.name)")
        check('gymName' in inval and 'contact' in inval and not sent, f'form blocks XSS/formula input client-side (invalid: {inval}, requests sent: {len(sent)})')
        # malformed JSON
        pg2 = await ctx.new_page()
        await pg2.route('**/data/gyms.json', lambda r: r.fulfill(status=200, content_type='application/json', body='{"gyms": [ broken'))
        await pg2.goto(BASE + '/find-gym'); await pg2.wait_for_timeout(900)
        check(await pg2.locator('text=Couldn\'t load gyms').count() == 1, 'malformed gyms.json → friendly error state')
        await pg2.unroute('**/data/gyms.json')
        await pg2.route('**/data/gyms.json', lambda r: r.fulfill(status=404, body='nope'))
        await pg2.goto(BASE + '/find-gym'); await pg2.wait_for_timeout(700)
        check(await pg2.locator('text=Couldn\'t load gyms').count() == 1, 'missing gyms.json (404) → friendly error state')
        await pg2.unroute('**/data/gyms.json')
        hostile = {"cities": {"udaipur": {"label": "<b>Udaipur</b>", "aliases": ["udaipur"], "localities": []}}, "gyms": [
            {"name": "<img src=x onerror=alert(1)>", "address": "Addr", "link": "javascript:alert(1)", "hours": [], "img": 1, "tags": {}},
            {"name": "Evil link gym", "address": "Addr", "link": "https://evil.tld/maps", "hours": [], "img": 1, "tags": {}},
            {"name": "<svg onload=alert(1)>Good gym", "address": "\"><img src=x onerror=alert(2)>", "link": "https://maps.google.com/?cid=123456", "hours": [{"d": "<b>", "t": "<img src=x>"}], "img": "../../evil", "tags": {}}]}
        await pg2.route('**/data/gyms.json', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps(hostile)))
        await pg2.goto(BASE + '/find-gym'); await pg2.wait_for_timeout(900)
        n = await pg2.locator('.gym').count()
        bad = await pg2.evaluate("() => document.querySelectorAll('.gym img[src=x], .gym svg[onload], a[href^=javascript], a[href*=evil]').length")
        src = await pg2.evaluate("() => document.querySelector('.gym-media img')?.getAttribute('src')")
        check(n == 1 and bad == 0 and src == '/assets/img/gyms/gym-1-800.webp', f'hostile gyms.json: unsafe links dropped ({n} card shown), HTML rendered as text, image path forced safe')
        check(not dialogs, f'no alert() ever fired ({len(dialogs)})')
        v = await pg.evaluate('() => window.__csp || []') + await pg2.evaluate('() => window.__csp || []')
        check(not v, f'no CSP violations during normal use ({v[:3]})')
        # headers
        r = await pg.request.get(BASE + '/')
        check(r.headers.get('x-frame-options') == 'DENY' and "frame-ancestors 'none'" in r.headers.get('content-security-policy', ''), 'clickjacking blocked (XFO DENY + frame-ancestors none)')
        # axe
        if AXE:
            actx = await b.new_context(bypass_csp=True, viewport={'width': 1280, 'height': 900})
            for path in ['/', '/find-gym', '/find-gym?q=Jaipur', '/find-gym?suggest=1']:
                ap = await actx.new_page(); await ap.emulate_media(reduced_motion='reduce'); await ap.goto(BASE + path); await ap.wait_for_timeout(1200)
                await ap.add_script_tag(path=AXE)
                res = await ap.evaluate("async () => { const r = await axe.run(document, { runOnly: ['wcag2a','wcag2aa','best-practice'] }); return r.violations.map(v => v.id + ' (' + v.impact + ', ' + v.nodes.length + ')'); }")
                check(not res, f'axe {path}: {res or "0 violations"}')
        # ---- landing "Find a partner gym" section + deep links ----
        lp = await ctx.new_page()
        await lp.goto(BASE + '/'); await lp.wait_for_timeout(600)
        sec = lp.locator('#find')
        live = await sec.locator('.live li').inner_text()
        chips = await sec.locator('.soon-chips a:not(.ask)').evaluate_all("els => els.map(e => e.getAttribute('href'))")
        check(live.startswith('Live in ') and ' partner gyms' in live and chips and all(h.startswith('/find-gym?q=') for h in chips), f'landing section: "{live.strip()}", {len(chips)} coming-soon chips link to /find-gym?q=City')
        check(await sec.locator('a[href="/find-gym#search"]').count() == 1 and await sec.locator('a[href="/find-gym?suggest=1"]').count() >= 2, 'landing section: search bar → #search, suggest links → ?suggest=1')
        # keyboard: tab to the search bar and press Enter
        await lp.locator('[data-find-jump]').focus(); await lp.keyboard.press('Enter'); await lp.wait_for_url('**/find-gym#search'); await lp.wait_for_timeout(900)
        check(await lp.evaluate("document.activeElement && document.activeElement.id") == 'q', 'keyboard Enter on search bar → /find-gym#search with the input focused')
        await lp.goto(BASE + '/find-gym?suggest=1'); await lp.wait_for_timeout(900)
        check(await lp.locator('#s-gym').count() == 1 and await lp.evaluate("document.activeElement && document.activeElement.id") == 's-gym', '/find-gym?suggest=1 opens straight into the suggest form (gym name focused)')
        await lp.goto(BASE + '/'); await lp.wait_for_timeout(500)
        await lp.locator('.soon-chips a', has_text='Jaipur').click(); await lp.wait_for_url('**/find-gym?q=Jaipur'); await lp.wait_for_timeout(900)
        check(await lp.locator('#s-gym').count() == 1 and 'Jaipur' in await lp.locator('[data-state-root]').inner_text(), 'tapping the Jaipur chip → coming-soon page for Jaipur + suggest form')
        rp = await b.new_context(viewport={'width': 390, 'height': 844}, reduced_motion='reduce')
        rpg = await rp.new_page(); await rpg.goto(BASE + '/'); await rpg.wait_for_timeout(500)
        op = await rpg.evaluate("[...document.querySelectorAll('#find [data-reveal], #find [data-reveal-child]')].every(e => getComputedStyle(e).opacity === '1')")
        check(op, 'reduced motion: the whole find section is visible immediately (no reveal animation)')
        ow = await rpg.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
        check(ow, 'no horizontal scroll at 390px')
        await b.close()
    failed = [n for ok, n in results if not ok]
    print(f'\n{len(results) - len(failed)} passed, {len(failed)} failed'); sys.exit(1 if failed else 0)

asyncio.run(main())
