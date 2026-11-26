import { AI_SETTINGS_KEY, normalizeAiSettings } from './ai';
import { normalizeSettings } from './config';
import { getDefaultPackage } from './defaults';
import { HISTORY_KEY, parseHistory } from './history';
import { getConfigSettings, serializePackage, validatePackage } from './package';
import { readApiKey, setApiKey } from './secrets';
import { parseWords, WORDS_KEY, type WordEntry } from './word-memory';
import type { AiSettings, ContentPackage, HistoryEntry, Settings } from './types';

export const PACKAGE_KEY = 'talk-tiles:package';
export const SETTINGS_KEY = 'talk-tiles:settings';
/** The old single key with settings, core, and topics; read only to migrate. */
export const OLD_CONFIG_KEY = 'talk-tiles:config';
const OLD_OFFERED_KEY = 'talk-tiles:offered-categories';

type ReadStore = Pick<Storage, 'getItem'> | null;
type WriteStore = Pick<Storage, 'setItem'> | null;
type FullStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;

// Every storage call sits in try/catch: Safari private mode, blocked site data,
// and a full quota all throw, and the board must still work without storage.
function getStorage(): Storage | null {
   try {
      return globalThis.localStorage ?? null;
   } catch {
      return null;
   }
}

function readText(key: string, storage: ReadStore): string | null {
   try {
      return storage?.getItem(key) ?? null;
   } catch (err) {
      console.warn(`WARNING could not read ${key}`, err);
      return null;
   }
}

/** @return boolean - false when the browser refused to store the value */
function writeText(key: string, text: string, storage: WriteStore): boolean {
   try {
      if (!storage) {
         return false;
      }
      storage.setItem(key, text);
      return true;
   } catch (err) {
      console.warn(`WARNING could not save ${key}`, err);
      return false;
   }
}

function removeKey(key: string, storage: FullStore): void {
   try {
      storage?.removeItem(key);
   } catch (err) {
      console.warn(`WARNING could not remove ${key}`, err);
   }
}

function readJson(key: string, storage: ReadStore): unknown {
   const text = readText(key, storage);
   try {
      return text ? JSON.parse(text) : null;
   } catch {
      return null;
   }
}

export function loadPackage(storage: ReadStore = getStorage()): ContentPackage {
   const result = validatePackage(readJson(PACKAGE_KEY, storage));
   return result.ok ? result.package : getDefaultPackage();
}

export function savePackage(pkg: ContentPackage, storage: WriteStore = getStorage()): boolean {
   return writeText(PACKAGE_KEY, serializePackage(pkg), storage);
}

export function loadSettings(storage: ReadStore = getStorage()): Settings {
   return normalizeSettings(readJson(SETTINGS_KEY, storage));
}

export function saveSettings(settings: Settings, storage: WriteStore = getStorage()): boolean {
   return writeText(SETTINGS_KEY, JSON.stringify(settings), storage);
}

export function loadHistory(storage: ReadStore = getStorage(), now = new Date()): HistoryEntry[] {
   return parseHistory(readText(HISTORY_KEY, storage), now);
}

export function saveHistory(history: readonly HistoryEntry[], storage: WriteStore = getStorage()): boolean {
   return writeText(HISTORY_KEY, JSON.stringify(history), storage);
}

export function loadWords(storage: ReadStore = getStorage(), now = new Date()): WordEntry[] {
   return parseWords(readText(WORDS_KEY, storage), now);
}

export function saveWords(words: readonly WordEntry[], storage: WriteStore = getStorage()): boolean {
   return writeText(WORDS_KEY, JSON.stringify(words), storage);
}

export function loadAiSettings(storage: ReadStore = getStorage()): AiSettings {
   return normalizeAiSettings(readJson(AI_SETTINGS_KEY, storage));
}

export function saveAiSettings(settings: AiSettings, storage: WriteStore = getStorage()): boolean {
   const { enabled, model, endpoint } = settings;
   return writeText(AI_SETTINGS_KEY, JSON.stringify({ enabled, model, endpoint }), storage);
}

/**
 * One-time moves from older storage layouts; safe to run on every start.
 * 1. An `apiKey` inside `talk-tiles:ai` moves to the key store, and the
 *    settings are written back without it.
 * 2. The old `talk-tiles:config` splits into settings and a package (its core
 *    and topics with the default groups, sentence topics, and corpus). The old
 *    keys are removed only after both new values are saved.
 * The history needs no step: parseHistory reads the old string lists.
 */
export function migrateStorage(storage: FullStore = getStorage()): void {
   const oldAi = readJson(AI_SETTINGS_KEY, storage) as Record<string, unknown> | null;
   const oldKey = (typeof oldAi?.apiKey === 'string') ? oldAi.apiKey.trim() : '';
   if (oldAi && ('apiKey' in oldAi)) {
      const isMoved = !oldKey || (readApiKey(storage) !== '') || setApiKey(oldKey, storage);
      if (isMoved) {
         saveAiSettings(normalizeAiSettings(oldAi), storage);
      }
   }

   const oldConfig = readJson(OLD_CONFIG_KEY, storage);
   if (!oldConfig || (readText(PACKAGE_KEY, storage) !== null)) {
      return;
   }
   const result = validatePackage(oldConfig);
   if (!result.ok) {
      return;
   }
   const hasSettings = readText(SETTINGS_KEY, storage) !== null;
   const isSettingsSaved = hasSettings || saveSettings(getConfigSettings(oldConfig), storage);
   if (isSettingsSaved && savePackage(result.package, storage)) {
      removeKey(OLD_CONFIG_KEY, storage);
      removeKey(OLD_OFFERED_KEY, storage);
   }
}
