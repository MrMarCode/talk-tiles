import { shallowReactive } from 'vue';
import type { ContentPackage, TileIcon } from './types';

/** Image bytes from an imported package zip. */
export interface StoredAsset {
   bytes: Uint8Array;
   type: string;
}

/** Where package images live. IndexedDB in the app; an in-memory stub in tests. */
export interface AssetStore {
   put(id: string, asset: StoredAsset): Promise<void>;
   get(id: string): Promise<StoredAsset | null>;
   delete(id: string): Promise<void>;
   listIds(): Promise<string[]>;
}

const DB_NAME = 'talk-tiles';
const STORE_NAME = 'assets';

function toPromise<T>(request: IDBRequest<T>): Promise<T> {
   return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
   });
}

function openDb(): Promise<IDBDatabase> {
   const request = globalThis.indexedDB.open(DB_NAME, 1);
   request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
   return toPromise(request);
}

/**
 * IndexedDB store. localStorage holds about 5 MB, too little for pictures. Every
 * call can throw (private mode, blocked site data, full quota); callers catch,
 * and a tile without its picture shows its label only.
 */
export function createIdbAssetStore(): AssetStore {
   let dbPromise: Promise<IDBDatabase> | null = null;
   const run = async <T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
      dbPromise ??= openDb();
      const db = await dbPromise;
      return toPromise(fn(db.transaction(STORE_NAME, mode).objectStore(STORE_NAME)));
   };
   return {
      put: async (id, asset) => {
         await run('readwrite', (store) => store.put({ blob: new Blob([asset.bytes as BlobPart], { type: asset.type }), type: asset.type }, id));
      },
      get: async (id) => {
         const value = await run<{ blob: Blob; type: string } | undefined>('readonly', (store) => store.get(id));
         return value ? { bytes: new Uint8Array(await value.blob.arrayBuffer()), type: value.type } : null;
      },
      delete: async (id) => {
         await run('readwrite', (store) => store.delete(id));
      },
      listIds: async () => (await run('readonly', (store) => store.getAllKeys())).map(String),
   };
}

/** Asset id → object URL. Reactive, so a tile shows its picture once the URL is ready. */
export const assetUrls = shallowReactive(new Map<string, string>());

/** Every asset id the package uses, in tiles, topics, groups, and sentence topics. */
export function listAssetIds(pkg: ContentPackage): string[] {
   const icons: (TileIcon | null)[] = [
      ...pkg.core.map((tile) => tile.icon),
      ...pkg.categories.flatMap((cat) => [cat.icon, ...cat.tiles.map((tile) => tile.icon)]),
      ...pkg.groups.flatMap((group) => [group.icon, ...group.words.map((word) => word.icon)]),
      ...pkg.starters.map((starter) => starter.icon),
   ];
   return [...new Set(icons.flatMap((icon) => ((icon?.kind === 'asset') ? [icon.id] : [])))];
}

/**
 * Makes object URLs for the package's assets and revokes the ones it no longer
 * uses. A missing or unreadable asset is skipped: its tile shows the label only.
 */
export async function syncAssetUrls(store: AssetStore, pkg: ContentPackage): Promise<void> {
   const wanted = new Set(listAssetIds(pkg));
   for (const [id, url] of [...assetUrls]) {
      if (!wanted.has(id)) {
         URL.revokeObjectURL(url);
         assetUrls.delete(id);
      }
   }
   const missing = [...wanted].filter((id) => !assetUrls.has(id));
   await Promise.all(missing.map(async (id) => {
      try {
         const asset = await store.get(id);
         if (asset) {
            assetUrls.set(id, URL.createObjectURL(new Blob([asset.bytes as BlobPart], { type: asset.type })));
         }
      } catch (err) {
         console.warn(`WARNING could not load picture ${id}`, err);
      }
   }));
}

/**
 * Deletes stored assets the package no longer uses. Call it only after Replace,
 * Reset, or a restore, so it can not race an import that is still storing images.
 *
 * @return number - how many assets were deleted
 */
export async function sweepAssets(store: AssetStore, pkg: ContentPackage): Promise<number> {
   const used = new Set(listAssetIds(pkg));
   try {
      const unused = (await store.listIds()).filter((id) => !used.has(id));
      await Promise.all(unused.map((id) => store.delete(id)));
      return unused.length;
   } catch (err) {
      console.warn('WARNING could not clean up stored pictures', err);
      return 0;
   }
}
