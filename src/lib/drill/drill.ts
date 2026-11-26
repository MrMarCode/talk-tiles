import { getActiveContent } from '../content';
import { tokenize } from '../builder/engine';
import type { FollowUps, Starter } from '../types';

export type { FollowUps, Starter } from '../types';

export interface Suggestion {
   text: string;
   kind: 'detail' | 'change' | 'topic';
}

/** Suggestions per screen: 4 fill the panel as a 2 x 2 grid of very large tiles. */
export const DRILL_COUNT = 4;
export const RECENT_ID = 'recent';
/** "Said before" shows this many of her latest sentences. */
const RECENT_MAX = 12;

/** The sentence topics of the active package. */
export function getStarters(): Starter[] {
   return getActiveContent().starters;
}

/** The sentences of a topic. "Said before" lists her latest sentences. */
export function getStarterSentences(starter: Starter, history: readonly string[]): string[] {
   return (starter.id === RECENT_ID) ? history.slice(0, RECENT_MAX) : starter.sentences;
}

function getKey(text: string): string {
   return tokenize(text).join(' ');
}

/**
 * Follow-ups without AI. Hand-written ones come first. Her own past sentences
 * fill the gaps: ones that start with this sentence add detail, and ones that
 * start with the same 2 words change it. The other sentences on the screen
 * she came from fill the rest of "change".
 *
 * @param string text - the picked sentence
 * @param string[] siblings - the sentences shown next to it
 * @param string[] history - her past sentences, newest first
 *
 * @example getLocalFollowUps('I need help', [], []).detail[0] // 'I need help getting up'
 */
export function getLocalFollowUps(text: string, siblings: readonly string[], history: readonly string[]): FollowUps {
   const key = getKey(text);
   const words = key.split(' ');
   const stem = words.slice(0, 2).join(' ');
   const handWritten = getActiveContent().followUps[text] ?? { detail: [], change: [] };
   const pastLonger = history.filter((line) => {
      const lineKey = getKey(line);
      return lineKey.startsWith(`${key} `) && (lineKey !== key);
   });
   const pastSameStart = history.filter((line) => (words.length >= 2) && getKey(line).startsWith(`${stem} `) && (getKey(line) !== key));
   const unique = (list: string[]) => [...new Map(list.map((line) => [getKey(line), line])).values()]
      .filter((line) => getKey(line) !== key);
   const detail = unique([...handWritten.detail, ...pastLonger]);
   const detailKeys = new Set(detail.map(getKey));
   const change = unique([...handWritten.change, ...pastSameStart, ...siblings]).filter((line) => !detailKeys.has(getKey(line)));
   return { detail, change };
}

/**
 * The 4 tiles for a picked sentence: 2 that add detail and 2 that change it.
 * When one side has fewer than 2, the other side fills the gap.
 */
export function pickFour(followUps: FollowUps): Suggestion[] {
   const detail = followUps.detail.map((text): Suggestion => ({ text, kind: 'detail' }));
   const change = followUps.change.map((text): Suggestion => ({ text, kind: 'change' }));
   const half = DRILL_COUNT / 2;
   const first = [...detail.slice(0, half), ...change.slice(0, half)];
   const rest = [...detail.slice(half), ...change.slice(half)];
   return [...first, ...rest].slice(0, DRILL_COUNT);
}

function cleanSentences(value: unknown): string[] {
   if (!Array.isArray(value)) {
      return [];
   }
   return value
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter((item) => (item.length > 0) && (item.length <= 80));
}

/**
 * Reads AI follow-ups from a chat completion body. Takes the outermost {...},
 * since models sometimes wrap JSON in prose or a code fence.
 *
 * @return FollowUps | null - null without at least DRILL_COUNT usable sentences
 */
export function parseFollowUps(body: unknown): FollowUps | null {
   const content = (body as { choices?: { message?: { content?: unknown } }[] })?.choices?.[0]?.message?.content;
   if (typeof content !== 'string') {
      return null;
   }
   const start = content.indexOf('{');
   const end = content.lastIndexOf('}');
   if ((start < 0) || (end <= start)) {
      return null;
   }
   try {
      const parsed = JSON.parse(content.slice(start, end + 1)) as { detail?: unknown; change?: unknown };
      const result = { detail: cleanSentences(parsed.detail), change: cleanSentences(parsed.change) };
      return ((result.detail.length + result.change.length) >= DRILL_COUNT) ? result : null;
   } catch {
      return null;
   }
}

/** Words too general to picture a sentence: "I need water" should show water, not "need". */
const GENERAL_WORDS = new Set([
   'i', 'you', 'me', 'my', 'your', 'we', 'it', 'a', 'an', 'the', 'to', 'is', 'am', 'are', 'be', 'and', 'of', 'for',
   'with', 'in', 'on', 'at', 'so', 'very', 'please', 'can', 'may', 'do', 'did', 'will', 'want', 'need', 'let\'s',
   'some', 'this', 'that', 'now', 'today', 'again', 'more', 'too', 'all', 'much', '?', 'i\'m', 'it\'s',
   // Direction words have abstract pictures (a dot above a line for "up").
   'up', 'down', 'out', 'off', 'get', 'getting',
]);

/**
 * The word whose picture stands for the sentence: the last specific word with
 * a picture, else the last word with a picture at all.
 *
 * @param function hasIcon - true when a lower-case word has a picture
 * @return string | null - lower-case token, null when no word has a picture
 *
 * @example getIconWord('I need water', (word) => word !== 'i') // 'water'
 */
export function getIconWord(text: string, hasIcon: (word: string) => boolean): string | null {
   const tokens = tokenize(text).reverse().filter(hasIcon);
   return tokens.find((token) => !GENERAL_WORDS.has(token)) ?? tokens[0] ?? null;
}
