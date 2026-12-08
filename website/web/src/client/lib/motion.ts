/**
 * lib/motion.ts — tiny animation helpers (no animation library).
 *
 * Every helper checks "prefers-reduced-motion": people who turned animations off in their phone/computer
 * settings get the final result instantly, with no movement.
 */
import { formatINR } from '../../config/plan';

const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
/** True when the visitor asked for less motion. */
export const reducedMotion = (): boolean => mq.matches;

export const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);

const running = new WeakMap<object, number>();

/**
 * Smoothly change a number from → to over `duration` ms, calling onUpdate(value) every frame.
 * `key` is any object (usually the element): starting a new tween on the same key cancels the old one.
 */
export function tween(key: object, from: number, to: number, duration: number, onUpdate: (v: number) => void, ease = easeOutCubic): void {
  const prev = running.get(key);
  if (prev) cancelAnimationFrame(prev);
  if (reducedMotion() || duration <= 0 || from === to) { onUpdate(to); return; }
  const start = performance.now();
  const step = (now: number): void => {
    const t = Math.min(1, (now - start) / duration);
    onUpdate(from + (to - from) * ease(t));
    if (t < 1) running.set(key, requestAnimationFrame(step)); else running.delete(key);
  };
  running.set(key, requestAnimationFrame(step));
}

/** Animate an element's text as a rupee amount (₹1,500). It remembers the current value in data-value. */
export function countTo(el: HTMLElement, to: number, duration = 450): void {
  const from = Number(el.dataset.value || 0);
  el.dataset.value = String(to);
  tween(el, from, to, duration, v => { el.textContent = formatINR(v); });
}

/** await wait(300) pauses for 300 ms (0 ms if the visitor prefers reduced motion). */
export const wait = (ms: number): Promise<void> => new Promise(r => setTimeout(r, reducedMotion() ? 0 : ms));
