/**
 * env.d.ts — tells TypeScript about three values that esbuild fills in while building (see scripts/build.ts).
 * In the real website they are always off/empty. They are only switched on for the single-file preview
 * (zonofit-claude-preview), where there is no server to load the gym list or gym pictures from.
 */
declare const __PREVIEW__: boolean;
declare const __PREVIEW_DATA__: unknown;
declare const __PREVIEW_IMAGES__: Record<number, string>;
