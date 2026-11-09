import { describe, expect, it } from 'vitest';
import { appendWord, fromText, getSpokenText, removeLastWord, toSpeechText } from '../../src/lib/sentence';
import type { Tile } from '../../src/lib/types';

function makeTile(overrides: Partial<Tile> = {}): Tile {
   return { id: 't1', label: 'water', icon: null, ...overrides };
}

describe('getSpokenText', () => {

   it('uses the speak text when present', () => {
      expect(getSpokenText(makeTile({ label: 'hungry', speak: 'I\'m hungry.' }))).toBe('I\'m hungry.');
   });

   it('falls back to the label when speak is blank', () => {
      expect(getSpokenText(makeTile({ speak: '   ' }))).toBe('water');
   });

});

describe('appendWord and removeLastWord', () => {

   it('appends without changing the input list', () => {
      const before = appendWord([], makeTile());
      const after = appendWord(before, makeTile({ label: 'tea' }));
      expect([before.length, after.map((item) => item.speak)]).toEqual([1, ['water', 'tea']]);
   });

   it('gives the same word twice two different keys', () => {
      const items = appendWord(appendWord([], makeTile()), makeTile());
      expect(items[0].key).not.toBe(items[1].key);
   });

   it('removes the last word only', () => {
      const items = appendWord(appendWord([], makeTile({ label: 'I' })), makeTile({ label: 'want' }));
      expect(removeLastWord(items).map((item) => item.speak)).toEqual(['I']);
   });

   it('returns an empty list when removing from an empty list', () => {
      expect(removeLastWord([])).toEqual([]);
   });

});

describe('toSpeechText', () => {

   it('joins words with single spaces', () => {
      expect(toSpeechText([{ speak: 'I' }, { speak: ' want ' }, { speak: 'tea' }])).toBe('I want tea');
   });

   it('attaches punctuation-only words to the word before', () => {
      expect(toSpeechText([{ speak: 'where' }, { speak: '?' }])).toBe('where?');
   });

   it('skips empty words', () => {
      expect(toSpeechText([{ speak: '' }, { speak: 'hello' }])).toBe('hello');
   });

   it('returns an empty string for no words', () => {
      expect(toSpeechText([])).toBe('');
   });

});

describe('fromText', () => {

   it('splits a picked sentence into one chip per word', () => {
      expect(fromText('I want  tea.').map((item) => item.speak)).toEqual(['I', 'want', 'tea.']);
   });

});
