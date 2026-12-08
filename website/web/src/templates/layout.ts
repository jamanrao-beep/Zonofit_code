/**
 * templates/layout.ts — the parts every page shares: <head>, icon sprite, header (nav) and footer.
 *
 * CHANGE HERE to change the page frame. Words come from content/shared.ts, links from config/site.ts.
 * If you add an icon, add a <symbol> to ICONS and use it with <svg><use href="#i-name"/></svg>.
 */
import { SITE, LINKS, sectionOn, type SectionId } from '../config/site';
import { SHARED } from '../content/shared';
import { html, raw, rich, type Safe } from './html';

/** Opens a link in a new tab safely (required by our security test). */
export const EXT = raw('target="_blank" rel="noopener noreferrer"');

/** SVG icon sprite, included once per page. */
export const ICONS = raw(`<!-- ICONS -->
<svg class="sr-only" aria-hidden="true" focusable="false" width="0" height="0">
  <symbol id="i-wa" viewBox="0 0 24 24"><path fill="currentColor" d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21c5.46 0 9.91-4.45 9.91-9.91S17.5 2 12.04 2Zm5.8 14.03c-.24.68-1.42 1.31-1.96 1.36-.5.05-1.13.07-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.17-4.94-4.36-.14-.19-1.18-1.57-1.18-3 0-1.42.75-2.12 1.01-2.41.27-.29.58-.36.78-.36h.56c.18 0 .42-.07.66.5.24.58.82 2 .89 2.15.07.14.12.31.02.5-.1.19-.14.31-.29.48-.14.17-.3.38-.43.5-.14.14-.29.3-.13.58.17.29.74 1.22 1.59 1.98 1.09.97 2.01 1.27 2.3 1.41.29.14.46.12.62-.07.17-.19.72-.84.91-1.13.19-.29.38-.24.65-.14.26.1 1.68.79 1.97.94.29.14.48.22.55.34.07.12.07.7-.17 1.38Z"/></symbol>
  <symbol id="i-gp" viewBox="0 0 24 24"><path fill="#34A853" d="M3.6 1.8 13.4 12 3.6 22.2c-.4-.2-.6-.6-.6-1.1V2.9c0-.5.2-.9.6-1.1Z"/><path fill="#FBBC04" d="m16.7 15.3-3.3-3.3 3.3-3.3 3.8 2.2c.9.5.9 1.8 0 2.3l-3.8 2.1Z"/><path fill="#EA4335" d="M16.7 15.3 13.4 12 3.6 22.2c.3.2.8.2 1.2 0l11.9-6.9Z"/><path fill="#4285F4" d="M16.7 8.7 4.8 1.8c-.4-.2-.9-.2-1.2 0L13.4 12l3.3-3.3Z"/></symbol>
  <symbol id="i-ig" viewBox="0 0 24 24"><path d="M12 7.2A4.8 4.8 0 1 0 12 16.8 4.8 4.8 0 0 0 12 7.2Zm0 7.9a3.1 3.1 0 1 1 0-6.2 3.1 3.1 0 0 1 0 6.2Zm6.1-8.1a1.1 1.1 0 1 1-2.2 0 1.1 1.1 0 0 1 2.2 0ZM21.9 8.2c-.1-1.6-.4-3-1.6-4.2S17.7 2.5 16.1 2.4c-1.6-.1-6.5-.1-8.2 0-1.6.1-3 .4-4.2 1.6S2.2 6.6 2.1 8.2c-.1 1.6-.1 6.5 0 8.2.1 1.6.4 3 1.6 4.2s2.6 1.5 4.2 1.6c1.6.1 6.5.1 8.2 0 1.6-.1 3-.4 4.2-1.6s1.5-2.6 1.6-4.2c.1-1.7.1-6.5 0-8.2Zm-2.2 10.4c-.3.9-1 1.5-1.9 1.9-1.3.5-4.4.4-5.8.4s-4.5.1-5.8-.4c-.9-.3-1.5-1-1.9-1.9-.5-1.3-.4-4.4-.4-5.8s-.1-4.5.4-5.8c.3-.9 1-1.5 1.9-1.9 1.3-.5 4.4-.4 5.8-.4s4.5-.1 5.8.4c.9.3 1.5 1 1.9 1.9.5 1.3.4 4.4.4 5.8s.1 4.5-.4 5.8Z"/></symbol>
  <symbol id="i-pin" viewBox="0 0 24 24"><path fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z"/><circle fill="none" stroke-width="2" cx="12" cy="9.5" r="2.5"/></symbol>
  <symbol id="i-clock" viewBox="0 0 24 24"><circle fill="none" stroke-width="2" cx="12" cy="12" r="9"/><path fill="none" stroke-width="2" stroke-linecap="round" d="M12 7v5l3 2"/></symbol>
  <symbol id="i-search" viewBox="0 0 24 24"><circle fill="none" stroke-width="2.2" cx="11" cy="11" r="7"/><path fill="none" stroke-width="2.2" stroke-linecap="round" d="m20 20-3.5-3.5"/></symbol>
  <symbol id="i-ext" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></symbol>
  <symbol id="i-info" viewBox="0 0 24 24"><circle fill="none" stroke="currentColor" stroke-width="2" cx="12" cy="12" r="9"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M12 8v5M12 16h.01"/></symbol>
  <symbol id="i-arrow" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M5 12h14M13 6l6 6-6 6"/></symbol>
  <symbol id="i-plus" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" d="M12 5v14M5 12h14"/></symbol>
</svg>`);

/** Small helper for the black "Get it on Google Play" badge. */
export const playBadge = (extraClass = 'play'): Safe => html`<a class="${extraClass}" href="${LINKS.playStore}" ${EXT} aria-label="${SHARED.buttons.playLabel}"><svg aria-hidden="true"><use href="#i-gp"/></svg><span><small>${SHARED.buttons.playSmall}</small><b>${SHARED.buttons.playName}</b></span></a>`;

export const whatsappButton = (label: string, href: string = LINKS.whatsapp, cls = 'btn'): Safe => html`<a class="${cls}" href="${href}" ${EXT}><svg aria-hidden="true"><use href="#i-wa"/></svg>${label}</a>`;

export interface HeadOptions {
  title: string;
  description: string;
  /** Path used for the canonical link, e.g. '/find-gym'. */
  path: string;
  /** Page stylesheet in /css (base.css is always loaded). */
  css: string;
  /** Page script in /js. */
  script: string;
  /** Ask search engines not to index this page (used for the 404 page). */
  noindex?: boolean;
}

export function head(o: HeadOptions): Safe {
  const url = SITE.url + o.path;
  return html`<!doctype html>
<html lang="${SITE.language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${o.title}</title>
<meta name="description" content="${o.description}">
<meta name="theme-color" content="${SITE.themeColor}">
${o.noindex ? raw('<meta name="robots" content="noindex">') : ''}
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:title" content="${o.title}">
<meta property="og:description" content="${o.description}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE.url}/assets/img/og.jpg">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/assets/brand/icon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="/assets/brand/icon-180.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="preload" href="/assets/fonts/bricolage-grotesque-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fonts/plus-jakarta-sans-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/css/base.css">
<link rel="stylesheet" href="/css/${o.css}">
<script type="module" src="/js/${o.script}"></script>
</head>`;
}

export type ActivePage = 'home' | 'find' | '';

export function nav(active: ActivePage): Safe {
  const home = active === 'home' ? '' : '/';
  const links = SHARED.navLinks.filter(l => sectionOn(l.section as SectionId));
  return html`<a class="skip-link" href="#main">${SHARED.skipLink}</a>
<!-- NAV -->
<header class="nav" id="top">
  <div class="wrap">
    <a class="brand" href="/" aria-label="${SITE.name} home"><img src="/assets/brand/logo-96.webp" width="34" height="34" alt="">${SITE.name}</a>
    <nav class="nav-links" aria-label="Main">
      ${links.map(l => html`<a href="${home}#${l.anchor}">${l.label}</a>`)}<a href="${LINKS.find()}"${active === 'find' ? raw(' aria-current="page"') : ''}>${SHARED.navFind}</a>
    </nav>
    <div class="nav-cta">
      ${playBadge('play play-sm')}
      ${active === 'home' ? html`<a class="btn btn-sm btn-ghost nav-find" href="${LINKS.find()}"><svg aria-hidden="true" class="i-stroke"><use href="#i-search"/></svg><span class="label-long">${SHARED.navFind}</span><span class="sr-only">${SHARED.navFind}</span></a>` : ''}
      ${whatsappButton(SHARED.buttons.whatsapp, LINKS.whatsapp, 'btn btn-sm')}
    </div>
  </div>
</header>`;
}

export function footer(): Safe {
  const f = SHARED.footer;
  return html`<!-- FOOTER -->
<footer class="footer on-dark">
  <div class="wrap">
    <div class="footer-grid">
      <div class="footer-brand">
        <a class="brand" href="/" aria-label="${SITE.name} home"><img src="/assets/brand/logo-96.webp" width="34" height="34" alt="">${SITE.name}</a>
        <p class="footer-tag">${rich(f.tagline)}</p>
        <p class="footer-desc">${f.description}</p>
        <div class="social">
          <a class="icon-btn" href="${LINKS.instagram}" ${EXT} aria-label="${f.instagramLabel} (@${SITE.contact.instagramHandle})"><svg aria-hidden="true"><use href="#i-ig"/></svg></a>
          <a class="icon-btn" href="${LINKS.whatsapp}" ${EXT} aria-label="${f.whatsappLabel}"><svg aria-hidden="true"><use href="#i-wa"/></svg></a>
          ${playBadge()}
        </div>
      </div>
      <div class="footer-cols">
        ${f.columns.map(
          col => html`<nav class="footer-col" aria-label="${col.title}">
            <p class="footer-col-title">${col.title}</p>
            <div class="footer-col-list">
              ${col.links.map(l => html`<a href="${l.href}">${l.label}</a>`)}
            </div>
          </nav>`
        )}
      </div>
    </div>
    <div class="footer-bottom">
      <p class="copy">© <span data-year>${new Date().getFullYear()}</span> ${SITE.name} · ${SITE.contact.location}</p>
      <div class="footer-meta">
        <a href="${LINKS.whatsapp}" ${EXT}>WhatsApp ${SITE.contact.whatsappDisplay}</a>
        <span aria-hidden="true">·</span>
        <a href="${LINKS.instagram}" ${EXT}>@${SITE.contact.instagramHandle}</a>
      </div>
    </div>
  </div>
</footer>
<div class="sticky-wa" data-sticky-wa>${whatsappButton(SHARED.buttons.chatWhatsapp)}</div>`;
}
