import { assetUrls } from './assets';
import type { TileIcon } from './types';

const SEARCH_API = 'https://api.arasaac.org/v1/pictograms/en/search/';
export const ARASAAC_CREDIT =
   'Pictograms author: Sergio Palao. Origin: ARASAAC (http://www.arasaac.org). License: CC (BY-NC-SA). Owner: Government of Aragon (Spain)';
export const ARASAAC_LICENSE_URL = 'https://creativecommons.org/licenses/by-nc-sa/4.0/';
export const MAX_IMAGE_PX = 500;

/** Relative path, so it resolves under any host folder the app is served from. */
export function getIconSrc(icon: TileIcon | null): string | null {
   if (!icon) {
      return null;
   }
   switch (icon.kind) {
      case 'arasaac': {
         return `icons/arasaac/${icon.id}.png`;
      }
      case 'custom': {
         return `icons/custom/${icon.name}.png`;
      }
      case 'asset': {
         // Null until syncAssetUrls has read the picture from IndexedDB; the label shows meanwhile.
         return assetUrls.get(icon.id) ?? null;
      }
      default: {
         return icon.src;
      }
   }
}

export function getArasaacUrl(id: number, size: 300 | 500): string {
   return `https://static.arasaac.org/pictograms/${id}/${id}_${size}.png`;
}

/** Editor only, needs internet: pictogram ids that match `term`. */
export async function searchArasaac(term: string, signal?: AbortSignal): Promise<number[]> {
   const query = term.trim();
   if (!query) {
      return [];
   }
   const res = await fetch(`${SEARCH_API}${encodeURIComponent(query)}`, { signal });
   if (res.status === 404) {
      return [];
   }
   if (!res.ok) {
      throw new Error(`ARASAAC search failed: HTTP ${res.status}`);
   }
   const list = await res.json() as { _id: number; sex?: boolean; violence?: boolean }[];
   return list.filter((pic) => !pic.sex && !pic.violence).map((pic) => pic._id).slice(0, 40);
}

function blobToDataUrl(blob: Blob): Promise<string> {
   return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error ?? new Error('Could not read image'));
      reader.readAsDataURL(blob);
   });
}

/** Downloads a pictogram once and keeps it inline, so the tile works offline after. */
export async function fetchArasaacDataUrl(id: number): Promise<string> {
   const res = await fetch(getArasaacUrl(id, 500));
   if (!res.ok) {
      throw new Error(`ARASAAC image ${id} failed: HTTP ${res.status}`);
   }
   return blobToDataUrl(await res.blob());
}

/**
 * Scales an uploaded picture down to fit MAX_IMAGE_PX and returns a data URL.
 * Photos stay JPEG (PNG would be many times larger in storage); drawings keep PNG transparency.
 */
export async function resizeImageFile(file: File): Promise<string> {
   const bitmap = await createImageBitmap(file);
   const ratio = Math.min(1, MAX_IMAGE_PX / Math.max(bitmap.width, bitmap.height));
   const canvas = document.createElement('canvas');
   canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
   canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
   const ctx = canvas.getContext('2d');
   if (!ctx) {
      throw new Error('Canvas is not available');
   }
   ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
   bitmap.close();
   const isPhoto = file.type === 'image/jpeg';
   return isPhoto ? canvas.toDataURL('image/jpeg', 0.85) : canvas.toDataURL('image/png');
}
