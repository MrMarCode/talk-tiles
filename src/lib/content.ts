import { getDefaultPackage } from './defaults';
import type { ContentPackage } from './types';

let active: ContentPackage = getDefaultPackage();
/** Grows on each swap; the builder engine rebuilds its cached models when it changes. */
let version = 0;

/**
 * Swaps the package the board, builder, drill, and AI prompt read. App calls it
 * when the package changes; tests call it to set up content.
 */
export function setActiveContent(pkg: ContentPackage): void {
   active = pkg;
   version++;
}

export function getActiveContent(): ContentPackage {
   return active;
}

export function getContentVersion(): number {
   return version;
}
