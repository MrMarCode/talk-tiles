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
   const stepsPerUnit = Math.round(1 / SCALE_STEP);
   // Divide last: 12 * 0.05 gives 0.6000000000000001, 12 / 20 gives 0.6.
   return Math.round(clamped * stepsPerUnit) / stepsPerUnit;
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
