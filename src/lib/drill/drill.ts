import { getActiveContent } from '../content';
import { tokenize } from '../builder/engine';
import type { FollowUps } from '../types';

export type { FollowUps } from '../types';

export interface Alternative {
   text: string;
   kind: 'similar' | 'contrast';
}

/** Alternatives after Speak: 4 fill the guess row with large tiles. */
export const ALTERNATIVE_COUNT = 4;
/** The longest antonym key, in words: "don't want" is 2. */
const ANTONYM_WORDS_MAX = 3;

function getKey(text: string): string {
   return tokenize(text).join(' ');
}

/** Lower-case words without the punctuation at their ends, for antonym lookups. */
function toPlain(word: string): string {
   return word.toLowerCase().replace(/[‘’]/gu, '\'').replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, '');
}

/**
 * Both directions of an antonym map: "hot" → "cold" also gives "cold" → "hot".
 * An entry written in the map wins over one only reversed.
 */
export function getAntonymLookup(antonyms: Readonly<Record<string, string>>): Map<string, string> {
   const lookup = new Map<string, string>();
   for (const [key, value] of Object.entries(antonyms)) {
      if (!lookup.has(value.toLowerCase())) {
         lookup.set(value.toLowerCase(), key.toLowerCase());
      }
   }
   for (const [key, value] of Object.entries(antonyms)) {
      lookup.set(key.toLowerCase(), value.toLowerCase());
   }
   return lookup;
}

/**
 * Sentences with one word (or short phrase) swapped for its antonym, one per
 * match. Matches go left to right, longest first, and do not overlap, so
 * "don't like" swaps whole and its "like" does not swap again.
 *
 * @param string text - the spoken sentence
 * @param Record antonyms - word → opposite word; looked up in both directions
 * @return string[] - one sentence per swapped word, in sentence order
 *
 * @example getAntonymSwaps('I feel hot', { hot: 'cold' }) // ['I feel cold']
 */
export function getAntonymSwaps(text: string, antonyms: Readonly<Record<string, string>>): string[] {
   const lookup = getAntonymLookup(antonyms);
   const words = text.trim().split(/\s+/u).filter(Boolean);
   const plain = words.map(toPlain);
   const swaps: string[] = [];
   let index = 0;
   while (index < words.length) {
      const size = [ANTONYM_WORDS_MAX, 2, 1]
         .find((length) => (index + length <= words.length) && lookup.has(plain.slice(index, index + length).join(' '))) ?? 0;
      if (!size) {
         index++;
         continue;
      }
      const opposite = lookup.get(plain.slice(index, index + size).join(' '))!;
      const tail = words[index + size - 1].match(/[^\p{L}\p{N}']+$/u)?.[0] ?? '';
      const isCapital = (index === 0) && /^\p{Lu}/u.test(words[0]) && (plain[0] !== 'i');
      const swapped = isCapital ? `${opposite[0].toUpperCase()}${opposite.slice(1)}` : opposite;
      swaps.push([...words.slice(0, index), `${swapped}${tail}`, ...words.slice(index + size)].join(' '));
      index += size;
   }
   return swaps;
}

/**
 * Alternatives without AI. Similar: hand-written ones, then her past sentences
 * and corpus sentences that start with the same 2 words. Contrast: hand-written
 * ones, then antonym swaps. A sentence never shows on both sides, and never
 * repeats the spoken one.
 *
 * @param string text - the spoken sentence
 * @param string[] history - her past sentences, newest first
 *
 * @example getLocalFollowUps('I feel hot', []).contrast // ['I feel cold']
 */
export function getLocalFollowUps(text: string, history: readonly string[]): FollowUps {
   const content = getActiveContent();
   const key = getKey(text);
   const words = key.split(' ');
   const stem = words.slice(0, 2).join(' ');
   const handWritten = content.followUps[text] ?? { similar: [], contrast: [] };
   const sameStart = [...history, ...content.sentences]
      .filter((line) => (words.length >= 2) && getKey(line).startsWith(`${stem} `));
   const unique = (list: string[]) => [...new Map(list.map((line) => [getKey(line), line])).values()]
      .filter((line) => getKey(line) !== key);
   const contrast = unique([...handWritten.contrast, ...getAntonymSwaps(text, content.antonyms)]);
   const contrastKeys = new Set(contrast.map(getKey));
   const similar = unique([...handWritten.similar, ...sameStart]).filter((line) => !contrastKeys.has(getKey(line)));
   return { similar, contrast };
}

/**
 * The 4 alternative tiles: 2 similar and 2 contrast. When one side has fewer
 * than 2, the other side fills the gap.
 */
export function pickAlternatives(followUps: FollowUps): Alternative[] {
   const similar = followUps.similar.map((text): Alternative => ({ text, kind: 'similar' }));
   const contrast = followUps.contrast.map((text): Alternative => ({ text, kind: 'contrast' }));
   const half = ALTERNATIVE_COUNT / 2;
   const first = [...similar.slice(0, half), ...contrast.slice(0, half)];
   const rest = [...similar.slice(half), ...contrast.slice(half)];
   return [...first, ...rest].slice(0, ALTERNATIVE_COUNT);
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
 * Reads AI alternatives from a chat completion body. Takes the outermost {...},
 * since models sometimes wrap JSON in prose or a code fence.
 *
 * @return FollowUps | null - null without at least ALTERNATIVE_COUNT usable sentences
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
      const parsed = JSON.parse(content.slice(start, end + 1)) as { similar?: unknown; contrast?: unknown };
      const result = { similar: cleanSentences(parsed.similar), contrast: cleanSentences(parsed.contrast) };
      return ((result.similar.length + result.contrast.length) >= ALTERNATIVE_COUNT) ? result : null;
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
