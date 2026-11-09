import { describe, expect, it, vi } from 'vitest';
import {
   AI_ENDPOINT,
   buildMessages,
   DEFAULT_AI_MODEL,
   fetchAiSuggestions,
   isAiReady,
   normalizeAiSettings,
   parseAiResponse,
} from '../../src/lib/ai';
import type { AiSettings } from '../../src/lib/types';

const FAKE_KEY = 'sk-or-test-not-a-real-key';

function makeSettings(overrides: Partial<AiSettings> = {}): AiSettings {
   return { enabled: true, apiKey: FAKE_KEY, model: DEFAULT_AI_MODEL, ...overrides };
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

   it('posts to OpenRouter with the key and model', async () => {
      const fetchStub = makeFetch(200, makeBody('{"sentences": ["I want tea."], "words": ["tea"]}'));
      await fetchAiSuggestions(makeSettings(), ['I', 'want'], [], undefined, fetchStub);
      const [url, init] = fetchStub.mock.calls[0] as unknown as [string, RequestInit];
      const headers = init.headers as Record<string, string>;
      expect([url, headers.Authorization, JSON.parse(String(init.body)).model]).toEqual([
         AI_ENDPOINT,
         `Bearer ${FAKE_KEY}`,
         DEFAULT_AI_MODEL,
      ]);
   });

   it('returns the parsed suggestions', async () => {
      const fetchStub = makeFetch(200, makeBody('{"sentences": ["I want tea."], "words": ["tea"]}'));
      const result = await fetchAiSuggestions(makeSettings(), ['I'], [], undefined, fetchStub);
      expect(result).toEqual({ sentences: ['I want tea.'], words: ['tea'] });
   });

   it('throws on an HTTP error, so the caller keeps local suggestions', async () => {
      const fetchStub = makeFetch(401, { error: { message: 'bad key' } });
      await expect(fetchAiSuggestions(makeSettings(), ['I'], [], undefined, fetchStub)).rejects.toThrow('HTTP 401');
   });

   it('throws when the reply has no usable JSON', async () => {
      const fetchStub = makeFetch(200, makeBody('no json here'));
      await expect(fetchAiSuggestions(makeSettings(), ['I'], [], undefined, fetchStub)).rejects.toThrow('no usable');
   });

});

describe('isAiReady and normalizeAiSettings', () => {

   it('needs both the switch and a key', () => {
      expect([isAiReady(makeSettings()), isAiReady(makeSettings({ apiKey: ' ' })), isAiReady(makeSettings({ enabled: false }))])
         .toEqual([true, false, false]);
   });

   it('defaults the model and turns AI off for bad input', () => {
      expect(normalizeAiSettings('junk')).toEqual({ enabled: false, apiKey: '', model: DEFAULT_AI_MODEL });
   });

});
