/**
 * templates/find.ts — builds find-gym.html (and 404.html).
 *
 * The page has a search box, an empty container for results, and <template> blocks that
 * src/client/find.ts clones and fills with textContent (never innerHTML). Words come from content/find.ts.
 *
 * CHANGE HERE to change the structure of the cards, the suggestion form or the success screen.
 */
import { LINKS } from '../config/site';
import { FIND as F } from '../content/find';
import { SHARED } from '../content/shared';
import { html, rich, raw, type Safe } from './html';
import { ICONS, head, nav, footer } from './layout';

/** One labelled text input of the suggestion form. `id`s are used by the error messages (aria-describedby). */
const field = (o: { id: string; name: string; label: string; optional?: boolean; attrs: string; err: string }) => html`<div class="field"><label for="s-${o.id}">${o.label}${o.optional ? html` <span class="opt">${F.form.optional}</span>` : ''}</label><input id="s-${o.id}" name="${o.name}" ${raw(o.attrs)} aria-describedby="e-${o.id}"><p class="err" id="e-${o.id}" hidden></p></div>`;

function templates(): Safe {
  const fm = F.form;
  return html`
  <!-- TEMPLATES (cloned and filled by src/client/find.ts using textContent only) -->
  <template id="tpl-results">
    <div class="state">
      <div class="results-head">
        <div><h2 data-title></h2><p class="results-note" data-note hidden></p></div>
      </div>
      <div class="filters" role="group" aria-label="${F.results.filtersLabel}" data-filters></div>
      <ul class="gyms" role="list" data-list></ul>
      <div class="suggest-cta">
        <div><h3>${F.results.suggestTitle}</h3><p>${F.results.suggestText}</p></div>
        <button class="btn btn-ghost" type="button" data-open-suggest>${F.results.suggestButton}</button>
      </div>
    </div>
  </template>

  <template id="tpl-gym">
    <li class="gym">
      <div class="gym-media"><img alt="" loading="lazy" decoding="async" width="800" height="600" sizes="(min-width: 1040px) 380px, (min-width: 640px) 50vw, 100vw"><span class="gym-badge"><i aria-hidden="true"></i>${F.results.partnerBadge}</span></div>
      <div class="gym-body">
        <h3 data-name></h3>
        <p class="row"><svg aria-hidden="true"><use href="#i-pin"/></svg><span data-address></span></p>
        <div class="row"><svg aria-hidden="true"><use href="#i-clock"/></svg><ul class="hours" role="list" data-hours></ul></div>
        <a class="btn btn-sm btn-ghost maps" target="_blank" rel="noopener noreferrer" data-link>${F.results.openMaps} <svg aria-hidden="true"><use href="#i-ext"/></svg></a>
      </div>
    </li>
  </template>

  <template id="tpl-soon">
    <div class="state soon">
      <div class="soon-art"><span class="blob" aria-hidden="true"></span><img src="/assets/img/travel-380.webp" width="380" height="628" alt=""></div>
      <div>
        <p class="eyebrow" data-eyebrow>${F.soon.eyebrow}</p>
        <h2 data-title></h2>
        <p class="lead" data-lead></p>
        <form class="form" data-suggest-form novalidate>
          <h3>${F.soon.formTitle}</h3>
          ${field({ id: 'gym', name: 'gymName', label: fm.gymName, attrs: 'required minlength="2" maxlength="80" autocomplete="off"', err: '' })}
          ${field({ id: 'area', name: 'area', label: fm.area, attrs: 'required minlength="2" maxlength="80" autocomplete="address-level2"', err: '' })}
          <div class="row-2">
            ${field({ id: 'name', name: 'name', label: fm.name, optional: true, attrs: 'maxlength="60" autocomplete="name"', err: '' })}
            ${field({ id: 'contact', name: 'contact', label: fm.contact, optional: true, attrs: `maxlength="40" autocomplete="off" inputmode="text" placeholder="${fm.contactPlaceholder}"`, err: '' })}
          </div>
          <div class="hp" aria-hidden="true"><label for="s-website">${fm.honeypotLabel}</label><input id="s-website" name="website" tabindex="-1" autocomplete="off"></div>
          <label class="consent"><input type="checkbox" name="consent" required aria-describedby="e-consent"><span>${fm.consent}</span></label>
          <p class="err" id="e-consent" hidden></p>
          <p class="form-error" role="alert" data-form-error hidden></p>
          <button class="btn" type="submit" data-submit>${fm.submit}</button>
        </form>
      </div>
    </div>
  </template>

  <template id="tpl-success">
    <div class="state success" tabindex="-1">
      <div class="burst" data-burst aria-hidden="true"><span class="halo"></span><span class="ring"></span><svg viewBox="0 0 52 52"><path d="M14 27 l8 8 l16 -18"/></svg></div>
      <h2>${F.success.titleBefore}<span class="gymname" data-gym></span>${F.success.titleAfter}</h2>
      <p>${F.success.text}</p>
      <div class="actions">
        <button class="btn" type="button" data-again>${F.success.again}</button>
        <a class="btn btn-ghost" href="${LINKS.find()}" data-see-live></a>
      </div>
    </div>
  </template>

  <template id="tpl-error">
    <div class="state error-state"><h2>${F.error.title}</h2><p>${F.error.text}</p></div>
  </template>`;
}

export function renderFind(): string {
  const h = F.hero;
  return html`${head({ title: F.meta.title, description: F.meta.description, path: '/find-gym', css: 'find.css', script: 'find.js' })}
<body>
${ICONS}
${nav('find')}

<main id="main">
  <section class="find-hero" aria-labelledby="find-title">
    <div class="wrap">
      <h1 id="find-title">${rich(h.title)}</h1>
      <p class="lead">${h.lead}</p>
      <form class="search" role="search" data-search novalidate>
        <svg aria-hidden="true"><use href="#i-search"/></svg>
        <label class="sr-only" for="q">${h.searchLabel}</label>
        <input id="q" name="q" type="search" placeholder="${h.placeholder}" maxlength="60" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="search">
        <button class="btn" type="submit">${h.button}</button>
      </form>
      <div class="quick" aria-label="${h.quickLabel}">
        ${h.quick.map(q => html`<button type="button" data-quick="${q}">${q}</button>`)}
      </div>
    </div>
  </section>

  <section class="states" aria-live="polite" aria-busy="false" data-states>
    <div class="wrap" data-state-root></div>
  </section>
${templates()}
</main>

${footer()}
</body>
</html>
`.value;
}

export function renderNotFound(): string {
  const n = SHARED.notFound;
  return html`${head({ title: n.title, description: n.description, path: '/404', css: 'find.css', script: 'main.js', noindex: true })}
<body>
${ICONS}
${nav('')}
<main id="main"><section class="find-hero"><div class="wrap">
  <h1>${rich(n.heading)}</h1>
  <p class="lead">${n.lead}</p>
  <div class="quick"><a class="btn" href="/">${n.home}</a> <a class="btn btn-ghost" href="${LINKS.find()}">${n.find}</a></div>
</div></section></main>
${footer()}
</body>
</html>
`.value;
}
