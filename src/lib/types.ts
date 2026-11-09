/**
 * Where a tile's picture comes from. `arasaac` points at a pictogram bundled in
 * public/icons/arasaac/; `image` holds a data URL (search pick or upload), so it
 * works offline and travels inside an exported config.
 */
export type TileIcon =
   | { kind: 'arasaac'; id: number }
   | { kind: 'image'; src: string };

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

export interface Config {
   version: 1;
   settings: Settings;
   core: Tile[];
   categories: Category[];
}

/** Kept apart from Config so an exported config never carries the API key. */
export interface AiSettings {
   enabled: boolean;
   apiKey: string;
   model: string;
}
