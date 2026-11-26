import { describe, expect, it } from 'vitest';
import { getDefaultPackage } from '../../src/lib/defaults';
import { tokenize } from '../../src/lib/builder/engine';
import { findWordCost, GROUP_PAGE_SIZE } from '../../src/lib/builder/groups';
import { countTaps, getHistoryWithout, HOLDOUT_SENTENCES, summarize, TEST_SENTENCES } from '../builder/sentences';

/** Taps for every test sentence, with the history each sentence gets. */
function countAll(lines: readonly string[], getHistory: (line: string) => readonly string[]) {
   return Promise.all(lines.map((line) => countTaps(line, getHistory(line))));
}

const NO_HISTORY = () => [];

describe('builder evaluation, 50 sentences', () => {

   it('has 50 different sentences', () => {
      expect(new Set(TEST_SENTENCES).size).toBe(50);
   });

   it('keeps the test sentences out of the base corpus', () => {
      const corpus = new Set(getDefaultPackage().sentences.map((line) => tokenize(line).join(' ')));
      expect(TEST_SENTENCES.filter((line) => corpus.has(tokenize(line).join(' ')))).toEqual([]);
   });

   it('has every word of the 50 sentences in a group, so none needs spelling', async () => {
      const costs = await countAll(TEST_SENTENCES, NO_HISTORY);
      expect(costs.flatMap((cost) => cost.spelled)).toEqual([]);
   });

   // Limits sit just above the measured scores, so a change that makes guessing worse fails here.
   it('needs about half the taps of picking every word from the groups, with no history', async () => {
      const costs = await countAll(TEST_SENTENCES, NO_HISTORY);
      const groupsOnly = TEST_SENTENCES.flatMap(tokenize).reduce((sum, word) => sum + (findWordCost(word) ?? 0), 0);
      const report = { ...summarize(costs), groupsOnlyTapsPerSentence: Number((groupsOnly / 50).toFixed(2)), groupPageSize: GROUP_PAGE_SIZE };
      console.info('INFO builder eval, no history', JSON.stringify(report, null, 1));
      expect(report.tapsPerWord).toBeLessThanOrEqual(1.45);
   });

   it('is not worse with 20 other, unrelated sentences in the history', async () => {
      const clean = summarize(await countAll(TEST_SENTENCES, NO_HISTORY));
      const report = summarize(await countAll(TEST_SENTENCES, (line) => getHistoryWithout(line, 20)));
      console.info('INFO builder eval, 20 other sentences in history', JSON.stringify(report, null, 1));
      expect(report.tapsPerWord).toBeLessThanOrEqual(clean.tapsPerWord * 1.05);
   });

   it('says a sentence from the history again with guesses only, never a group', async () => {
      const report = summarize(await countAll(TEST_SENTENCES, (line) => [line, ...getHistoryWithout(line, 19)]));
      console.info('INFO builder eval, sentence said before', JSON.stringify(report, null, 1));
      expect([report.wordsFromGuesses, report.tapsPerWord <= 0.7]).toEqual(['100%', true]);
   });

   it('reports the holdout sentences', async () => {
      const costs = await countAll(HOLDOUT_SENTENCES, NO_HISTORY);
      const report = { ...summarize(costs), spelled: costs.flatMap((cost) => cost.spelled) };
      console.info('INFO builder eval, holdout', JSON.stringify(report, null, 1));
      expect(report.tapsPerWord).toBeLessThanOrEqual(1.75);
   });

   it('is not taken over by a history full of one topic', async () => {
      const oneTopic = [
         'I want coffee', 'I want tea please', 'I want some soup', 'I want to eat now', 'I want bread',
         'I want more coffee', 'I want a snack', 'I want water please', 'I want dinner', 'I want some juice',
         'I want ice cream', 'I want toast', 'I want an apple', 'I want rice', 'I want chicken',
      ];
      const clean = summarize(await countAll(TEST_SENTENCES, NO_HISTORY));
      const flooded = summarize(await countAll(TEST_SENTENCES, () => oneTopic));
      console.info('INFO builder eval, food-only history', JSON.stringify({ clean: clean.tapsPerWord, flooded: flooded.tapsPerWord }));
      expect(flooded.tapsPerWord).toBeLessThanOrEqual(clean.tapsPerWord * 1.1);
   });

});
