import type { AiSettings } from './types';
import type { Suggestions } from './predictor';
import { getActiveContent } from './content';
import { parseFollowUps } from './drill/drill';
import { readApiKey } from './secrets';
import type { FollowUps } from './types';

export const DEFAULT_AI_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
export const DEFAULT_AI_MODEL = 'anthropic/claude-haiku-5.5';
export const AI_SETTINGS_KEY = 'talk-tiles:ai';
const HISTORY_IN_PROMPT = 10;
export const WORD_PAGE_MAX = 30;

/** AI is off until someone turns it on and saves a key on the device. */
export const DEFAULT_AI_SETTINGS: AiSettings = { enabled: false, model: DEFAULT_AI_MODEL, endpoint: DEFAULT_AI_ENDPOINT };

interface ChatMessage {
   role: 'system' | 'user';
   content: string;
}

const ABOUT_BOARD = [
   'You help a person who talks with an AAC picture board. They tap a few words;',
   'you guess what they want to say.',
].join(' ');

/** The generic start of every prompt, plus the package's text about the person. */
function getAboutUser(): string {
   return [ABOUT_BOARD, getActiveContent().aboutUser].filter(Boolean).join(' ');
}

function getSystemPrompt(): string {
   return [
      getAboutUser(),
      'Reply with JSON only, no prose: {"sentences": [...], "words": [...]}.',
      '"sentences": 3 or 4 short, likely, complete sentences in first person that start from or',
      'build on the tapped words. Plain everyday English, at most 10 words each.',
      '"words": 4 to 6 likely next single words to add after the tapped words.',
   ].join(' ');
}

/**
 * Checks an endpoint typed in Settings. The key goes in its header, so only
 * https is allowed; http only for localhost, for a local test server.
 *
 * @return string | null - the URL, or null when it is not allowed
 *
 * @example normalizeEndpoint('http://localhost:8080/v1') // 'http://localhost:8080/v1'
 */
export function normalizeEndpoint(raw: unknown): string | null {
   if (typeof raw !== 'string') {
      return null;
   }
   let url: URL;
   try {
      url = new URL(raw.trim());
   } catch {
      return null;
   }
   const isLocal = (url.protocol === 'http:') && ['localhost', '127.0.0.1'].includes(url.hostname);
   return ((url.protocol === 'https:') || isLocal) ? url.href : null;
}

/**
 * Chat messages for one suggestion request: the words in the bar plus the
 * last sentences this person said, so guesses match how they talk.
 */
export function buildMessages(current: readonly string[], history: readonly string[]): ChatMessage[] {
   const recent = history.slice(0, HISTORY_IN_PROMPT);
   const recentText = recent.length ? recent.map((line) => `- ${line}`).join('\n') : '(none yet)';
   return [
      { role: 'system', content: getSystemPrompt() },
      { role: 'user', content: `Recent sentences:\n${recentText}\n\nTapped words: ${current.join(' ')}` },
   ];
}

function getWordPrompt(count: number): string {
   return [
      getAboutUser(),
      'Reply with JSON only, no prose: {"words": [...]}.',
      `"words": the ${count} most likely next single words after the tapped words, most likely first.`,
      'With no tapped words, give the most likely first words of a sentence.',
      'Lower case, except "I" and names.',
   ].join(' ');
}

/** Chat messages for the word page: like buildMessages, but asks for words only. */
export function buildWordMessages(current: readonly string[], history: readonly string[], count: number): ChatMessage[] {
   const [, user] = buildMessages(current, history);
   return [{ role: 'system', content: getWordPrompt(count) }, user];
}

function cleanList(value: unknown, limit: number, maxLength: number): string[] {
   if (!Array.isArray(value)) {
      return [];
   }
   const items = value
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter((item) => (item.length > 0) && (item.length <= maxLength));
   return [...new Set(items)].slice(0, limit);
}

/**
 * Reads suggestions from a chat completion body. Models sometimes wrap the
 * JSON in prose or a code fence, so this takes the outermost {...} in the text.
 *
 * @return Suggestions | null - null when the reply has no usable JSON
 */
export function parseAiResponse(body: unknown, wordLimit = 6): Suggestions | null {
   const content = (body as { choices?: { message?: { content?: unknown } }[] })?.choices?.[0]?.message?.content;
   if (typeof content !== 'string') {
      return null;
   }
   const start = content.indexOf('{');
   const end = content.lastIndexOf('}');
   if ((start < 0) || (end <= start)) {
      return null;
   }
   let parsed: unknown;
   try {
      parsed = JSON.parse(content.slice(start, end + 1));
   } catch {
      return null;
   }
   const record = parsed as { sentences?: unknown; words?: unknown };
   const result = {
      sentences: cleanList(record.sentences, 4, 120),
      words: cleanList(record.words, wordLimit, 30),
   };
   const isEmpty = (result.sentences.length === 0) && (result.words.length === 0);
   return isEmpty ? null : result;
}

/** @param boolean hasKey - from secrets.hasApiKey; components never see the key itself */
export function isAiReady(settings: AiSettings, hasKey: boolean): boolean {
   return settings.enabled && hasKey && (normalizeEndpoint(settings.endpoint) !== null);
}

/** Reads the key at request time, so it never sits in Vue state. Tests pass their own reader. */
export type KeyReader = () => string;

async function postChat(
   settings: AiSettings,
   messages: ChatMessage[],
   maxTokens: number,
   signal: AbortSignal | undefined,
   fetchImpl: typeof fetch,
   readKey: KeyReader,
): Promise<unknown> {
   const endpoint = normalizeEndpoint(settings.endpoint);
   const key = readKey();
   if (!endpoint || !key) {
      throw new Error('AI request skipped: no key or no valid endpoint');
   }
   const res = await fetchImpl(endpoint, {
      method: 'POST',
      signal,
      headers: {
         'Authorization': `Bearer ${key}`,
         'Content-Type': 'application/json',
         'X-Title': 'Talk Tiles',
      },
      body: JSON.stringify({
         model: settings.model.trim() || DEFAULT_AI_MODEL,
         messages,
         max_tokens: maxTokens,
         temperature: 0.3,
      }),
   });
   if (!res.ok) {
      throw new Error(`AI request failed: HTTP ${res.status}`);
   }
   return res.json();
}

/**
 * Asks the AI for suggestions. Throws on network, HTTP, or parse errors; the
 * caller falls back to the local predictor.
 */
export async function fetchAiSuggestions(
   settings: AiSettings,
   current: readonly string[],
   history: readonly string[],
   signal?: AbortSignal,
   fetchImpl: typeof fetch = fetch,
   readKey: KeyReader = readApiKey,
): Promise<Suggestions> {
   const body = await postChat(settings, buildMessages(current, history), 300, signal, fetchImpl, readKey);
   const suggestions = parseAiResponse(body);
   if (!suggestions) {
      throw new Error('AI reply had no usable suggestions');
   }
   return suggestions;
}

/**
 * Asks the AI for the `count` most likely next words, for the word page.
 * Throws like fetchAiSuggestions; the caller falls back to local words.
 */
export async function fetchAiWords(
   settings: AiSettings,
   current: readonly string[],
   history: readonly string[],
   count: number,
   signal?: AbortSignal,
   fetchImpl: typeof fetch = fetch,
   readKey: KeyReader = readApiKey,
): Promise<string[]> {
   const limit = Math.min(count, WORD_PAGE_MAX);
   const body = await postChat(settings, buildWordMessages(current, history, limit), 400, signal, fetchImpl, readKey);
   const words = parseAiResponse(body, limit)?.words ?? [];
   if (!words.length) {
      throw new Error('AI reply had no usable words');
   }
   return words;
}

/** Ignores an `apiKey` field: storage.migrateStorage moves an old one to the key store. */
export function normalizeAiSettings(raw: unknown): AiSettings {
   const src = ((typeof raw === 'object') && (raw !== null)) ? raw as Record<string, unknown> : {};
   return {
      enabled: (typeof src.enabled === 'boolean') ? src.enabled : DEFAULT_AI_SETTINGS.enabled,
      model: ((typeof src.model === 'string') && src.model.trim()) ? src.model.trim() : DEFAULT_AI_MODEL,
      endpoint: normalizeEndpoint(src.endpoint) ?? DEFAULT_AI_ENDPOINT,
   };
}

function getFollowUpPrompt(): string {
   return [
      getAboutUser(),
      'On the Sentences page they pick a full short sentence, then refine it.',
      'Reply with JSON only, no prose: {"detail": [...], "change": [...]}.',
      '"detail": 3 more specific versions of the picked sentence (add who, what, when, how).',
      '"change": 3 sentences with the same kind of thought but a different subject or object,',
      'or a different way to say it.',
      'First person, plain everyday English, at most 9 words each. Match how they talk in their recent sentences.',
   ].join(' ');
}

/**
 * Chat messages for the follow-ups of a picked sentence: the sentence, the
 * path that led to it, and the last sentences this person said.
 */
export function buildFollowUpMessages(text: string, path: readonly string[], history: readonly string[]): ChatMessage[] {
   const recent = history.slice(0, HISTORY_IN_PROMPT);
   const recentText = recent.length ? recent.map((line) => `- ${line}`).join('\n') : '(none yet)';
   return [
      { role: 'system', content: getFollowUpPrompt() },
      { role: 'user', content: `Recent sentences:\n${recentText}\n\nPath: ${path.join(' > ')}\nPicked sentence: ${text}` },
   ];
}

/**
 * Asks the AI for follow-ups of a picked sentence. Throws on network, HTTP,
 * or parse errors; the caller falls back to the local follow-ups.
 */
export async function fetchAiFollowUps(
   settings: AiSettings,
   text: string,
   path: readonly string[],
   history: readonly string[],
   signal?: AbortSignal,
   fetchImpl: typeof fetch = fetch,
   readKey: KeyReader = readApiKey,
): Promise<FollowUps> {
   const body = await postChat(settings, buildFollowUpMessages(text, path, history), 400, signal, fetchImpl, readKey);
   const followUps = parseFollowUps(body);
   if (!followUps) {
      throw new Error('AI reply had no usable follow-ups');
   }
   return followUps;
}
