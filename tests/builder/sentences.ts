import { completeWord, getWordProbs, getGuesses, tokenize, type Guess } from '../../src/lib/builder/engine';
import { findWordCost, getSpellCost, getWordGroups } from '../../src/lib/builder/groups';

const GROUP_WORDS = getWordGroups().flatMap((group) => group.words.map((word) => word.label));

/**
 * Sentences a person might want to say, written before the base corpus and
 * kept out of it, so the scores show how the board does on new sentences.
 */
export const TEST_SENTENCES = [
   // Feelings
   'I feel tired today',
   'I am in pain',
   'I feel much better now',
   'I am happy to see you',
   'I am worried about my family',
   'I feel lonely sometimes',
   // Needs
   'Can you help me sit up please?',
   'I need some water',
   'I want to go outside',
   // Conversation
   'How are you doing today?',
   'Thank you for coming to visit me',
   'I missed you',
   'Tell me about your week',
   'I love you so much',
   'That makes me laugh',
   // Questions for someone
   'What did you do today?',
   'When are you coming back?',
   'How is your family?',
   'Can you read me a book?',
   'Who is coming on Sunday?',
   // Topics
   'I want to talk about the future',
   'Did you see the news today?',
   // Daily life
   'I want to watch TV tonight',
   'Please turn on the light',
   'Can you open the window please?',
   'I want to go to bed now',
   'I would like some coffee',
   'The weather is good today',
   'The rain is cold',
   'Can we go for a walk later?',
   'I need my blanket now',
   'Can you help me with my phone?',
   'I need a blanket please',
   'I want ice cream',
   'Let\'s sit in the living room',
   // Family and care
   'I want to call my daughter',
   'My son is coming tomorrow',
   'My grandchildren are coming',
   'The nurse is very funny',
   'The doctor called today',
   'Thank you for the cake',
   // Fun
   'Let\'s play a game together',
   'I want to listen to the radio',
   'Can we look at the photos?',
   'The movie was funny',
   'I feel better after my rest',
   // Hobbies
   'I would like to do a puzzle',
   'Let\'s watch a movie together',
   'I want to sit in the garden',
   // Music
   'Please play some music',
];

/**
 * Written after the first run, before any tuning, and never used to tune the
 * corpus: the honest score for sentences the board has not seen.
 */
export const HOLDOUT_SENTENCES = [
   'I feel sleepy now',
   'My back hurts today',
   'Can you sit next to me?',
   'How was your weekend?',
   'I want to hear the news',
   'My family never leaves me',
   'Please call my sister',
   'When is the next visit?',
   'I want to read my book',
   'Did the doctor call?',
   'I am thankful for my friends',
   'Let us sing a song together',
   'I want to watch the birds',
   'Can you show me the new video?',
   'I like to listen to the piano',
   'My friends visited me',
   'Tell me about the movie',
   'I want to write to my friend',
   'Is it cold today?',
   'Thank you for reading with me',
];

export interface Cost {
   sentence: string;
   taps: number;
   words: number;
   fromGuess: number;
   /** Words in no group: she must spell them. */
   spelled: string[];
}

/**
 * Simulates a user who scans the 5 guesses first: a guess that matches the
 * next words costs 1 tap (the longest match wins). Otherwise the word comes
 * from a group: 1 tap to open the group, 1 per "More" page, 1 for the word.
 * An open group shows its likely words first, as the app does. When spelling
 * is cheaper (or the word is in no group), she spells it with completions.
 */
export type GuessFn = (prefix: string[], history: readonly string[]) => Guess[] | Promise<Guess[]>;

const localGuesses: GuessFn = (prefix, history) => getGuesses(prefix, history);

export async function countTaps(sentence: string, history: readonly string[], guessFn: GuessFn = localGuesses): Promise<Cost> {
   const tokens = tokenize(sentence);
   const cost: Cost = { sentence, taps: 0, words: tokens.length, fromGuess: 0, spelled: [] };
   let index = 0;
   while (index < tokens.length) {
      const guesses = await guessFn(tokens.slice(0, index), history);
      const matches = guesses
         .map((guess) => guess.tokens)
         .filter((words) => words.every((word, offset) => tokens[index + offset] === word));
      const longest = Math.max(0, ...matches.map((words) => words.length));
      if (longest > 0) {
         cost.taps += 1;
         cost.fromGuess += longest;
         index += longest;
         continue;
      }
      const prefix = tokens.slice(0, index);
      const groupCost = findWordCost(tokens[index], getWordProbs(prefix, history));
      const complete = (letters: string) => completeWord(letters, prefix, history, GROUP_WORDS).map((guess) => guess.tokens[0]);
      const spellCost = getSpellCost(tokens[index], complete);
      if (groupCost === null) {
         cost.spelled.push(tokens[index]);
      }
      cost.taps += Math.min(groupCost ?? Infinity, spellCost);
      index += 1;
   }
   return cost;
}

export function summarize(costs: Cost[]) {
   const taps = costs.reduce((sum, cost) => sum + cost.taps, 0);
   const words = costs.reduce((sum, cost) => sum + cost.words, 0);
   const fromGuess = costs.reduce((sum, cost) => sum + cost.fromGuess, 0);
   return {
      tapsPerSentence: Number((taps / costs.length).toFixed(2)),
      tapsPerWord: Number((taps / words).toFixed(2)),
      wordsFromGuesses: `${Math.round((fromGuess / words) * 100)}%`,
      worst: [...costs].sort((a, b) => (b.taps / b.words) - (a.taps / a.words)).slice(0, 5)
         .map((cost) => `${cost.taps} taps / ${cost.words} words: ${cost.sentence}`),
   };
}

/** History as the app keeps it: newest first, as if the person said the other sentences before. */
export function getHistoryWithout(sentence: string, size: number): string[] {
   return TEST_SENTENCES.filter((item) => item !== sentence).slice(0, size);
}
