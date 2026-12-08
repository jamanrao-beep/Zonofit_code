/**
 * lib/dom.ts — small, SAFE helpers for working with the page.
 *
 * Rule for this whole project: we NEVER put gym data or anything a visitor typed into innerHTML.
 * Text always goes through textContent and attributes through setAttribute, so it can't run as code.
 */

/** Find one element (or null). Example: $('[data-search]') */
export const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document): T | null => root.querySelector<T>(sel);

/** Find all matching elements as a real array. */
export const $$ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document): T[] => Array.from(root.querySelectorAll<T>(sel));

/** Like $ but throws a clear error if the element is missing (use for things the page can't work without). */
export function must<T extends Element = HTMLElement>(sel: string, root: ParentNode = document): T {
  const el = root.querySelector<T>(sel);
  if (!el) throw new Error(`Missing element on the page: ${sel}`);
  return el;
}

export interface HOptions {
  class?: string;
  /** Plain text (safe). */
  text?: string | number;
  attrs?: Record<string, string | number | null | undefined>;
}

/** Create an element:  h('li', { class: 'x', text: 'Hello' }, [childNode, ...]) */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  opts: HOptions = {},
  children: Array<Node | null | undefined | false> = [],
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (opts.class) el.className = opts.class;
  if (opts.text != null) el.textContent = String(opts.text);
  if (opts.attrs) for (const [k, v] of Object.entries(opts.attrs)) if (v != null) el.setAttribute(k, String(v));
  for (const c of children) if (c) el.append(c);
  return el;
}

/** A text node (safe). */
export const text = (s: string): Text => document.createTextNode(s);

/** Remove everything inside an element. */
export function clear<T extends Element>(el: T): T {
  while (el.firstChild) el.firstChild.remove();
  return el;
}

/** Clone the first element of a <template id="..."> from the page. */
export function fromTemplate(id: string): HTMLElement {
  const tpl = document.getElementById(id);
  if (!(tpl instanceof HTMLTemplateElement) || !tpl.content.firstElementChild) throw new Error(`Missing <template id="${id}">`);
  return tpl.content.firstElementChild.cloneNode(true) as HTMLElement;
}
