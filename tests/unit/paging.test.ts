import { describe, expect, it } from 'vitest';
import { clampCols, clampPage, clampRows, getPageCount, getPageItems } from '../../src/lib/paging';

describe('getPageCount', () => {

   it('rounds up a partial last page', () => {
      expect(getPageCount(21, 20)).toBe(2);
   });

   it('returns 1 for an exact fit', () => {
      expect(getPageCount(20, 20)).toBe(1);
   });

   it('returns 1 for an empty list', () => {
      expect(getPageCount(0, 20)).toBe(1);
   });

   it('returns 1 when perPage is invalid', () => {
      expect(getPageCount(10, 0)).toBe(1);
   });

});

describe('clampPage', () => {

   it('moves a page past the end back to the last page', () => {
      expect(clampPage(5, 24, 20)).toBe(1);
   });

   it('moves a negative page to 0', () => {
      expect(clampPage(-1, 24, 20)).toBe(0);
   });

   it('maps NaN to 0', () => {
      expect(clampPage(Number.NaN, 24, 20)).toBe(0);
   });

});

describe('getPageItems', () => {

   it('returns the items of the given page', () => {
      expect(getPageItems(['a', 'b', 'c', 'd', 'e'], 1, 2)).toEqual(['c', 'd']);
   });

   it('returns the short last page', () => {
      expect(getPageItems(['a', 'b', 'c', 'd', 'e'], 2, 2)).toEqual(['e']);
   });

   it('clamps a page that no longer exists after the grid grew', () => {
      expect(getPageItems(['a', 'b', 'c'], 4, 4)).toEqual(['a', 'b', 'c']);
   });

});

describe('clampCols and clampRows', () => {

   it('keeps columns within 2 to 8', () => {
      expect([clampCols(1, 5), clampCols(9, 5), clampCols(6, 5)]).toEqual([2, 8, 6]);
   });

   it('keeps rows within 2 to 6', () => {
      expect([clampRows(0, 4), clampRows(7, 4), clampRows(3, 4)]).toEqual([2, 6, 3]);
   });

   it('uses the fallback for non-numbers', () => {
      expect(clampCols('lots', 5)).toBe(5);
   });

});
