import type { Guess } from './builder/engine';

export const WORDS_KEY = 'talk-tiles:words';
export const WORDS_MAX = 2000;

/** One word the person added by spelling or said in a sentence. */
export interface WordEntry {
   /** Lower-case, except "I" forms, as the builder tokens are. */
   word: string;
   count: number;
   /** ISO-8601 time of the last use. */
   lastUsed: string;
}

/** Lower-case word without end punctuation; "?" and other non-words give ''. */
function cleanWord(raw: string): string {
   const word = raw.trim().toLowerCase().replace(/[‘’]/gu, '\'').replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, '');
   return /\p{L}/u.test(word) ? word : '';
}

/**
 * Counts one use of each word. A known word moves to the front with one more
 * use; the oldest words drop off past `max`.
 *
 * @param Date now - time of this use (a parameter, so tests can fix it)
 *
 * @example addWords([], ['Tea', 'tea'], now) // [{ word: 'tea', count: 2, lastUsed: now }]
 */
export function addWords(memory: readonly WordEntry[], words: readonly string[], now: Date, max = WORDS_MAX): WordEntry[] {
   const time = now.toISOString();
   const byWord = new Map(memory.map((entry) => [entry.word, entry]));
   const used: string[] = [];
   for (const word of words.map(cleanWord).filter(Boolean)) {
      byWord.set(word, { word, count: (byWord.get(word)?.count ?? 0) + 1, lastUsed: time });
      used.push(word);
   }
   const fresh = [...new Set(used)].reverse().map((word) => byWord.get(word)!);
   const rest = memory.filter((entry) => !used.includes(entry.word));
   return [...fresh, ...rest].slice(0, max);
}

/**
 * Her own words, most used first; ties go to the latest use.
 *
 * @return string[] - lower-case words
 */
export function rankWords(memory: readonly WordEntry[]): string[] {
   return [...memory]
      .sort((a, b) => (b.count - a.count) || b.lastUsed.localeCompare(a.lastUsed))
      .map((entry) => entry.word);
}

/**
 * Makes sure a word only she uses can show up as a guess: the best of her
 * words that the corpus does not know takes the last guess slot, unless it
 * is there already.
 *
 * @param function isKnown - true when the base corpus has the word
 * @param function toGuess - builds the guess tile for a word
 */
export function addMemoryGuess(
   guesses: readonly Guess[],
   memory: readonly WordEntry[],
   isKnown: (word: string) => boolean,
   toGuess: (word: string) => Guess,
   count: number,
): Guess[] {
   const shown = new Set(guesses.map((guess) => guess.tokens.join(' ')));
   const own = rankWords(memory).find((word) => !isKnown(word) && !shown.has(word));
   if (!own) {
      return guesses.slice(0, count);
   }
   return [...guesses.slice(0, count - 1), toGuess(own)];
}

function toEntry(item: unknown, now: Date): WordEntry | null {
   const record = ((typeof item === 'object') && (item !== null)) ? item as Record<string, unknown> : {};
   const word = (typeof record.word === 'string') ? cleanWord(record.word) : '';
   if (!word) {
      return null;
   }
   const count = (Number.isInteger(record.count) && (Number(record.count) > 0)) ? Number(record.count) : 1;
   const time = (typeof record.lastUsed === 'string') ? Date.parse(record.lastUsed) : Number.NaN;
   return { word, count, lastUsed: Number.isNaN(time) ? now.toISOString() : new Date(time).toISOString() };
}

/** Reads a parsed word list from storage or a backup; bad items are dropped. */
export function parseWordsValue(value: unknown, now: Date): WordEntry[] {
   if (!Array.isArray(value)) {
      return [];
   }
   return value
      .map((item) => toEntry(item, now))
      .filter((item): item is WordEntry => item !== null)
      .slice(0, WORDS_MAX);
}

export function parseWords(text: string | null, now = new Date()): WordEntry[] {
   if (!text) {
      return [];
   }
   try {
      return parseWordsValue(JSON.parse(text), now);
   } catch {
      return [];
   }
}
