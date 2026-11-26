import { describe, expect, it, vi } from 'vitest';
import { buildFollowUpMessages, DEFAULT_AI_ENDPOINT, DEFAULT_AI_MODEL, fetchAiFollowUps } from '../../src/lib/ai';
import { getIconWord, getLocalFollowUps, getStarterSentences, getStarters, parseFollowUps, pickFour } from '../../src/lib/drill/drill';

const SETTINGS = { enabled: true, model: DEFAULT_AI_MODEL, endpoint: DEFAULT_AI_ENDPOINT };
const readKey = () => 'sk-or-test-not-real';

function makeBody(content: unknown): unknown {
   return { choices: [{ message: { content } }] };
}

const RECENT = getStarters().find((starter) => starter.id === 'recent')!;
const NEED = getStarters().find((starter) => starter.id === 'need')!;

describe('getStarterSentences', () => {

   it('lists the hand-written sentences of a topic', () => {
      expect(getStarterSentences(NEED, ['Hello'])[0]).toBe('I need water');
   });

   it('lists her latest sentences under "Said before"', () => {
      expect(getStarterSentences(RECENT, ['Newest', 'Older'])).toEqual(['Newest', 'Older']);
   });

});

describe('getLocalFollowUps', () => {

   it('uses the hand-written follow-ups first', () => {
      const result = getLocalFollowUps('I need help', [], []);
      expect([result.detail[0], result.change[0]]).toEqual(['I need help getting up', 'Please help me now']);
   });

   it('adds her past sentences that start with the picked one as detail', () => {
      expect(getLocalFollowUps('I want tea', [], ['I want tea with milk']).detail).toEqual(['I want tea with milk']);
   });

   it('adds her past sentences with the same first 2 words as change', () => {
      expect(getLocalFollowUps('I want tea', [], ['I want coffee']).change).toEqual(['I want coffee']);
   });

   it('fills change with the sentences shown next to it', () => {
      expect(getLocalFollowUps('Zebra time', ['Other one'], []).change).toEqual(['Other one']);
   });

   it('never offers the picked sentence itself', () => {
      const result = getLocalFollowUps('I want tea', ['I want tea.'], ['I want tea']);
      expect([...result.detail, ...result.change]).toEqual([]);
   });

});

describe('pickFour', () => {

   it('takes 2 detail and 2 change', () => {
      const picked = pickFour({ detail: ['d1', 'd2', 'd3'], change: ['c1', 'c2', 'c3'] });
      expect(picked.map((item) => `${item.kind}:${item.text}`)).toEqual(['detail:d1', 'detail:d2', 'change:c1', 'change:c2']);
   });

   it('fills from the other side when one side is short', () => {
      const picked = pickFour({ detail: ['d1'], change: ['c1', 'c2', 'c3'] });
      expect(picked.map((item) => item.text)).toEqual(['d1', 'c1', 'c2', 'c3']);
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

   it('reads detail and change from JSON in prose', () => {
      const body = makeBody('Sure: {"detail": ["a", "b"], "change": ["c", "d"]}');
      expect(parseFollowUps(body)).toEqual({ detail: ['a', 'b'], change: ['c', 'd'] });
   });

   it('is null with fewer than 4 sentences', () => {
      expect(parseFollowUps(makeBody('{"detail": ["a"], "change": ["b"]}'))).toBeNull();
   });

   it('is null without JSON', () => {
      expect(parseFollowUps(makeBody('no'))).toBeNull();
   });

});

describe('fetchAiFollowUps', () => {

   it('sends the picked sentence, the path, and recent sentences', async () => {
      const fetchStub = vi.fn(async () => new Response(JSON.stringify(makeBody('{"detail": ["a", "b"], "change": ["c", "d"]}'))));
      await fetchAiFollowUps(SETTINGS, 'I need help', ['Need'], ['Hi'], undefined, fetchStub, readKey);
      const [, init] = fetchStub.mock.calls[0] as unknown as [string, RequestInit];
      const user = JSON.parse(String(init.body)).messages[1].content as string;
      expect([user.includes('Picked sentence: I need help'), user.includes('Path: Need'), user.includes('- Hi')]).toEqual([true, true, true]);
   });

   it('throws on a reply without follow-ups, so the page keeps the local ones', async () => {
      const fetchStub = vi.fn(async () => new Response(JSON.stringify(makeBody('nothing'))));
      await expect(fetchAiFollowUps(SETTINGS, 'x', [], [], undefined, fetchStub, readKey)).rejects.toThrow('no usable');
   });

   it('asks for detail and change in the system message', () => {
      expect(buildFollowUpMessages('x', [], [])[0].content).toContain('{"detail": [...], "change": [...]}');
   });

});
