export const SCALE_MIN = 0.6;
export const SCALE_MAX = 2;
export const SCALE_STEP = 0.05;

/** Base sizes in px at 100% scale. Tiles stay at least 64px so a finger can hit them. */
const BASE_PX = {
   tileMin: 64,
   gap: 10,
   label: 22,
   barHeight: 140,
   coreHeight: 92,
   suggestHeight: 56,
   navHeight: 76,
   sentenceText: 36,
} as const;

/** Rounds to the slider step so stored values stay tidy (1.2, not 1.2000000004). */
export function clampScale(value: unknown, fallback = 1): number {
   const num = Number(value);
   if (!Number.isFinite(num)) {
      return fallback;
   }
   const clamped = Math.min(Math.max(num, SCALE_MIN), SCALE_MAX);
   return Math.round(clamped / SCALE_STEP) * SCALE_STEP;
}

export function scalePx(basePx: number, scale: number): number {
   return Math.round(basePx * clampScale(scale));
}

/**
 * CSS custom properties for one scale value; App sets them on the root element.
 *
 * @example getScaleVars(1.5)['--tile-min'] // '96px'
 */
export function getScaleVars(scale: number): Record<string, string> {
   const vars: Record<string, string> = {};
   for (const [name, px] of Object.entries(BASE_PX)) {
      const cssName = `--${name.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`)}`;
      vars[cssName] = `${scalePx(px, scale)}px`;
   }
   return vars;
}

export function formatPercent(scale: number): string {
   return `${Math.round(clampScale(scale) * 100)}%`;
}

/**
 * Font size for the full-screen "Show big" view: shorter sentences get bigger
 * text, so a partner can read it from across a table.
 *
 * @param number length - sentence length in characters
 * @return string - CSS size in vmin
 */
export function getBigTextSize(length: number): string {
   if (length <= 16) {
      return '16vmin';
   }
   if (length <= 40) {
      return '11vmin';
   }
   if (length <= 90) {
      return '8vmin';
   }
   return '6vmin';
}
