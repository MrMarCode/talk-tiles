import { describe, expect, it } from 'vitest';
import { completeWord, getGuesses, isKnownWord, toGuess, tokenize } from '../../src/lib/builder/engine';
import { addMemoryGuess, addWords, parseWords, rankWords } from '../../src/lib/word-memory';

const NOW = new Date('2026-11-26T10:00:00.000Z');
const LATER = new Date('2026-11-26T11:00:00.000Z');

describe('addWords', () => {

   it('adds a new word in lower case', () => {
      expect(addWords([], ['Zorbo'], NOW)).toEqual([{ word: 'zorbo', count: 1, lastUsed: NOW.toISOString() }]);
   });

   it('bumps the count and time of a known word', () => {
      const memory = addWords([], ['tea'], NOW);
      expect(addWords(memory, ['tea'], LATER)).toEqual([{ word: 'tea', count: 2, lastUsed: LATER.toISOString() }]);
   });

   it('drops "?" and end punctuation', () => {
      expect(addWords([], ['ready?', '?'], NOW).map((entry) => entry.word)).toEqual(['ready']);
   });

   it('caps the list and drops the oldest words', () => {
      const memory = addWords(addWords([], ['old'], NOW), ['new'], LATER, 1);
      expect(memory.map((entry) => entry.word)).toEqual(['new']);
   });

   it('is idempotent in shape: the same word twice keeps one entry', () => {
      expect(addWords(addWords([], ['tea'], NOW), ['tea'], NOW)).toHaveLength(1);
   });

});

describe('rankWords', () => {

   it('ranks by count, then by latest use', () => {
      const memory = [
         { word: 'once-old', count: 1, lastUsed: NOW.toISOString() },
         { word: 'twice', count: 2, lastUsed: NOW.toISOString() },
         { word: 'once-new', count: 1, lastUsed: LATER.toISOString() },
      ];
      expect(rankWords(memory)).toEqual(['twice', 'once-new', 'once-old']);
   });

});

describe('parseWords', () => {

   it('drops bad items and fixes a bad count', () => {
      const text = JSON.stringify([{ word: 'tea', count: -1, lastUsed: NOW.toISOString() }, { word: 5 }, null]);
      expect(parseWords(text, NOW)).toEqual([{ word: 'tea', count: 1, lastUsed: NOW.toISOString() }]);
   });

   it('gives an empty list for broken JSON', () => {
      expect(parseWords('{', NOW)).toEqual([]);
   });

});

describe('completeWord with remembered words', () => {

   it('offers a remembered word the corpus lacks', () => {
      const found = completeWord('zor', [], [], [], 5, ['zorbo']);
      expect(found.map((guess) => guess.tokens[0])).toEqual(['zorbo']);
   });

   it('ranks her own words before corpus words', () => {
      const own = completeWord('w', [], [], [], 5, ['wombat']);
      expect(own[0].tokens[0]).toBe('wombat');
   });

});

describe('addMemoryGuess', () => {

   it('shows a typed word as a guess later, even when the corpus lacks it', () => {
      const memory = addWords([], ['zorbo'], NOW);
      const guesses = addMemoryGuess(getGuesses(tokenize('I want'), []), memory, isKnownWord, (word) => toGuess([word], 'history'), 5);
      expect([guesses.length, guesses.at(-1)?.tokens[0]]).toEqual([5, 'zorbo']);
   });

   it('leaves the guesses alone when all her words are known', () => {
      const local = getGuesses([], []);
      const memory = addWords([], ['want'], NOW);
      expect(addMemoryGuess(local, memory, isKnownWord, (word) => toGuess([word], 'history'), 5)).toEqual(local);
   });

});
