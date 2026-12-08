/**
 * templates/index.ts — turns config + content + gym data into the finished HTML pages.
 * scripts/build.ts calls renderPages() and writes each result into site/.
 */
import type { GymsFile } from '../types';
import { renderLanding } from './landing';
import { renderFind, renderNotFound } from './find';

/** Map of output file name → HTML text. */
export function renderPages(gyms: GymsFile): Record<string, string> {
  return {
    'index.html': renderLanding(gyms),
    'find-gym.html': renderFind(),
    '404.html': renderNotFound(),
  };
}
