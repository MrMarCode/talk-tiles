import { describe, expect, it } from 'vitest';
import { FALLBACK_WORDS, predictLocal, predictSentences, predictWords, toWords } from '../../src/lib/predictor';

describe('toWords', () => {

   it('lower-cases and drops punctuation', () => {
      expect(toWords('I want TEA, please!')).toEqual(['i', 'want', 'tea', 'please']);
   });

});

describe('predictWords', () => {

   it('ranks words that followed the last word first', () => {
      const history = ['I want tea', 'I want tea', 'I want water', 'I like music'];
      expect(predictWords(['I', 'want'], history, 2)).toEqual(['tea', 'water']);
   });

   it('falls back to the most used words when nothing followed', () => {
      expect(predictWords(['zebra'], ['go home', 'go out'], 1)).toEqual(['go']);
   });

   it('uses the fixed fallback words with no history', () => {
      expect(predictWords([], [], 3)).toEqual(FALLBACK_WORDS.slice(0, 3));
   });

   it('keeps the pronoun I upper-case', () => {
      expect(predictWords([], ['I want tea'], 1)).toEqual(['I']);
   });

   it('returns no repeats', () => {
      const words = predictWords(['i'], ['i want want want'], 6);
      expect(new Set(words).size).toBe(words.length);
   });

});

describe('predictSentences', () => {

   it('returns past sentences that start with the current words', () => {
      expect(predictSentences(['I', 'want'], ['I want tea.', 'Hello', 'I want to rest.'])).toEqual(['I want tea.', 'I want to rest.']);
   });

   it('skips a sentence that equals the current words', () => {
      expect(predictSentences(['hello'], ['Hello!'])).toEqual([]);
   });

   it('returns the most recent sentences for an empty bar', () => {
      expect(predictSentences([], ['a b', 'c d', 'e f', 'g h', 'i j'], 2)).toEqual(['a b', 'c d']);
   });

});

describe('predictLocal', () => {

   it('returns both sentences and words', () => {
      const result = predictLocal(['I'], ['I want tea']);
      expect([result.sentences, result.words[0]]).toEqual([['I want tea'], 'want']);
   });

});
