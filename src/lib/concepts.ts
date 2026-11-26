import type { CategoryColor, ContentPackage, HistoryEntry, TileIcon } from './types';

export const SPELL_ID = 'spell';
export const RECENT_ID = 'recent';
/** "Said before" shows this many of her sentences. */
export const RECENT_MAX = 24;
/** ARASAAC pictures for the two built-in concepts; scripts/fetch-icons.mjs bundles them. */
const SPELL_ICON: TileIcon = { kind: 'arasaac', id: 3050 };
const RECENT_ICON: TileIcon = { kind: 'arasaac', id: 22631 };

/** A word adds to the sentence; a sentence replaces it. */
export interface ConceptTile {
   kind: 'word' | 'sentence';
   label: string;
   icon: TileIcon | null;
   speak?: string;
   phrase?: boolean;
}

/** One tile on the main screen: a word group, a picture topic, a sentence topic, or several merged. */
export interface Concept {
   id: string;
   label: string;
   icon: TileIcon | null;
   color: CategoryColor;
   /** Own grid size, from a picture topic such as the 2x2 Yes/No board. */
   grid?: { cols: number; rows: number };
   tiles: ConceptTile[];
}

/**
 * The key two concept labels must share to merge: the first word, lower case,
 * without a plural "s" or an "ing". "Feelings" and "Feel" both give "feel";
 * "Needs & Help" and "Need" both give "need".
 *
 * @example getConceptKey('Yes / No') // 'yes'
 */
export function getConceptKey(label: string): string {
   const first = label.toLowerCase().match(/\p{L}+/u)?.[0] ?? label.toLowerCase();
   return first.replace(/s$/u, '').replace(/ing$/u, '');
}

/** Adds tiles whose label is new; a repeat only fills in what the first one lacks. */
function mergeTiles(base: readonly ConceptTile[], extra: readonly ConceptTile[]): ConceptTile[] {
   const byLabel = new Map(base.map((tile) => [tile.label.trim().toLowerCase(), tile]));
   for (const tile of extra) {
      const key = tile.label.trim().toLowerCase();
      const old = byLabel.get(key);
      // The first tile wins; the repeat fills in a missing picture, speak, or phrase flag.
      byLabel.set(key, old ? { ...tile, ...old, icon: old.icon ?? tile.icon } : tile);
   }
   return [...byLabel.values()];
}

/**
 * The concepts of the main screen, in order: Spell, "Said before" (when she
 * has said something), then the picture topics, word groups, and sentence
 * topics of the package. Concepts with the same key (see getConceptKey) merge
 * into the first one: its label, picture, and color stay, and tiles are
 * deduped by label.
 *
 * @param HistoryEntry[] history - her sentences; "Said before" lists the most used, then the latest
 * @return Concept[] - Spell has no tiles; the screen shows a keyboard for it
 */
export function getConcepts(pkg: ContentPackage, history: readonly HistoryEntry[]): Concept[] {
   const sources: Concept[] = [
      ...pkg.categories.map((cat): Concept => ({
         id: `topic-${cat.id}`,
         label: cat.label,
         icon: cat.icon,
         color: cat.color,
         ...(cat.grid ? { grid: { ...cat.grid } } : {}),
         tiles: cat.tiles.map((tile): ConceptTile => ({
            kind: 'word',
            label: tile.label,
            icon: tile.icon,
            ...(tile.speak ? { speak: tile.speak } : {}),
            ...(tile.phrase ? { phrase: true } : {}),
         })),
      })),
      ...pkg.groups.map((group): Concept => ({
         id: `group-${group.id}`,
         label: group.label,
         icon: group.icon,
         color: group.color,
         tiles: group.words.map((word): ConceptTile => ({ kind: 'word', label: word.label, icon: word.icon })),
      })),
      // The old Sentences page kept her history in a "recent" topic; Said before replaces it.
      ...pkg.starters.filter((starter) => starter.id !== RECENT_ID).map((starter): Concept => ({
         id: `starter-${starter.id}`,
         label: starter.label,
         icon: starter.icon,
         color: 'gray',
         tiles: starter.sentences.map((text): ConceptTile => ({ kind: 'sentence', label: text, icon: null })),
      })),
   ];
   const byKey = new Map<string, Concept>();
   for (const source of sources) {
      const key = getConceptKey(source.label);
      const old = byKey.get(key);
      byKey.set(key, old ? { ...old, icon: old.icon ?? source.icon, tiles: mergeTiles(old.tiles, source.tiles) } : source);
   }
   const recent = [...history]
      .sort((a, b) => (b.count - a.count) || b.lastUsed.localeCompare(a.lastUsed))
      .slice(0, RECENT_MAX)
      .map((entry): ConceptTile => ({ kind: 'sentence', label: entry.text, icon: null }));
   const spell: Concept = { id: SPELL_ID, label: 'Spell', icon: SPELL_ICON, color: 'gray', tiles: [] };
   const said: Concept = { id: RECENT_ID, label: 'Said before', icon: RECENT_ICON, color: 'gray', tiles: recent };
   const rest = [...byKey.values()].filter((concept) => concept.tiles.length > 0);
   return [spell, ...(recent.length ? [said] : []), ...rest];
}
