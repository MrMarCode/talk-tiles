import type { WordEntry } from './word-memory';

/**
 * Where a tile's picture comes from. `arasaac` points at a pictogram bundled in
 * public/icons/arasaac/; `custom` at our own picture in public/icons/custom/
 * (for a symbol ARASAAC lacks, e.g. praying hands); `image` holds a data URL
 * (search pick or upload), so it works offline and travels inside an exported file;
 * `asset` names an image from an imported package zip, kept in IndexedDB by its
 * SHA-256 hash, so two packages with the same picture store it once.
 */
export type TileIcon =
   | { kind: 'arasaac'; id: number }
   | { kind: 'custom'; name: string }
   | { kind: 'image'; src: string }
   | { kind: 'asset'; id: string };

/** One tappable word or phrase. */
export interface Tile {
   id: string;
   label: string;
   icon: TileIcon | null;
   /** Text to add and say when it differs from the label: label "hungry", speak "I'm hungry." */
   speak?: string;
   /** A phrase tile is also said at once on tap, even when speak-on-tap is off. */
   phrase?: boolean;
}

export const CATEGORY_COLORS = ['yellow', 'green', 'blue', 'orange', 'pink', 'purple', 'red', 'gray'] as const;
export type CategoryColor = typeof CATEGORY_COLORS[number];

export interface Category {
   id: string;
   label: string;
   icon: TileIcon | null;
   color: CategoryColor;
   /** Own grid size, e.g. the 2x2 Yes/No board; otherwise the settings grid applies. */
   grid?: { cols: number; rows: number };
   tiles: Tile[];
}

export interface Settings {
   /** Multiplier for icons, text, spacing, and bar sizes. */
   scale: number;
   cols: number;
   rows: number;
   /** `SpeechSynthesisVoice.voiceURI`; null uses the system default voice. */
   voiceURI: string | null;
   rate: number;
   speakOnTap: boolean;
   highContrast: boolean;
   /** Taps closer together than this are ignored (tremor, bounce). */
   tapGuardMs: number;
   /** Shows the suggestion rows above the board. */
   suggestions: boolean;
}

/** The old single-key format (`talk-tiles:config`, export version 1); read only to migrate. */
export interface Config {
   version: 1;
   settings: Settings;
   core: Tile[];
   categories: Category[];
}

export interface GroupWord {
   label: string;
   icon: TileIcon | null;
}

/** A word group on the sentence builder page. */
export interface WordGroup {
   id: string;
   label: string;
   icon: TileIcon | null;
   color: CategoryColor;
   words: GroupWord[];
}

/** A topic on the first Sentences screen, e.g. "Need" with "I need water", "I need help", ... */
export interface Starter {
   id: string;
   label: string;
   icon: TileIcon | null;
   sentences: string[];
}

/**
 * Alternatives for a spoken sentence: similar ones say the same thing another
 * way ("I need water" → "I am thirsty"); contrast ones say a related but
 * opposite thing ("I feel hot" → "I feel cold").
 */
export interface FollowUps {
   similar: string[];
   contrast: string[];
}

export const PACKAGE_FORMAT = 'talk-tiles-package';
export const BACKUP_FORMAT = 'talk-tiles-backup';

/**
 * All words and sentences the app shows or learns from. Device settings, the
 * history, and the AI key are not part of it, so a package can be shared.
 */
export interface ContentPackage {
   format: typeof PACKAGE_FORMAT;
   version: 2;
   name: string;
   description: string;
   /** Free text about the person for the AI prompt, e.g. their interests. */
   aboutUser: string;
   core: Tile[];
   categories: Category[];
   groups: WordGroup[];
   starters: Starter[];
   /** Spoken sentence → hand-written alternatives. */
   followUps: Record<string, FollowUps>;
   /** Word or short phrase → its opposite, looked up both ways, e.g. "hot" → "cold". */
   antonyms: Record<string, string>;
   /** Sentences the word guesses learn from before the person has a history. */
   sentences: string[];
}

/** One sentence the person said; the history keeps one entry per sentence. */
export interface HistoryEntry {
   text: string;
   count: number;
   /** ISO-8601 time of the last use. */
   lastUsed: string;
}

/** The full backup file: never holds the AI key or endpoint. */
export interface Backup {
   format: typeof BACKUP_FORMAT;
   version: 2;
   package: ContentPackage;
   settings: Settings;
   history: HistoryEntry[];
   /** Her remembered words; an older backup without them restores an empty list. */
   words: WordEntry[];
}

/** Kept apart from the package and settings; the key has its own store (see secrets.ts). */
export interface AiSettings {
   enabled: boolean;
   model: string;
   endpoint: string;
}
