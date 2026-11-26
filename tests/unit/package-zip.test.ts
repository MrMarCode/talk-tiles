import { strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { AssetStore, StoredAsset } from '../../src/lib/assets';
import { listAssetIds, sweepAssets } from '../../src/lib/assets';
import { buildExportZip, IMAGE_MAX_BYTES, isSafePath, PACKAGE_FILE, readImportFile, sniffImageType } from '../../src/lib/package-zip';
import type { ContentPackage } from '../../src/lib/types';

const PNG_HEADER = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** In-memory stand-in for the IndexedDB store. */
function makeMemoryStore(): AssetStore & { data: Map<string, StoredAsset> } {
   const data = new Map<string, StoredAsset>();
   return {
      data,
      put: async (id, asset) => {
         data.set(id, asset);
      },
      get: async (id) => data.get(id) ?? null,
      delete: async (id) => {
         data.delete(id);
      },
      listIds: async () => [...data.keys()],
   };
}

function makePng(fill: number, size = 32): Uint8Array {
   return new Uint8Array([...PNG_HEADER, ...new Array(size).fill(fill)]);
}

function makePackageJson(icon: unknown): unknown {
   return {
      format: 'talk-tiles-package',
      version: 2,
      name: 'Pets',
      categories: [{ id: 'pets', label: 'Pets', icon, color: 'blue', tiles: [{ id: 'dog', label: 'dog', icon }] }],
   };
}

function makeZip(files: Record<string, Uint8Array | unknown>): Uint8Array {
   const entries: Zippable = {};
   for (const [name, value] of Object.entries(files)) {
      entries[name] = (value instanceof Uint8Array) ? value : strToU8(JSON.stringify(value));
   }
   return zipSync(entries);
}

describe('readImportFile', () => {

   it('stores the pictures of a zip and points the icons at them', async () => {
      const store = makeMemoryStore();
      const zip = makeZip({ [PACKAGE_FILE]: makePackageJson({ kind: 'file', path: 'images/dog.png' }), 'images/dog.png': makePng(1) });
      const result = await readImportFile(zip, store);
      const pkg = (result.ok && (result.kind === 'package')) ? result.package : null;
      expect([pkg?.categories[0].tiles[0].icon?.kind, store.data.size, result.ok && result.warnings]).toEqual(['asset', 1, []]);
   });

   it('stores a picture used twice only once', async () => {
      const store = makeMemoryStore();
      const zip = makeZip({
         [PACKAGE_FILE]: makePackageJson({ kind: 'file', path: 'images/dog.png' }),
         'images/dog.png': makePng(1),
      });
      await readImportFile(zip, store);
      expect(store.data.size).toBe(1);
   });

   it('rejects a zip with a path that leaves the package', async () => {
      const zip = makeZip({ [PACKAGE_FILE]: makePackageJson(null), '../evil.png': makePng(1) });
      const result = await readImportFile(zip, makeMemoryStore());
      expect(!result.ok && result.errors[0]).toContain('unsafe path');
   });

   it('drops an icon whose path points outside the zip folder', async () => {
      const zip = makeZip({ [PACKAGE_FILE]: makePackageJson({ kind: 'file', path: '../images/dog.png' }), 'images/dog.png': makePng(1) });
      const result = await readImportFile(zip, makeMemoryStore());
      const pkg = (result.ok && (result.kind === 'package')) ? result.package : null;
      expect([pkg?.categories[0].icon, result.ok && result.warnings.length]).toEqual([null, 2]);
   });

   it('drops a picture whose bytes are not an image, whatever its name', async () => {
      const store = makeMemoryStore();
      const zip = makeZip({ [PACKAGE_FILE]: makePackageJson({ kind: 'file', path: 'images/dog.png' }), 'images/dog.png': strToU8('<svg onload=alert(1)>') });
      const result = await readImportFile(zip, store);
      expect([store.data.size, result.ok && result.warnings[0]]).toEqual([0, 'Picture "images/dog.png" is not a PNG, JPEG, WebP, or GIF image']);
   });

   it('drops a picture larger than the limit', async () => {
      const store = makeMemoryStore();
      const zip = makeZip({ [PACKAGE_FILE]: makePackageJson({ kind: 'file', path: 'images/big.png' }), 'images/big.png': makePng(0, IMAGE_MAX_BYTES) });
      const result = await readImportFile(zip, store);
      expect([store.data.size, result.ok && result.warnings[0]]).toEqual([0, 'Picture "images/big.png" is larger than 1 MB']);
   });

   it('rejects a zip without package.json or backup.json', async () => {
      const result = await readImportFile(makeZip({ 'images/dog.png': makePng(1) }), makeMemoryStore());
      expect(result.ok).toBe(false);
   });

   it('reads a plain JSON file too', async () => {
      const result = await readImportFile(strToU8(JSON.stringify(makePackageJson(null))), makeMemoryStore());
      expect(result.ok && (result.kind === 'package') && result.package.name).toBe('Pets');
   });

});

describe('buildExportZip', () => {

   it('keeps the pictures through an export and a new import', async () => {
      const store = makeMemoryStore();
      const zip = makeZip({ [PACKAGE_FILE]: makePackageJson({ kind: 'file', path: 'images/dog.png' }), 'images/dog.png': makePng(7) });
      const first = await readImportFile(zip, store);
      const pkg = (first.ok && (first.kind === 'package')) ? first.package : null;
      const exported = await buildExportZip(PACKAGE_FILE, pkg!, store);
      const otherDevice = makeMemoryStore();
      const second = await readImportFile(exported, otherDevice);
      expect([second.ok && (second.kind === 'package') && second.package, [...otherDevice.data.values()]]).toEqual([pkg, [...store.data.values()]]);
   });

   it('writes asset icons as file paths inside the zip', async () => {
      const store = makeMemoryStore();
      const id = 'b'.repeat(64);
      await store.put(id, { bytes: makePng(2), type: 'image/png' });
      const pkg = { format: 'talk-tiles-package', version: 2, categories: [{ id: 'c', label: 'C', icon: { kind: 'asset', id }, tiles: [] }] };
      const files = unzipSync(await buildExportZip(PACKAGE_FILE, pkg as unknown as ContentPackage, store));
      const json = JSON.parse(new TextDecoder().decode(files[PACKAGE_FILE]));
      expect([json.categories[0].icon, Object.keys(files).sort()]).toEqual([{ kind: 'file', path: `images/${id}.png` }, [`images/${id}.png`, PACKAGE_FILE]]);
   });

});

describe('isSafePath and sniffImageType', () => {

   it('rejects absolute paths, drive letters, backslashes, and ".."', () => {
      expect(['/etc/x', 'C:/x', 'images\\x.png', 'images/../x', 'images/x.png'].map(isSafePath)).toEqual([false, false, false, false, true]);
   });

   it('tells image types from their first bytes', () => {
      const types = [makePng(0), new Uint8Array([0xff, 0xd8, 0xff, 0]), strToU8('GIF89a..'), strToU8('RIFF....WEBP'), strToU8('<svg>')]
         .map(sniffImageType);
      expect(types).toEqual(['image/png', 'image/jpeg', 'image/gif', 'image/webp', null]);
   });

});

describe('sweepAssets', () => {

   it('deletes stored pictures the package no longer uses', async () => {
      const store = makeMemoryStore();
      const used = 'c'.repeat(64);
      await store.put(used, { bytes: makePng(1), type: 'image/png' });
      await store.put('d'.repeat(64), { bytes: makePng(2), type: 'image/png' });
      const pkg = { core: [{ id: 't', label: 't', icon: { kind: 'asset', id: used } }], categories: [], groups: [], starters: [] };
      const deleted = await sweepAssets(store, pkg as unknown as ContentPackage);
      expect([deleted, await store.listIds(), listAssetIds(pkg as unknown as ContentPackage)]).toEqual([1, [used], [used]]);
   });

});
