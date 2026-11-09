export const HISTORY_KEY = 'talk-tiles:history';
export const HISTORY_MAX = 50;

/**
 * Adds a sentence to the front of the history. A repeat moves to the front
 * instead of filling the list with copies.
 *
 * @example addToHistory(['b', 'a'], 'a') // ['a', 'b']
 */
export function addToHistory(history: readonly string[], sentence: string, max = HISTORY_MAX): string[] {
   const text = sentence.trim();
   if (!text) {
      return [...history];
   }
   const rest = history.filter((item) => item.toLowerCase() !== text.toLowerCase());
   return [text, ...rest].slice(0, max);
}

export function parseHistory(text: string | null): string[] {
   if (!text) {
      return [];
   }
   try {
      const parsed: unknown = JSON.parse(text);
      if (!Array.isArray(parsed)) {
         return [];
      }
      return parsed
         .filter((item): item is string => (typeof item === 'string') && (item.trim() !== ''))
         .slice(0, HISTORY_MAX);
   } catch {
      return [];
   }
}
