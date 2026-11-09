import { AI_KEY, normalizeAiSettings } from './ai';
import { serializeConfig, validateConfig } from './config';
import { getDefaultConfig } from './defaults';
import { HISTORY_KEY, parseHistory } from './history';
import type { AiSettings, Config } from './types';

export const STORAGE_KEY = 'talk-tiles:config';

type ReadStore = Pick<Storage, 'getItem'> | null;
type WriteStore = Pick<Storage, 'setItem'> | null;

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

export function loadConfig(storage: ReadStore = getStorage()): Config {
   const text = readText(STORAGE_KEY, storage);
   if (!text) {
      return getDefaultConfig();
   }
   try {
      const result = validateConfig(JSON.parse(text));
      return result.ok ? result.config : getDefaultConfig();
   } catch {
      return getDefaultConfig();
   }
}

export function saveConfig(config: Config, storage: WriteStore = getStorage()): boolean {
   return writeText(STORAGE_KEY, serializeConfig(config), storage);
}

export function loadHistory(storage: ReadStore = getStorage()): string[] {
   return parseHistory(readText(HISTORY_KEY, storage));
}

export function saveHistory(history: readonly string[], storage: WriteStore = getStorage()): boolean {
   return writeText(HISTORY_KEY, JSON.stringify(history), storage);
}

export function loadAiSettings(storage: ReadStore = getStorage()): AiSettings {
   const text = readText(AI_KEY, storage);
   try {
      return normalizeAiSettings(text ? JSON.parse(text) : null);
   } catch {
      return normalizeAiSettings(null);
   }
}

export function saveAiSettings(settings: AiSettings, storage: WriteStore = getStorage()): boolean {
   return writeText(AI_KEY, JSON.stringify(settings), storage);
}
