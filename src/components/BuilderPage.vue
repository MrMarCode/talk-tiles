<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import BoardGrid, { type GridItem } from './BoardGrid.vue';
import { fetchAiWords, isAiReady } from '../lib/ai';
import { completeWord, getDisplay, getGuesses, getWordProbs, GUESS_COUNT, mergeGuesses, tokenize, type Guess } from '../lib/builder/engine';
import { getGroupIcons, GROUP_PAGE_SIZE, rankGroupWords } from '../lib/builder/groups';
import { createTapGuard } from '../lib/tap-guard';
import type { AiSettings, ContentPackage, TileIcon } from '../lib/types';

/** After this long, the local guesses show without the AI words. */
const AI_TIMEOUT_MS = 3000;
const SPELL_KEYS = 'abcdefghijklmnopqrstuvwxyz\''.split('');
/** ARASAAC picture for the Spell tile; scripts/fetch-icons.mjs bundles it. */
const SPELL_ICON: TileIcon = { kind: 'arasaac', id: 3050 };

export interface BuilderWord {
   label: string;
   icon: TileIcon | null;
}

const props = defineProps<{
   /** The sentence in the bar now. */
   sentenceText: string;
   history: string[];
   content: ContentPackage;
   tapGuardMs: number;
   aiSettings: AiSettings;
   /** True when a key is saved; the key itself never reaches a component. */
   hasKey: boolean;
}>();
const emit = defineEmits<{ add: [words: BuilderWord[]] }>();

/** `groups` shows the group tiles; a group id shows its words; `spell` shows the keyboard. */
const view = ref<'groups' | 'spell' | string>('groups');
const groupPage = ref(0);
const letters = ref('');
const aiWords = ref<string[]>([]);
/** True while AI words are on the way: the guess row shows a spinner, so no guess changes after it shows. */
const isLoading = ref(false);

const prefix = computed(() => tokenize(props.sentenceText));
const groupWords = props.content.groups.flatMap((group) => group.words.map((word) => word.label));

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

const localGuesses = computed(() => getGuesses(prefix.value, props.history));

/** Local guesses show at once; AI words join when they arrive. */
const guesses = computed<Guess[]>(() => {
   if (view.value === 'spell') {
      // The typed letters are the last tile, so a word no completion knows is one big tap away.
      const typed = letters.value.toLowerCase();
      const found = completeWord(typed, prefix.value, props.history, groupWords, GUESS_COUNT - 1);
      const isKnown = found.some((guess) => guess.tokens[0] === typed);
      return (typed && !isKnown) ? [...found, { tokens: [typed], label: getDisplay(typed), source: 'base' }] : found;
   }
   return mergeGuesses(localGuesses.value, aiWords.value);
});

const guessItems = computed<GridItem[]>(() => guesses.value.map((guess, index) => ({
   key: `${index}`,
   label: guess.label,
   icon: iconByWord.value.get(guess.tokens.join(' ')) ?? iconByWord.value.get(guess.tokens[0]) ?? null,
   // Green marks a guess of several words, so she sees it adds more than one.
   color: (guess.tokens.length > 1) ? 'green' : 'blue',
   variant: 'word',
   ariaLabel: `Add ${guess.label}`,
})));

const openGroup = computed(() => props.content.groups.find((group) => group.id === view.value) ?? null);

const lowerItems = computed<GridItem[]>(() => {
   const group = openGroup.value;
   if (view.value === 'spell') {
      return [
         { key: 'nav:groups', label: '◀ Groups', icon: null, color: 'gray', variant: 'nav', ariaLabel: 'Back to groups' },
         ...SPELL_KEYS.map((key): GridItem => ({ key: `key:${key}`, label: key.toUpperCase(), icon: null, color: 'gray', variant: 'word' })),
         { key: 'nav:erase', label: '⌫', icon: null, color: 'gray', variant: 'word', ariaLabel: 'Erase letter' },
      ];
   }
   if (group) {
      const ranked = rankGroupWords(group.words, getWordProbs(prefix.value, props.history));
      const pageCount = Math.max(1, Math.ceil(ranked.length / GROUP_PAGE_SIZE));
      const page = ranked.slice(groupPage.value * GROUP_PAGE_SIZE, (groupPage.value + 1) * GROUP_PAGE_SIZE);
      const items: GridItem[] = [
         { key: 'nav:groups', label: '◀ Groups', icon: null, color: 'gray', variant: 'nav', ariaLabel: 'Back to groups' },
         ...page.map((word): GridItem => ({
            key: `word:${word.label}`,
            label: word.label,
            icon: word.icon ?? iconByWord.value.get(word.label.toLowerCase()) ?? null,
            color: group.color,
            variant: 'word',
            ariaLabel: `Add ${word.label}`,
         })),
      ];
      if (pageCount > 1) {
         const isLast = groupPage.value >= pageCount - 1;
         items.push({
            key: 'nav:more',
            label: isLast ? `◀ Page 1` : `More ▶ ${groupPage.value + 1}/${pageCount}`,
            icon: null,
            color: 'gray',
            variant: 'nav',
            ariaLabel: isLast ? 'Back to page 1' : 'More words',
         });
      }
      return items;
   }
   return [
      ...props.content.groups.map((item): GridItem => ({ key: `group:${item.id}`, label: item.label, icon: item.icon, color: item.color, variant: 'category', ariaLabel: `Open ${item.label}` })),
      { key: 'nav:spell', label: 'Spell', icon: SPELL_ICON, color: 'gray', variant: 'category', ariaLabel: 'Spell a word' },
   ];
});

const lowerGrid = computed(() => {
   if (view.value === 'spell') {
      return { cols: 10, rows: 3 };
   }
   return openGroup.value ? { cols: 6, rows: 3 } : { cols: 3, rows: 3 };
});

function resetView(): void {
   view.value = 'groups';
   groupPage.value = 0;
   letters.value = '';
}

function addGuess(guess: Guess): void {
   emit('add', guess.tokens.map((token) => ({ label: getDisplay(token), icon: iconByWord.value.get(token) ?? null })));
   resetView();
}

function onGuessPress(key: string): void {
   const guess = guesses.value[Number(key)];
   if (guess) {
      addGuess(guess);
   }
}

/** A bounce or tremor must not open a group and pick a word in one touch. */
const tapGuard = createTapGuard(() => props.tapGuardMs);

function onLowerPress(key: string): void {
   if (!tapGuard()) {
      return;
   }
   const [kind, value] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
   switch (kind) {
      case 'group': {
         view.value = value;
         groupPage.value = 0;
         break;
      }
      case 'word': {
         emit('add', [{ label: value, icon: iconByWord.value.get(value.toLowerCase()) ?? null }]);
         resetView();
         break;
      }
      case 'key': {
         letters.value += value;
         break;
      }
      default: {
         onNav(value);
      }
   }
}

function onNav(value: string): void {
   const group = openGroup.value;
   switch (value) {
      case 'groups': {
         resetView();
         break;
      }
      case 'spell': {
         view.value = 'spell';
         letters.value = '';
         break;
      }
      case 'erase': {
         letters.value = letters.value.slice(0, -1);
         break;
      }
      case 'more': {
         const pageCount = group ? Math.ceil(group.words.length / GROUP_PAGE_SIZE) : 1;
         groupPage.value = (groupPage.value + 1) % pageCount;
         break;
      }
   }
}

let timer: ReturnType<typeof setTimeout> | undefined;
let controller: AbortController | null = null;
/** AI words per sentence, so Delete back to an earlier sentence shows its guesses at once. */
const aiCache = new Map<string, string[]>();

function stopAi(): void {
   clearTimeout(timer);
   controller?.abort();
   controller = null;
}

/**
 * Gets the AI words for the current sentence. Until they arrive, the guess row
 * shows a spinner; on failure or after AI_TIMEOUT_MS, the local guesses show.
 */
function refreshAi(): void {
   stopAi();
   aiWords.value = [];
   isLoading.value = false;
   if (!isAiReady(props.aiSettings, props.hasKey) || !navigator.onLine) {
      return;
   }
   const cacheKey = `${props.history[0] ?? ''}|${prefix.value.join(' ')}`;
   const cached = aiCache.get(cacheKey);
   if (cached) {
      aiWords.value = cached;
      return;
   }
   const own = new AbortController();
   controller = own;
   isLoading.value = true;
   timer = setTimeout(() => own.abort(), AI_TIMEOUT_MS);
   fetchAiWords(props.aiSettings, prefix.value, props.history, GUESS_COUNT, own.signal)
      .then((words) => {
         aiCache.set(cacheKey, words);
         if (controller === own) {
            aiWords.value = words;
         }
      })
      .catch((err) => console.info('INFO AI words unavailable, using local guesses', err))
      .finally(() => {
         if (controller === own) {
            clearTimeout(timer);
            controller = null;
            isLoading.value = false;
         }
      });
}

watch(() => props.sentenceText, () => {
   resetView();
   refreshAi();
}, { immediate: true });
onBeforeUnmount(stopAi);
</script>

<template>
   <section class="builder" aria-label="Build a sentence" data-testid="builder">
      <p class="label">
         <span aria-hidden="true">{{ aiWords.length ? '✨' : '💡' }}</span>
         {{ view === 'spell' ? `Spelling: ${letters.toUpperCase() || '…'}` : 'Best guesses' }}
      </p>
      <div class="guesses" data-testid="guesses">
         <div v-if="isLoading && (view !== 'spell')" class="loading" role="status">
            <span class="spinner" aria-hidden="true"></span>
            Finding words…
         </div>
         <BoardGrid v-else :items="guessItems" :cols="5" :rows="1" @press="onGuessPress" />
      </div>
      <p class="label">{{ openGroup?.label ?? (view === 'spell' ? 'Type the first letters' : 'Not there? Pick a group') }}</p>
      <div class="lower" data-testid="builder-lower">
         <BoardGrid :items="lowerItems" :cols="lowerGrid.cols" :rows="lowerGrid.rows" @press="onLowerPress" />
      </div>
   </section>
</template>

<style scoped>
.builder {
   height: 100%;
   display: flex;
   flex-direction: column;
   gap: calc(var(--gap) * 0.5);
}

.label {
   flex: 0 0 auto;
   margin: 0;
   font-size: calc(var(--label) * 0.75);
   font-weight: 700;
   color: var(--muted);
}

.guesses {
   flex: 0 0 34%;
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

.lower {
   flex: 1 1 auto;
   min-height: 0;
}
</style>
