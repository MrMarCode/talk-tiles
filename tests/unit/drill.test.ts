import { describe, expect, it, vi } from 'vitest';
import { buildFollowUpMessages, DEFAULT_AI_ENDPOINT, DEFAULT_AI_MODEL, fetchAiFollowUps } from '../../src/lib/ai';
import { getAntonymSwaps, getIconWord, getLocalFollowUps, parseFollowUps, pickAlternatives } from '../../src/lib/drill/drill';

const SETTINGS = { enabled: true, model: DEFAULT_AI_MODEL, endpoint: DEFAULT_AI_ENDPOINT };
const readKey = () => 'sk-or-test-not-real';

function makeBody(content: unknown): unknown {
   return { choices: [{ message: { content } }] };
}

describe('getAntonymSwaps', () => {

   it('swaps a word for its antonym', () => {
      expect(getAntonymSwaps('I feel hot', { hot: 'cold' })).toEqual(['I feel cold']);
   });

   it('looks the map up in both directions', () => {
      expect(getAntonymSwaps('I feel cold', { hot: 'cold' })).toEqual(['I feel hot']);
   });

   it('swaps a 2-word phrase whole, not its last word again', () => {
      expect(getAntonymSwaps('I don\'t like this', { like: 'don\'t like' })).toEqual(['I like this']);
   });

   it('gives one sentence per swapped word', () => {
      const antonyms = { want: 'don\'t want', 'go out': 'stay home' };
      expect(getAntonymSwaps('I want to go out', antonyms)).toEqual(['I don\'t want to go out', 'I want to stay home']);
   });

   it('keeps end punctuation and a capital first letter', () => {
      expect(getAntonymSwaps('Yes, please!', { yes: 'no' })).toEqual(['No, please!']);
   });

   it('gives nothing when no word has an antonym', () => {
      expect(getAntonymSwaps('Zebra time', { hot: 'cold' })).toEqual([]);
   });

});

describe('getLocalFollowUps', () => {

   it('uses the hand-written alternatives first', () => {
      const result = getLocalFollowUps('I need water', []);
      expect([result.similar[0], result.contrast[0]]).toEqual(['I am thirsty', 'I am not thirsty']);
   });

   it('adds an antonym swap as contrast', () => {
      expect(getLocalFollowUps('I feel hot', []).contrast).toContain('I feel cold');
   });

   it('adds her past sentences with the same first 2 words as similar', () => {
      expect(getLocalFollowUps('I want tea', ['I want coffee']).similar).toContain('I want coffee');
   });

   it('never shows a contrast sentence as similar too', () => {
      const result = getLocalFollowUps('I feel hot', ['I feel cold']);
      expect(result.similar).not.toContain('I feel cold');
   });

   it('never offers the spoken sentence itself', () => {
      const result = getLocalFollowUps('I want tea', ['I want tea.']);
      expect([...result.similar, ...result.contrast].filter((line) => line.startsWith('I want tea'))).toEqual([]);
   });

});

describe('pickAlternatives', () => {

   it('takes 2 similar and 2 contrast', () => {
      const picked = pickAlternatives({ similar: ['s1', 's2', 's3'], contrast: ['c1', 'c2', 'c3'] });
      expect(picked.map((item) => `${item.kind}:${item.text}`)).toEqual(['similar:s1', 'similar:s2', 'contrast:c1', 'contrast:c2']);
   });

   it('fills with contrast when similar is short', () => {
      const picked = pickAlternatives({ similar: ['s1'], contrast: ['c1', 'c2', 'c3'] });
      expect(picked.map((item) => item.text)).toEqual(['s1', 'c1', 'c2', 'c3']);
   });

   it('fills with similar when contrast is short', () => {
      const picked = pickAlternatives({ similar: ['s1', 's2', 's3'], contrast: [] });
      expect(picked.map((item) => item.text)).toEqual(['s1', 's2', 's3']);
   });

});

describe('getIconWord', () => {

   const hasIcon = (word: string) => ['i', 'need', 'water', 'sit', 'me'].includes(word);

   it('picks the most specific word with a picture', () => {
      expect(getIconWord('I need water', hasIcon)).toBe('water');
   });

   it('skips general words such as "me"', () => {
      expect(getIconWord('Can you sit with me?', hasIcon)).toBe('sit');
   });

   it('skips direction words, whose pictures are abstract', () => {
      expect(getIconWord('I need help getting up', (word) => ['help', 'up'].includes(word))).toBe('help');
   });

   it('falls back to a general word when nothing else has a picture', () => {
      expect(getIconWord('I need it', hasIcon)).toBe('need');
   });

   it('is null when no word has a picture', () => {
      expect(getIconWord('Zebra', hasIcon)).toBeNull();
   });

});

describe('parseFollowUps', () => {

   it('reads similar and contrast from JSON in prose', () => {
      const body = makeBody('Sure: {"similar": ["a", "b"], "contrast": ["c", "d"]}');
      expect(parseFollowUps(body)).toEqual({ similar: ['a', 'b'], contrast: ['c', 'd'] });
   });

   it('is null with fewer than 4 sentences', () => {
      expect(parseFollowUps(makeBody('{"similar": ["a"], "contrast": ["b"]}'))).toBeNull();
   });

   it('is null without JSON', () => {
      expect(parseFollowUps(makeBody('no'))).toBeNull();
   });

});

describe('fetchAiFollowUps', () => {

   it('sends the spoken sentence and recent sentences', async () => {
      const fetchStub = vi.fn(async () => new Response(JSON.stringify(makeBody('{"similar": ["a", "b"], "contrast": ["c", "d"]}'))));
      await fetchAiFollowUps(SETTINGS, 'I need help', ['Hi'], undefined, fetchStub, readKey);
      const [, init] = fetchStub.mock.calls[0] as unknown as [string, RequestInit];
      const user = JSON.parse(String(init.body)).messages[1].content as string;
      expect([user.includes('Spoken sentence: I need help'), user.includes('- Hi')]).toEqual([true, true]);
   });

   it('throws on a reply without alternatives, so the screen keeps the local ones', async () => {
      const fetchStub = vi.fn(async () => new Response(JSON.stringify(makeBody('nothing'))));
      await expect(fetchAiFollowUps(SETTINGS, 'x', [], undefined, fetchStub, readKey)).rejects.toThrow('no usable');
   });

   it('asks for similar and contrast in the system message', () => {
      expect(buildFollowUpMessages('x', [])[0].content).toContain('{"similar": [...], "contrast": [...]}');
   });

});
