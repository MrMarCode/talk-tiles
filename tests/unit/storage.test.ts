import { describe, expect, it } from 'vitest';
import { getDefaultConfig } from '../../src/lib/defaults';
import { loadConfig, saveConfig, STORAGE_KEY } from '../../src/lib/storage';

function makeMemoryStorage() {
   const data = new Map<string, string>();
   return {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
         data.set(key, value);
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
};

describe('storage', () => {

   it('saves and loads a config', () => {
      const storage = makeMemoryStorage();
      const config = getDefaultConfig();
      config.settings.rows = 3;
      saveConfig(config, storage);
      expect(loadConfig(storage).settings.rows).toBe(3);
   });

   it('returns defaults when storage throws', () => {
      expect(loadConfig(blockedStorage)).toEqual(getDefaultConfig());
   });

   it('reports false when saving throws', () => {
      expect(saveConfig(getDefaultConfig(), blockedStorage)).toBe(false);
   });

   it('returns defaults for a corrupt saved value', () => {
      const storage = makeMemoryStorage();
      storage.setItem(STORAGE_KEY, '{broken');
      expect(loadConfig(storage)).toEqual(getDefaultConfig());
   });

   it('returns defaults when there is no storage at all', () => {
      expect(loadConfig(null)).toEqual(getDefaultConfig());
   });

});
