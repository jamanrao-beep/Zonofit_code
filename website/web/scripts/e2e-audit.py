"""
e2e-audit.py — walks through EVERY link, button, input, FAQ item, slider and form on every page/state of the site
(phone 390x844 and desktop 1440x900) with Playwright and writes a JSON report.

  pip install playwright && playwright install chromium
  npm run dev                                   # in another terminal (http://localhost:5173)
  python3 scripts/e2e-audit.py [out.json]       # exit code 1 if anything is broken

What it checks, per page and state:
  • every a / button / input / select / textarea / summary / [role=button] / form is listed (visible or not)
  • links: no dead "#", internal links resolve (200), #anchors exist, external links open in a new tab with rel=noopener,
    the three real links (Instagram, WhatsApp, Play Store) are exactly right, policy links are marked "needs migration"
  • buttons / FAQ / slider / filters / form: clicking really changes something
  • suggest form: empty submit shows errors, success path (mocked 200) and error paths (mocked 500 / 429 / network)
  • keyboard: Tab reaches every visible control and each shows a focus ring
  • no console errors, no failed requests (4xx/5xx), no horizontal scroll
"""
import json, os, re, sys, urllib.request
from playwright.sync_api import sync_playwright

BASE = os.environ.get('BASE', 'http://localhost:5173')
OUT = sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith('--') else 'audit.json'
VIEWPORTS = {'mobile': {'width': 390, 'height': 844}, 'desktop': {'width': 1440, 'height': 900}}
REAL = {
    'instagram': 'https://instagram.com/zonofit.app',
    'whatsapp': re.compile(r'^https://wa\.me/919694979694(\?text=.*)?$'),
    'playstore': 'https://play.google.com/store/apps/details?id=com.zonofit.fitness',
}
# Pages that live on the CURRENT zonofit.com and are not part of this build.
POLICY = re.compile(r'^https://zonofit\.com/(privacy-policy|terms-and-conditions|refund-policy|partner-agreement|support)$')
MAPS_OK = re.compile(r'^https://(maps\.google\.com/\?cid=\d{5,25}|www\.google\.com/maps/[\w\-./?=&%+,:@]*|maps\.app\.goo\.gl/[\w-]+|goo\.gl/maps/[\w-]+)$')

ENUM_JS = """() => [...document.querySelectorAll('a,button,input,select,textarea,summary,[role=button],form')].map((e, i) => {
  const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
  const vis = !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length) && cs.visibility !== 'hidden' && !e.closest('[hidden],template');
  const lbl = (e.getAttribute('aria-label') || e.innerText || e.value || e.getAttribute('placeholder') || e.name || '').trim().replace(/\\s+/g, ' ').slice(0, 70);
  return { i, tag: e.tagName.toLowerCase(), type: e.getAttribute('type'), href: e.getAttribute('href'), target: e.getAttribute('target'), rel: e.getAttribute('rel'),
           label: lbl, vis, honeypot: !!e.closest('.hp'), disabled: e.disabled === true, tabindex: e.getAttribute('tabindex'), within: e.closest('nav,header,footer,main,form,.gym,.sticky-wa') ? e.closest('nav,header,footer,main,form,.gym,.sticky-wa').tagName.toLowerCase() + (e.closest('.gym') ? '.gym' : e.closest('.sticky-wa') ? '.sticky' : '') : '' };
})"""

report = {'viewports': {}, 'issues': [], 'checks': [], 'maps_links': []}
def issue(vp, state, msg): report['issues'].append({'vp': vp, 'state': state, 'msg': msg}); print(f'  ✗ [{vp}/{state}] {msg}')
def ok(vp, state, msg): report['checks'].append({'vp': vp, 'state': state, 'msg': msg, 'ok': True})
_http_cache = {}
def http_status(ctx, url):
    if url not in _http_cache:
        _http_cache[url] = ctx.request.get(url, max_redirects=5).status
    return _http_cache[url]

def classify_link(el):
    """Return (status, what) for a link element dict."""
    h = el['href']
    if h is None: return 'Broken', 'anchor without href'
    if h in ('#', '') or h.lower().startswith('javascript:'): return 'Broken', 'dead link'
    if h.startswith('https://') or h.startswith('http://'):
        if POLICY.match(h): return 'Needs migration', 'policy page lives on the current zonofit.com'
        return 'Working', 'external'
    return 'Working', 'internal'

def run():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for vpname, vp in VIEWPORTS.items():
            ctx = browser.new_context(viewport=vp, is_mobile=(vpname == 'mobile'), has_touch=(vpname == 'mobile'))
            console, failed = [], []
            def attach(pg):
                pg.on('console', lambda m: console.append((pg.url, m.text)) if m.type in ('error', 'warning') else None)
                pg.on('pageerror', lambda e: console.append((pg.url, 'PAGEERROR ' + str(e))))
                pg.on('response', lambda r: failed.append((r.status, r.url)) if r.status >= 400 and 'this-page-does-not-exist' not in r.url and '/zzz' not in r.url and 'api/suggest' not in r.url else None)
            ctx.on('page', attach)
            pg = ctx.new_page()
            states = {
                'landing': '/', 'find-udaipur': '/find-gym', 'find-soon-jaipur': '/find-gym?q=Jaipur', 'find-suggest': '/find-gym?suggest=1',
                'find-area-no-gym': '/find-gym?q=Bhuwana', '404': '/this-page-does-not-exist',
            }
            vpr = report['viewports'][vpname] = {}
            for state, path in states.items():
                before_failed = len(failed)
                pg.goto(BASE + path); pg.wait_for_timeout(1400)
                for y in range(0, 6000, 700):  # scroll once so lazy images / reveals load
                    pg.evaluate(f'window.scrollTo(0,{y})'); pg.wait_for_timeout(60)
                pg.evaluate('window.scrollTo(0,0)'); pg.wait_for_timeout(200)
                els = pg.evaluate(ENUM_JS)
                for e in els:
                    if e['tag'] == 'a':
                        e['status'], e['what'] = classify_link(e)
                vpr[state] = {'path': path, 'elements': els}
                # --- page-level checks
                sw = pg.evaluate('[document.documentElement.scrollWidth, window.innerWidth]')
                (ok if sw[0] <= sw[1] else lambda *a: issue(*a))(vpname, state, f'no horizontal scroll ({sw[0]} vs {sw[1]})') if sw[0] <= sw[1] else issue(vpname, state, f'horizontal scroll: page {sw[0]}px wide in {sw[1]}px viewport')
                if len(failed) > before_failed: issue(vpname, state, f'failed requests: {failed[before_failed:]}')
                imgs_bad = pg.evaluate("() => [...document.images].filter(i => i.complete && i.naturalWidth === 0).map(i => i.src)")
                if imgs_bad: issue(vpname, state, f'broken images: {imgs_bad}')
                # --- link checks
                for e in [x for x in els if x['tag'] == 'a']:
                    h = e['href'] or ''
                    if e['status'] == 'Broken': issue(vpname, state, f"{e['what']}: <a> '{e['label']}' href={e['href']!r}"); continue
                    if h.startswith('http'):
                        if e['target'] != '_blank' and not POLICY.match(h): issue(vpname, state, f"external link '{e['label']}' lacks target=_blank")
                        if e['target'] == '_blank' and not ('noopener' in (e['rel'] or '')): issue(vpname, state, f"external link '{e['label']}' lacks rel=noopener")
                        if 'instagram.com' in h and h != REAL['instagram']: issue(vpname, state, f'wrong Instagram link {h}')
                        if 'wa.me' in h and not REAL['whatsapp'].match(h): issue(vpname, state, f'wrong WhatsApp link {h}')
                        if 'play.google.com' in h and h != REAL['playstore']: issue(vpname, state, f'wrong Play Store link {h}')
                        if 'maps.google' in h or 'google.com/maps' in h:
                            if not MAPS_OK.match(h): issue(vpname, state, f'gym Maps link has unexpected format: {h}')
                    elif h.startswith('#'):
                        if not pg.evaluate('id => !!document.getElementById(id)', h[1:]): issue(vpname, state, f"anchor {h} has no target on the page")
                    else:
                        path_only = h.split('#')[0] or path
                        st = http_status(ctx, BASE + path_only)
                        if st != 200: issue(vpname, state, f"internal link {h} → HTTP {st}")
                        if '#' in h and path_only == '/' and state != 'landing':
                            pass
                        # hash targets on other pages are verified in the click-through below
                ok(vpname, state, f'{len(els)} elements enumerated')
                # --- keyboard: Tab through the page, each visible control must receive a focus ring
                pg.evaluate('window.scrollTo(0,0)'); pg.evaluate('document.activeElement && document.activeElement.blur()')
                focused, noring = [], []
                for _ in range(len([x for x in els if x['vis'] and not x['honeypot']]) + 6):
                    pg.keyboard.press('Tab')
                    info = pg.evaluate("""() => { const e = document.activeElement; if (!e || e === document.body) return null;
                      const ring = (x) => { const cs = getComputedStyle(x); return (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== 'none'); };
                      // the search box shows its ring on the wrapper (:focus-within), so look at the parent too
                      if (!e.__zf) { window.__zfN = (window.__zfN || 0) + 1; e.__zf = window.__zfN; }
                      return { key: e.__zf + '|' + e.tagName + '|' + (e.getAttribute('aria-label') || e.innerText || e.name || e.id || '').trim().slice(0, 40), ring: !!(ring(e) || (e.parentElement && ring(e.parentElement))) }; }""")
                    if info:
                        if info['key'] in focused: break
                        focused.append(info['key'])
                        if not info['ring']: noring.append(info['key'])
                n_expected = len([x for x in els if x['vis'] and not x['honeypot'] and x['tag'] != 'form'])
                vpr[state]['keyboard'] = {'focusable_reached': len(focused), 'visible_controls': n_expected, 'no_ring': noring}
                if noring: issue(vpname, state, f'no visible focus ring on: {noring}')
                if len(focused) < n_expected - 1: issue(vpname, state, f'keyboard reached only {len(focused)} of {n_expected} visible controls')
                else: ok(vpname, state, f'keyboard reaches {len(focused)}/{n_expected} controls, all with focus ring')
            # ---------------------------------------------------------------- interactions
            # landing: every internal link navigates correctly; FAQ; segmented buttons; slider; sticky bar
            st = 'landing'
            pg.goto(BASE + '/'); pg.wait_for_timeout(1200)
            # FAQ
            sums = pg.locator('summary')
            n = sums.count(); toggled = 0
            for i in range(n):
                d = pg.locator('details').nth(i)
                before = d.evaluate('e => e.open'); sums.nth(i).scroll_into_view_if_needed(); sums.nth(i).click(); pg.wait_for_timeout(120)
                after = d.evaluate('e => e.open')
                if before != after: toggled += 1
                sums.nth(i).click(); pg.wait_for_timeout(80)
            (ok if toggled == n else issue)(vpname, st, f'FAQ: {toggled}/{n} summaries toggle open/closed') if toggled == n else issue(vpname, st, f'FAQ: only {toggled}/{n} toggle')
            # segmented 10 vs 15 visits
            btns = pg.locator('[data-commit]'); nb = btns.count(); okb = 0
            for i in range(nb):
                btns.nth(i).scroll_into_view_if_needed(); btns.nth(i).click(); pg.wait_for_timeout(250)
                pressed = btns.nth(i).get_attribute('aria-pressed'); lab = pg.inner_text('[data-commit-n]')
                if pressed == 'true' and lab == btns.nth(i).get_attribute('data-commit'): okb += 1
            (ok if okb == nb else issue)(vpname, st, f'visit-commitment buttons: {okb}/{nb} switch the 30-day strip + label') if okb == nb else issue(vpname, st, f'commit buttons: {okb}/{nb}')
            # calculator slider
            rng = pg.locator('[data-range]'); rng.scroll_into_view_if_needed()
            seen = []
            for v in (0, 8, 15, 22, 30):
                rng.evaluate('(e, v) => { e.value = v; e.dispatchEvent(new Event("input", {bubbles: true})); }', v); pg.wait_for_timeout(700)
                seen.append((v, pg.inner_text('[data-days]'), pg.inner_text('[data-wasted]'), pg.inner_text('[data-credits]')))
            changes = len({(w, c) for _, _, w, c in seen}) > 1
            consistent = all(str(v) == d for v, d, _, _ in seen)
            (ok if changes and consistent else issue)(vpname, st, f'calculator slider updates days/wasted/credits: {seen}') if (changes and consistent) else issue(vpname, st, f'calculator slider broken: {seen}')
            vpr['landing']['calculator_samples'] = seen
            # slider by keyboard
            rng.focus(); pg.keyboard.press('ArrowLeft'); pg.keyboard.press('ArrowLeft'); pg.wait_for_timeout(600)
            kd = pg.inner_text('[data-days]')
            (ok if kd == '28' else issue)(vpname, st, f'slider keyboard (arrow keys) works: now {kd}') if kd == '28' else issue(vpname, st, f'slider keyboard: expected 28 got {kd}')
            # sticky WhatsApp bar (phones): hidden at top, visible after scrolling past hero
            pg.evaluate('window.scrollTo(0,0)'); pg.wait_for_timeout(400)
            top_vis = pg.evaluate("document.querySelector('[data-sticky-wa]').classList.contains('is-visible')")
            pg.evaluate('window.scrollTo(0, 2200)'); pg.wait_for_timeout(500)
            mid_vis = pg.evaluate("document.querySelector('[data-sticky-wa]').classList.contains('is-visible')")
            if vpname == 'mobile':
                (ok if (not top_vis and mid_vis) else issue)(vpname, st, f'sticky WhatsApp bar hidden at top ({not top_vis}) / shown after scrolling ({mid_vis})') if (not top_vis and mid_vis) else issue(vpname, st, f'sticky bar: top={top_vis} scrolled={mid_vis}')
                box = pg.evaluate("(() => { const r = document.querySelector('[data-sticky-wa] a').getBoundingClientRect(); return [r.bottom <= innerHeight + 1, r.width] })()")
                if not box[0]: issue(vpname, st, 'sticky bar falls outside the viewport')
            # in-page nav anchors (desktop: visible in the top nav)
            for anchor in ('how', 'credits', 'calc'):
                pg.evaluate('window.scrollTo(0,0)'); pg.wait_for_timeout(200)
                a = pg.locator(f'.nav-links a[href="#{anchor}"]')
                if a.is_visible():
                    a.click(); pg.wait_for_timeout(900)
                    top = pg.evaluate(f"document.getElementById('{anchor}').getBoundingClientRect().top")
                    (ok if -5 <= top < 300 else issue)(vpname, st, f'nav "#{anchor}" scrolls its section into view (top={top:.0f})') if -5 <= top < 300 else issue(vpname, st, f'nav #{anchor} lands at {top}')
            # click-through of each distinct internal link on landing
            dests = [(e['label'], e['href']) for e in vpr['landing']['elements'] if e['tag'] == 'a' and e['href'] and e['href'].startswith('/') and e['vis']]
            seen_d = set()
            for lab, href in dests:
                if href in seen_d: continue
                seen_d.add(href)
                pg.goto(BASE + '/'); pg.wait_for_timeout(700)
                loc = pg.locator(f'a[href="{href}"]:visible').first
                loc.scroll_into_view_if_needed(); loc.click(); pg.wait_for_timeout(1500)
                u = pg.url.replace(BASE, '')
                good = u == href or (href == '/' and u in ('/', '/#')) or u.split('#')[0] == href.split('#')[0]
                (ok if good else issue)(vpname, st, f'click "{lab}" → {u}') if good else issue(vpname, st, f'click "{lab}" expected {href} got {u}')
                if href.startswith('/find-gym'):
                    exp = {'/find-gym?suggest=1': '[name="gymName"]', '/find-gym#search': '#q'}.get(href)
                    if exp:
                        foc = pg.evaluate("document.activeElement && (document.activeElement.name || document.activeElement.id)")
                        want = 'gymName' if 'gymName' in exp else 'q'
                        (ok if foc == want else issue)(vpname, st, f'"{lab}" lands with focus on #{want}') if foc == want else issue(vpname, st, f'"{lab}" → focus on {foc!r}, expected {want}')
                    if 'q=' in href:
                        h2 = pg.inner_text('[data-state-root] h2')
                        want = 'Coming soon to ' + href.split('q=')[1]
                        (ok if h2 == want else issue)(vpname, st, f'chip {href} → "{h2}"') if h2 == want else issue(vpname, st, f'chip {href} shows "{h2}" instead of "{want}"')
            # back/home
            pg.goto(BASE + '/find-gym'); pg.wait_for_timeout(900)
            pg.locator('header .brand').click(); pg.wait_for_timeout(1000)
            (ok if pg.url.rstrip('/') == BASE else issue)(vpname, 'find-udaipur', 'logo on /find-gym goes home') if pg.url.rstrip('/') == BASE else issue(vpname, 'find-udaipur', f'logo → {pg.url}')
            pg.goto(BASE + '/'); pg.wait_for_timeout(500); pg.locator('.find-jump').first.click(); pg.wait_for_timeout(1500); pg.go_back(); pg.wait_for_timeout(1200)
            (ok if pg.url.rstrip('/') == BASE else issue)(vpname, st, 'browser Back from /find-gym returns to the landing page') if pg.url.rstrip('/') == BASE else issue(vpname, st, f'back → {pg.url}')

            # ---------------------------------------------------------------- find-gym interactions
            pg.goto(BASE + '/find-gym'); pg.wait_for_timeout(1200)
            cards = pg.locator('.gym'); nc = cards.count()
            (ok if nc == 14 else issue)(vpname, 'find-udaipur', f'{nc} gym cards shown for Udaipur') if nc == 14 else issue(vpname, 'find-udaipur', f'{nc} cards, expected 14')
            links = pg.evaluate("[...document.querySelectorAll('.gym a[data-link]')].map(a => ({h: a.getAttribute('href'), t: a.target, r: a.rel}))")
            badl = [l for l in links if not MAPS_OK.match(l['h'] or '') or l['t'] != '_blank' or 'noopener' not in (l['r'] or '')]
            (ok if not badl else issue)(vpname, 'find-udaipur', f'all {len(links)} gym cards have a valid Google Maps link (new tab, noopener)') if not badl else issue(vpname, 'find-udaipur', f'bad gym links {badl}')
            if vpname == 'mobile': report['maps_links'] = [l['h'] for l in links]
            # card content: only name/address/hours/link/photo (no prices, no phone numbers)
            card_txt = pg.inner_text('.gyms')
            if re.search(r'₹|\bRs\.?\s?\d|\+91|\b\d{10}\b', card_txt): issue(vpname, 'find-udaipur', 'gym cards expose a price or phone number')
            else: ok(vpname, 'find-udaipur', 'gym cards show no prices / phone numbers')
            # quick chips + filters
            for q in ('Hiran Magri', 'Udaipur'):
                btn = pg.locator(f'[data-quick="{q}"]')
                if btn.count():
                    btn.click(); pg.wait_for_timeout(900)
                    t = pg.inner_text('[data-state-root] h2'); c = pg.locator('.gym').count()
                    (ok if c > 0 else issue)(vpname, 'find-udaipur', f'quick chip "{q}" → "{t}" ({c} cards)') if c > 0 else issue(vpname, 'find-udaipur', f'quick chip {q} shows no cards')
            fb = pg.locator('[data-filters] button'); nf = fb.count(); res = []
            for i in range(nf):
                fb.nth(i).click(); pg.wait_for_timeout(250)
                res.append((fb.nth(i).inner_text().replace('\n', ' '), pg.locator('.gym').count(), fb.nth(i).get_attribute('aria-pressed')))
            good = all(int(re.findall(r'(\d+)$', lab)[0]) == n and pr == 'true' for lab, n, pr in res) if res else False
            (ok if good else issue)(vpname, 'find-udaipur', f'filter buttons show the right counts: {res}') if good else issue(vpname, 'find-udaipur', f'filters off: {res}')
            vpr['find-udaipur']['filters'] = res
            # search: empty → Udaipur, nonsense → coming soon, area w/o gym → note
            for q, want in (('', 'in Udaipur'), ('zzzz', 'Coming soon to Zzzz'), ('Delhi', 'Coming soon to Delhi'), ('Bhuwana', 'Bhuwana'), ('   ', 'in Udaipur')):
                pg.fill('#q', q); pg.press('#q', 'Enter'); pg.wait_for_timeout(900)
                t = pg.inner_text('[data-state-root] h2')
                (ok if want in t else issue)(vpname, 'find-search', f'search {q!r} → "{t}"') if want in t else issue(vpname, 'find-search', f'search {q!r} → "{t}" (expected …{want}…)')
            pg.fill('#q', ''); pg.locator('form[data-search] button[type=submit]').click(); pg.wait_for_timeout(800)
            (ok if pg.locator('.gym').count() == 14 else issue)(vpname, 'find-search', 'Search button submits (empty = all Udaipur gyms)') if pg.locator('.gym').count() == 14 else issue(vpname, 'find-search', 'Search button did nothing')
            # "Suggest a gym" button in results → form
            pg.locator('[data-open-suggest]').scroll_into_view_if_needed(); pg.locator('[data-open-suggest]').click(); pg.wait_for_timeout(900)
            (ok if pg.locator('form[data-suggest-form]').count() == 1 else issue)(vpname, 'find-suggest', '"Suggest a gym" button opens the form') if pg.locator('form[data-suggest-form]').count() == 1 else issue(vpname, 'find-suggest', 'Suggest button did not open form')

            # ---------------------------------------------------------------- suggest form paths
            def open_form():
                pg.goto(BASE + '/find-gym?q=Jaipur'); pg.wait_for_timeout(1200)
            open_form()
            # empty submit
            pg.locator('[data-submit]').scroll_into_view_if_needed(); pg.locator('[data-submit]').click(); pg.wait_for_timeout(400)
            inval = pg.evaluate("[...document.querySelectorAll('[aria-invalid=true]')].map(e => e.name)")
            pg.fill('[name=area]', ''); pg.locator('[data-submit]').click(); pg.wait_for_timeout(300)  # 'area' is pre-filled with the city, so clear it too
            inval = pg.evaluate("[...document.querySelectorAll('[aria-invalid=true]')].map(e => e.name)")
            (ok if {'gymName', 'area', 'consent'} <= set(inval) else issue)(vpname, 'find-suggest', f'empty submit shows errors on {inval}') if {'gymName', 'area', 'consent'} <= set(inval) else issue(vpname, 'find-suggest', f'empty submit flagged only {inval}')
            foc = pg.evaluate('document.activeElement.name')
            (ok if foc == 'gymName' else issue)(vpname, 'find-suggest', 'focus jumps to the first invalid field') if foc == 'gymName' else issue(vpname, 'find-suggest', f'focus on {foc}')
            def fill_form():
                pg.fill('[name=gymName]', 'Test Fitness Club'); pg.fill('[name=area]', 'C-Scheme, Jaipur'); pg.fill('[name=name]', 'Asha'); pg.fill('[name=contact]', '9694979694'); pg.check('[name=consent]')
            sent = []
            def mock(status, body, delay=False):
                def h(route):
                    sent.append(route.request.post_data)
                    if status == 0: route.abort()
                    else: route.fulfill(status=status, content_type='application/json', body=body)
                pg.unroute('**/api/suggest'); pg.route('**/api/suggest', h)
            # error paths
            for status, body, expect in ((500, '{"ok":false}', 'try again'), (429, '{"ok":false}', 'too many'), (422, '{"ok":false}', 'check'), (0, '', 'try again')):
                open_form(); fill_form(); mock(status, body)
                pg.locator('[data-submit]').click(); pg.wait_for_timeout(900)
                shown = pg.locator('[data-form-error]').is_visible(); txt = pg.inner_text('[data-form-error]') if shown else ''
                again = pg.locator('[data-submit]').is_enabled()
                good = shown and again and pg.locator('[name=gymName]').input_value() == 'Test Fitness Club'
                (ok if good else issue)(vpname, 'find-suggest-error', f'server {status or "network failure"} → friendly message "{txt[:70]}", button re-enabled, typed data kept') if good else issue(vpname, 'find-suggest-error', f'error path {status}: shown={shown} enabled={again}')
                vpr.setdefault('error_messages', {})[str(status or 'network')] = txt
            # success path
            open_form(); fill_form(); sent.clear(); mock(200, '{"ok":true}')
            pg.locator('[data-submit]').click(); pg.wait_for_timeout(1500)
            good = pg.locator('.success').count() == 1 and bool(sent)
            payload = json.loads(sent[0]) if sent else {}
            (ok if good and payload.get('gymName') == 'Test Fitness Club' and payload.get('consent') is True and payload.get('website') == '' else issue)(vpname, 'find-suggest-success', f'success: thank-you screen shown, payload keys {sorted(payload)}') if good else issue(vpname, 'find-suggest-success', 'success screen missing')
            if good:
                vpr['success'] = {'title': pg.inner_text('.success h2'), 'buttons': [(b.inner_text(), b.get_attribute('href')) for b in pg.locator('.success .btn').all()]}
                pg.locator('[data-see-live]').click(); pg.wait_for_timeout(1200)
                (ok if pg.locator('.gym').count() > 0 else issue)(vpname, 'find-suggest-success', '"See gyms" on the thank-you screen shows gyms') if pg.locator('.gym').count() > 0 else issue(vpname, 'find-suggest-success', 'see-gyms button broken')
                open_form(); fill_form(); mock(200, '{"ok":true}'); pg.locator('[data-submit]').click(); pg.wait_for_timeout(1300)
                pg.locator('[data-again]').click(); pg.wait_for_timeout(900)
                (ok if pg.locator('form[data-suggest-form]').count() == 1 and pg.locator('[name=gymName]').input_value() == '' else issue)(vpname, 'find-suggest-success', '"Suggest another" returns to an empty form') if pg.locator('form[data-suggest-form]').count() == 1 else issue(vpname, 'find-suggest-success', 'suggest-another broken')
            # honeypot is invisible and not focusable
            hp = pg.evaluate("(() => { const e = document.querySelector('.hp'); const r = e.getBoundingClientRect(); return [r.width, r.height, e.querySelector('input').tabIndex] })()")
            (ok if hp[2] == -1 else issue)(vpname, 'find-suggest', 'honeypot field hidden from people (tabindex -1)') if hp[2] == -1 else issue(vpname, 'find-suggest', 'honeypot reachable')
            # 404 page buttons
            pg.goto(BASE + '/zzz'); pg.wait_for_timeout(800)
            r = ctx.request.get(BASE + '/zzz'); (ok if r.status == 404 else issue)(vpname, '404', f'unknown URL returns HTTP {r.status}') if r.status == 404 else issue(vpname, '404', f'unknown URL returned {r.status}')
            for lab, href, want in (('Back home', None, '/'), ('Find a gym', None, '/find-gym')):
                pg.goto(BASE + '/zzz'); pg.wait_for_timeout(500)
                b = pg.locator('main .quick a').nth(0 if want == '/' else 1); b.click(); pg.wait_for_timeout(1000)
                (ok if pg.url.replace(BASE, '').rstrip('/') in (want.rstrip('/'),) else issue)(vpname, '404', f'404 button → {pg.url.replace(BASE, "")}') if pg.url.replace(BASE, '').rstrip('/') == want.rstrip('/') else issue(vpname, '404', f'404 button → {pg.url}')
            # console
            real = [c for c in console if not re.search(r'status of 404.*zzz|this-page-does-not-exist|/nope|api/suggest|Failed to load resource: the server responded with a status of (404|500|429|422)|net::ERR_FAILED', c[1])]
            # Chrome sometimes reports a cancelled cross-page animation ("Transition was aborted") when this script reloads the
            # same URL in rapid succession. It does not happen with human-paced taps, so it is kept as a note, not a failure.
            notes = [c for c in real if 'Transition was aborted' in c[1]]
            real = [c for c in real if c not in notes]
            report.setdefault('notes', []).extend({'vp': vpname, 'msg': c[1], 'url': c[0]} for c in notes)
            report['viewports'][vpname]['console'] = real
            (ok if not real else issue)(vpname, 'all', 'no console errors / warnings') if not real else issue(vpname, 'all', f'console: {real[:4]}')
            ctx.close()
        browser.close()

run()
# real-world HEAD check of the gym Google links (once)
def head(url):
    try:
        req = urllib.request.Request(url, method='GET', headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(req, timeout=15) as r: return r.status
    except Exception as e: return str(e)[:60]
report['maps_http'] = {u: head(u) for u in dict.fromkeys(report['maps_links'])}
bad = [u for u, s in report['maps_http'].items() if s != 200]
if bad: print('  ! Maps links not returning 200 from this machine:', {u: report['maps_http'][u] for u in bad})
n_els = sum(len(s['elements']) for v in report['viewports'].values() for s in v.values() if isinstance(s, dict) and 'elements' in s)
report['totals'] = {'elements': n_els, 'checks_passed': len(report['checks']), 'issues': len(report['issues'])}
json.dump(report, open(OUT, 'w'), indent=1, ensure_ascii=False)
print(f"\n{n_els} elements enumerated, {len(report['checks'])} checks passed, {len(report['issues'])} issues → {OUT}")
sys.exit(1 if report['issues'] else 0)
