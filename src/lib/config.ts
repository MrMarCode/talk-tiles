import { DEFAULT_SETTINGS, getDefaultConfig } from './defaults';
import { clampCols, clampInt, clampRows } from './paging';
import { clampScale } from './scale';
import type { Category, CategoryColor, Config, Settings, Tile, TileIcon } from './types';
import { CATEGORY_COLORS } from './types';

export const LABEL_MAX = 60;
export const SPEAK_MAX = 300;
/** About 1.5 MB of base64; a 500px PNG is far smaller. Caps what one tile can cost in storage. */
export const IMAGE_SRC_MAX = 2_000_000;
const DATA_URL_PATTERN = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/u;

export type ValidationResult =
   | { ok: true; config: Config; warnings: string[] }
   | { ok: false; errors: string[] };

function isRecord(value: unknown): value is Record<string, unknown> {
   return (typeof value === 'object') && (value !== null) && !Array.isArray(value);
}

/** Trims, drops control characters, and caps the length of free text. */
export function cleanText(value: unknown, maxLength: number): string {
   if (typeof value !== 'string') {
      return '';
   }
   // eslint-disable-next-line no-control-regex
   const noControl = value.replace(/[\u0000-\u001f\u007f]/gu, ' ');
   return Array.from(noControl.trim()).slice(0, maxLength).join('');
}

function clampFloat(value: unknown, min: number, max: number, fallback: number): number {
   const num = Number(value);
   if (!Number.isFinite(num)) {
      return fallback;
   }
   return Math.min(Math.max(num, min), max);
}

/** Missing or out-of-range settings fall back to defaults or the nearest legal value. */
export function normalizeSettings(raw: unknown): Settings {
   const src = isRecord(raw) ? raw : {};
   const voiceURI = ((typeof src.voiceURI === 'string') && src.voiceURI) ? src.voiceURI : null;
   return {
      scale: clampScale(src.scale, DEFAULT_SETTINGS.scale),
      cols: clampCols(src.cols, DEFAULT_SETTINGS.cols),
      rows: clampRows(src.rows, DEFAULT_SETTINGS.rows),
      voiceURI,
      rate: clampFloat(src.rate, 0.5, 2, DEFAULT_SETTINGS.rate),
      speakOnTap: (typeof src.speakOnTap === 'boolean') ? src.speakOnTap : DEFAULT_SETTINGS.speakOnTap,
      highContrast: (typeof src.highContrast === 'boolean') ? src.highContrast : DEFAULT_SETTINGS.highContrast,
      tapGuardMs: clampInt(src.tapGuardMs, 0, 2000, DEFAULT_SETTINGS.tapGuardMs),
      suggestions: (typeof src.suggestions === 'boolean') ? src.suggestions : DEFAULT_SETTINGS.suggestions,
   };
}

/**
 * Accepts a bundled pictogram id or an inline image data URL. Anything else
 * (remote URLs included) becomes null: the app makes no network calls at runtime.
 */
export function normalizeIcon(raw: unknown): TileIcon | null {
   if (!isRecord(raw)) {
      return null;
   }
   if ((raw.kind === 'arasaac') && Number.isInteger(raw.id) && (Number(raw.id) > 0)) {
      return { kind: 'arasaac', id: Number(raw.id) };
   }
   const isImage = (raw.kind === 'image') && (typeof raw.src === 'string');
   if (isImage && (raw.src as string).length <= IMAGE_SRC_MAX && DATA_URL_PATTERN.test(raw.src as string)) {
      return { kind: 'image', src: raw.src as string };
   }
   return null;
}

function normalizeColor(raw: unknown): CategoryColor {
   return (CATEGORY_COLORS as readonly unknown[]).includes(raw) ? (raw as CategoryColor) : 'gray';
}

/** Gives a unique id; keeps `wanted` when it is free. */
function claimId(wanted: unknown, prefix: string, used: Set<string>): string {
   const base = cleanText(wanted, 64) || prefix;
   let id = base;
   let counter = 2;
   while (used.has(id)) {
      id = `${base}-${counter++}`;
   }
   used.add(id);
   return id;
}

function normalizeTile(raw: unknown, where: string, used: Set<string>, errors: string[]): Tile | null {
   if (!isRecord(raw)) {
      errors.push(`${where}: not an object`);
      return null;
   }
   const label = cleanText(raw.label, LABEL_MAX);
   if (!label) {
      errors.push(`${where}: label is missing`);
      return null;
   }
   const tile: Tile = {
      id: claimId(raw.id, 'tile', used),
      label,
      icon: normalizeIcon(raw.icon),
   };
   const speak = cleanText(raw.speak, SPEAK_MAX);
   if (speak && (speak !== label)) {
      tile.speak = speak;
   }
   if (raw.phrase === true) {
      tile.phrase = true;
   }
   return tile;
}

function normalizeTiles(raw: unknown, where: string, used: Set<string>, errors: string[]): Tile[] {
   if (!Array.isArray(raw)) {
      errors.push(`${where}: tiles must be a list`);
      return [];
   }
   return raw
      .map((item, index) => normalizeTile(item, `${where} tile ${index + 1}`, used, errors))
      .filter((tile): tile is Tile => tile !== null);
}

/**
 * Checks and repairs a config from storage or an imported file. Fatal problems
 * (not an object, no categories list) fail; bad single tiles are dropped and
 * listed in `warnings`, so one typo does not lose a whole vocabulary.
 *
 * @param unknown raw - parsed JSON
 * @return ValidationResult - repaired config, or the reasons it was rejected
 */
export function validateConfig(raw: unknown): ValidationResult {
   if (!isRecord(raw)) {
      return { ok: false, errors: ['The file is not a Talk Tiles config (expected a JSON object).'] };
   }
   if (!Array.isArray(raw.categories)) {
      return { ok: false, errors: ['The config has no "categories" list.'] };
   }
   if ((raw.version !== undefined) && (raw.version !== 1)) {
      return { ok: false, errors: [`Unsupported config version: ${String(raw.version)}.`] };
   }

   const warnings: string[] = [];
   const usedIds = new Set<string>();
   const core = (raw.core === undefined)
      ? getDefaultConfig().core
      : normalizeTiles(raw.core, 'Core row', usedIds, warnings);

   const categories: Category[] = [];
   raw.categories.forEach((item, index) => {
      const where = `Category ${index + 1}`;
      if (!isRecord(item)) {
         warnings.push(`${where}: not an object`);
         return;
      }
      const label = cleanText(item.label, LABEL_MAX);
      if (!label) {
         warnings.push(`${where}: label is missing`);
         return;
      }
      const category: Category = {
         id: claimId(item.id, 'category', usedIds),
         label,
         icon: normalizeIcon(item.icon),
         color: normalizeColor(item.color),
         tiles: normalizeTiles(item.tiles, `"${label}"`, usedIds, warnings),
      };
      if (isRecord(item.grid)) {
         category.grid = {
            cols: clampCols(item.grid.cols, DEFAULT_SETTINGS.cols),
            rows: clampRows(item.grid.rows, DEFAULT_SETTINGS.rows),
         };
      }
      categories.push(category);
   });

   return {
      ok: true,
      warnings,
      config: { version: 1, settings: normalizeSettings(raw.settings), core, categories },
   };
}

/** Parses the text of an imported file. */
export function parseConfigJson(text: string): ValidationResult {
   let parsed: unknown;
   try {
      parsed = JSON.parse(text);
   } catch {
      return { ok: false, errors: ['The file is not valid JSON.'] };
   }
   return validateConfig(parsed);
}

export function serializeConfig(config: Config): string {
   return `${JSON.stringify(config, null, 2)}\n`;
}

/** New ids for tiles and categories added in the editor. */
export function createId(prefix: string): string {
   const random = Math.random().toString(36).slice(2, 8);
   return `${prefix}-${Date.now().toString(36)}-${random}`;
}
