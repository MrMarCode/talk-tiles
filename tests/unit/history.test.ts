import { describe, expect, it } from 'vitest';
import { addToHistory, getHistoryTexts, parseHistory } from '../../src/lib/history';
import type { HistoryEntry } from '../../src/lib/types';

const NOW = new Date('2026-11-26T10:00:00.000Z');
const EARLIER = '2026-11-20T08:00:00.000Z';

function makeEntry(text: string, count = 1): HistoryEntry {
   return { text, count, lastUsed: EARLIER };
}

describe('addToHistory', () => {

   it('puts the newest sentence first with count 1 and the use time', () => {
      expect(addToHistory([makeEntry('b')], 'a', NOW)[0]).toEqual({ text: 'a', count: 1, lastUsed: NOW.toISOString() });
   });

   it('moves a repeat to the front and counts it', () => {
      const result = addToHistory([makeEntry('b'), makeEntry('I want tea', 2)], 'i want tea', NOW);
      expect(result.map((entry) => `${entry.text}:${entry.count}`)).toEqual(['i want tea:3', 'b:1']);
   });

   it('keeps at most the limit', () => {
      expect(getHistoryTexts(addToHistory([makeEntry('c'), makeEntry('b')], 'a', NOW, 2))).toEqual(['a', 'c']);
   });

   it('ignores a blank sentence', () => {
      expect(addToHistory([makeEntry('a')], '  ', NOW)).toEqual([makeEntry('a')]);
   });

   it('gives the same list when the same sentence is added twice, apart from the count', () => {
      const once = addToHistory([], 'Hello', NOW);
      const twice = addToHistory(once, 'Hello', NOW);
      expect([twice.length, twice[0].count]).toEqual([1, 2]);
   });

});

describe('parseHistory', () => {

   it('reads entries and keeps their count and time', () => {
      expect(parseHistory(JSON.stringify([makeEntry('a', 4)]), NOW)).toEqual([makeEntry('a', 4)]);
   });

   it('migrates an old list of strings to entries', () => {
      expect(parseHistory('["a", 3, "", "b"]', NOW)).toEqual([
         { text: 'a', count: 1, lastUsed: NOW.toISOString() },
         { text: 'b', count: 1, lastUsed: NOW.toISOString() },
      ]);
   });

   it('repairs a bad count and a bad time', () => {
      expect(parseHistory('[{"text": "a", "count": -2, "lastUsed": "nope"}]', NOW)).toEqual([
         { text: 'a', count: 1, lastUsed: NOW.toISOString() },
      ]);
   });

   it('returns an empty list for broken JSON', () => {
      expect(parseHistory('{nope', NOW)).toEqual([]);
   });

   it('returns an empty list for null', () => {
      expect(parseHistory(null, NOW)).toEqual([]);
   });

});
