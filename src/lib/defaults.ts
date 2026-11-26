import vocab from './default-vocab.json';
import corpus from './builder/corpus.json';
import groupsJson from './builder/groups.json';
import drillJson from './drill/sentences.json';
import antonymsJson from './drill/antonyms.json';
import meta from './default-package.json';
import type { Category, CategoryColor, ContentPackage, FollowUps, Settings, Starter, Tile, TileIcon, WordGroup } from './types';
import { CATEGORY_COLORS, PACKAGE_FORMAT } from './types';

export const DEFAULT_SETTINGS: Settings = {
   scale: 1,
   cols: 5,
   rows: 4,
   voiceURI: null,
   rate: 0.9,
   speakOnTap: false,
   highContrast: false,
   tapGuardMs: 300,
   suggestions: true,
};

/** Shape of src/lib/default-vocab.json. `search` is only for scripts/find-icons.mjs. */
interface VocabTile {
   label: string;
   speak?: string;
   icon: number | string | null;
   /** Says the tile at once on tap; a category sets it for all its tiles. */
   phrase?: boolean;
}

interface VocabCategory extends VocabTile {
   id: string;
   color: string;
   grid?: { cols: number; rows: number };
   tiles: VocabTile[];
}

/** A number is an ARASAAC id; a string names a picture in public/icons/custom/. */
export function toIcon(id: number | string | null): TileIcon | null {
   if (id === null) {
      return null;
   }
   return (typeof id === 'string') ? { kind: 'custom', name: id } : { kind: 'arasaac', id };
}

function toColor(color: string): CategoryColor {
   return (CATEGORY_COLORS as readonly string[]).includes(color) ? (color as CategoryColor) : 'gray';
}

function toTile(spec: VocabTile, id: string, phrase: boolean): Tile {
   const tile: Tile = { id, label: spec.label, icon: toIcon(spec.icon) };
   if (spec.speak) {
      tile.speak = spec.speak;
   }
   if (phrase) {
      tile.phrase = true;
   }
   return tile;
}

function toCategory(spec: VocabCategory): Category {
   const category: Category = {
      id: spec.id,
      label: spec.label,
      icon: toIcon(spec.icon),
      color: toColor(spec.color),
      tiles: spec.tiles.map((tile, index) => toTile(tile, `${spec.id}-${index + 1}`, (spec.phrase ?? tile.phrase) === true)),
   };
   if (spec.grid) {
      category.grid = { ...spec.grid };
   }
   return category;
}

/** Shape of src/lib/builder/groups.json; `icon` is the short form, as in default-vocab.json. */
interface GroupSpec {
   id: string;
   label: string;
   icon: number | string | null;
   color: string;
   words: { label: string; icon: number | string | null }[];
}

/** Shape of src/lib/drill/sentences.json. */
interface StarterSpec {
   id: string;
   label: string;
   icon: number | null;
   sentences: string[];
}

function toGroup(spec: GroupSpec): WordGroup {
   return {
      id: spec.id,
      label: spec.label,
      icon: toIcon(spec.icon),
      color: toColor(spec.color),
      words: spec.words.map((word) => ({ label: word.label, icon: toIcon(word.icon) })),
   };
}

/**
 * Builds the bundled generic package from the JSON files in src/lib. A new
 * object each call, so edits never touch the defaults.
 */
export function getDefaultPackage(): ContentPackage {
   const followUps = drillJson.followUps as Record<string, FollowUps>;
   return {
      format: PACKAGE_FORMAT,
      version: 2,
      name: meta.name,
      description: meta.description,
      aboutUser: meta.aboutUser,
      core: (vocab.core as VocabTile[]).map((tile, index) => toTile(tile, `core-${index + 1}`, false)),
      categories: (vocab.categories as VocabCategory[]).map(toCategory),
      groups: (groupsJson as GroupSpec[]).map(toGroup),
      starters: (drillJson.starters as StarterSpec[]).map((starter): Starter => ({
         id: starter.id,
         label: starter.label,
         icon: toIcon(starter.icon),
         sentences: [...starter.sentences],
      })),
      followUps: Object.fromEntries(Object.entries(followUps)
         .map(([key, value]) => [key, { similar: [...value.similar], contrast: [...value.contrast] }])),
      antonyms: { ...(antonymsJson as Record<string, string>) },
      sentences: [...(corpus as string[])],
   };
}
