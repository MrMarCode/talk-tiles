<script setup lang="ts">
import { computed, onMounted, ref, watch, watchEffect } from 'vue';
import BigView from './components/BigView.vue';
import BoardGrid, { type GridItem } from './components/BoardGrid.vue';
import HoldButton from './components/HoldButton.vue';
import SentenceBar from './components/SentenceBar.vue';
import SettingsPanel from './components/SettingsPanel.vue';
import SuggestionRows from './components/SuggestionRows.vue';
import TileButton from './components/TileButton.vue';
import { fetchAiSuggestions, isAiReady } from './lib/ai';
import { addToHistory } from './lib/history';
import { clampPage, getPageCount, getPageItems } from './lib/paging';
import { predictLocal, type Suggestions } from './lib/predictor';
import { getScaleVars } from './lib/scale';
import { appendWord, fromText, getSpokenText, removeLastWord, toSpeechText, type SentenceItem } from './lib/sentence';
import { initVoices, isSpeechSupported, speak } from './lib/speech';
import { loadAiSettings, loadConfig, loadHistory, saveAiSettings, saveConfig, saveHistory } from './lib/storage';
import { createTapGuard } from './lib/tap-guard';
import type { Config, Tile } from './lib/types';

const AI_DEBOUNCE_MS = 600;

const config = ref<Config>(loadConfig());
const aiSettings = ref(loadAiSettings());
const history = ref<string[]>(loadHistory());
const isSaved = ref(true);

const sentence = ref<SentenceItem[]>([]);
const categoryId = ref<string | null>(null);
const page = ref(0);
const isSettingsOpen = ref(false);
const isBigOpen = ref(false);
const suggestions = ref<Suggestions>({ sentences: [], words: [] });
const suggestionSource = ref<'ai' | 'local'>('local');

const settings = computed(() => config.value.settings);
const activeCategory = computed(() => config.value.categories.find((cat) => cat.id === categoryId.value) ?? null);
const grid = computed(() => activeCategory.value?.grid ?? { cols: settings.value.cols, rows: settings.value.rows });
const perPage = computed(() => grid.value.cols * grid.value.rows);
const sentenceText = computed(() => toSpeechText(sentence.value));

const boardItems = computed<GridItem[]>(() => {
   const category = activeCategory.value;
   if (category) {
      return category.tiles.map((tile) => ({
         key: tile.id,
         label: tile.label,
         icon: tile.icon,
         color: category.color,
         variant: 'word',
      }));
   }
   return config.value.categories.map((cat) => ({
      key: cat.id,
      label: cat.label,
      icon: cat.icon,
      color: cat.color,
      variant: 'category',
      ariaLabel: `Open ${cat.label}`,
   }));
});
const pageCount = computed(() => getPageCount(boardItems.value.length, perPage.value));
const pageItems = computed(() => getPageItems(boardItems.value, page.value, perPage.value));

watch([perPage, () => boardItems.value.length], () => {
   page.value = clampPage(page.value, boardItems.value.length, perPage.value);
});
watch(config, (value) => {
   isSaved.value = saveConfig(value);
}, { deep: true });
watch(aiSettings, (value) => saveAiSettings(value), { deep: true });
watch(history, (value) => saveHistory(value));

watchEffect(() => {
   const root = document.documentElement;
   for (const [name, value] of Object.entries(getScaleVars(settings.value.scale))) {
      root.style.setProperty(name, value);
   }
   root.dataset.theme = settings.value.highContrast ? 'contrast' : 'default';
});

onMounted(() => {
   initVoices();
   refreshSuggestions();
});

const tapGuard = createTapGuard(() => settings.value.tapGuardMs);

/** Wraps a board handler so a bounce or tremor does not fire it twice. */
function guarded<A extends unknown[]>(fn: (...args: A) => void): (...args: A) => void {
   return (...args: A) => {
      if (tapGuard()) {
         fn(...args);
      }
   };
}

function say(text: string): void {
   speak(text, settings.value.voiceURI, settings.value.rate);
}

function remember(text: string): void {
   history.value = addToHistory(history.value, text);
}

function setSentence(items: SentenceItem[]): void {
   sentence.value = items;
   refreshSuggestions();
}

function addTile(tile: Tile): void {
   setSentence(appendWord(sentence.value, tile));
   if (tile.phrase || settings.value.speakOnTap) {
      say(getSpokenText(tile));
   }
}

const onBoardPress = guarded((key: string) => {
   const category = activeCategory.value;
   if (!category) {
      categoryId.value = key;
      page.value = 0;
      return;
   }
   const tile = category.tiles.find((item) => item.id === key);
   if (tile) {
      addTile(tile);
   }
});

const onCorePress = guarded((tile: Tile) => addTile(tile));

const goHome = guarded(() => {
   categoryId.value = null;
   page.value = 0;
});
const goPrev = guarded(() => {
   page.value = clampPage(page.value - 1, boardItems.value.length, perPage.value);
});
const goNext = guarded(() => {
   page.value = clampPage(page.value + 1, boardItems.value.length, perPage.value);
});

const speakSentence = guarded(() => {
   say(sentenceText.value);
   remember(sentenceText.value);
});
const showBig = guarded(() => {
   remember(sentenceText.value);
   isBigOpen.value = true;
});
const deleteLast = guarded(() => setSentence(removeLastWord(sentence.value)));
const clearSentence = guarded(() => setSentence([]));
const pickSentence = guarded((text: string) => setSentence(fromText(text)));
const pickWord = guarded((word: string) => addTile({ id: '', label: word, icon: null }));

let aiTimer: ReturnType<typeof setTimeout> | undefined;
let aiController: AbortController | null = null;

/**
 * Shows local guesses at once, then, when AI is set up and online, asks the
 * model after a short pause. Any AI failure leaves the local guesses in place.
 */
function refreshSuggestions(): void {
   const words = sentence.value.map((item) => item.speak);
   const local = predictLocal(words, history.value);
   suggestions.value = local;
   suggestionSource.value = 'local';
   clearTimeout(aiTimer);
   aiController?.abort();
   aiController = null;
   const canAsk = settings.value.suggestions && isAiReady(aiSettings.value) && (words.length > 0) && navigator.onLine;
   if (!canAsk) {
      return;
   }
   aiTimer = setTimeout(async () => {
      const controller = new AbortController();
      aiController = controller;
      try {
         const result = await fetchAiSuggestions(aiSettings.value, words, history.value, controller.signal);
         if (controller.signal.aborted) {
            return;
         }
         suggestions.value = { sentences: result.sentences, words: result.words.length ? result.words : local.words };
         suggestionSource.value = 'ai';
      } catch (err) {
         if (!controller.signal.aborted) {
            console.info('INFO AI suggestions unavailable, using local ones', err);
         }
      }
   }, AI_DEBOUNCE_MS);
}

function clearHistory(): void {
   history.value = [];
   refreshSuggestions();
}

function closeSettings(): void {
   isSettingsOpen.value = false;
   page.value = clampPage(page.value, boardItems.value.length, perPage.value);
   if (categoryId.value && !activeCategory.value) {
      categoryId.value = null;
   }
   refreshSuggestions();
}
</script>

<template>
   <div class="app">
      <SentenceBar
         :items="sentence"
         :can-speak="isSpeechSupported"
         @speak="speakSentence"
         @show-big="showBig"
         @delete-last="deleteLast"
         @clear="clearSentence"
      >
         <HoldButton label="Settings" @hold="isSettingsOpen = true" />
      </SentenceBar>

      <SuggestionRows
         v-if="settings.suggestions"
         :suggestions="suggestions"
         :source="suggestionSource"
         @pick-sentence="pickSentence"
         @pick-word="pickWord"
      />

      <nav class="core" aria-label="Core words" :style="{ '--count': config.core.length }">
         <TileButton
            v-for="tile in config.core"
            :key="tile.id"
            :label="tile.label"
            :icon="tile.icon"
            color="gray"
            @press="onCorePress(tile)"
         />
      </nav>

      <main class="board">
         <BoardGrid :items="pageItems" :cols="grid.cols" :rows="grid.rows" @press="onBoardPress" />
      </main>

      <footer class="nav">
         <button
            type="button"
            class="big-btn nav-btn"
            :class="{ hidden: pageCount < 2 }"
            :disabled="page === 0"
            aria-label="Previous page"
            @click="goPrev"
         >
            <span aria-hidden="true">◀</span> Prev
         </button>
         <button type="button" class="big-btn nav-btn" :disabled="!activeCategory" aria-label="Home" @click="goHome">
            <span aria-hidden="true">🏠</span> Home
         </button>
         <div class="where" data-testid="where">
            <span class="where-title">{{ activeCategory?.label ?? 'All topics' }}</span>
            <span v-if="pageCount > 1" class="where-page">{{ page + 1 }} / {{ pageCount }}</span>
         </div>
         <button
            type="button"
            class="big-btn nav-btn"
            :class="{ hidden: pageCount < 2 }"
            :disabled="page >= pageCount - 1"
            aria-label="Next page"
            @click="goNext"
         >
            Next <span aria-hidden="true">▶</span>
         </button>
      </footer>

      <BigView v-if="isBigOpen" :text="sentenceText" @close="isBigOpen = false" />
      <SettingsPanel
         v-if="isSettingsOpen"
         v-model:config="config"
         :ai-settings="aiSettings"
         :history-count="history.length"
         :is-saved="isSaved"
         @clear-history="clearHistory"
         @close="closeSettings"
      />
   </div>
</template>

<style scoped>
.app {
   height: 100%;
   display: flex;
   flex-direction: column;
   padding-left: env(safe-area-inset-left);
   padding-right: env(safe-area-inset-right);
}

.core {
   flex: 0 0 auto;
   height: min(var(--core-height), 13vh);
   display: grid;
   grid-template-columns: repeat(var(--count), minmax(0, 1fr));
   gap: calc(var(--gap) * 0.6);
   padding: var(--gap) var(--gap) 0;
}

.board {
   flex: 1 1 auto;
   min-height: 0;
   padding: var(--gap);
}

.nav {
   flex: 0 0 auto;
   height: min(var(--nav-height), 10vh);
   display: flex;
   align-items: stretch;
   gap: var(--gap);
   padding: 0 var(--gap) max(var(--gap), env(safe-area-inset-bottom));
   box-sizing: content-box;
}

.nav-btn {
   min-height: 0;
   flex: 0 0 auto;
   min-width: calc(var(--tile-min) * 2);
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
