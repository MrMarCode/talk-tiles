import { describe, expect, it } from 'vitest';
import { clampScale, formatPercent, getBigTextSize, getScaleVars, scalePx } from '../../src/lib/scale';

describe('clampScale', () => {

   it('keeps values within 60% to 200%', () => {
      expect([clampScale(0.1), clampScale(5)]).toEqual([0.6, 2]);
   });

   it('rounds to the 5% slider step', () => {
      expect(clampScale(1.23)).toBeCloseTo(1.25, 10);
   });

   it('uses the fallback for non-numbers', () => {
      expect(clampScale('big', 1)).toBe(1);
   });

});

describe('getScaleVars', () => {

   it('keeps the minimum tile at 64px at 100%', () => {
      expect(getScaleVars(1)['--tile-min']).toBe('64px');
   });

   it('scales every size by the same factor', () => {
      const vars = getScaleVars(1.5);
      expect([vars['--tile-min'], vars['--label'], vars['--gap']]).toEqual(['96px', '33px', '15px']);
   });

   it('clamps the scale before it computes sizes', () => {
      expect(getScaleVars(9)['--tile-min']).toBe('128px');
   });

});

describe('scalePx and formatPercent', () => {

   it('rounds to whole pixels', () => {
      expect(scalePx(22, 0.65)).toBe(14);
   });

   it('formats a scale as a percent', () => {
      expect(formatPercent(1.35)).toBe('135%');
   });

});

describe('getBigTextSize', () => {

   it('uses the largest text for a short sentence', () => {
      expect(getBigTextSize(10)).toBe('16vmin');
   });

   it('uses smaller text as the sentence gets longer', () => {
      expect([getBigTextSize(30), getBigTextSize(80), getBigTextSize(200)]).toEqual(['11vmin', '8vmin', '6vmin']);
   });

});
