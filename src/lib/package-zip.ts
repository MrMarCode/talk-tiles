import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import type { AssetStore } from './assets';
import { isRecord } from './config';
import { parseImport, parseImportJson, type ImportResult } from './package';
import type { Backup, ContentPackage } from './types';

/** One picture may cost at most this much; a 500px PNG is far smaller. */
export const IMAGE_MAX_BYTES = 1_000_000;
/** Caps the unpacked size of a zip, so a zip bomb can not fill the memory. */
export const ZIP_MAX_BYTES = 50_000_000;
export const PACKAGE_FILE = 'package.json';
export const BACKUP_FILE = 'backup.json';

const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];
const EXTENSIONS: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };

function startsWith(bytes: Uint8Array, prefix: readonly number[], offset = 0): boolean {
   return prefix.every((byte, index) => bytes[offset + index] === byte);
}

export function isZip(bytes: Uint8Array): boolean {
   return startsWith(bytes, ZIP_MAGIC);
}

/**
 * The image type from the first bytes, not the file name: a renamed file can
 * not pass as a picture. SVG is not accepted, since it can hold scripts.
 *
 * @return string | null - MIME type, or null when the bytes are no known picture
 */
export function sniffImageType(bytes: Uint8Array): string | null {
   const ascii = (offset: number, text: string) => startsWith(bytes, [...text].map((char) => char.charCodeAt(0)), offset);
   if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
      return 'image/png';
   }
   if (startsWith(bytes, [0xff, 0xd8, 0xff])) {
      return 'image/jpeg';
   }
   if (ascii(0, 'GIF87a') || ascii(0, 'GIF89a')) {
      return 'image/gif';
   }
   if (ascii(0, 'RIFF') && ascii(8, 'WEBP')) {
      return 'image/webp';
   }
   return null;
}

/** A zip entry name must stay inside the package: no absolute paths, drive letters, or "..". */
export function isSafePath(name: string): boolean {
   const hasBadChar = name.startsWith('/') || name.includes('\\') || name.includes(':') || name.includes('\0');
   return !hasBadChar && !name.split('/').includes('..');
}

async function hashBytes(bytes: Uint8Array): Promise<string> {
   const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes as BufferSource);
   return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Calls `fn` on every `icon` value in a parsed JSON tree and puts its result in place. */
async function mapIcons(node: unknown, fn: (icon: Record<string, unknown>) => Promise<unknown>): Promise<void> {
   if (Array.isArray(node)) {
      for (const item of node) {
         await mapIcons(item, fn);
      }
      return;
   }
   if (!isRecord(node)) {
      return;
   }
   for (const [key, value] of Object.entries(node)) {
      if ((key === 'icon') && isRecord(value)) {
         node[key] = await fn(value);
      } else {
         await mapIcons(value, fn);
      }
   }
}

/**
 * Stores the picture behind a `{ kind: 'file', path }` icon and returns its asset
 * icon. A missing, oversized, or non-image file gives null and a warning.
 */
async function storeFileIcon(
   path: unknown,
   files: Record<string, Uint8Array>,
   store: AssetStore,
   warnings: string[],
): Promise<{ kind: 'asset'; id: string } | null> {
   const name = (typeof path === 'string') ? path : '';
   const bytes = (name && isSafePath(name)) ? files[name] : undefined;
   if (!bytes) {
      warnings.push(`Picture "${name}" is not in the zip`);
      return null;
   }
   const type = sniffImageType(bytes);
   if (bytes.length > IMAGE_MAX_BYTES) {
      warnings.push(`Picture "${name}" is larger than ${IMAGE_MAX_BYTES / 1_000_000} MB`);
      return null;
   }
   if (!type) {
      warnings.push(`Picture "${name}" is not a PNG, JPEG, WebP, or GIF image`);
      return null;
   }
   const id = await hashBytes(bytes);
   await store.put(id, { bytes, type });
   return { kind: 'asset', id };
}

function unpack(bytes: Uint8Array): Record<string, Uint8Array> {
   let total = 0;
   const files = unzipSync(bytes, {
      filter: (file) => {
         if (!isSafePath(file.name)) {
            throw new Error(`The zip has an unsafe path: ${file.name}`);
         }
         total += file.originalSize;
         if (total > ZIP_MAX_BYTES) {
            throw new Error(`The zip is larger than ${ZIP_MAX_BYTES / 1_000_000} MB unpacked`);
         }
         const isWanted = [PACKAGE_FILE, BACKUP_FILE].includes(file.name) || file.name.startsWith('images/');
         return isWanted && !file.name.endsWith('/');
      },
   });
   // The sizes above come from the zip headers, which can lie; check what was unpacked.
   const unpacked = Object.values(files).reduce((sum, file) => sum + file.length, 0);
   if (unpacked > ZIP_MAX_BYTES) {
      throw new Error(`The zip is larger than ${ZIP_MAX_BYTES / 1_000_000} MB unpacked`);
   }
   return files;
}

/**
 * Reads an imported file: a .json package, config, or backup, or a .zip with
 * package.json or backup.json plus an images/ folder. Pictures are stored in
 * `store` before the result returns, and their icons point at the stored assets.
 */
export async function readImportFile(bytes: Uint8Array, store: AssetStore): Promise<ImportResult> {
   if (!isZip(bytes)) {
      return parseImportJson(strFromU8(bytes));
   }
   let files: Record<string, Uint8Array>;
   try {
      files = unpack(bytes);
   } catch (err) {
      return { ok: false, errors: [(err instanceof Error) ? err.message : 'The zip could not be read.'] };
   }
   const json = files[PACKAGE_FILE] ?? files[BACKUP_FILE];
   if (!json) {
      return { ok: false, errors: [`The zip has no ${PACKAGE_FILE} or ${BACKUP_FILE}.`] };
   }
   let parsed: unknown;
   try {
      parsed = JSON.parse(strFromU8(json));
   } catch {
      return { ok: false, errors: ['The JSON in the zip is not valid.'] };
   }
   const warnings: string[] = [];
   try {
      await mapIcons(parsed, (icon) => ((icon.kind === 'file') ? storeFileIcon(icon.path, files, store, warnings) : Promise.resolve(icon)));
   } catch (err) {
      return { ok: false, errors: [`Could not store the pictures on this device: ${String(err)}`] };
   }
   const result = parseImport(parsed);
   return result.ok ? { ...result, warnings: [...warnings, ...result.warnings] } : result;
}

/**
 * Builds an export zip: the JSON file plus images/<id>.<ext> for every stored
 * picture it uses, with those icons written as `{ kind: 'file', path }`. An
 * asset missing from the store becomes no picture.
 *
 * @param string fileName - PACKAGE_FILE or BACKUP_FILE
 */
export async function buildExportZip(fileName: string, data: ContentPackage | Backup, store: AssetStore): Promise<Uint8Array> {
   const copy: unknown = JSON.parse(JSON.stringify(data));
   const zipped: Zippable = {};
   await mapIcons(copy, async (icon) => {
      if ((icon.kind !== 'asset') || (typeof icon.id !== 'string')) {
         return icon;
      }
      const asset = await store.get(icon.id).catch(() => null);
      if (!asset) {
         return null;
      }
      const path = `images/${icon.id}.${EXTENSIONS[asset.type] ?? 'bin'}`;
      zipped[path] = asset.bytes;
      return { kind: 'file', path };
   });
   zipped[fileName] = strToU8(`${JSON.stringify(copy, null, 2)}\n`);
   return zipSync(zipped);
}
