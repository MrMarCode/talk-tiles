import { describe, expect, it } from 'vitest';
import { addToHistory, parseHistory } from '../../src/lib/history';

describe('addToHistory', () => {

   it('puts the newest sentence first', () => {
      expect(addToHistory(['b'], 'a')).toEqual(['a', 'b']);
   });

   it('moves a repeat to the front instead of copying it', () => {
      expect(addToHistory(['b', 'I want tea'], 'i want tea')).toEqual(['i want tea', 'b']);
   });

   it('keeps at most the limit', () => {
      expect(addToHistory(['c', 'b'], 'a', 2)).toEqual(['a', 'c']);
   });

   it('ignores a blank sentence', () => {
      expect(addToHistory(['a'], '  ')).toEqual(['a']);
   });

});

describe('parseHistory', () => {

   it('keeps only non-empty strings', () => {
      expect(parseHistory('["a", 3, "", "b"]')).toEqual(['a', 'b']);
   });

   it('returns an empty list for broken JSON', () => {
      expect(parseHistory('{nope')).toEqual([]);
   });

   it('returns an empty list for null', () => {
      expect(parseHistory(null)).toEqual([]);
   });

});
