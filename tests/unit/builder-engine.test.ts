import { describe, expect, it } from 'vitest';
import { completeWord, getDisplay, getGuesses, mergeGuesses, tokenize, type Guess } from '../../src/lib/builder/engine';
import { findWordCost, getSpellCost, GROUP_PAGE_SIZE, rankGroupWords } from '../../src/lib/builder/groups';

function makeGuess(label: string): Guess {
   return { tokens: tokenize(label), label, source: 'base' };
}

describe('tokenize', () => {

   it('keeps compounds, question marks, and example.org whole', () => {
      expect(tokenize('Is the living room on example.org?')).toEqual(['is', 'the', 'living room', 'on', 'example.org', '?']);
   });

   it('keeps apostrophes and drops other punctuation', () => {
      expect(tokenize('I’m in Sam\'s ice cream shop.')).toEqual(['i\'m', 'in', 'sam\'s', 'ice cream', 'shop']);
   });

});

describe('getDisplay', () => {

   it('capitalizes I, names, and compounds', () => {
      expect(['i', 'i\'m', 'sunday', 'tv', 'ice cream', 'tea'].map(getDisplay)).toEqual(['I', 'I\'m', 'Sunday', 'TV', 'ice cream', 'tea']);
   });

});

describe('getGuesses', () => {

   it('gives 5 guesses at the start of a sentence', () => {
      expect(getGuesses([], [])).toHaveLength(5);
   });

   it('guesses from the context', () => {
      const labels = getGuesses(tokenize('I want to go to the'), []).map((guess) => guess.label);
      expect(labels).toContain('bathroom');
   });

   it('offers the rest of a past sentence first, once 2 words match', () => {
      const first = getGuesses(tokenize('I want'), ['I want to share a story with her'])[0];
      expect(first.label).toBe('to share a story with her');
   });

   it('offers no multi-word guess after only 1 word', () => {
      const guesses = getGuesses(tokenize('I'), ['I want to share a story with her']);
      expect(guesses.some((guess) => guess.tokens.length > 1)).toBe(false);
   });

   it('offers no multi-word guess when past sentences disagree', () => {
      const guesses = getGuesses(tokenize('I want'), ['I want to rest', 'I want some tea']);
      expect(guesses.some((guess) => guess.tokens.length > 1)).toBe(false);
   });

   it('stops a multi-word guess where past sentences start to differ', () => {
      const first = getGuesses(tokenize('I want'), ['I want to go to the park', 'I want to go to the garden'])[0];
      expect(first.label).toBe('to go to the');
   });

   it('gives the same guesses when run twice', () => {
      expect(getGuesses(tokenize('Can you'), ['Can you help me'])).toEqual(getGuesses(tokenize('Can you'), ['Can you help me']));
   });

});

describe('mergeGuesses', () => {

   it('keeps the top 3 local guesses in place and adds AI words after them', () => {
      const local = ['a', 'b', 'c', 'd', 'e'].map(makeGuess);
      expect(mergeGuesses(local, ['x', 'y']).map((guess) => guess.label)).toEqual(['a', 'b', 'c', 'x', 'y']);
   });

   it('drops AI words that are already shown', () => {
      const local = ['a', 'b', 'c', 'd', 'e'].map(makeGuess);
      expect(mergeGuesses(local, ['b', 'x']).map((guess) => guess.label)).toEqual(['a', 'b', 'c', 'x', 'd']);
   });

   it('keeps a sure multi-word guess first', () => {
      const local = ['go home', 'a', 'b', 'c', 'd'].map(makeGuess);
      expect(mergeGuesses(local, ['x']).map((guess) => guess.label)).toEqual(['go home', 'a', 'b', 'x', 'c']);
   });

   it('is the local list when the AI gives nothing', () => {
      const local = ['a', 'b', 'c', 'd', 'e'].map(makeGuess);
      expect(mergeGuesses(local, [])).toEqual(local);
   });

});

describe('completeWord', () => {

   it('completes typed letters, likely words first', () => {
      expect(completeWord('mus', [], [], []).map((guess) => guess.label)).toContain('music');
   });

   it('knows words from the history and the groups', () => {
      const labels = [...completeWord('zeb', [], ['I saw a zebra'], []), ...completeWord('xyl', [], [], ['xylophone'])].map((guess) => guess.label);
      expect(labels).toEqual(['zebra', 'xylophone']);
   });

   it('gives nothing for no letters', () => {
      expect(completeWord('', [], [], [])).toEqual([]);
   });

});

describe('rankGroupWords', () => {

   it('moves likely words to the front and keeps the rest in order', () => {
      const words = ['a', 'b', 'c', 'd'].map((label) => ({ label, icon: null }));
      const ranked = rankGroupWords(words, new Map([['c', 0.5], ['d', 0.2]]));
      expect(ranked.map((word) => word.label)).toEqual(['c', 'd', 'a', 'b']);
   });

});

describe('findWordCost and getSpellCost', () => {

   it('costs 2 taps for a word on the first page of a group', () => {
      expect(findWordCost('family')).toBe(2);
   });

   it('costs 1 more tap per page', () => {
      // "sit up" is the first word on page 2 of Actions.
      expect([GROUP_PAGE_SIZE, findWordCost('sit up')]).toEqual([16, 3]);
   });

   it('is null for a word in no group', () => {
      expect(findWordCost('zebra')).toBeNull();
   });

   it('counts Spell, the letters until the word shows, and the pick', () => {
      expect(getSpellCost('zebra', (letters) => ((letters === 'ze') ? ['zebra'] : []))).toBe(4);
   });

   it('counts every letter plus Add when no completion finds the word', () => {
      expect(getSpellCost('zebra', () => [])).toBe(7);
   });

});
