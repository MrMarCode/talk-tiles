import type { AiSettings } from './types';
import type { Suggestions } from './predictor';

export const AI_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
export const DEFAULT_AI_MODEL = 'anthropic/claude-haiku-5.5';
export const AI_KEY = 'talk-tiles:ai';
const HISTORY_IN_PROMPT = 10;

export const DEFAULT_AI_SETTINGS: AiSettings = { enabled: false, apiKey: '', model: DEFAULT_AI_MODEL };

interface ChatMessage {
   role: 'system' | 'user';
   content: string;
}

const SYSTEM_PROMPT = [
   'You help a person who talks with an AAC picture board. They tap a few words;',
   'you guess what they want to say.',
   'Reply with JSON only, no prose: {"sentences": [...], "words": [...]}.',
   '"sentences": 3 or 4 short, likely, complete sentences in first person that start from or',
   'build on the tapped words. Plain everyday English, at most 10 words each.',
   '"words": 4 to 6 likely next single words to add after the tapped words.',
].join(' ');

/**
 * Chat messages for one suggestion request: the words in the bar plus the
 * last sentences this person said, so guesses match how they talk.
 */
export function buildMessages(current: readonly string[], history: readonly string[]): ChatMessage[] {
   const recent = history.slice(0, HISTORY_IN_PROMPT);
   const recentText = recent.length ? recent.map((line) => `- ${line}`).join('\n') : '(none yet)';
   return [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: `Recent sentences:\n${recentText}\n\nTapped words: ${current.join(' ')}` },
   ];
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
export function parseAiResponse(body: unknown): Suggestions | null {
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
      words: cleanList(record.words, 6, 30),
   };
   const isEmpty = (result.sentences.length === 0) && (result.words.length === 0);
   return isEmpty ? null : result;
}

export function isAiReady(settings: AiSettings): boolean {
   return settings.enabled && (settings.apiKey.trim() !== '');
}

/**
 * Asks OpenRouter for suggestions. Throws on network, HTTP, or parse errors;
 * the caller falls back to the local predictor.
 */
export async function fetchAiSuggestions(
   settings: AiSettings,
   current: readonly string[],
   history: readonly string[],
   signal?: AbortSignal,
   fetchImpl: typeof fetch = fetch,
): Promise<Suggestions> {
   const res = await fetchImpl(AI_ENDPOINT, {
      method: 'POST',
      signal,
      headers: {
         'Authorization': `Bearer ${settings.apiKey.trim()}`,
         'Content-Type': 'application/json',
         'X-Title': 'Talk Tiles',
      },
      body: JSON.stringify({
         model: settings.model.trim() || DEFAULT_AI_MODEL,
         messages: buildMessages(current, history),
         max_tokens: 300,
         temperature: 0.3,
      }),
   });
   if (!res.ok) {
      throw new Error(`OpenRouter request failed: HTTP ${res.status}`);
   }
   const suggestions = parseAiResponse(await res.json());
   if (!suggestions) {
      throw new Error('OpenRouter reply had no usable suggestions');
   }
   return suggestions;
}

export function normalizeAiSettings(raw: unknown): AiSettings {
   const src = ((typeof raw === 'object') && (raw !== null)) ? raw as Record<string, unknown> : {};
   return {
      enabled: src.enabled === true,
      apiKey: (typeof src.apiKey === 'string') ? src.apiKey.trim() : '',
      model: ((typeof src.model === 'string') && src.model.trim()) ? src.model.trim() : DEFAULT_AI_MODEL,
   };
}
