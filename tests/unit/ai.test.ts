import { describe, expect, it, vi } from 'vitest';
import {
   buildMessages,
   DEFAULT_AI_ENDPOINT,
   DEFAULT_AI_MODEL,
   buildWordMessages,
   fetchAiSuggestions,
   fetchAiWords,
   isAiReady,
   normalizeAiSettings,
   normalizeEndpoint,
   parseAiResponse,
} from '../../src/lib/ai';
import { setActiveContent } from '../../src/lib/content';
import { getDefaultPackage } from '../../src/lib/defaults';
import type { AiSettings } from '../../src/lib/types';

const FAKE_KEY = 'sk-or-test-not-a-real-key';
const readKey = () => FAKE_KEY;

function makeSettings(overrides: Partial<AiSettings> = {}): AiSettings {
   return { enabled: true, model: DEFAULT_AI_MODEL, endpoint: DEFAULT_AI_ENDPOINT, ...overrides };
}

function makeBody(content: unknown): unknown {
   return { choices: [{ message: { content } }] };
}

function makeFetch(status: number, body: unknown) {
   return vi.fn(async () => new Response(JSON.stringify(body), { status }));
}

describe('buildMessages', () => {

   it('sends the tapped words and at most 10 recent sentences', () => {
      const history = Array.from({ length: 15 }, (_, index) => `sentence ${index}`);
      const user = buildMessages(['I', 'want'], history)[1].content;
      expect([user.includes('Tapped words: I want'), user.includes('sentence 9'), user.includes('sentence 10')]).toEqual([true, true, false]);
   });

   it('says when there is no history yet', () => {
      expect(buildMessages(['hi'], [])[1].content).toContain('(none yet)');
   });

   it('asks for JSON in the system message', () => {
      expect(buildMessages([], [])[0].content).toContain('{"sentences": [...], "words": [...]}');
   });

   it('adds the package text about the person after the generic start', () => {
      setActiveContent({ ...getDefaultPackage(), aboutUser: 'They love gardening.' });
      const system = buildMessages([], [])[0].content;
      setActiveContent(getDefaultPackage());
      expect([system.startsWith('You help a person who talks with an AAC picture board.'), system.includes('They love gardening.')])
         .toEqual([true, true]);
   });

});

describe('parseAiResponse', () => {

   it('reads plain JSON content', () => {
      const body = makeBody('{"sentences": ["I want tea."], "words": ["tea", "water"]}');
      expect(parseAiResponse(body)).toEqual({ sentences: ['I want tea.'], words: ['tea', 'water'] });
   });

   it('reads JSON inside a code fence with prose around it', () => {
      const body = makeBody('Sure!\n```json\n{"sentences": ["Hi."], "words": []}\n```');
      expect(parseAiResponse(body)).toEqual({ sentences: ['Hi.'], words: [] });
   });

   it('drops non-strings, blanks, and duplicates, and caps the counts', () => {
      const body = makeBody(JSON.stringify({ sentences: ['a', 'a', '', 3, 'b', 'c', 'd', 'e'], words: ['x'] }));
      expect(parseAiResponse(body)).toEqual({ sentences: ['a', 'b', 'c', 'd'], words: ['x'] });
   });

   it('returns null for content without JSON', () => {
      expect(parseAiResponse(makeBody('I cannot help with that.'))).toBeNull();
   });

   it('returns null for null content', () => {
      expect(parseAiResponse(makeBody(null))).toBeNull();
   });

   it('returns null when both lists are empty', () => {
      expect(parseAiResponse(makeBody('{"sentences": [], "words": []}'))).toBeNull();
   });

});

describe('fetchAiSuggestions', () => {

   it('posts to the endpoint with the key and model', async () => {
      const fetchStub = makeFetch(200, makeBody('{"sentences": ["I want tea."], "words": ["tea"]}'));
      await fetchAiSuggestions(makeSettings(), ['I', 'want'], [], undefined, fetchStub, readKey);
      const [url, init] = fetchStub.mock.calls[0] as unknown as [string, RequestInit];
      const headers = init.headers as Record<string, string>;
      expect([url, headers.Authorization, JSON.parse(String(init.body)).model]).toEqual([
         DEFAULT_AI_ENDPOINT,
         `Bearer ${FAKE_KEY}`,
         DEFAULT_AI_MODEL,
      ]);
   });

   it('returns the parsed suggestions', async () => {
      const fetchStub = makeFetch(200, makeBody('{"sentences": ["I want tea."], "words": ["tea"]}'));
      const result = await fetchAiSuggestions(makeSettings(), ['I'], [], undefined, fetchStub, readKey);
      expect(result).toEqual({ sentences: ['I want tea.'], words: ['tea'] });
   });

   it('throws on an HTTP error, so the caller keeps local suggestions', async () => {
      const fetchStub = makeFetch(401, { error: { message: 'bad key' } });
      await expect(fetchAiSuggestions(makeSettings(), ['I'], [], undefined, fetchStub, readKey)).rejects.toThrow('HTTP 401');
   });

   it('throws without a key, before any request', async () => {
      const fetchStub = makeFetch(200, makeBody('{"sentences": ["Hi."], "words": []}'));
      await expect(fetchAiSuggestions(makeSettings(), ['I'], [], undefined, fetchStub, () => '')).rejects.toThrow('no key');
      expect(fetchStub).not.toHaveBeenCalled();
   });

   it('throws when the reply has no usable JSON', async () => {
      const fetchStub = makeFetch(200, makeBody('no json here'));
      await expect(fetchAiSuggestions(makeSettings(), ['I'], [], undefined, fetchStub, readKey)).rejects.toThrow('no usable');
   });

});

describe('fetchAiWords', () => {

   it('asks for the given number of words with the tapped words', async () => {
      const fetchStub = makeFetch(200, makeBody('{"words": ["music", "tea"]}'));
      await fetchAiWords(makeSettings(), ['I', 'love'], [], 20, undefined, fetchStub, readKey);
      const [, init] = fetchStub.mock.calls[0] as unknown as [string, RequestInit];
      const [system, user] = JSON.parse(String(init.body)).messages;
      expect([system.content.includes('the 20 most likely'), user.content.includes('Tapped words: I love')]).toEqual([true, true]);
   });

   it('returns up to the asked number of words', async () => {
      const fetchStub = makeFetch(200, makeBody('{"words": ["a", "b", "c"]}'));
      expect(await fetchAiWords(makeSettings(), [], [], 2, undefined, fetchStub, readKey)).toEqual(['a', 'b']);
   });

   it('throws when the reply has no words, so the page keeps local words', async () => {
      const fetchStub = makeFetch(200, makeBody('{"sentences": ["Hi."]}'));
      await expect(fetchAiWords(makeSettings(), [], [], 5, undefined, fetchStub, readKey)).rejects.toThrow('no usable words');
   });

});

describe('buildWordMessages', () => {

   it('asks for first words of a sentence when nothing is tapped', () => {
      expect(buildWordMessages([], [], 10)[0].content).toContain('first words of a sentence');
   });

});

describe('isAiReady and normalizeAiSettings', () => {

   it('needs the switch, a saved key, and a valid endpoint', () => {
      const states = [
         isAiReady(makeSettings(), true),
         isAiReady(makeSettings(), false),
         isAiReady(makeSettings({ enabled: false }), true),
         isAiReady(makeSettings({ endpoint: 'http://example.org/' }), true),
      ];
      expect(states).toEqual([true, false, false, false]);
   });

   it('is off by default and falls back to the default model and endpoint for bad input', () => {
      expect(normalizeAiSettings('junk')).toEqual({ enabled: false, model: DEFAULT_AI_MODEL, endpoint: DEFAULT_AI_ENDPOINT });
   });

   it('drops an old apiKey field', () => {
      expect(normalizeAiSettings({ enabled: true, apiKey: FAKE_KEY })).not.toHaveProperty('apiKey');
   });

});

describe('normalizeEndpoint', () => {

   it('keeps an https address', () => {
      expect(normalizeEndpoint('https://example.org/v1/chat')).toBe('https://example.org/v1/chat');
   });

   it('allows http only for localhost', () => {
      expect([normalizeEndpoint('http://localhost:8080/v1'), normalizeEndpoint('http://example.org/v1')])
         .toEqual(['http://localhost:8080/v1', null]);
   });

   it('rejects text that is not a URL', () => {
      expect(normalizeEndpoint('openrouter')).toBeNull();
   });

});
