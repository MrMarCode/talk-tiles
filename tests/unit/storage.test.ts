import { describe, expect, it } from 'vitest';
import { AI_SETTINGS_KEY, DEFAULT_AI_ENDPOINT, DEFAULT_AI_MODEL } from '../../src/lib/ai';
import { DEFAULT_SETTINGS, getDefaultPackage } from '../../src/lib/defaults';
import { HISTORY_KEY } from '../../src/lib/history';
import { createBackup, serializePackage } from '../../src/lib/package';
import { AI_KEY_KEY, clearApiKey, hasApiKey, readApiKey, setApiKey } from '../../src/lib/secrets';
import {
   loadAiSettings,
   loadHistory,
   loadPackage,
   loadSettings,
   migrateStorage,
   OLD_CONFIG_KEY,
   PACKAGE_KEY,
   saveAiSettings,
   savePackage,
   saveSettings,
   SETTINGS_KEY,
} from '../../src/lib/storage';

const FAKE_KEY = 'sk-or-test-not-a-real-key';

function makeMemoryStorage() {
   const data = new Map<string, string>();
   return {
      data,
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
         data.set(key, value);
      },
      removeItem: (key: string) => {
         data.delete(key);
      },
   };
}

const blockedStorage = {
   getItem: (): string | null => {
      throw new Error('SecurityError');
   },
   setItem: (): void => {
      throw new Error('QuotaExceededError');
   },
   removeItem: (): void => {
      throw new Error('SecurityError');
   },
};

describe('storage', () => {

   it('saves and loads a package', () => {
      const storage = makeMemoryStorage();
      const pkg = { ...getDefaultPackage(), name: 'Mine' };
      savePackage(pkg, storage);
      expect(loadPackage(storage).name).toBe('Mine');
   });

   it('saves and loads settings under their own key', () => {
      const storage = makeMemoryStorage();
      saveSettings({ ...DEFAULT_SETTINGS, rows: 3 }, storage);
      expect([loadSettings(storage).rows, storage.data.has(PACKAGE_KEY)]).toEqual([3, false]);
   });

   it('returns defaults when storage throws', () => {
      expect([loadPackage(blockedStorage), loadSettings(blockedStorage)]).toEqual([getDefaultPackage(), DEFAULT_SETTINGS]);
   });

   it('reports false when saving throws', () => {
      expect(savePackage(getDefaultPackage(), blockedStorage)).toBe(false);
   });

   it('returns the default package for a corrupt saved value', () => {
      const storage = makeMemoryStorage();
      storage.setItem(PACKAGE_KEY, '{broken');
      expect(loadPackage(storage)).toEqual(getDefaultPackage());
   });

   it('returns defaults when there is no storage at all', () => {
      expect(loadPackage(null)).toEqual(getDefaultPackage());
   });

   it('reads an old string history as entries', () => {
      const storage = makeMemoryStorage();
      storage.setItem(HISTORY_KEY, '["Hello"]');
      const now = new Date('2026-11-26T10:00:00.000Z');
      expect(loadHistory(storage, now)).toEqual([{ text: 'Hello', count: 1, lastUsed: now.toISOString() }]);
   });

});

describe('AI key store', () => {

   it('stores a key apart from the AI settings', () => {
      const storage = makeMemoryStorage();
      setApiKey(` ${FAKE_KEY} `, storage);
      saveAiSettings({ enabled: true, model: DEFAULT_AI_MODEL, endpoint: DEFAULT_AI_ENDPOINT }, storage);
      expect([hasApiKey(storage), readApiKey(storage), storage.data.get(AI_SETTINGS_KEY)?.includes(FAKE_KEY)])
         .toEqual([true, FAKE_KEY, false]);
   });

   it('has no key after it is removed', () => {
      const storage = makeMemoryStorage();
      setApiKey(FAKE_KEY, storage);
      clearApiKey(storage);
      expect(hasApiKey(storage)).toBe(false);
   });

   it('does not store a blank key', () => {
      const storage = makeMemoryStorage();
      expect([setApiKey('   ', storage), storage.data.has(AI_KEY_KEY)]).toEqual([false, false]);
   });

   it('reports no key when storage throws', () => {
      expect([hasApiKey(blockedStorage), setApiKey(FAKE_KEY, blockedStorage)]).toEqual([false, false]);
   });

   it('keeps the key and endpoint out of a saved package and a full backup', () => {
      const storage = makeMemoryStorage();
      setApiKey(FAKE_KEY, storage);
      const pkg = getDefaultPackage();
      const backup = JSON.stringify(createBackup(pkg, DEFAULT_SETTINGS, [], []));
      const text = `${serializePackage(pkg)}${backup}`;
      expect([text.includes(FAKE_KEY), text.includes(DEFAULT_AI_ENDPOINT)]).toEqual([false, false]);
   });

});

describe('migrateStorage', () => {

   it('moves an old apiKey from the AI settings to the key store', () => {
      const storage = makeMemoryStorage();
      storage.setItem(AI_SETTINGS_KEY, JSON.stringify({ enabled: true, apiKey: FAKE_KEY, model: 'x/y' }));
      migrateStorage(storage);
      expect([readApiKey(storage), storage.data.get(AI_SETTINGS_KEY)?.includes(FAKE_KEY), loadAiSettings(storage).model])
         .toEqual([FAKE_KEY, false, 'x/y']);
   });

   it('keeps a key that is already in the key store', () => {
      const storage = makeMemoryStorage();
      setApiKey('sk-or-newer', storage);
      storage.setItem(AI_SETTINGS_KEY, JSON.stringify({ enabled: true, apiKey: FAKE_KEY }));
      migrateStorage(storage);
      expect([readApiKey(storage), storage.data.get(AI_SETTINGS_KEY)?.includes(FAKE_KEY)]).toEqual(['sk-or-newer', false]);
   });

   it('splits an old config into settings and a package and removes the old key', () => {
      const storage = makeMemoryStorage();
      const oldConfig = {
         version: 1,
         settings: { ...DEFAULT_SETTINGS, cols: 3 },
         core: [{ id: 'c1', label: 'yes', icon: null }],
         categories: [{ id: 'food', label: 'Food', color: 'green', tiles: [{ id: 't1', label: 'tea', icon: null }] }],
      };
      storage.setItem(OLD_CONFIG_KEY, JSON.stringify(oldConfig));
      migrateStorage(storage);
      const pkg = loadPackage(storage);
      expect({
         cols: loadSettings(storage).cols,
         topics: pkg.categories.map((cat) => cat.label),
         core: pkg.core.map((tile) => tile.label),
         hasGroups: pkg.groups.length > 0,
         hasSentences: pkg.sentences.length > 0,
         isOldKeyGone: !storage.data.has(OLD_CONFIG_KEY),
         hasSettingsKey: storage.data.has(SETTINGS_KEY),
      }).toEqual({ cols: 3, topics: ['Food'], core: ['yes'], hasGroups: true, hasSentences: true, isOldKeyGone: true, hasSettingsKey: true });
   });

   it('does not overwrite a package that already exists', () => {
      const storage = makeMemoryStorage();
      savePackage({ ...getDefaultPackage(), name: 'Mine' }, storage);
      storage.setItem(OLD_CONFIG_KEY, JSON.stringify({ version: 1, categories: [] }));
      migrateStorage(storage);
      expect(loadPackage(storage).name).toBe('Mine');
   });

   it('gives the same storage when run twice', () => {
      const storage = makeMemoryStorage();
      storage.setItem(OLD_CONFIG_KEY, JSON.stringify({ version: 1, categories: [] }));
      storage.setItem(AI_SETTINGS_KEY, JSON.stringify({ apiKey: FAKE_KEY }));
      migrateStorage(storage);
      const once = new Map(storage.data);
      migrateStorage(storage);
      expect(storage.data).toEqual(once);
   });

});
