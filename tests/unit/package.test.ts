import { describe, expect, it } from 'vitest';
import { getDefaultPackage } from '../../src/lib/defaults';
import { createBackup, mergePackages, parseImport, parseImportJson, serializePackage, validatePackage } from '../../src/lib/package';
import { DEFAULT_SETTINGS } from '../../src/lib/defaults';
import type { ContentPackage } from '../../src/lib/types';

function makePackage(overrides: Partial<ContentPackage> = {}): ContentPackage {
   return {
      format: 'talk-tiles-package',
      version: 2,
      name: 'Test words',
      description: '',
      aboutUser: '',
      core: [],
      categories: [],
      groups: [],
      starters: [],
      followUps: {},
      antonyms: {},
      sentences: [],
      ...overrides,
   };
}

describe('validatePackage', () => {

   it('maps old {detail, change} follow-ups to {similar, contrast}', () => {
      const raw = { ...makePackage(), followUps: { 'I need water': { detail: ['I am thirsty'], change: ['I am not thirsty'] } } };
      const result = validatePackage(raw);
      expect(result.ok && result.package.followUps['I need water']).toEqual({ similar: ['I am thirsty'], contrast: ['I am not thirsty'] });
   });

   it('reads follow-ups in the new {similar, contrast} shape', () => {
      const raw = { ...makePackage(), followUps: { 'I feel hot': { similar: ['I am warm'], contrast: ['I feel cold'] } } };
      const result = validatePackage(raw);
      expect(result.ok && result.package.followUps['I feel hot']).toEqual({ similar: ['I am warm'], contrast: ['I feel cold'] });
   });

   it('gives the default antonyms to a package without any', () => {
      const { antonyms: _antonyms, ...raw } = makePackage();
      const result = validatePackage(raw);
      expect(result.ok && result.package.antonyms.hot).toBe('cold');
   });

   it('lower-cases antonyms and drops an empty one', () => {
      const result = validatePackage({ ...makePackage(), antonyms: { Hot: 'COLD', big: '' } });
      expect(result.ok && result.package.antonyms).toEqual({ hot: 'cold' });
   });

   it('reads the remembered words of a full backup', () => {
      const words = [{ word: 'zorbo', count: 2, lastUsed: '2026-11-20T10:00:00.000Z' }];
      const backup = createBackup(getDefaultPackage(), DEFAULT_SETTINGS, [], words);
      const result = parseImport(JSON.parse(JSON.stringify(backup)));
      expect(result.ok && (result.kind === 'backup') && result.backup.words).toEqual(words);
   });

   it('restores no remembered words from an old backup without them', () => {
      const { words: _words, ...backup } = createBackup(getDefaultPackage(), DEFAULT_SETTINGS, []);
      const result = parseImport(JSON.parse(JSON.stringify(backup)));
      expect(result.ok && (result.kind === 'backup') && result.backup.words).toEqual([]);
   });

   it('round-trips a serialized package', () => {
      const pkg = getDefaultPackage();
      const result = validatePackage(JSON.parse(serializePackage(pkg)));
      expect(result.ok && result.package).toEqual(pkg);
   });

   it('rejects a non-object', () => {
      expect(validatePackage('words').ok).toBe(false);
   });

   it('rejects an unknown format', () => {
      expect(validatePackage({ format: 'other', version: 2 }).ok).toBe(false);
   });

   it('rejects an unknown version', () => {
      expect(validatePackage({ format: 'talk-tiles-package', version: 3 }).ok).toBe(false);
   });

   it('fills missing lists with empty ones', () => {
      const result = validatePackage({ format: 'talk-tiles-package', version: 2 });
      expect(result.ok && [result.package.categories, result.package.groups, result.package.sentences]).toEqual([[], [], []]);
   });

   it('drops a group without a label and a word without a label, with a warning', () => {
      const result = validatePackage({
         format: 'talk-tiles-package',
         version: 2,
         groups: [{ id: 'g', label: 'Food', words: [{ label: 'tea' }, { icon: 1 }] }, { id: 'x' }],
      });
      expect(result.ok && [result.package.groups.map((group) => group.words.length), result.warnings.length]).toEqual([[1], 1]);
   });

   it('drops blank and repeated corpus sentences', () => {
      const result = validatePackage({ format: 'talk-tiles-package', version: 2, sentences: ['I like tea', '', 3, 'I like tea'] });
      expect(result.ok && result.package.sentences).toEqual(['I like tea']);
   });

   it('drops a remote icon URL', () => {
      const result = validatePackage({
         format: 'talk-tiles-package',
         version: 2,
         starters: [{ id: 's', label: 'Food', icon: { kind: 'image', src: 'https://example.org/a.png' }, sentences: [] }],
      });
      expect(result.ok && result.package.starters[0].icon).toBeNull();
   });

   it('converts an old version 1 config, with the default groups and sentences', () => {
      const result = validatePackage({ version: 1, settings: {}, categories: [{ id: 'food', label: 'Food', tiles: [] }] });
      const defaults = getDefaultPackage();
      expect(result.ok && [result.package.categories.length, result.package.groups.length, result.package.sentences.length])
         .toEqual([1, defaults.groups.length, defaults.sentences.length]);
   });

});

describe('parseImport', () => {

   it('reads a full backup with its settings and history', () => {
      const history = [{ text: 'Hello', count: 2, lastUsed: '2026-11-20T08:00:00.000Z' }];
      const backup = createBackup(getDefaultPackage(), { ...DEFAULT_SETTINGS, cols: 3 }, history);
      const result = parseImport(JSON.parse(JSON.stringify(backup)));
      expect(result.ok && (result.kind === 'backup') && [result.backup.settings.cols, result.backup.history]).toEqual([3, history]);
   });

   it('rejects text that is not JSON', () => {
      const result = parseImportJson('not json');
      expect(!result.ok && result.errors).toEqual(['The file is not valid JSON.']);
   });

});

describe('mergePackages', () => {

   it('appends a topic with a new id', () => {
      const base = makePackage({ categories: [{ id: 'food', label: 'Food', icon: null, color: 'green', tiles: [] }] });
      const extra = makePackage({ categories: [{ id: 'pets', label: 'Pets', icon: null, color: 'blue', tiles: [] }] });
      expect(mergePackages(base, extra).package.categories.map((cat) => cat.id)).toEqual(['food', 'pets']);
   });

   it('adds only new tiles to a topic with the same id', () => {
      const base = makePackage({
         categories: [{ id: 'food', label: 'Food', icon: null, color: 'green', tiles: [{ id: 'f1', label: 'tea', icon: null }] }],
      });
      const extra = makePackage({
         categories: [{
            id: 'food',
            label: 'Food',
            icon: null,
            color: 'green',
            tiles: [{ id: 'f1', label: 'Tea', icon: null }, { id: 'f2', label: 'soup', icon: null }],
         }],
      });
      const result = mergePackages(base, extra);
      expect([result.package.categories[0].tiles.map((tile) => tile.label), result.summary.skipped]).toEqual([['tea', 'soup'], ['1 tiles already there']]);
   });

   it('gives merged tiles unique ids', () => {
      const base = makePackage({ categories: [{ id: 'a', label: 'A', icon: null, color: 'gray', tiles: [{ id: 't', label: 'x', icon: null }] }] });
      const extra = makePackage({ categories: [{ id: 'b', label: 'B', icon: null, color: 'gray', tiles: [{ id: 't', label: 'y', icon: null }] }] });
      const ids = mergePackages(base, extra).package.categories.flatMap((cat) => cat.tiles.map((tile) => tile.id));
      expect(new Set(ids).size).toBe(2);
   });

   it('appends new words to a word group with the same id', () => {
      const base = makePackage({ groups: [{ id: 'people', label: 'People', icon: null, color: 'yellow', words: [{ label: 'I', icon: null }] }] });
      const extra = makePackage({ groups: [{ id: 'people', label: 'People', icon: null, color: 'yellow', words: [{ label: 'Sam', icon: null }] }] });
      expect(mergePackages(base, extra).package.groups[0].words.map((word) => word.label)).toEqual(['I', 'Sam']);
   });

   it('appends new sentences to a sentence topic with the same id', () => {
      const base = makePackage({ starters: [{ id: 'need', label: 'Need', icon: null, sentences: ['I need water'] }] });
      const extra = makePackage({ starters: [{ id: 'need', label: 'Need', icon: null, sentences: ['I need water', 'I need a nap'] }] });
      expect(mergePackages(base, extra).package.starters[0].sentences).toEqual(['I need water', 'I need a nap']);
   });

   it('unions corpus sentences and follow-ups', () => {
      const base = makePackage({ sentences: ['I like tea'], followUps: { 'I like tea': { similar: ['I like green tea'], contrast: [] } } });
      const extra = makePackage({
         sentences: ['i like tea', 'I like cake'],
         followUps: { 'I like tea': { similar: ['I like green tea', 'I love tea'], contrast: ['I don\'t like tea'] } },
      });
      const result = mergePackages(base, extra).package;
      expect([result.sentences, result.followUps['I like tea']])
         .toEqual([['I like tea', 'I like cake'], { similar: ['I like green tea', 'I love tea'], contrast: ['I don\'t like tea'] }]);
   });

   it('adds new antonyms and keeps the base ones', () => {
      const base = makePackage({ antonyms: { hot: 'cold' } });
      const extra = makePackage({ antonyms: { hot: 'warm', big: 'small' } });
      expect(mergePackages(base, extra).package.antonyms).toEqual({ hot: 'cold', big: 'small' });
   });

   it('keeps the core row and name of the base', () => {
      const base = makePackage({ name: 'Mine', core: [{ id: 'c', label: 'yes', icon: null }] });
      const extra = makePackage({ name: 'Other', core: [{ id: 'd', label: 'no', icon: null }] });
      const result = mergePackages(base, extra).package;
      expect([result.name, result.core.map((tile) => tile.label)]).toEqual(['Mine', ['yes']]);
   });

   it('appends a new about text and keeps the old one when the import has none', () => {
      const base = makePackage({ aboutUser: 'They like tea.' });
      const added = mergePackages(base, makePackage({ aboutUser: 'They like birds.' })).package.aboutUser;
      const kept = mergePackages(base, makePackage()).package.aboutUser;
      expect([added, kept]).toEqual(['They like tea. They like birds.', 'They like tea.']);
   });

   it('adds nothing when the same package is merged twice', () => {
      const extra = makePackage({ sentences: ['I like cake'], categories: [{ id: 'p', label: 'P', icon: null, color: 'gray', tiles: [] }] });
      const once = mergePackages(makePackage(), extra).package;
      const twice = mergePackages(once, extra);
      expect([twice.package, twice.summary.added]).toEqual([once, []]);
   });

});

// The private add-on lives outside the repo; this runs only where the file exists.
const PRIVATE = import.meta.glob<{ default: unknown }>('../../private-packages/*.json', { eager: true });

describe.skipIf(Object.keys(PRIVATE).length === 0)('private packages', () => {

   it('validate without warnings and merge into the defaults', () => {
      const results = Object.values(PRIVATE).map((mod) => {
         const result = validatePackage(mod.default);
         if (!result.ok) {
            return result.errors;
         }
         const merged = mergePackages(getDefaultPackage(), result.package);
         return [...result.warnings, ...(merged.summary.added.length ? [] : ['nothing added'])];
      });
      expect(results.flat()).toEqual([]);
   });

});
