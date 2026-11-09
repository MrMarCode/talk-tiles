import type { Tile, TileIcon } from './types';

export interface SentenceItem {
   /** Unique per tap, so the same word twice renders as two chips. */
   key: number;
   label: string;
   icon: TileIcon | null;
   speak: string;
}

let nextKey = 1;

export function getSpokenText(tile: Tile): string {
   const speak = tile.speak?.trim();
   return speak || tile.label.trim();
}

export function toSentenceItem(tile: Tile): SentenceItem {
   return {
      key: nextKey++,
      label: tile.label,
      icon: tile.icon,
      speak: getSpokenText(tile),
   };
}

export function appendWord(items: readonly SentenceItem[], tile: Tile): SentenceItem[] {
   return [...items, toSentenceItem(tile)];
}

export function removeLastWord(items: readonly SentenceItem[]): SentenceItem[] {
   return items.slice(0, -1);
}

/**
 * Joins the words into one string for the speech engine. Punctuation-only
 * words ("?", "!") attach to the word before them.
 *
 * @example toSpeechText([{speak: 'want'}, {speak: 'drink'}, {speak: '?'}]) // 'want drink?'
 */
export function toSpeechText(items: readonly Pick<SentenceItem, 'speak'>[]): string {
   let text = '';
   for (const item of items) {
      const word = item.speak.trim();
      if (!word) {
         continue;
      }
      const isPunctuation = /^[.,!?;:]+$/u.test(word);
      text = ((isPunctuation || !text) ? `${text}${word}` : `${text} ${word}`);
   }
   return text.replace(/\s+/gu, ' ').trim();
}

/** Splits a picked suggestion into chips, so Delete still removes one word at a time. */
export function fromText(text: string): SentenceItem[] {
   return text
      .split(/\s+/u)
      .filter(Boolean)
      .map((word) => ({ key: nextKey++, label: word, icon: null, speak: word }));
}
