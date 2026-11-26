import type { HistoryEntry } from './types';

export const HISTORY_KEY = 'talk-tiles:history';
export const HISTORY_MAX = 500;

/**
 * Adds a sentence to the front of the history. A repeat moves to the front and
 * counts one more use, instead of filling the list with copies.
 *
 * @param Date now - time of this use (a parameter, so tests can fix it)
 *
 * @example addToHistory([b, a], 'a', now) // [{ text: 'a', count: 2, lastUsed: now }, b]
 */
export function addToHistory(history: readonly HistoryEntry[], sentence: string, now: Date, max = HISTORY_MAX): HistoryEntry[] {
   const text = sentence.trim();
   if (!text) {
      return [...history];
   }
   const old = history.find((item) => item.text.toLowerCase() === text.toLowerCase());
   const rest = history.filter((item) => item !== old);
   return [{ text, count: (old?.count ?? 0) + 1, lastUsed: now.toISOString() }, ...rest].slice(0, max);
}

/** The sentences, newest first: what the predictors take. */
export function getHistoryTexts(history: readonly HistoryEntry[]): string[] {
   return history.map((item) => item.text);
}

function toEntry(item: unknown, now: Date): HistoryEntry | null {
   // Before entries, the history was a list of strings; their use time is unknown.
   if (typeof item === 'string') {
      return item.trim() ? { text: item.trim(), count: 1, lastUsed: now.toISOString() } : null;
   }
   const record = ((typeof item === 'object') && (item !== null)) ? item as Record<string, unknown> : {};
   const text = (typeof record.text === 'string') ? record.text.trim() : '';
   if (!text) {
      return null;
   }
   const count = Number.isInteger(record.count) && (Number(record.count) > 0) ? Number(record.count) : 1;
   const time = (typeof record.lastUsed === 'string') ? Date.parse(record.lastUsed) : Number.NaN;
   return { text, count, lastUsed: Number.isNaN(time) ? now.toISOString() : new Date(time).toISOString() };
}

/** Reads a parsed history list; old string lists become entries. */
export function parseHistoryValue(value: unknown, now: Date): HistoryEntry[] {
   if (!Array.isArray(value)) {
      return [];
   }
   return value
      .map((item) => toEntry(item, now))
      .filter((item): item is HistoryEntry => item !== null)
      .slice(0, HISTORY_MAX);
}

export function parseHistory(text: string | null, now = new Date()): HistoryEntry[] {
   if (!text) {
      return [];
   }
   try {
      return parseHistoryValue(JSON.parse(text), now);
   } catch {
      return [];
   }
}
