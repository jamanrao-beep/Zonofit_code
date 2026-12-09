/**
 * templates/landing.ts — builds index.html. One function per section; the order and on/off switches come
 * from LANDING_SECTIONS in config/site.ts. Words come from content/landing.ts.
 *
 * CHANGE HERE to change the STRUCTURE (HTML) of a section. To change only the words, edit content/landing.ts.
 */
import { LINKS, LANDING_SECTIONS, LIVE_CITIES, COMING_SOON_CITIES, type SectionId } from '../config/site';
import { PLAN } from '../config/plan';
import { SHARED } from '../content/shared';
import { LANDING as L } from '../content/landing';
import type { GymsFile } from '../types';
import { html, rich, raw, type Safe } from './html';
import { EXT, ICONS, head, nav, footer, playBadge, whatsappButton } from './layout';

const img = (file: string, w: number, h: number, extra = '') =>
  raw(`<img src="/assets/img/${file}.webp" width="${w}" height="${h}" alt="" ${extra}>`);

// ---------------------------------------------------------------- sections
function hero(): Safe {
  const h = L.hero;
  return html`
  <!-- HERO -->
  <section class="hero" aria-labelledby="hero-title">
    <div class="wrap">
      <p class="tag"><i aria-hidden="true"></i>${h.tag}</p>
      <h1 id="hero-title"><span class="line"><span>${h.titleLine1}</span></span><span class="line"><span><em>${h.titleLine2}</em></span></span></h1>
      <p class="sub">${rich(h.sub)}</p>
      <div class="ctas" data-hero-ctas>
        ${whatsappButton(SHARED.buttons.chatWhatsapp)}
        ${playBadge()}
      </div>
    </div>
    <div class="stage" data-parallax>
      <span class="arc arc-1" aria-hidden="true"></span><span class="arc arc-2" aria-hidden="true"></span>
      <div class="cluster"><img src="/assets/img/hero-960.webp" srcset="/assets/img/hero-560.webp 560w, /assets/img/hero-960.webp 946w" sizes="(min-width: 900px) 900px, 112vw" width="946" height="643" alt="${h.imageAlt}" fetchpriority="high"></div>
    </div>
    <div class="ground" aria-hidden="true"></div>
  </section>`;
}

function compare(): Safe {
  const c = L.compare;
  const card = (kind: 'bad' | 'good', icon: string, who: string, caption: string, target: boolean) => html`
        <article class="ccard ${kind}" data-compare="${kind}" data-reveal>
          <h3 class="who"><span aria-hidden="true">${icon}</span>${who}</h3>
          <div class="rows"><div><span>${c.rowPaid}</span><b>${c.paid}</b></div><div><span>${c.rowMissed}</span><b>${c.missed}</b></div></div>
          <div class="dots" data-dots aria-hidden="true"></div>
          <p class="big"><span class="num" data-count-to="${PLAN.missedExample * (PLAN.examplePrice / PLAN.daysInMonth)}"${target ? raw(' data-coin-target') : ''}>${c.amount}</span><small>${caption}</small></p>
        </article>`;
  return html`
  <!-- COMPARE -->
  <section class="section" aria-labelledby="compare-title">
    <div class="wrap">
      <div class="center" data-reveal>
        <p class="eyebrow">${c.eyebrow}</p>
        <h2 class="h2" id="compare-title">${rich(c.title)}</h2>
      </div>
      <div class="compare">${card('bad', '✕', c.bad.who, c.bad.caption, false)}${card('good', '✓', c.good.who, c.good.caption, true)}
      </div>
    </div>
  </section>`;
}

function forYou(): Safe {
  const f = L.forYou;
  return html`
  <!-- FOR YOU -->
  <section class="section for" aria-labelledby="for-title">
    <div class="wrap center">
      <div data-reveal><p class="eyebrow">${f.eyebrow}</p><h2 class="h2" id="for-title">${rich(f.title)}</h2></div>
      <ul class="chips" role="list" data-reveal>
        ${f.chips.map(c => html`<li class="chip" data-reveal-child>${img(c.avatar, 48, 48, 'loading="lazy"')}${c.label}</li>`)}
      </ul>
    </div>
  </section>`;
}

function how(): Safe {
  const s = L.how;
  const [a, b] = PLAN.stages;
  return html`
  <!-- HOW IT WORKS -->
  <section class="section" id="how" aria-labelledby="how-title">
    <div class="wrap">
      <div class="center" data-reveal><p class="eyebrow">${s.eyebrow}</p><h2 class="h2" id="how-title">${s.title}</h2></div>
      <ol class="steps" role="list" data-reveal>
        ${s.steps.map((st, i) => html`<li class="step" data-reveal-child><span class="n" aria-hidden="true">${i + 1}</span><h3>${st.title}</h3><p>${st.text}</p></li>`)}
      </ol>
      <div class="cal" data-reveal>
        <div class="cal-head">
          <h3 id="cal-title">${s.calendarTitle}</h3>
          <div class="seg" role="group" aria-label="${s.stageGroupLabel}" data-seg data-active="0">
            <span class="thumb" aria-hidden="true"></span>
            <button type="button" aria-pressed="true" data-commit="${a.visits}"><b>${a.label}</b><small>${a.visits} ${s.visitsUnit}</small></button>
            <button type="button" aria-pressed="false" data-commit="${b.visits}"><b>${b.label}</b><small>${b.visits} ${s.visitsUnit}</small></button>
          </div>
        </div>
        <div class="grid30" data-grid30 role="img" aria-label="${a.visits} of ${PLAN.daysInMonth} days are ${s.fixedVisits}; the other days become credits if you skip them"></div>
        <p class="legend"><span><i class="k1" aria-hidden="true"></i><b data-commit-n>${a.visits}</b>&nbsp;${s.fixedVisits}</span><span><i class="k2" aria-hidden="true"></i>${s.skipLegend}</span></p>
      </div>
    </div>
  </section>`;
}

function credits(): Safe {
  const c = L.credits;
  return html`
  <!-- CREDITS -->
  <section class="section credits" id="credits" aria-labelledby="credits-title">
    <div class="wrap">
      <div class="center" data-reveal><p class="eyebrow">${c.eyebrow}</p><h2 class="h2" id="credits-title">${rich(c.title)}</h2></div>
      <ul class="tiles" role="list" data-reveal>
        ${c.tiles.map(t => html`<li class="tile ${t.cls}" data-reveal-child><h3>${t.title}</h3><p>${t.text}</p><div class="art">${img(t.image, t.w, t.h, 'loading="lazy" decoding="async"')}</div></li>`)}
      </ul>
      <p class="note"><svg aria-hidden="true"><use href="#i-info"/></svg>${c.note}</p>
    </div>
  </section>`;
}

function calculator(): Safe {
  const c = L.calculator;
  return html`
  <!-- CALCULATOR -->
  <section class="calc-wrap" id="calc" aria-labelledby="calc-title">
    <div class="calc on-dark">
      <div class="wrap">
        <p class="eyebrow">${c.eyebrow}</p>
        <div class="calc-title"><h2 class="h2" id="calc-title">${c.title}</h2>${img('calc-380', 380, 852, 'class="calc-mini" loading="lazy"')}</div>
        <div class="calc-grid">
          <div class="calc-box">
            <label for="days">${c.question}</label>
            <p class="days" aria-hidden="true"><span data-days>${c.startDays}</span><small>${c.ofDays}</small></p>
            <input class="range" id="days" type="range" min="0" max="${PLAN.daysInMonth}" step="1" value="${c.startDays}" aria-describedby="calc-out" data-range>
            <div class="scale" aria-hidden="true"><span>0</span><span>${PLAN.daysInMonth / 2}</span><span>${PLAN.daysInMonth}</span></div>
            <div class="calc-dots" data-calc-dots aria-hidden="true"></div>
            <p class="calc-legend" aria-hidden="true"><span><i class="l1"></i>${c.legendWent}</span><span><i class="l3"></i>${c.legendFixed}</span><span><i class="l2"></i>${c.legendCredits}</span></p>
            <div class="res" id="calc-out" aria-live="polite">
              <div class="r1"><span>${c.normalGym}</span><b data-wasted>${c.startWasted}</b><em>${c.wasted}</em></div>
              <div class="r2"><span>${c.zonofit}</span><b data-credits>${c.startCredits}</b><em>${c.backAsCredits}</em></div>
            </div>
            <p class="fine">${c.fine}</p>
          </div>
          <div class="calc-art">${img('calc-380', 380, 852, 'loading="lazy"')}</div>
        </div>
      </div>
    </div>
  </section>`;
}

/**
 * "Find a ZonoFit partner gym": the doorway to /find-gym.
 * Three ways in, all real links (so they work without JavaScript):
 *   1. the big search bar            → /find-gym#search     (search box focused)
 *   2. the "Coming soon" city chips  → /find-gym?q=<City>   (coming-soon screen + suggest form)
 *   3. "Not there? Suggest it"       → /find-gym?suggest=1  (opens straight into the suggest form)
 * The "Live in … · N partner gyms" line is counted from data/gyms.json at build time.
 */
function findGym(gyms: GymsFile): Safe {
  const f = L.findGym;
  const live = LIVE_CITIES
    .map(c => ({ label: c.label, n: gyms.gyms.filter(g => g.city === c.key).length }))
    .filter(c => c.n > 0);
  const [s1, s2, s3] = f.steps;
  return html`
  <!-- FIND A PARTNER GYM (links to /find-gym; the search bar is a link, not a form) -->
  <section class="section find-cta" id="find" aria-labelledby="find-cta-title">
    <div class="wrap">
      <div class="tcard" data-reveal>
        <div class="top">
          <p class="eyebrow">${f.eyebrow}</p>
          <h2 class="h2" id="find-cta-title">${rich(f.title)}</h2>
          <p class="lead">${f.lead}</p>
          ${live.length ? html`<ul class="live" role="list" data-live-cities>${live.map(c => html`<li><i aria-hidden="true"></i>${f.liveLabel} ${c.label} · ${f.liveCount(c.n)}</li>`)}</ul>` : ''}
          <a class="find-jump" href="${LINKS.findSearch}" data-find-jump aria-label="${f.searchLabel}">
            <svg aria-hidden="true"><use href="#i-pin"/></svg>
            <span class="hint">${f.searchHint}</span>
            <span class="go" aria-hidden="true"><span class="go-label">${f.searchGo}</span><svg><use href="#i-arrow"/></svg></span>
          </a>
        </div>
        <ol class="find-steps" role="list">
          <li data-reveal-child><span class="ico" aria-hidden="true"><svg><use href="#i-search"/></svg></span><div><b>${s1.title}</b><small>${s1.text}</small></div></li>
          <li class="is-link" data-reveal-child><a href="${LINKS.find()}"><span class="ico" aria-hidden="true"><svg><use href="#i-pin"/></svg></span><div><b>${s2.title}</b><small>${s2.text}</small></div><svg class="go-arrow" aria-hidden="true"><use href="#i-arrow"/></svg></a></li>
          <li class="is-link" data-reveal-child><a href="${LINKS.suggest}" data-find-suggest><span class="ico plus" aria-hidden="true"><svg><use href="#i-plus"/></svg></span><div><b>${s3.title}</b><small>${s3.text}</small></div><svg class="go-arrow" aria-hidden="true"><use href="#i-arrow"/></svg></a></li>
        </ol>
        ${COMING_SOON_CITIES.length ? html`
        <div class="soon-row">
          <p class="soon-label" id="soon-label">${f.comingSoonLabel}</p>
          <ul class="soon-chips" role="list" aria-labelledby="soon-label">
            ${COMING_SOON_CITIES.map(city => html`<li data-reveal-child><a href="${LINKS.find(city)}" aria-label="${f.comingSoonChip(city)}">${city}</a></li>`)}
            <li data-reveal-child><a class="ask" href="${LINKS.suggest}" aria-label="${f.yourCityLabel}">${f.yourCity}</a></li>
          </ul>
        </div>` : ''}
        <div class="scene"><img src="/assets/img/travel-scene-1280.webp" srcset="/assets/img/travel-scene-640.webp 640w, /assets/img/travel-scene-1280.webp 1280w" sizes="(min-width: 1180px) 1140px, 100vw" width="1280" height="528" alt="${f.imageAlt}" loading="lazy" decoding="async"></div>
      </div>
    </div>
  </section>`;
}

function faq(): Safe {
  const f = L.faq;
  return html`
  <!-- FAQ -->
  <section class="section" id="faq" aria-labelledby="faq-title">
    <div class="wrap">
      <div class="center" data-reveal><p class="eyebrow">${f.eyebrow}</p><h2 class="h2" id="faq-title">${f.title}</h2></div>
      <div class="faq" data-reveal>
        ${f.items.map(i => html`<details ${'open' in i && i.open ? raw('open ') : ''}data-reveal-child><summary>${i.q}</summary><p>${i.a}</p></details>`)}
      </div>
    </div>
  </section>`;
}

function partner(): Safe {
  const p = L.partner;
  return html`
  <!-- PARTNER -->
  <section class="partner" aria-labelledby="partner-title">
    <div class="wrap">
      <div class="pstrip on-dark" data-reveal>
        <div><h2 id="partner-title">${p.title}</h2><p>${p.text}</p></div>
        <a class="btn btn-lime" href="${LINKS.whatsappGymOwner}" ${EXT}>${p.button}</a>
      </div>
    </div>
  </section>`;
}

// ---------------------------------------------------------------- page
export function renderLanding(gyms: GymsFile): string {
  const sections: Record<SectionId, () => Safe> = {
    hero, compare, forYou, how, credits, calculator, findGym: () => findGym(gyms), faq, partner,
  };
  const body = LANDING_SECTIONS.filter(s => s.show).map(s => sections[s.id]());
  return html`${head({ title: L.meta.title, description: L.meta.description, path: '/', css: 'landing.css', script: 'landing.js' })}
<body>
${ICONS}
${nav('home')}

<main id="main">${body}
</main>

${footer()}
</body>
</html>
`.value;
}

