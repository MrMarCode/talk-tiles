/**
 * The OpenRouter key store. Write-only for the UI: components get only
 * hasApiKey(); readApiKey() is for the request code in ai.ts. The key stays out
 * of Vue state, the package, the settings, and every export.
 */
export const AI_KEY_KEY = 'talk-tiles:ai-key';

type KeyStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;

function getStorage(): Storage | null {
   try {
      return globalThis.localStorage ?? null;
   } catch {
      return null;
   }
}

export function readApiKey(storage: Pick<Storage, 'getItem'> | null = getStorage()): string {
   try {
      return storage?.getItem(AI_KEY_KEY)?.trim() ?? '';
   } catch {
      return '';
   }
}

export function hasApiKey(storage: Pick<Storage, 'getItem'> | null = getStorage()): boolean {
   return readApiKey(storage) !== '';
}

/** @return boolean - false when the key is blank or the browser refused to store it */
export function setApiKey(key: string, storage: KeyStore = getStorage()): boolean {
   const clean = key.trim();
   if (!clean || !storage) {
      return false;
   }
   try {
      storage.setItem(AI_KEY_KEY, clean);
      return true;
   } catch (err) {
      console.warn('WARNING could not save the AI key', err);
      return false;
   }
}

export function clearApiKey(storage: KeyStore = getStorage()): void {
   try {
      storage?.removeItem(AI_KEY_KEY);
   } catch (err) {
      console.warn('WARNING could not remove the AI key', err);
   }
}
