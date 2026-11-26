import { getActiveContent, getContentVersion } from '../content';
import { getCompoundWords } from './groups';

/** One guess tile. More than one token means a multi-word guess, offered only when sure. */
export interface Guess {
   /** Lower-case tokens, the form the model counts. */
   tokens: string[];
   /** Display text, e.g. "ice cream" or "I'm". */
   label: string;
   source: 'base' | 'history';
}

export const GUESS_COUNT = 5;
const START = '<s>';
const END = '</s>';
/** Stupid backoff: a shorter context counts less than a longer one that matched. */
const BACKOFF = 0.4;
/**
 * Past sentences never decide more than this share of a guess, so a history
 * full of one topic can not push general words off the board.
 */
const HISTORY_SHARE_MAX = 0.45;
/** The history share grows to its max once this many sentences are kept. */
const HISTORY_FULL_AT = 8;
/** Newer sentences count more: each older one counts this much of the one before. */
const HISTORY_DECAY = 0.92;
/** History weight is half its max when the history saw the context this often. */
const HISTORY_EVIDENCE_HALF = 1;
/** A multi-word guess needs each next word at least this likely... */
const SURE_PROB = 0.6;
/** ...and seen at least this often in the base corpus. */
const SURE_MIN_COUNT = 3;
const PHRASE_MAX = 6;

type Counts = Map<string, Map<string, number>>;

interface Model {
   counts: Counts;
   totals: Map<string, number>;
}

/** Models and lookups built from the active package; rebuilt when it changes (see content.ts). */
interface Cache {
   version: number;
   compounds: string[][];
   baseModel: Model | null;
   displayForms: Map<string, string> | null;
}

let cache: Cache | null = null;

function getCache(): Cache {
   const version = getContentVersion();
   if (cache?.version !== version) {
      const compounds = getCompoundWords()
         .map((phrase) => phrase.toLowerCase().split(' '))
         .sort((a, b) => b.length - a.length);
      cache = { version, compounds, baseModel: null, displayForms: null };
   }
   return cache;
}

/**
 * Splits text into lower-case tokens. Keeps "?" as its own token, keeps
 * "example.org" and "Sam's" whole, and joins known compounds such as
 * "living room" into one token, so one tile gives the whole compound.
 *
 * @example tokenize('Is the living room warm?') // ['is', 'the', 'living room', 'warm', '?']
 */
export function tokenize(text: string): string[] {
   const words = text
      .toLowerCase()
      .replace(/[‘’]/gu, '\'')
      .replace(/\?/gu, ' ? ')
      .replace(/[.,!;:"](?=\s|$)/gu, ' ')
      .split(/\s+/u)
      .filter(Boolean);
   const compounds = getCache().compounds;
   const tokens: string[] = [];
   let index = 0;
   while (index < words.length) {
      const compound = compounds.find((parts) => parts.every((part, offset) => words[index + offset] === part));
      const size = compound?.length ?? 1;
      tokens.push(words.slice(index, index + size).join(' '));
      index += size;
   }
   return tokens;
}

function addCount(model: Model, context: string, word: string, weight: number): void {
   const next = model.counts.get(context) ?? new Map<string, number>();
   next.set(word, (next.get(word) ?? 0) + weight);
   model.counts.set(context, next);
   model.totals.set(context, (model.totals.get(context) ?? 0) + weight);
}

/** Counts each word after its 2-word, 1-word, and empty context. */
function addSentence(model: Model, tokens: readonly string[], weight: number): void {
   const seq = [START, START, ...tokens, END];
   for (let index = 2; index < seq.length; index++) {
      addCount(model, '', seq[index], weight);
      addCount(model, seq[index - 1], seq[index], weight);
      addCount(model, `${seq[index - 2]} ${seq[index - 1]}`, seq[index], weight);
   }
}

function buildModel(sentences: readonly string[], getWeight: (index: number) => number): Model {
   const model: Model = { counts: new Map(), totals: new Map() };
   sentences.forEach((sentence, index) => addSentence(model, tokenize(sentence), getWeight(index)));
   return model;
}

function getBaseModel(): Model {
   const current = getCache();
   current.baseModel ??= buildModel(getActiveContent().sentences, () => 1);
   return current.baseModel;
}

function getContexts(prefix: readonly string[]): string[] {
   const seq = [START, START, ...prefix];
   const last = seq.at(-1)!;
   return [`${seq.at(-2)} ${last}`, last, ''];
}

/**
 * Next-word probabilities with stupid backoff: the longest context that saw a
 * word decides its score. Scores are normalized to sum to 1.
 */
function getDistribution(model: Model, prefix: readonly string[]): Map<string, number> {
   const scores = new Map<string, number>();
   getContexts(prefix).forEach((context, level) => {
      const next = model.counts.get(context);
      const total = model.totals.get(context) ?? 0;
      if (!next || (total === 0)) {
         return;
      }
      const factor = BACKOFF ** level;
      for (const [word, count] of next) {
         if (!scores.has(word)) {
            scores.set(word, factor * (count / total));
         }
      }
   });
   const sum = [...scores.values()].reduce((acc, value) => acc + value, 0);
   return new Map([...scores].map(([word, score]) => [word, (sum > 0) ? score / sum : 0]));
}

/** Blends base and history so that history helps but never takes over. */
function blend(base: Map<string, number>, history: Map<string, number>, share: number): Map<string, number> {
   const words = new Set([...base.keys(), ...history.keys()]);
   return new Map([...words].map((word) => [word, ((1 - share) * (base.get(word) ?? 0)) + (share * (history.get(word) ?? 0))]));
}

/**
 * How much the history decides for this context. It grows with the history
 * size and with how often the history saw this context: a context she never
 * used gets almost no history weight, so the base guesses stay.
 */
function getHistoryShare(model: Model, prefix: readonly string[], historyCount: number): number {
   const [trigram, bigram] = getContexts(prefix);
   const evidence = (model.totals.get(trigram) ?? 0) + (0.5 * (model.totals.get(bigram) ?? 0));
   const sizeFactor = Math.min(1, historyCount / HISTORY_FULL_AT);
   return HISTORY_SHARE_MAX * sizeFactor * (evidence / (evidence + HISTORY_EVIDENCE_HALF));
}

/**
 * The rest of a past sentence that starts like the current one. Offered only
 * when sure: every matching past sentence agrees on the next 2+ words, and the
 * prefix has at least 2 words (one word matches too much by chance).
 */
function getHistoryPhrase(prefix: readonly string[], history: readonly string[][]): string[] {
   if (prefix.length < 2) {
      return [];
   }
   const tails = history
      .filter((tokens) => (tokens.length > prefix.length) && prefix.every((word, index) => tokens[index] === word))
      .map((tokens) => tokens.slice(prefix.length));
   if (!tails.length) {
      return [];
   }
   const common: string[] = [];
   for (let index = 0; index < PHRASE_MAX; index++) {
      const word = tails[0][index];
      if (!word || tails.some((tail) => tail[index] !== word)) {
         break;
      }
      common.push(word);
   }
   return (common.length >= 2) ? common : [];
}

/** Follows the base corpus while the next word is near certain, e.g. "thank you for" → "coming". */
function getBasePhrase(prefix: readonly string[]): string[] {
   const model = getBaseModel();
   const phrase: string[] = [];
   const context = [...prefix];
   while (phrase.length < PHRASE_MAX) {
      const key = getContexts(context)[0];
      const next = model.counts.get(key);
      const total = model.totals.get(key) ?? 0;
      const best = next ? [...next].sort((a, b) => b[1] - a[1])[0] : undefined;
      const isSure = best && (best[1] >= SURE_MIN_COUNT) && ((best[1] / total) >= SURE_PROB) && (best[0] !== END);
      if (!isSure) {
         break;
      }
      phrase.push(best[0]);
      context.push(best[0]);
   }
   return (phrase.length >= 2) ? phrase : [];
}

function buildDisplayForms(): Map<string, string> {
   const forms = new Map<string, string>();
   const compoundWords = getCompoundWords();
   for (const line of [...getActiveContent().sentences, ...compoundWords]) {
      const words = line.replace(/[.,!;:"?](?=\s|$)/gu, '').split(/\s+/u);
      words.forEach((word, index) => {
         const isSentenceStart = (index === 0) && !compoundWords.includes(line);
         if (!isSentenceStart && (word !== word.toLowerCase())) {
            forms.set(word.toLowerCase(), word);
         }
      });
   }
   for (const phrase of compoundWords) {
      forms.set(phrase.toLowerCase(), phrase);
   }
   return forms;
}

/** Display form of a token: "I", names, and compounds keep their capitals. */
export function getDisplay(token: string): string {
   if ((token === 'i') || token.startsWith('i\'')) {
      return `I${token.slice(1)}`;
   }
   const current = getCache();
   current.displayForms ??= buildDisplayForms();
   return current.displayForms.get(token) ?? token;
}

export function toGuess(tokens: string[], source: Guess['source']): Guess {
   return { tokens, label: tokens.map(getDisplay).join(' ').replace(/ \?$/u, '?'), source };
}

/**
 * Probability of each next word, base and history blended. Also orders the
 * words inside an open group.
 *
 * @return Map - lower-case token → probability
 */
export function getWordProbs(prefix: readonly string[], history: readonly string[]): Map<string, number> {
   const historyModel = buildModel(history, (index) => HISTORY_DECAY ** index);
   const share = getHistoryShare(historyModel, prefix, history.length);
   const probs = blend(getDistribution(getBaseModel(), prefix), getDistribution(historyModel, prefix), share);
   probs.delete(END);
   probs.delete(START);
   return probs;
}

/**
 * The 5 guesses for the next tile. A sure multi-word guess, if any, comes
 * first; the rest are the most likely single words.
 *
 * @param string[] prefix - tokens already in the sentence (see tokenize)
 * @param string[] history - past sentences, newest first
 * @return Guess[] - at most GUESS_COUNT guesses, best first
 *
 * @example getGuesses(tokenize('I want to go to the'), []) // [{ label: 'garden' }, ...]
 */
export function getGuesses(prefix: readonly string[], history: readonly string[], count = GUESS_COUNT): Guess[] {
   const historyTokens = history.map(tokenize);
   const probs = getWordProbs(prefix, history);

   const fromHistory = getHistoryPhrase(prefix, historyTokens);
   const phrase = fromHistory.length ? toGuess(fromHistory, 'history') : null;
   const basePhrase = getBasePhrase(prefix);
   const sure = phrase ?? (basePhrase.length ? toGuess(basePhrase, 'base') : null);

   const words = [...probs]
      .sort((a, b) => b[1] - a[1])
      .map(([word]) => toGuess([word], 'base'));
   return [...(sure ? [sure] : []), ...words].slice(0, count);
}

/** True when the base corpus has the word, so the guesses can already offer it. */
export function isKnownWord(token: string): boolean {
   return getBaseModel().counts.get('')?.has(token) ?? false;
}

/**
 * Words that start with the typed letters, for the Spell keyboard. Her own
 * words come first, in her order; then words she said before, base corpus
 * words, and group words, most likely first.
 *
 * @param string letters - typed letters, any case
 * @param string[] extraWords - group and board words that the corpus may lack
 * @param string[] ownWords - her remembered words, best first (see word-memory.ts)
 * @return Guess[] - at most `count` single-word guesses
 *
 * @example completeWord('mus', [], [], []) // [{ label: 'music' }, ...]
 */
export function completeWord(
   letters: string,
   prefix: readonly string[],
   history: readonly string[],
   extraWords: readonly string[],
   count = GUESS_COUNT,
   ownWords: readonly string[] = [],
): Guess[] {
   const start = letters.trim().toLowerCase();
   if (!start) {
      return [];
   }
   const probs = getWordProbs(prefix, history);
   const unigram = getDistribution(getBaseModel(), []);
   const historyWords = new Set(history.flatMap(tokenize));
   const vocab = new Set([
      ...getBaseModel().counts.get('')!.keys(),
      ...historyWords,
      ...extraWords.map((word) => word.toLowerCase()),
      ...ownWords,
   ]);
   const score = (word: string) => (probs.get(word) ?? 0) + (0.01 * (unigram.get(word) ?? 0)) + (historyWords.has(word) ? 0.001 : 0);
   const ownRank = new Map(ownWords.map((word, index) => [word, index]));
   const rank = (word: string) => ownRank.get(word) ?? Number.POSITIVE_INFINITY;
   return [...vocab]
      .filter((word) => word.startsWith(start) && (word !== END) && (word !== START))
      .sort((a, b) => ((rank(a) - rank(b)) || 0) || (score(b) - score(a)) || (a.length - b.length))
      .slice(0, count)
      .map((word) => toGuess([word], 'base'));
}

/** Top local guesses keep the first slots; AI words fill the rest (as good as weaving them, in the AI eval). */
const LOCAL_KEPT = 3;

/**
 * Adds AI words to the local guesses without moving them: a sure multi-word
 * guess and the top local words keep their slots; AI words fill the last
 * slots, then the other local words. No repeats.
 *
 * @param Guess[] local - from getGuesses
 * @param string[] aiWords - next words from the AI, best first
 */
export function mergeGuesses(local: readonly Guess[], aiWords: readonly string[], count = GUESS_COUNT): Guess[] {
   const sure = local.filter((guess) => guess.tokens.length > 1);
   const singles = local.filter((guess) => guess.tokens.length === 1);
   const kept = singles.slice(0, Math.max(0, LOCAL_KEPT - sure.length));
   const ai = aiWords.map((word) => toGuess(tokenize(word), 'base'));
   const seen = new Set<string>();
   return [...sure, ...kept, ...ai, ...singles].filter((guess) => {
      const key = guess.tokens.join(' ');
      const isNew = (key !== '') && !seen.has(key);
      seen.add(key);
      return isNew;
   }).slice(0, count);
}
