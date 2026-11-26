import { describe, expect, it } from 'vitest';
import { getConceptKey, getConcepts } from '../../src/lib/concepts';
import type { ContentPackage, HistoryEntry } from '../../src/lib/types';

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

function makeEntry(text: string, count: number, lastUsed: string): HistoryEntry {
   return { text, count, lastUsed };
}

describe('getConcepts', () => {

   it('puts Spell first', () => {
      const pkg = makePackage({ groups: [{ id: 'people', label: 'People', icon: null, color: 'yellow', words: [{ label: 'I', icon: null }] }] });
      expect(getConcepts(pkg, []).map((concept) => concept.label)).toEqual(['Spell', 'People']);
   });

   it('puts Said before second when she said something', () => {
      const pkg = makePackage({ groups: [{ id: 'people', label: 'People', icon: null, color: 'yellow', words: [{ label: 'I', icon: null }] }] });
      const history = [makeEntry('I want tea', 1, '2026-11-20T10:00:00.000Z')];
      expect(getConcepts(pkg, history).map((concept) => concept.label)).toEqual(['Spell', 'Said before', 'People']);
   });

   it('lists Said before by count, then by latest use', () => {
      const history = [
         makeEntry('Newest once', 1, '2026-11-22T10:00:00.000Z'),
         makeEntry('Older twice', 2, '2026-11-20T10:00:00.000Z'),
         makeEntry('Oldest once', 1, '2026-11-19T10:00:00.000Z'),
      ];
      const said = getConcepts(makePackage(), history)[1];
      expect(said.tiles.map((tile) => tile.label)).toEqual(['Older twice', 'Newest once', 'Oldest once']);
   });

   it('merges a topic and a word group with the same label', () => {
      const pkg = makePackage({
         categories: [{ id: 'feelings', label: 'Feelings', icon: null, color: 'blue', tiles: [{ id: 'f-1', label: 'happy', icon: null }] }],
         groups: [{ id: 'feelings', label: 'Feelings', icon: null, color: 'green', words: [{ label: 'sad', icon: null }] }],
      });
      const feelings = getConcepts(pkg, [])[1];
      expect([feelings.color, feelings.tiles.map((tile) => tile.label)]).toEqual(['blue', ['happy', 'sad']]);
   });

   it('merges "Feel" sentences into "Feelings" by the label stem', () => {
      const pkg = makePackage({
         groups: [{ id: 'feelings', label: 'Feelings', icon: null, color: 'green', words: [{ label: 'sad', icon: null }] }],
         starters: [{ id: 'feel', label: 'Feel', icon: null, sentences: ['I am tired'] }],
      });
      const concepts = getConcepts(pkg, []);
      expect(concepts.slice(1).map((concept) => [concept.label, concept.tiles.map((tile) => tile.kind)])).toEqual([['Feelings', ['word', 'sentence']]]);
   });

   it('dedupes tiles by lower-case label and keeps the speak text and phrase flag', () => {
      const pkg = makePackage({
         categories: [{ id: 'quick', label: 'Yes / No', icon: null, color: 'green', tiles: [{ id: 'q-1', label: 'Yes', icon: null, speak: 'Yes.', phrase: true }] }],
         starters: [{ id: 'yes-no', label: 'Yes / No', icon: null, sentences: ['yes', 'Maybe'] }],
      });
      const tiles = getConcepts(pkg, [])[1].tiles;
      expect(tiles).toEqual([
         { kind: 'word', label: 'Yes', icon: null, speak: 'Yes.', phrase: true },
         { kind: 'sentence', label: 'Maybe', icon: null },
      ]);
   });

   it('skips the old "recent" sentence topic and empty concepts', () => {
      const pkg = makePackage({ starters: [{ id: 'recent', label: 'Said before', icon: null, sentences: [] }, { id: 'x', label: 'Empty', icon: null, sentences: [] }] });
      expect(getConcepts(pkg, []).map((concept) => concept.id)).toEqual(['spell']);
   });

});

describe('getConceptKey', () => {

   it('drops a plural "s" and an "ing"', () => {
      expect([getConceptKey('Feelings'), getConceptKey('Feel'), getConceptKey('Needs & Help')]).toEqual(['feel', 'feel', 'need']);
   });

});
