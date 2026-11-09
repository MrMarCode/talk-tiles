import vocab from './default-vocab.json';
import type { Category, CategoryColor, Config, Settings, Tile, TileIcon } from './types';
import { CATEGORY_COLORS } from './types';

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
   icon: number | null;
}

interface VocabCategory extends VocabTile {
   id: string;
   color: string;
   grid?: { cols: number; rows: number };
   phrase?: boolean;
   tiles: VocabTile[];
}

function toIcon(id: number | null): TileIcon | null {
   return (id === null) ? null : { kind: 'arasaac', id };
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
      tiles: spec.tiles.map((tile, index) => toTile(tile, `${spec.id}-${index + 1}`, spec.phrase === true)),
   };
   if (spec.grid) {
      category.grid = { ...spec.grid };
   }
   return category;
}

/** Builds a fresh default config. A new object each call, so edits never touch the defaults. */
export function getDefaultConfig(): Config {
   return {
      version: 1,
      settings: { ...DEFAULT_SETTINGS },
      core: (vocab.core as VocabTile[]).map((tile, index) => toTile(tile, `core-${index + 1}`, false)),
      categories: (vocab.categories as VocabCategory[]).map(toCategory),
   };
}
