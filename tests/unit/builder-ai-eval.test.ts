import { describe, expect, it } from 'vitest';
import { DEFAULT_AI_ENDPOINT, DEFAULT_AI_MODEL, fetchAiWords } from '../../src/lib/ai';
import { getGuesses, GUESS_COUNT, mergeGuesses } from '../../src/lib/builder/engine';
import { countTaps, HOLDOUT_SENTENCES, summarize, TEST_SENTENCES, type GuessFn } from '../builder/sentences';

/**
 * Opt-in: sends about 400 requests to OpenRouter (about 1 US cent). Put the key
 * in OPENROUTER_API_KEY from a password manager, so it never appears on the
 * command line or in a file in the repo:
 *
 *    AI_EVAL=1 npx vitest run tests/unit/builder-ai-eval.test.ts --silent=false
 */
// The project has no Node types; vitest runs in Node, so process exists here.
const ENV = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const IS_ON = ENV.AI_EVAL === '1';
const PARALLEL = 8;

/** Runs `fn` over `items` with at most PARALLEL at once, so OpenRouter does not rate-limit us. */
async function mapLimited<T, R>(items: readonly T[], fn: (item: T) => Promise<R>): Promise<R[]> {
   const results: R[] = new Array(items.length);
   let next = 0;
   const worker = async () => {
      while (next < items.length) {
         const index = next++;
         results[index] = await fn(items[index]);
      }
   };
   await Promise.all(Array.from({ length: PARALLEL }, worker));
   return results;
}

describe.skipIf(!IS_ON)('builder evaluation with AI words', () => {

   it('measures taps with local guesses and AI words woven in', async () => {
      const settings = { enabled: true, model: DEFAULT_AI_MODEL, endpoint: DEFAULT_AI_ENDPOINT };
      const readKey = () => ENV.OPENROUTER_API_KEY ?? '';
      const latencies: number[] = [];
      let failures = 0;
      const withAi: GuessFn = async (prefix, history) => {
         const started = Date.now();
         try {
            const words = await fetchAiWords(settings, prefix, history, GUESS_COUNT, undefined, fetch, readKey);
            latencies.push(Date.now() - started);
            return mergeGuesses(getGuesses(prefix, history), words);
         } catch (err) {
            failures++;
            console.warn('WARNING AI call failed, local guesses only', err);
            return getGuesses(prefix, history);
         }
      };
      const test = summarize(await mapLimited(TEST_SENTENCES, (line) => countTaps(line, [], withAi)));
      const holdout = summarize(await mapLimited(HOLDOUT_SENTENCES, (line) => countTaps(line, [], withAi)));
      const sorted = [...latencies].sort((a, b) => a - b);
      const report = {
         model: DEFAULT_AI_MODEL,
         test,
         holdout,
         calls: latencies.length,
         failures,
         medianMs: sorted[Math.floor(sorted.length / 2)],
         p90Ms: sorted[Math.floor(sorted.length * 0.9)],
      };
      console.info('INFO builder AI eval', JSON.stringify(report, null, 1));
      expect(failures).toBeLessThanOrEqual(latencies.length * 0.05);
   }, 600_000);

});
