/**
 * templates/html.ts — a tiny, SAFE way to write HTML in TypeScript (no template library needed).
 *
 * Use the `html` tag:    html`<p class="x">${someText}</p>`
 *  - Anything you put inside ${...} is HTML-escaped automatically, so text can never break the page.
 *  - If you need to put real HTML inside (e.g. the result of another html`` call), that is allowed
 *    because html`` returns a "Safe" value. Arrays are joined for you: ${items.map(i => html`<li>${i}</li>`)}
 *  - rich('Line one\n*green word*') turns our simple content markup into HTML (see content/shared.ts).
 *  - raw('<svg>...') is the escape hatch for trusted markup that is written in this repo (never user data).
 */

/** A string that is already safe HTML. */
export class Safe {
  constructor(readonly value: string) {}
  toString(): string { return this.value; }
}

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Escape text so it is safe inside HTML text and attribute values. */
export const esc = (v: unknown): string => String(v ?? '').replace(/[&<>"']/g, c => ESC[c] as string);

/** Mark trusted markup as safe. Only use with strings written in this repo. */
export const raw = (s: string): Safe => new Safe(s);

const part = (v: unknown): string => {
  if (v instanceof Safe) return v.value;
  if (Array.isArray(v)) return v.map(part).join('');
  if (v === false || v == null) return '';
  return esc(v);
};

/** The html`...` tag. Interpolated values are escaped unless they are Safe (or arrays of Safe). */
export function html(strings: TemplateStringsArray, ...values: unknown[]): Safe {
  let out = strings[0] ?? '';
  values.forEach((v, i) => { out += part(v) + (strings[i + 1] ?? ''); });
  return new Safe(out);
}

/** Our content mini-markup → HTML:  \n = <br>,  *x* = <em>,  **x** = <b>.  Text is escaped first. */
export function rich(text: string): Safe {
  const s = esc(text)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/\n/g, '<br>');
  return new Safe(s);
}
