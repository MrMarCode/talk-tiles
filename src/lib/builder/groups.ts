import { getActiveContent } from '../content';
import type { GroupWord, TileIcon, WordGroup } from '../types';

export type { GroupWord, WordGroup } from '../types';

/** Words per page of an open group: a 6 x 3 grid minus the "Groups" and "More" tiles. */
export const GROUP_PAGE_SIZE = 16;

/** The word groups of the active package. */
export function getWordGroups(): WordGroup[] {
   return getActiveContent().groups;
}

/** Group words with a space, such as "ice cream": the tokenizer keeps each one whole. */
export function getCompoundWords(): string[] {
   return [...new Set(getWordGroups()
      .flatMap((group) => group.words.map((word) => word.label))
      .filter((label) => label.includes(' ')))];
}

/** An open group moves this many of its likely words to the front; the rest keep their places. */
export const GROUP_PROMOTED = 10;

/**
 * Group words with the few likely ones first, so the word she wants is often
 * on page 1. The others keep their order from the package, so they stay where
 * she learned to find them.
 *
 * @param Map probs - lower-case word → probability for the next word
 */
export function rankGroupWords(words: readonly GroupWord[], probs: ReadonlyMap<string, number>): GroupWord[] {
   const promoted = words
      .filter((word) => (probs.get(word.label.toLowerCase()) ?? 0) > 0)
      .sort((a, b) => (probs.get(b.label.toLowerCase()) ?? 0) - (probs.get(a.label.toLowerCase()) ?? 0))
      .slice(0, GROUP_PROMOTED);
   return [...promoted, ...words.filter((word) => !promoted.includes(word))];
}

/**
 * Taps to reach a word through the groups: open the group, page with "More",
 * tap the word. Takes the cheapest group when a word is in more than one.
 *
 * @param string token - lower-case token, see tokenize
 * @param Map probs - next-word probabilities that order the group (none: file order)
 * @return number | null - null when no group has the word
 */
export function findWordCost(token: string, probs: ReadonlyMap<string, number> = new Map()): number | null {
   const costs = getWordGroups().flatMap((group) => {
      const index = rankGroupWords(group.words, probs).findIndex((word) => word.label.toLowerCase() === token);
      return (index < 0) ? [] : [2 + Math.floor(index / GROUP_PAGE_SIZE)];
   });
   return costs.length ? Math.min(...costs) : null;
}

/**
 * Taps to spell a word: open Spell, type letters until the word is in the 5
 * completions, tap it. A word no completion finds costs every letter, then a
 * tap on the typed word.
 *
 * @param function complete - letters → completed lower-case words
 */
export function getSpellCost(token: string, complete: (letters: string) => string[]): number {
   for (let length = 1; length <= token.length; length++) {
      if (complete(token.slice(0, length)).includes(token)) {
         return 1 + length + 1;
      }
   }
   return 1 + token.length + 1;
}

/** Lower-case word → picture, for guesses that match a group word. */
export function getGroupIcons(): Map<string, TileIcon> {
   const map = new Map<string, TileIcon>();
   for (const word of getWordGroups().flatMap((group) => group.words)) {
      if (word.icon && !map.has(word.label.toLowerCase())) {
         map.set(word.label.toLowerCase(), word.icon);
      }
   }
   return map;
}
