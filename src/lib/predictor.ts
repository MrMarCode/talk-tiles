/** Words the local predictor offers when the history has nothing better. */
export const FALLBACK_WORDS = ['want', 'need', 'feel', 'help', 'please', 'more', 'go', 'not'];

export interface Suggestions {
   sentences: string[];
   words: string[];
}

export function toWords(text: string): string[] {
   return text
      .toLowerCase()
      .replace(/[.,!?;:"]/gu, ' ')
      .split(/\s+/u)
      .filter(Boolean);
}

/** Ranks keys by count; ties keep first-seen order (history is newest first). */
function rankCounts(counts: Map<string, number>): string[] {
   return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([word]) => word);
}

/**
 * Next-word guesses from this device's sentence history: words that followed
 * the current last word (bigrams), then the most used words, then fixed fallbacks.
 *
 * @param string[] current - words already in the sentence bar
 * @param string[] history - past sentences, newest first
 * @return string[] - up to `limit` lower-case words, no repeats
 */
export function predictWords(current: readonly string[], history: readonly string[], limit = 6): string[] {
   const last = toWords(current.join(' ')).at(-1);
   const followers = new Map<string, number>();
   const frequent = new Map<string, number>();
   for (const sentence of history) {
      const words = toWords(sentence);
      words.forEach((word, index) => {
         frequent.set(word, (frequent.get(word) ?? 0) + 1);
         if ((index > 0) && (words[index - 1] === last)) {
            followers.set(word, (followers.get(word) ?? 0) + 1);
         }
      });
   }
   const ordered = [...rankCounts(followers), ...rankCounts(frequent), ...FALLBACK_WORDS];
   // toWords lower-cases everything; the pronoun "I" must stay upper-case.
   return [...new Set(ordered)].slice(0, limit).map((word) => ((word === 'i') ? 'I' : word));
}

/**
 * Past sentences that start with what is in the bar now; with an empty bar,
 * the most recent sentences.
 *
 * @example predictSentences(['i', 'want'], ['I want tea.', 'Hello']) // ['I want tea.']
 */
export function predictSentences(current: readonly string[], history: readonly string[], limit = 4): string[] {
   const prefix = toWords(current.join(' ')).join(' ');
   const matches = history.filter((sentence) => {
      const words = toWords(sentence).join(' ');
      return (words.startsWith(prefix) && (words !== prefix));
   });
   return matches.slice(0, limit);
}

export function predictLocal(current: readonly string[], history: readonly string[]): Suggestions {
   return {
      sentences: predictSentences(current, history),
      words: predictWords(current, history),
   };
}
