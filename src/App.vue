<script setup lang="ts">
import { computed, onMounted, ref, toRaw, watch, watchEffect } from 'vue';
import HoldButton from './components/HoldButton.vue';
import SentenceBar from './components/SentenceBar.vue';
import SettingsPanel from './components/SettingsPanel.vue';
import TalkBoard from './components/TalkBoard.vue';
import { createIdbAssetStore, syncAssetUrls } from './lib/assets';
import { tokenize } from './lib/builder/engine';
import { setActiveContent } from './lib/content';
import { addToHistory } from './lib/history';
import { getScaleVars } from './lib/scale';
import { appendWord, fromText, getSpokenText, removeLastWord, toSpeechText, type SentenceItem } from './lib/sentence';
import { initVoices, isSpeechSupported, speak } from './lib/speech';
import { clearApiKey, hasApiKey, setApiKey } from './lib/secrets';
import {
   loadAiSettings,
   loadHistory,
   loadPackage,
   loadSettings,
   loadWords,
   migrateStorage,
   saveAiSettings,
   saveHistory,
   savePackage,
   saveSettings,
   saveWords,
} from './lib/storage';
import { createTapGuard } from './lib/tap-guard';
import { addWords, type WordEntry } from './lib/word-memory';
import type { Backup, ContentPackage, HistoryEntry, Settings, Tile } from './lib/types';

migrateStorage();
const content = ref<ContentPackage>(loadPackage());
const settings = ref<Settings>(loadSettings());
const aiSettings = ref(loadAiSettings());
/** Only whether a key is saved; the key itself stays in secrets.ts. */
const hasKey = ref(hasApiKey());
const history = ref<HistoryEntry[]>(loadHistory());
const words = ref<WordEntry[]>(loadWords());
const isContentSaved = ref(true);
const isSettingsSaved = ref(true);
const isSaved = computed(() => isContentSaved.value && isSettingsSaved.value);
const assetStore = createIdbAssetStore();
/** Grows on each package change; remounts the main screen so the builder reads the new content. */
const contentVersion = ref(0);
setActiveContent(toRaw(content.value));

const sentence = ref<SentenceItem[]>([]);
const isSettingsOpen = ref(false);
/** The sentence just spoken; the top row shows its alternatives until the next other tap. */
const spoken = ref<string | null>(null);
const sentenceText = computed(() => toSpeechText(sentence.value));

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
watch(words, (value) => saveWords(value));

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
});

const tapGuard = createTapGuard(() => settings.value.tapGuardMs);

/** Wraps a bar handler so a bounce or tremor does not fire it twice. */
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

function rememberWords(list: readonly string[]): void {
   words.value = addWords(words.value, list, new Date());
}

/** Speaking is the "done" action: it keeps the sentence and its words for later guesses. */
function sayAndRemember(text: string): void {
   say(text);
   history.value = addToHistory(history.value, text, new Date());
   rememberWords(tokenize(text));
   spoken.value = text;
}

function setSentence(items: SentenceItem[]): void {
   sentence.value = items;
   spoken.value = null;
}

/** A guess of several words adds one chip per word, so Delete still removes one word at a time. */
function addTiles(tiles: Tile[], isSpelled: boolean): void {
   setSentence(tiles.reduce((items, tile) => appendWord(items, tile), sentence.value));
   if (isSpelled) {
      rememberWords(tiles.map((tile) => tile.label));
   }
   tiles.filter((tile) => tile.phrase || settings.value.speakOnTap).forEach((tile) => say(getSpokenText(tile)));
}

/** A sentence tile replaces the bar; Delete still removes one word at a time. */
const setText = (text: string) => setSentence(fromText(text));

function pickAlternative(text: string): void {
   sentence.value = fromText(text);
   sayAndRemember(text);
}

const speakSentence = guarded(() => sayAndRemember(sentenceText.value));
/** Letters typed in Spell; while there are any, Delete erases a letter, not a word. */
const letters = ref('');

const deleteLast = guarded(() => {
   if (letters.value) {
      spoken.value = null;
      letters.value = letters.value.slice(0, -1);
      return;
   }
   setSentence(removeLastWord(sentence.value));
});
const clearSentence = guarded(() => setSentence([]));

/** Clears the sentences and the remembered words: both feed the guesses. */
function clearHistory(): void {
   history.value = [];
   words.value = [];
}

/** The key goes straight to its store; only the yes/no answer comes back. */
function saveKey(key: string): void {
   setApiKey(key);
   hasKey.value = hasApiKey();
}

function removeKey(): void {
   clearApiKey();
   hasKey.value = hasApiKey();
}

function restoreBackup(backup: Backup): void {
   content.value = backup.package;
   settings.value = backup.settings;
   history.value = backup.history;
   words.value = backup.words;
}
</script>

<template>
   <div class="app">
      <SentenceBar
         :items="sentence"
         :can-speak="isSpeechSupported"
         :can-delete="(sentence.length > 0) || (letters !== '')"
         @speak="speakSentence"
         @delete-last="deleteLast"
         @clear="clearSentence"
      >
         <HoldButton label="Settings" @hold="isSettingsOpen = true" />
      </SentenceBar>

      <main class="board">
         <TalkBoard
            :key="`talk-${contentVersion}`"
            :sentence-text="sentenceText"
            :history="history"
            :words="words"
            :content="content"
            :settings="settings"
            :ai-settings="aiSettings"
            :has-key="hasKey"
            v-model:letters="letters"
            :spoken="spoken"
            @add="addTiles"
            @set="setText"
            @pick-alternative="pickAlternative"
            @dismiss="spoken = null"
         />
      </main>

      <SettingsPanel
         v-if="isSettingsOpen"
         v-model:content="content"
         v-model:settings="settings"
         :ai-settings="aiSettings"
         :has-key="hasKey"
         :history="history"
         :words="words"
         :asset-store="assetStore"
         :is-saved="isSaved"
         @save-key="saveKey"
         @remove-key="removeKey"
         @restore="restoreBackup"
         @clear-history="clearHistory"
         @close="isSettingsOpen = false"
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

.board {
   flex: 1 1 auto;
   min-height: 0;
   padding: var(--gap);
   padding-bottom: max(var(--gap), env(safe-area-inset-bottom));
}
</style>
