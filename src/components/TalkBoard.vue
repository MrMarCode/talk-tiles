<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import BoardGrid, { type GridItem } from './BoardGrid.vue';
import { fetchAiFollowUps, fetchAiWords, isAiReady } from '../lib/ai';
import { completeWord, getDisplay, getGuesses, GUESS_COUNT, isKnownWord, mergeGuesses, toGuess, tokenize, type Guess } from '../lib/builder/engine';
import { getGroupIcons } from '../lib/builder/groups';
import { getConcepts, SPELL_ID, type Concept, type ConceptTile } from '../lib/concepts';
import { getIconWord, getLocalFollowUps, pickAlternatives, type FollowUps } from '../lib/drill/drill';
import { clampPage, getPageCount, getPageItems } from '../lib/paging';
import { createTapGuard } from '../lib/tap-guard';
import { addMemoryGuess, rankWords, type WordEntry } from '../lib/word-memory';
import type { AiSettings, ContentPackage, HistoryEntry, Settings, Tile, TileIcon } from '../lib/types';

/** After this long, the local guesses or alternatives show without the AI ones. */
const AI_WORDS_TIMEOUT_MS = 3000;
const AI_ALTERNATIVES_TIMEOUT_MS = 4000;
const SPELL_KEYS = 'abcdefghijklmnopqrstuvwxyz\''.split('');
const HOME = 'concepts';

const props = defineProps<{
   /** The sentence in the bar now. */
   sentenceText: string;
   history: HistoryEntry[];
   words: WordEntry[];
   content: ContentPackage;
   settings: Settings;
   aiSettings: AiSettings;
   /** True when a key is saved; the key itself never reaches a component. */
   hasKey: boolean;
   /** The sentence just spoken: while set, the top row shows its alternatives. */
   spoken: string | null;
}>();
const emit = defineEmits<{
   add: [tiles: Tile[], isSpelled: boolean];
   set: [text: string];
   pickAlternative: [text: string];
   dismiss: [];
}>();

/** `concepts` lists the concepts; a concept id shows its tiles; `spell` shows the keyboard. */
const view = ref<string>(HOME);
const page = ref(0);
/** Typed letters live in App, so the bar's one Delete button can erase them too. */
const letters = defineModel<string>('letters', { default: '' });
const aiWords = ref<string[]>([]);
const aiFollowUps = ref<FollowUps | null>(null);
/** True while AI help is on the way: a spinner shows, so no tile changes after it shows. */
const isLoading = ref(false);

const historyTexts = computed(() => props.history.map((entry) => entry.text));
const prefix = computed(() => tokenize(props.sentenceText));
const ownWords = computed(() => rankWords(props.words));
const concepts = computed(() => getConcepts(props.content, props.history));
const openConcept = computed<Concept | null>(() => concepts.value.find((item) => item.id === view.value) ?? null);
const isSpell = computed(() => view.value === SPELL_ID);
const isAlternatives = computed(() => props.spoken !== null);
const groupWords = computed(() => props.content.groups.flatMap((group) => group.words.map((word) => word.label)));

/** Lower-case word → picture: group words first, then board tiles. */
const iconByWord = computed(() => {
   const map = getGroupIcons();
   for (const tile of [...props.content.core, ...props.content.categories.flatMap((cat) => cat.tiles)]) {
      const key = tile.label.trim().toLowerCase();
      if (tile.icon && !map.has(key)) {
         map.set(key, tile.icon);
      }
   }
   return map;
});

function getSentenceIcon(text: string): TileIcon | null {
   const word = getIconWord(text, (token) => iconByWord.value.has(token));
   return word ? iconByWord.value.get(word) ?? null : null;
}

/** Spell shows single-word completions only, her own words first, then the typed letters. */
const guesses = computed<Guess[]>(() => {
   const typed = letters.value.toLowerCase();
   if (isSpell.value && typed) {
      const found = completeWord(typed, prefix.value, historyTexts.value, groupWords.value, GUESS_COUNT - 1, ownWords.value);
      const isKnown = found.some((guess) => guess.tokens[0] === typed);
      return isKnown ? found : [...found, toGuess([typed], 'history')];
   }
   const merged = mergeGuesses(getGuesses(prefix.value, historyTexts.value), aiWords.value);
   return addMemoryGuess(merged, props.words, isKnownWord, (word) => toGuess([word], 'history'), GUESS_COUNT);
});

const alternatives = computed(() => {
   const spoken = props.spoken;
   return spoken ? pickAlternatives(aiFollowUps.value ?? getLocalFollowUps(spoken, historyTexts.value)) : [];
});

const topItems = computed<GridItem[]>(() => {
   if (isAlternatives.value) {
      return alternatives.value.map((item, index): GridItem => {
         const isSimilar = item.kind === 'similar';
         return {
            key: `alt:${index}`,
            label: item.text,
            icon: getSentenceIcon(item.text),
            color: isSimilar ? 'blue' : 'purple',
            variant: 'word',
            tag: isSimilar ? '≈' : '↔',
            ariaLabel: `${isSimilar ? 'Similar' : 'Contrast'}: ${item.text}`,
         };
      });
   }
   return guesses.value.map((guess, index): GridItem => ({
      key: `guess:${index}`,
      label: guess.label,
      icon: iconByWord.value.get(guess.tokens.join(' ')) ?? iconByWord.value.get(guess.tokens[0]) ?? null,
      // Green marks a guess of several words, so she sees it adds more than one.
      color: (guess.tokens.length > 1) ? 'green' : 'blue',
      variant: 'word',
      ariaLabel: `Add ${guess.label}`,
   }));
});

const topLabel = computed(() => {
   if (isAlternatives.value) {
      return 'Say it another way: ≈ similar, ↔ opposite';
   }
   return isSpell.value ? `Spelling: ${letters.value.toUpperCase() || '…'}` : 'Best guesses';
});

function toTileItem(tile: ConceptTile, index: number, concept: Concept): GridItem {
   const isSentence = tile.kind === 'sentence';
   return {
      key: `tile:${index}`,
      label: tile.label,
      icon: tile.icon ?? (isSentence ? getSentenceIcon(tile.label) : iconByWord.value.get(tile.label.toLowerCase()) ?? null),
      color: isSentence ? 'gray' : concept.color,
      variant: 'word',
      ariaLabel: isSentence ? `Say ${tile.label}` : `Add ${tile.label}`,
   };
}

/** Every tile of the open view; paging cuts it into pages below. */
const lowerItems = computed<GridItem[]>(() => {
   const concept = openConcept.value;
   if (isSpell.value) {
      return SPELL_KEYS.map((key): GridItem => ({ key: `key:${key}`, label: key.toUpperCase(), icon: null, color: 'gray', variant: 'word' }));
   }
   if (concept) {
      return concept.tiles.map((tile, index) => toTileItem(tile, index, concept));
   }
   return concepts.value.map((item): GridItem => ({
      key: `concept:${item.id}`,
      label: item.label,
      icon: item.icon,
      color: item.color,
      variant: 'category',
      ariaLabel: (item.id === SPELL_ID) ? 'Spell a word' : `Open ${item.label}`,
   }));
});

const grid = computed(() => {
   if (isSpell.value) {
      return { cols: 10, rows: 3 };
   }
   return openConcept.value?.grid ?? { cols: props.settings.cols, rows: props.settings.rows };
});
const perPage = computed(() => grid.value.cols * grid.value.rows);
const pageCount = computed(() => getPageCount(lowerItems.value.length, perPage.value));
const pageItems = computed(() => getPageItems(lowerItems.value, page.value, perPage.value));
const where = computed(() => (isSpell.value ? 'Spell' : openConcept.value?.label ?? 'Words and topics'));

watch([perPage, () => lowerItems.value.length], () => {
   page.value = clampPage(page.value, lowerItems.value.length, perPage.value);
});
// A concept that vanished after a package edit sends her back to the list.
watch(concepts, () => {
   if ((view.value !== HOME) && !isSpell.value && !openConcept.value) {
      goHome();
   }
});

/** A bounce or tremor must not open a concept and pick a word in one touch. */
const tapGuard = createTapGuard(() => props.settings.tapGuardMs);

function goHome(): void {
   view.value = HOME;
   page.value = 0;
   letters.value = '';
}

function toTile(token: string): Tile {
   return { id: '', label: getDisplay(token), icon: iconByWord.value.get(token) ?? null };
}

function onTopPress(key: string): void {
   if (!tapGuard()) {
      return;
   }
   const index = Number(key.slice(key.indexOf(':') + 1));
   const alternative = isAlternatives.value ? alternatives.value[index] : undefined;
   if (alternative) {
      emit('pickAlternative', alternative.text);
      return;
   }
   const guess = guesses.value[index];
   if (!guess) {
      return;
   }
   const isSpelled = isSpell.value && (letters.value !== '');
   letters.value = '';
   emit('add', guess.tokens.map(toTile), isSpelled);
}

function onTilePress(index: number): void {
   const tile = openConcept.value?.tiles[index];
   if (tile?.kind === 'sentence') {
      emit('set', tile.label);
      return;
   }
   if (tile) {
      const { label, icon, speak, phrase } = tile;
      emit('add', [{ id: '', label, icon, ...(speak ? { speak } : {}), ...(phrase ? { phrase } : {}) }], false);
   }
}

function onLowerPress(key: string): void {
   if (!tapGuard()) {
      return;
   }
   emit('dismiss');
   const [kind, value] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
   switch (kind) {
      case 'concept': {
         view.value = value;
         page.value = 0;
         letters.value = '';
         break;
      }
      case 'tile': {
         onTilePress(Number(value));
         break;
      }
      case 'key': {
         letters.value += value;
         break;
      }
   }
}

function onNav(action: 'home' | 'prev' | 'next'): void {
   if (!tapGuard()) {
      return;
   }
   emit('dismiss');
   if (action === 'home') {
      goHome();
      return;
   }
   page.value = clampPage(page.value + ((action === 'next') ? 1 : -1), lowerItems.value.length, perPage.value);
}

let timer: ReturnType<typeof setTimeout> | undefined;
let controller: AbortController | null = null;
/** AI answers per sentence, so Delete back to an earlier sentence shows its guesses at once. */
const wordCache = new Map<string, string[]>();
const altCache = new Map<string, FollowUps>();

function stopAi(): void {
   clearTimeout(timer);
   controller?.abort();
   controller = null;
   isLoading.value = false;
}

function canAskAi(): boolean {
   return props.settings.suggestions && isAiReady(props.aiSettings, props.hasKey) && navigator.onLine;
}

/**
 * Runs one AI request. Until it answers, the top row shows a spinner; on
 * failure or after `timeoutMs`, the local tiles show.
 */
function askAi<T>(
   cache: Map<string, T>,
   cacheKey: string,
   timeoutMs: number,
   request: (signal: AbortSignal) => Promise<T>,
   apply: (value: T) => void,
): void {
   const cached = cache.get(cacheKey);
   if (cached) {
      apply(cached);
      return;
   }
   const own = new AbortController();
   controller = own;
   isLoading.value = true;
   timer = setTimeout(() => own.abort(), timeoutMs);
   request(own.signal)
      .then((value) => {
         cache.set(cacheKey, value);
         if (controller === own) {
            apply(value);
         }
      })
      .catch((err) => console.info('INFO AI help unavailable, using local tiles', err))
      .finally(() => {
         if (controller === own) {
            clearTimeout(timer);
            controller = null;
            isLoading.value = false;
         }
      });
}

function refreshAi(): void {
   stopAi();
   aiWords.value = [];
   aiFollowUps.value = null;
   const spoken = props.spoken;
   if (!canAskAi()) {
      return;
   }
   if (spoken) {
      const request = (signal: AbortSignal) => fetchAiFollowUps(props.aiSettings, spoken, historyTexts.value, signal);
      askAi(altCache, spoken, AI_ALTERNATIVES_TIMEOUT_MS, request, (value) => {
         aiFollowUps.value = value;
      });
      return;
   }
   const cacheKey = `${historyTexts.value[0] ?? ''}|${prefix.value.join(' ')}`;
   const request = (signal: AbortSignal) => fetchAiWords(props.aiSettings, prefix.value, historyTexts.value, GUESS_COUNT, signal);
   askAi(wordCache, cacheKey, AI_WORDS_TIMEOUT_MS, request, (value) => {
      aiWords.value = value;
   });
}

watch([() => props.sentenceText, () => props.spoken], refreshAi, { immediate: true });
onBeforeUnmount(stopAi);
</script>

<template>
   <section class="talk" aria-label="Build a sentence" data-testid="talk">
      <template v-if="settings.suggestions || isSpell || isAlternatives">
         <p class="label">
            <span aria-hidden="true">{{ (aiWords.length || aiFollowUps) ? '✨' : '💡' }}</span>
            {{ topLabel }}
         </p>
         <div class="top" :data-testid="isAlternatives ? 'alternatives' : 'guesses'">
            <div v-if="isLoading && !(isSpell && letters)" class="loading" role="status">
               <span class="spinner" aria-hidden="true"></span>
               {{ isAlternatives ? 'Finding sentences…' : 'Finding words…' }}
            </div>
            <BoardGrid v-else :items="topItems" :cols="isAlternatives ? 4 : 5" :rows="1" @press="onTopPress" />
         </div>
         <hr class="divider" />
      </template>
      <div class="lower" data-testid="concepts">
         <BoardGrid :items="pageItems" :cols="grid.cols" :rows="grid.rows" @press="onLowerPress" />
      </div>
      <footer class="nav">
         <button
            type="button"
            class="big-btn nav-btn"
            :class="{ hidden: pageCount < 2 }"
            :disabled="page === 0"
            aria-label="Previous page"
            @click="onNav('prev')"
         >
            <span aria-hidden="true">◀</span> Prev
         </button>
         <button type="button" class="big-btn nav-btn" :disabled="view === HOME" aria-label="Home" @click="onNav('home')">
            <span aria-hidden="true">🏠</span> Home
         </button>
         <div class="where" data-testid="where">
            <span class="where-title">{{ where }}</span>
            <span v-if="pageCount > 1" class="where-page">{{ page + 1 }} / {{ pageCount }}</span>
         </div>
         <button
            type="button"
            class="big-btn nav-btn"
            :class="{ hidden: pageCount < 2 }"
            :disabled="page >= pageCount - 1"
            aria-label="Next page"
            @click="onNav('next')"
         >
            Next <span aria-hidden="true">▶</span>
         </button>
      </footer>
   </section>
</template>

<style scoped>
.talk {
   height: 100%;
   display: flex;
   flex-direction: column;
   gap: calc(var(--gap) * 0.5);
}

.divider {
   flex: 0 0 auto;
   width: 100%;
   margin: calc(var(--gap) * 0.25) 0;
   border: 0;
   border-top: 3px solid var(--border);
}

.label {
   flex: 0 0 auto;
   margin: 0;
   font-size: calc(var(--label) * 0.75);
   font-weight: 700;
   color: var(--muted);
}

.top {
   flex: 0 0 27%;
   min-height: 0;
}

.lower {
   flex: 1 1 auto;
   min-height: 0;
}

.loading {
   height: 100%;
   display: flex;
   align-items: center;
   justify-content: center;
   gap: 0.6em;
   border: 3px dashed var(--border);
   border-radius: var(--radius);
   font-size: var(--label);
   font-weight: 700;
   color: var(--muted);
}

.spinner {
   width: 1.6em;
   height: 1.6em;
   border: 0.25em solid var(--border);
   border-top-color: var(--accent);
   border-radius: 50%;
   animation: spin 0.8s linear infinite;
}

@keyframes spin {
   to {
      transform: rotate(360deg);
   }
}

@media (prefers-reduced-motion: reduce) {
   .spinner {
      animation-duration: 2.4s;
   }
}

.nav {
   flex: 0 0 auto;
   height: min(var(--nav-height), 10vh);
   display: flex;
   align-items: stretch;
   gap: var(--gap);
}

.nav-btn {
   min-height: 0;
   flex: 0 0 auto;
   min-width: calc(var(--tile-min) * 1.6);
   font-size: var(--label);
}

.nav-btn.hidden {
   visibility: hidden;
}

.where {
   flex: 1 1 auto;
   min-width: 0;
   display: flex;
   align-items: center;
   justify-content: center;
   gap: 0.6em;
   font-size: var(--label);
   font-weight: 700;
}

.where-title {
   overflow: hidden;
   text-overflow: ellipsis;
   white-space: nowrap;
}

.where-page {
   color: var(--muted);
   white-space: nowrap;
}
</style>
