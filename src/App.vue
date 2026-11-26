<script setup lang="ts">
import { computed, onMounted, ref, toRaw, watch, watchEffect } from 'vue';
import BigView from './components/BigView.vue';
import BoardGrid, { type GridItem } from './components/BoardGrid.vue';
import HoldButton from './components/HoldButton.vue';
import SentenceBar from './components/SentenceBar.vue';
import SettingsPanel from './components/SettingsPanel.vue';
import SuggestionRows from './components/SuggestionRows.vue';
import TileButton from './components/TileButton.vue';
import BuilderPage, { type BuilderWord } from './components/BuilderPage.vue';
import DrillPage from './components/DrillPage.vue';
import { fetchAiSuggestions, isAiReady } from './lib/ai';
import { createIdbAssetStore, syncAssetUrls } from './lib/assets';
import { setActiveContent } from './lib/content';
import { addToHistory, getHistoryTexts } from './lib/history';
import { clampPage, getPageCount, getPageItems } from './lib/paging';
import { predictLocal, type Suggestions } from './lib/predictor';
import { getScaleVars } from './lib/scale';
import { appendWord, fromText, getSpokenText, removeLastWord, toSpeechText, type SentenceItem } from './lib/sentence';
import { initVoices, isSpeechSupported, speak } from './lib/speech';
import { clearApiKey, hasApiKey, setApiKey } from './lib/secrets';
import {
   loadAiSettings,
   loadHistory,
   loadPackage,
   loadSettings,
   migrateStorage,
   saveAiSettings,
   saveHistory,
   savePackage,
   saveSettings,
} from './lib/storage';
import { createTapGuard } from './lib/tap-guard';
import type { Backup, ContentPackage, HistoryEntry, Settings, Tile } from './lib/types';

/** After this long, the local suggestions show without the AI ones. */
const AI_TIMEOUT_MS = 3000;

migrateStorage();
const content = ref<ContentPackage>(loadPackage());
const settings = ref<Settings>(loadSettings());
const aiSettings = ref(loadAiSettings());
/** Only whether a key is saved; the key itself stays in secrets.ts. */
const hasKey = ref(hasApiKey());
const history = ref<HistoryEntry[]>(loadHistory());
const historyTexts = computed(() => getHistoryTexts(history.value));
const isContentSaved = ref(true);
const isSettingsSaved = ref(true);
const isSaved = computed(() => isContentSaved.value && isSettingsSaved.value);
const assetStore = createIdbAssetStore();
/** Grows on each package change; remounts the Words and Sentences pages so they read the new content. */
const contentVersion = ref(0);
setActiveContent(toRaw(content.value));

const sentence = ref<SentenceItem[]>([]);
const categoryId = ref<string | null>(null);
const page = ref(0);
const isSettingsOpen = ref(false);
const isBigOpen = ref(false);
type Mode = 'board' | 'words' | 'sentences';
/**
 * `board` is the picture board; `words` the sentence builder (5 guesses and
 * word groups); `sentences` the drill-down from full sentences.
 */
const mode = ref<Mode>('board');
/** Footer buttons for the two pages she is not on, in a fixed order. */
const MODE_BUTTONS: Record<Mode, { label: string; icon: string; aria: string }> = {
   board: { label: 'Pictures', icon: '🖼', aria: 'Open pictures' },
   words: { label: 'Words', icon: '🔤', aria: 'Open sentence builder' },
   sentences: { label: 'Sentences', icon: '💬', aria: 'Open sentences' },
};
const suggestions = ref<Suggestions>({ sentences: [], words: [] });
const suggestionSource = ref<'ai' | 'local'>('local');
/** True while AI suggestions are on the way: the row shows a spinner, so no chip changes after it shows. */
const isSuggestLoading = ref(false);

const activeCategory = computed(() => content.value.categories.find((cat) => cat.id === categoryId.value) ?? null);
const grid = computed(() => activeCategory.value?.grid ?? { cols: settings.value.cols, rows: settings.value.rows });
const perPage = computed(() => grid.value.cols * grid.value.rows);
const sentenceText = computed(() => toSpeechText(sentence.value));
const isBoard = computed(() => mode.value === 'board');
const otherModes = computed(() => (Object.keys(MODE_BUTTONS) as Mode[]).filter((item) => item !== mode.value));
const WHERE_TITLES: Record<Mode, string> = { board: '', words: 'Sentence builder', sentences: 'Sentences' };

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
   return content.value.categories.map((cat) => ({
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
watch(content, (value) => {
   isContentSaved.value = savePackage(value);
   setActiveContent(toRaw(value));
   contentVersion.value++;
   void syncAssetUrls(assetStore, toRaw(value));
}, { deep: true });
watch(settings, (value) => {
   isSettingsSaved.value = saveSettings(value);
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
   void syncAssetUrls(assetStore, toRaw(content.value));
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
   history.value = addToHistory(history.value, text, new Date());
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
   mode.value = 'board';
   categoryId.value = null;
   page.value = 0;
});
const openMode = guarded((next: Mode) => {
   mode.value = next;
});
/** A sentence picked on the Sentences page replaces the bar; Delete still removes one word at a time. */
const setDrillSentence = (text: string) => setSentence(fromText(text));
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
/** A multi-word guess adds one chip per word, so Delete still removes one word at a time. */
const addBuilderWords = guarded((words: BuilderWord[]) => {
   words.forEach((word) => addTile({ id: '', label: word.label, icon: word.icon }));
});

let aiTimer: ReturnType<typeof setTimeout> | undefined;
let aiController: AbortController | null = null;

/**
 * Shows the local guesses, or, when AI is set up and online, a spinner until
 * the AI answers. On failure or after AI_TIMEOUT_MS, the local guesses show.
 */
function refreshSuggestions(): void {
   const words = sentence.value.map((item) => item.speak);
   const local = predictLocal(words, historyTexts.value);
   clearTimeout(aiTimer);
   aiController?.abort();
   aiController = null;
   suggestions.value = local;
   suggestionSource.value = 'local';
   isSuggestLoading.value = false;
   const canAsk = settings.value.suggestions && isAiReady(aiSettings.value, hasKey.value) && (words.length > 0) && navigator.onLine;
   if (!canAsk) {
      return;
   }
   const controller = new AbortController();
   aiController = controller;
   isSuggestLoading.value = true;
   aiTimer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
   fetchAiSuggestions(aiSettings.value, words, historyTexts.value, controller.signal)
      .then((result) => {
         if (aiController === controller) {
            suggestions.value = { sentences: result.sentences, words: result.words.length ? result.words : local.words };
            suggestionSource.value = 'ai';
         }
      })
      .catch((err) => console.info('INFO AI suggestions unavailable, using local ones', err))
      .finally(() => {
         if (aiController === controller) {
            clearTimeout(aiTimer);
            aiController = null;
            isSuggestLoading.value = false;
         }
      });
}

function clearHistory(): void {
   history.value = [];
   refreshSuggestions();
}

/** The key goes straight to its store; only the yes/no answer comes back. */
function saveKey(key: string): void {
   setApiKey(key);
   hasKey.value = hasApiKey();
   refreshSuggestions();
}

function removeKey(): void {
   clearApiKey();
   hasKey.value = hasApiKey();
   refreshSuggestions();
}

function restoreBackup(backup: Backup): void {
   content.value = backup.package;
   settings.value = backup.settings;
   history.value = backup.history;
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
         v-if="settings.suggestions && isBoard && activeCategory"
         :suggestions="suggestions"
         :source="suggestionSource"
         :loading="isSuggestLoading"
         @pick-sentence="pickSentence"
         @pick-word="pickWord"
      />

      <!-- The home page shows only the topics; suggestions and core words appear inside a topic. -->
      <nav v-if="isBoard && activeCategory" class="core" aria-label="Core words" :style="{ '--count': content.core.length }">
         <TileButton
            v-for="tile in content.core"
            :key="tile.id"
            :label="tile.label"
            :icon="tile.icon"
            color="gray"
            @press="onCorePress(tile)"
         />
      </nav>

      <main class="board">
         <BuilderPage
            v-if="mode === 'words'"
            :key="`words-${contentVersion}`"
            :sentence-text="sentenceText"
            :history="historyTexts"
            :content="content"
            :tap-guard-ms="settings.tapGuardMs"
            :ai-settings="aiSettings"
            :has-key="hasKey"
            @add="addBuilderWords"
         />
         <DrillPage
            v-else-if="mode === 'sentences'"
            :key="`sentences-${contentVersion}`"
            :sentence-text="sentenceText"
            :history="historyTexts"
            :content="content"
            :tap-guard-ms="settings.tapGuardMs"
            :ai-settings="aiSettings"
            :has-key="hasKey"
            @set="setDrillSentence"
         />
         <BoardGrid v-else :items="pageItems" :cols="grid.cols" :rows="grid.rows" @press="onBoardPress" />
      </main>

      <footer class="nav">
         <button
            type="button"
            class="big-btn nav-btn"
            :class="{ hidden: pageCount < 2, gone: !isBoard }"
            :disabled="page === 0"
            aria-label="Previous page"
            @click="goPrev"
         >
            <span aria-hidden="true">◀</span> Prev
         </button>
         <button
            type="button"
            class="big-btn nav-btn"
            :disabled="!activeCategory && isBoard"
            aria-label="Home"
            @click="goHome"
         >
            <span aria-hidden="true">🏠</span> Home
         </button>
         <div class="where" data-testid="where">
            <span class="where-title">{{ isBoard ? (activeCategory?.label ?? 'All topics') : WHERE_TITLES[mode] }}</span>
            <span v-if="(pageCount > 1) && isBoard" class="where-page">{{ page + 1 }} / {{ pageCount }}</span>
         </div>
         <button
            v-for="item in otherModes"
            :key="item"
            type="button"
            class="big-btn nav-btn"
            :aria-label="MODE_BUTTONS[item].aria"
            :data-testid="`mode-${item}`"
            @click="openMode(item)"
         >
            <span aria-hidden="true">{{ MODE_BUTTONS[item].icon }}</span> {{ MODE_BUTTONS[item].label }}
         </button>
         <button
            type="button"
            class="big-btn nav-btn"
            :class="{ hidden: pageCount < 2, gone: !isBoard }"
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
         v-model:content="content"
         v-model:settings="settings"
         :ai-settings="aiSettings"
         :has-key="hasKey"
         :history="history"
         :asset-store="assetStore"
         :is-saved="isSaved"
         @save-key="saveKey"
         @remove-key="removeKey"
         @restore="restoreBackup"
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
   min-width: calc(var(--tile-min) * 1.6);
   font-size: var(--label);
}

.nav-btn.hidden {
   visibility: hidden;
}

/* Words and Sentences have no pages: drop Prev and Next, so the title has room. */
.nav-btn.gone {
   display: none;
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
