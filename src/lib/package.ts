import { claimId, cleanText, isRecord, LABEL_MAX, normalizeCategories, normalizeColor, normalizeIcon, normalizeSettings, normalizeTiles, validateConfig } from './config';
import { getDefaultPackage } from './defaults';
import { parseHistoryValue } from './history';
import { parseWordsValue, type WordEntry } from './word-memory';
import type { Backup, Category, ContentPackage, FollowUps, HistoryEntry, Settings, Starter, Tile, WordGroup } from './types';
import { BACKUP_FORMAT, PACKAGE_FORMAT } from './types';

export const NAME_MAX = 80;
export const DESCRIPTION_MAX = 300;
export const ABOUT_USER_MAX = 1000;
export const SENTENCE_MAX = 200;
/** Caps what one imported file can add to the corpus, so storage can not fill up. */
export const SENTENCES_MAX = 5000;

export type PackageResult =
   | { ok: true; package: ContentPackage; warnings: string[] }
   | { ok: false; errors: string[] };

/** What an imported file holds: words only, or a full backup to restore. */
export type ImportResult =
   | { ok: true; kind: 'package'; package: ContentPackage; warnings: string[] }
   | { ok: true; kind: 'backup'; backup: Backup; warnings: string[] }
   | { ok: false; errors: string[] };

function cleanSentences(raw: unknown, where: string, warnings: string[], max = SENTENCES_MAX): string[] {
   if (raw === undefined) {
      return [];
   }
   if (!Array.isArray(raw)) {
      warnings.push(`${where}: must be a list`);
      return [];
   }
   const lines = raw.map((item) => cleanText(item, SENTENCE_MAX)).filter(Boolean);
   if (lines.length < raw.length) {
      warnings.push(`${where}: ${raw.length - lines.length} empty or wrong item(s) dropped`);
   }
   return [...new Set(lines)].slice(0, max);
}

function normalizeGroups(raw: unknown, usedIds: Set<string>, warnings: string[]): WordGroup[] {
   if (!Array.isArray(raw)) {
      return [];
   }
   return raw.flatMap((item, index): WordGroup[] => {
      const label = isRecord(item) ? cleanText(item.label, LABEL_MAX) : '';
      if (!isRecord(item) || !label) {
         warnings.push(`Word group ${index + 1}: label is missing`);
         return [];
      }
      const words = Array.isArray(item.words) ? item.words : [];
      return [{
         id: claimId(item.id, 'group', usedIds),
         label,
         icon: normalizeIcon(item.icon),
         color: normalizeColor(item.color),
         words: words.flatMap((word) => {
            const wordLabel = isRecord(word) ? cleanText(word.label, LABEL_MAX) : '';
            return wordLabel ? [{ label: wordLabel, icon: normalizeIcon((word as Record<string, unknown>).icon) }] : [];
         }),
      }];
   });
}

function normalizeStarters(raw: unknown, usedIds: Set<string>, warnings: string[]): Starter[] {
   if (!Array.isArray(raw)) {
      return [];
   }
   return raw.flatMap((item, index): Starter[] => {
      const label = isRecord(item) ? cleanText(item.label, LABEL_MAX) : '';
      if (!isRecord(item) || !label) {
         warnings.push(`Sentence topic ${index + 1}: label is missing`);
         return [];
      }
      return [{
         id: claimId(item.id, 'starter', usedIds),
         label,
         icon: normalizeIcon(item.icon),
         sentences: cleanSentences(item.sentences, `Sentence topic "${label}"`, warnings),
      }];
   });
}

function normalizeFollowUps(raw: unknown, warnings: string[]): Record<string, FollowUps> {
   if (!isRecord(raw)) {
      return {};
   }
   return Object.fromEntries(Object.entries(raw).flatMap(([key, value]) => {
      const text = cleanText(key, SENTENCE_MAX);
      if (!text || !isRecord(value)) {
         warnings.push(`Follow-ups for "${text}": not an object`);
         return [];
      }
      const where = `Follow-ups for "${text}"`;
      // Files from before the rename hold {detail, change}; they map to {similar, contrast}.
      const similar = (value.similar === undefined) ? value.detail : value.similar;
      const contrast = (value.contrast === undefined) ? value.change : value.contrast;
      return [[text, { similar: cleanSentences(similar, where, warnings), contrast: cleanSentences(contrast, where, warnings) }]];
   }));
}

/** Word → opposite, lower case; a bad pair is dropped. A missing map gives the defaults. */
function normalizeAntonyms(raw: unknown, warnings: string[]): Record<string, string> {
   if (raw === undefined) {
      return getDefaultPackage().antonyms;
   }
   if (!isRecord(raw)) {
      warnings.push('Antonyms: not an object');
      return {};
   }
   return Object.fromEntries(Object.entries(raw).flatMap(([key, value]) => {
      const word = cleanText(key, LABEL_MAX).toLowerCase();
      const opposite = cleanText(value, LABEL_MAX).toLowerCase();
      if (!word || !opposite) {
         warnings.push(`Antonym for "${word}": missing`);
         return [];
      }
      return [[word, opposite]];
   }));
}

/**
 * Checks and repairs a content package from storage or a file. Fatal problems
 * (not an object, wrong format or version) fail; bad single items are dropped
 * and listed in `warnings`. Accepts an old version 1 config and converts it.
 *
 * @param unknown raw - parsed JSON
 * @return PackageResult - repaired package, or the reasons it was rejected
 */
export function validatePackage(raw: unknown): PackageResult {
   if (!isRecord(raw)) {
      return { ok: false, errors: ['The file is not a Talk Tiles package (expected a JSON object).'] };
   }
   if ((raw.format === undefined) && Array.isArray(raw.categories)) {
      return convertConfig(raw);
   }
   if (raw.format !== PACKAGE_FORMAT) {
      return { ok: false, errors: [`Unknown file format: ${String(raw.format)}.`] };
   }
   if (raw.version !== 2) {
      return { ok: false, errors: [`Unsupported package version: ${String(raw.version)}.`] };
   }
   const warnings: string[] = [];
   const usedIds = new Set<string>();
   const pkg: ContentPackage = {
      format: PACKAGE_FORMAT,
      version: 2,
      name: cleanText(raw.name, NAME_MAX),
      description: cleanText(raw.description, DESCRIPTION_MAX),
      aboutUser: cleanText(raw.aboutUser, ABOUT_USER_MAX),
      core: (raw.core === undefined) ? [] : normalizeTiles(raw.core, 'Core row', usedIds, warnings),
      categories: Array.isArray(raw.categories) ? normalizeCategories(raw.categories, usedIds, warnings) : [],
      groups: normalizeGroups(raw.groups, new Set(), warnings),
      starters: normalizeStarters(raw.starters, new Set(), warnings),
      followUps: normalizeFollowUps(raw.followUps, warnings),
      antonyms: normalizeAntonyms(raw.antonyms, warnings),
      sentences: cleanSentences(raw.sentences, 'Sentences', warnings),
   };
   return { ok: true, package: pkg, warnings };
}

/** An old version 1 config: its core and topics, with the default groups, sentence topics, and corpus. */
function convertConfig(raw: Record<string, unknown>): PackageResult {
   const result = validateConfig(raw);
   if (!result.ok) {
      return result;
   }
   const pkg = { ...getDefaultPackage(), core: result.config.core, categories: result.config.categories };
   return { ok: true, package: pkg, warnings: result.warnings };
}

/** Settings from an old version 1 config, for the storage migration. */
export function getConfigSettings(raw: unknown): Settings {
   return normalizeSettings(isRecord(raw) ? raw.settings : null);
}

/**
 * Reads an imported file: a package, an old version 1 config, or a full backup.
 *
 * @param unknown raw - parsed JSON
 */
export function parseImport(raw: unknown): ImportResult {
   if (!isRecord(raw) || (raw.format !== BACKUP_FORMAT)) {
      const result = validatePackage(raw);
      return result.ok ? { ...result, kind: 'package' } : result;
   }
   if (raw.version !== 2) {
      return { ok: false, errors: [`Unsupported backup version: ${String(raw.version)}.`] };
   }
   const result = validatePackage(raw.package);
   if (!result.ok) {
      return result;
   }
   const backup: Backup = {
      format: BACKUP_FORMAT,
      version: 2,
      package: result.package,
      settings: normalizeSettings(raw.settings),
      history: parseHistoryValue(raw.history, new Date()),
      words: parseWordsValue(raw.words, new Date()),
   };
   return { ok: true, kind: 'backup', backup, warnings: result.warnings };
}

/** Parses the text of an imported JSON file. */
export function parseImportJson(text: string): ImportResult {
   let parsed: unknown;
   try {
      parsed = JSON.parse(text);
   } catch {
      return { ok: false, errors: ['The file is not valid JSON.'] };
   }
   return parseImport(parsed);
}

export function serializePackage(pkg: ContentPackage): string {
   return `${JSON.stringify(pkg, null, 2)}\n`;
}

/** Only these parts are copied, so the AI key and endpoint can never end up in the file. */
export function createBackup(
   pkg: ContentPackage,
   settings: Settings,
   history: readonly HistoryEntry[],
   words: readonly WordEntry[] = [],
): Backup {
   return { format: BACKUP_FORMAT, version: 2, package: pkg, settings, history: [...history], words: [...words] };
}

export interface MergeSummary {
   added: string[];
   skipped: string[];
}

const toKey = (text: string) => text.trim().toLowerCase();

/** Items of `extra` whose key is not in `base` yet. */
function getNew<T>(base: readonly T[], extra: readonly T[], getKey: (item: T) => string): T[] {
   const seen = new Set(base.map(getKey));
   return extra.filter((item) => {
      const key = getKey(item);
      const isNew = !seen.has(key);
      seen.add(key);
      return isNew;
   });
}

/**
 * Merges by id: a new topic, group, or sentence topic is appended; one with the
 * same id gets only the items it does not have yet. A list item is the same
 * when its label or text matches, any case.
 */
function mergeById<T extends { id: string; label: string }, I>(
   base: readonly T[],
   extra: readonly T[],
   getItems: (owner: T) => I[],
   withItems: (owner: T, items: I[]) => T,
   getItemKey: (item: I) => string,
   noun: { owners: string; items: string },
   summary: MergeSummary,
): T[] {
   let addedItems = 0;
   let skippedItems = 0;
   const merged = base.map((owner) => {
      const match = extra.find((item) => item.id === owner.id);
      if (!match) {
         return owner;
      }
      const fresh = getNew(getItems(owner), getItems(match), getItemKey);
      addedItems += fresh.length;
      skippedItems += getItems(match).length - fresh.length;
      return withItems(owner, [...getItems(owner), ...fresh]);
   });
   const newOwners = extra.filter((item) => !base.some((owner) => owner.id === item.id));
   if (newOwners.length) {
      summary.added.push(`${newOwners.length} ${noun.owners} (${newOwners.map((item) => item.label).join(', ')})`);
   }
   if (addedItems) {
      summary.added.push(`${addedItems} ${noun.items} to existing ${noun.owners}`);
   }
   if (skippedItems) {
      summary.skipped.push(`${skippedItems} ${noun.items} already there`);
   }
   return [...merged, ...newOwners];
}

/**
 * "Add to my words": adds what `extra` has and `base` lacks. The core row and
 * name stay; the about text is appended when it is new.
 *
 * @return { package, summary } - the merged package (ids made unique), and what was added and skipped
 *
 * @example mergePackages(mine, { ...shared, sentences: ['I like tea'] }).summary.added // ['1 sentences']
 */
export function mergePackages(base: ContentPackage, extra: ContentPackage): { package: ContentPackage; summary: MergeSummary } {
   const summary: MergeSummary = { added: [], skipped: [] };
   const categories = mergeById<Category, Tile>(
      base.categories, extra.categories, (cat) => cat.tiles, (cat, tiles) => ({ ...cat, tiles }),
      (tile) => toKey(tile.label), { owners: 'topics', items: 'tiles' }, summary,
   );
   const groups = mergeById<WordGroup, WordGroup['words'][number]>(
      base.groups, extra.groups, (group) => group.words, (group, words) => ({ ...group, words }),
      (word) => toKey(word.label), { owners: 'word groups', items: 'group words' }, summary,
   );
   const starters = mergeById<Starter, string>(
      base.starters, extra.starters, (starter) => starter.sentences, (starter, sentences) => ({ ...starter, sentences }),
      toKey, { owners: 'sentence topics', items: 'topic sentences' }, summary,
   );
   const newSentences = getNew(base.sentences, extra.sentences, toKey);
   if (newSentences.length) {
      summary.added.push(`${newSentences.length} sentences`);
   }
   if (extra.sentences.length > newSentences.length) {
      summary.skipped.push(`${extra.sentences.length - newSentences.length} sentences already there`);
   }
   const followUps = { ...base.followUps };
   let followUpCount = 0;
   for (const [key, value] of Object.entries(extra.followUps)) {
      const current = followUps[key] ?? { similar: [], contrast: [] };
      const similar = getNew(current.similar, value.similar, toKey);
      const contrast = getNew(current.contrast, value.contrast, toKey);
      followUpCount += similar.length + contrast.length;
      followUps[key] = { similar: [...current.similar, ...similar], contrast: [...current.contrast, ...contrast] };
   }
   const newAntonyms = Object.entries(extra.antonyms).filter(([word]) => !(word in base.antonyms));
   if (newAntonyms.length) {
      summary.added.push(`${newAntonyms.length} antonyms`);
   }
   if (followUpCount) {
      summary.added.push(`${followUpCount} follow-up sentences`);
   }
   const hasNewAbout = (extra.aboutUser !== '') && !base.aboutUser.includes(extra.aboutUser);
   if (hasNewAbout) {
      summary.added.push('text about the person');
   }
   const merged: ContentPackage = {
      ...base,
      aboutUser: hasNewAbout ? [base.aboutUser, extra.aboutUser].filter(Boolean).join(' ') : base.aboutUser,
      categories,
      groups,
      starters,
      followUps,
      antonyms: { ...base.antonyms, ...Object.fromEntries(newAntonyms) },
      sentences: [...base.sentences, ...newSentences],
   };
   // A second pass makes tile ids unique, since the two files may share ids such as "food-1".
   const checked = validatePackage(merged);
   return { package: checked.ok ? checked.package : merged, summary };
}
