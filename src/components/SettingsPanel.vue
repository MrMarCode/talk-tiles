<script setup lang="ts">
import { computed, ref, toRaw } from 'vue';
import VocabEditor from './VocabEditor.vue';
import { DEFAULT_AI_ENDPOINT, DEFAULT_AI_MODEL, normalizeEndpoint } from '../lib/ai';
import { sweepAssets, type AssetStore } from '../lib/assets';
import { getDefaultPackage } from '../lib/defaults';
import { ARASAAC_CREDIT, ARASAAC_LICENSE_URL } from '../lib/icons';
import { createBackup, mergePackages, SENTENCE_MAX, ABOUT_USER_MAX, NAME_MAX, type ImportResult } from '../lib/package';
import { BACKUP_FILE, buildExportZip, PACKAGE_FILE, readImportFile } from '../lib/package-zip';
import { clampCols, clampRows, GRID_LIMITS } from '../lib/paging';
import { formatPercent, SCALE_MAX, SCALE_MIN, SCALE_STEP } from '../lib/scale';
import { isSpeechSupported, speak, voices } from '../lib/speech';
import type { AiSettings, Backup, ContentPackage, HistoryEntry, Settings } from '../lib/types';
import type { WordEntry } from '../lib/word-memory';

const content = defineModel<ContentPackage>('content', { required: true });
const settings = defineModel<Settings>('settings', { required: true });
const props = defineProps<{
   aiSettings: AiSettings;
   /** True when a key is saved; the panel never gets or shows the key itself. */
   hasKey: boolean;
   history: HistoryEntry[];
   /** Her remembered words: shown as a count, saved in a full backup. */
   words: WordEntry[];
   assetStore: AssetStore;
   isSaved: boolean;
}>();
const emit = defineEmits<{ close: []; clearHistory: []; saveKey: [key: string]; removeKey: []; restore: [backup: Backup] }>();

const importMessage = ref('');
const fileInput = ref<HTMLInputElement | null>(null);
/** An uncontrolled input: its text is read once on Save, so the key never sits in Vue state. */
const keyInput = ref<HTMLInputElement | null>(null);
const isReplacingKey = ref(false);
const endpointDraft = ref(props.aiSettings.endpoint);
const endpointError = ref('');
const pending = ref<Extract<ImportResult, { ok: true }> | null>(null);
const sentencesText = computed(() => content.value.sentences.join('\n'));

function stepCols(delta: number): void {
   settings.value.cols = clampCols(settings.value.cols + delta, settings.value.cols);
}

function stepRows(delta: number): void {
   settings.value.rows = clampRows(settings.value.rows + delta, settings.value.rows);
}

function onScale(event: Event): void {
   settings.value.scale = Number((event.target as HTMLInputElement).value);
}

function onRate(event: Event): void {
   settings.value.rate = Number((event.target as HTMLInputElement).value);
}

function testVoice(): void {
   speak('Hello, this is my voice.', settings.value.voiceURI, settings.value.rate);
}

function saveKey(): void {
   const input = keyInput.value;
   const key = input?.value.trim() ?? '';
   if (input) {
      input.value = '';
   }
   if (key) {
      emit('saveKey', key);
      isReplacingKey.value = false;
   }
}

function removeKey(): void {
   if (window.confirm('Remove the AI key from this device?')) {
      emit('removeKey');
   }
}

function onEndpoint(): void {
   const endpoint = normalizeEndpoint(endpointDraft.value);
   if (!endpoint) {
      endpointError.value = 'Use an https:// address (http:// only for localhost).';
      return;
   }
   endpointError.value = '';
   props.aiSettings.endpoint = endpoint;
}

/** One sentence per line; blank lines and repeats drop out. */
function onSentences(event: Event): void {
   const lines = (event.target as HTMLTextAreaElement).value
      .split('\n')
      .map((line) => line.trim().slice(0, SENTENCE_MAX))
      .filter(Boolean);
   content.value.sentences = [...new Set(lines)];
}

function download(bytes: Uint8Array, name: string): void {
   const blob = new Blob([bytes as BlobPart], { type: 'application/zip' });
   const url = URL.createObjectURL(blob);
   const link = document.createElement('a');
   link.href = url;
   link.download = name;
   document.body.append(link);
   link.click();
   link.remove();
   setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getDate(): string {
   return new Date().toISOString().slice(0, 10);
}

async function exportWords(): Promise<void> {
   download(await buildExportZip(PACKAGE_FILE, toRaw(content.value), props.assetStore), `talk-tiles-words-${getDate()}.zip`);
}

async function exportBackup(): Promise<void> {
   const backup = createBackup(toRaw(content.value), toRaw(settings.value), toRaw(props.history), toRaw(props.words));
   download(await buildExportZip(BACKUP_FILE, backup, props.assetStore), `talk-tiles-backup-${getDate()}.zip`);
}

function getSkipped(warnings: readonly string[]): string {
   return warnings.length ? ` Skipped: ${warnings.join('; ')}.` : '';
}

async function importFile(event: Event): Promise<void> {
   const input = event.target as HTMLInputElement;
   const file = input.files?.[0];
   input.value = '';
   pending.value = null;
   if (!file) {
      return;
   }
   const result = await readImportFile(new Uint8Array(await file.arrayBuffer()), props.assetStore);
   if (!result.ok) {
      importMessage.value = `Not imported: ${result.errors.join(' ')}`;
      return;
   }
   pending.value = result;
   const what = (result.kind === 'backup') ? 'a full backup' : `"${result.package.name || file.name}"`;
   importMessage.value = `Read ${what}. Choose what to do with it.${getSkipped(result.warnings)}`;
}

function addWords(): void {
   const result = pending.value;
   if (result?.kind !== 'package') {
      return;
   }
   const merged = mergePackages(content.value, result.package);
   content.value = merged.package;
   pending.value = null;
   const added = merged.summary.added.length ? merged.summary.added.join('; ') : 'nothing new';
   const skipped = [...merged.summary.skipped, ...result.warnings];
   importMessage.value = `Added: ${added}.${getSkipped(skipped)}`;
}

function replaceWords(): void {
   const result = pending.value;
   if ((result?.kind !== 'package') || !window.confirm('Replace all your words with this file? Your current words will be lost.')) {
      return;
   }
   content.value = result.package;
   pending.value = null;
   importMessage.value = `Replaced: ${result.package.categories.length} topics.${getSkipped(result.warnings)}`;
   void sweepAssets(props.assetStore, result.package);
}

function restoreBackup(): void {
   const result = pending.value;
   if ((result?.kind !== 'backup') || !window.confirm('Restore this backup? Your words, settings, and history will be replaced.')) {
      return;
   }
   emit('restore', result.backup);
   pending.value = null;
   importMessage.value = 'Backup restored.';
   void sweepAssets(props.assetStore, result.backup.package);
}

function resetWords(): void {
   if (!window.confirm('Reset all words and topics to the defaults? Your changes will be lost. Settings and history stay.')) {
      return;
   }
   const pkg = getDefaultPackage();
   content.value = pkg;
   importMessage.value = 'Words reset to defaults.';
   void sweepAssets(props.assetStore, pkg);
}

function clearHistory(): void {
   if (window.confirm('Delete the recent sentences and the remembered words?')) {
      emit('clearHistory');
   }
}
</script>

<template>
   <div class="settings" role="dialog" aria-modal="true" aria-labelledby="settings-title">
      <header class="head">
         <h1 id="settings-title">Settings</h1>
         <span v-if="!isSaved" class="warn" role="alert">Could not save on this device (storage blocked or full).</span>
         <button type="button" class="big-btn primary" @click="emit('close')">Done</button>
      </header>

      <div class="body">
         <section class="card">
            <h2>Size and layout</h2>
            <label class="row">
               <span class="name">Size <output data-testid="scale-value">{{ formatPercent(settings.scale) }}</output></span>
               <input
                  type="range"
                  data-testid="scale"
                  :min="SCALE_MIN"
                  :max="SCALE_MAX"
                  :step="SCALE_STEP"
                  :value="settings.scale"
                  @input="onScale"
               />
            </label>
            <div class="row">
               <span class="name">Columns</span>
               <div class="stepper">
                  <button type="button" class="big-btn" aria-label="Fewer columns" :disabled="settings.cols <= GRID_LIMITS.minCols" @click="stepCols(-1)">−</button>
                  <output data-testid="cols">{{ settings.cols }}</output>
                  <button type="button" class="big-btn" aria-label="More columns" :disabled="settings.cols >= GRID_LIMITS.maxCols" @click="stepCols(1)">+</button>
               </div>
            </div>
            <div class="row">
               <span class="name">Rows</span>
               <div class="stepper">
                  <button type="button" class="big-btn" aria-label="Fewer rows" :disabled="settings.rows <= GRID_LIMITS.minRows" @click="stepRows(-1)">−</button>
                  <output data-testid="rows">{{ settings.rows }}</output>
                  <button type="button" class="big-btn" aria-label="More rows" :disabled="settings.rows >= GRID_LIMITS.maxRows" @click="stepRows(1)">+</button>
               </div>
            </div>
            <label class="row check">
               <input v-model="settings.highContrast" type="checkbox" />
               <span>High contrast (black background)</span>
            </label>
            <label class="row check">
               <input v-model="settings.suggestions" type="checkbox" />
               <span>Show next-word guesses above the topics</span>
            </label>
            <label class="row">
               <span class="name">Ignore repeat taps within <output>{{ settings.tapGuardMs }} ms</output></span>
               <input v-model.number="settings.tapGuardMs" type="range" min="0" max="1500" step="50" />
            </label>
         </section>

         <section class="card">
            <h2>Voice</h2>
            <p v-if="!isSpeechSupported" class="note">This browser has no speech. Speak is off; Show big still works.</p>
            <label class="row">
               <span class="name">Voice</span>
               <select v-model="settings.voiceURI">
                  <option :value="null">System default</option>
                  <option v-for="voice in voices" :key="voice.voiceURI" :value="voice.voiceURI">
                     {{ voice.name }} ({{ voice.lang }})
                  </option>
               </select>
            </label>
            <label class="row">
               <span class="name">Speed <output>{{ settings.rate.toFixed(2) }}</output></span>
               <input type="range" min="0.5" max="1.5" step="0.05" :value="settings.rate" @input="onRate" />
            </label>
            <label class="row check">
               <input v-model="settings.speakOnTap" type="checkbox" />
               <span>Say each word when tapped</span>
            </label>
            <button type="button" class="big-btn" @click="testVoice">Test voice</button>
         </section>

         <section class="card">
            <h2>AI suggestions</h2>
            <p class="note">
               Optional and off by default. Sends the tapped words and the last 10 sentences to the address
               below (OpenRouter by default) to guess full sentences, and the words on the "Words" page.
               Without a key, offline, or on any error, suggestions come from this device only.
            </p>
            <label class="row check">
               <input v-model="props.aiSettings.enabled" type="checkbox" />
               <span>Use AI suggestions</span>
            </label>
            <div v-if="hasKey && !isReplacingKey" class="row" data-testid="key-saved">
               <span class="name">A key is saved on this device.</span>
               <button type="button" class="big-btn" @click="isReplacingKey = true">Replace key</button>
               <button type="button" class="big-btn danger" @click="removeKey">Remove key</button>
            </div>
            <form v-else class="row" @submit.prevent="saveKey">
               <span class="name">OpenRouter API key</span>
               <input ref="keyInput" type="password" autocomplete="off" aria-label="OpenRouter API key" data-testid="key-input" />
               <button type="submit" class="big-btn">Save key</button>
               <button v-if="hasKey" type="button" class="big-btn" @click="isReplacingKey = false">Cancel</button>
            </form>
            <p class="note">The key stays in this browser only and is never shown again. It is never in an export file.</p>
            <label class="row">
               <span class="name">Model</span>
               <input v-model.trim="props.aiSettings.model" type="text" autocomplete="off" :placeholder="DEFAULT_AI_MODEL" />
            </label>
            <label class="row">
               <span class="name">Address</span>
               <input v-model.trim="endpointDraft" type="text" autocomplete="off" :placeholder="DEFAULT_AI_ENDPOINT" @change="onEndpoint" />
            </label>
            <p v-if="endpointError" class="note warn" role="alert">{{ endpointError }}</p>
         </section>

         <section class="card">
            <h2>History</h2>
            <p class="note">
               The sentences said and the words spelled on this device help the guesses. They stay on this
               device, and only a full backup holds them. "Clear history" deletes both.
            </p>
            <div class="row">
               <span class="name">Sentences in history: {{ history.length }}; remembered words: {{ words.length }}</span>
               <button type="button" class="big-btn" :disabled="!history.length && !words.length" @click="clearHistory">Clear history</button>
            </div>
         </section>

         <section class="card">
            <h2>Words and content</h2>
            <label class="row">
               <span class="name">Name of these words</span>
               <input v-model="content.name" type="text" :maxlength="NAME_MAX" />
            </label>
            <label class="block">
               <span class="name">About the person (for AI suggestions)</span>
               <textarea v-model="content.aboutUser" rows="3" :maxlength="ABOUT_USER_MAX" />
            </label>
            <VocabEditor v-model:content="content" />
            <label class="block">
               <span class="name">Sentences the word guesses learn from (one per line)</span>
               <textarea :value="sentencesText" rows="8" data-testid="sentences" @change="onSentences" />
            </label>

            <h3>Import and export</h3>
            <p class="note">An export file can contain private words and sentences. Keep the file private.</p>
            <div class="buttons">
               <button type="button" class="big-btn" @click="fileInput?.click()">Import file</button>
               <button type="button" class="big-btn" @click="exportWords">Export words</button>
               <button type="button" class="big-btn" @click="exportBackup">Export full backup</button>
               <button type="button" class="big-btn danger" @click="resetWords">Reset to defaults</button>
            </div>
            <input
               ref="fileInput"
               class="visually-hidden"
               type="file"
               accept="application/json,.json,application/zip,.zip"
               data-testid="import-file"
               @change="importFile"
            />
            <div v-if="pending" class="buttons pending">
               <template v-if="pending.kind === 'package'">
                  <button type="button" class="big-btn primary" @click="addWords">Add to my words</button>
                  <button type="button" class="big-btn danger" @click="replaceWords">Replace my words</button>
               </template>
               <button v-else type="button" class="big-btn danger" @click="restoreBackup">Restore backup</button>
               <button type="button" class="big-btn" @click="pending = null">Cancel</button>
            </div>
            <p v-if="importMessage" class="note" role="status" data-testid="import-message">{{ importMessage }}</p>
         </section>

         <section class="card">
            <h2>About</h2>
            <p class="note">Talk Tiles. Hold the gear for 1 second to open these settings.</p>
            <p class="note credit">
               {{ ARASAAC_CREDIT }}.
               <a :href="ARASAAC_LICENSE_URL" target="_blank" rel="noopener">CC BY-NC-SA 4.0 licence</a>
            </p>
         </section>
      </div>
   </div>
</template>

<style scoped>
.settings {
   position: fixed;
   inset: 0;
   z-index: 30;
   display: flex;
   flex-direction: column;
   background: var(--bg);
   font-size: 20px;
   --label: 20px;
   --tile-min: 56px;
   --gap: 10px;
}

.head {
   display: flex;
   align-items: center;
   gap: 16px;
   padding: max(12px, env(safe-area-inset-top)) 20px 12px;
   background: var(--surface);
   border-bottom: 3px solid var(--border);
}

h1 {
   flex: 1 1 auto;
   margin: 0;
   font-size: 28px;
}

h2 {
   margin: 0 0 12px;
   font-size: 22px;
}

.warn {
   color: var(--danger);
   font-weight: 700;
}

.body {
   flex: 1 1 auto;
   overflow-y: auto;
   -webkit-overflow-scrolling: touch;
   padding: 16px 20px max(40px, env(safe-area-inset-bottom));
   display: grid;
   gap: 16px;
   align-content: start;
   max-width: 980px;
   width: 100%;
   margin: 0 auto;
}

.card {
   background: var(--surface);
   border: 2px solid var(--border);
   border-radius: 14px;
   padding: 16px;
}

.row {
   display: flex;
   align-items: center;
   flex-wrap: wrap;
   gap: 12px;
   min-height: 56px;
}

.name {
   flex: 1 1 220px;
   font-weight: 600;
}

.row input[type="range"] {
   flex: 2 1 260px;
   height: 44px;
}

.row input[type="text"],
.row input[type="password"],
.row select,
.block textarea {
   flex: 2 1 260px;
   min-height: 48px;
   padding: 0 12px;
   border: 2px solid var(--border);
   border-radius: 10px;
   background: var(--surface);
}

.block {
   display: grid;
   gap: 8px;
   margin: 12px 0;
}

.block textarea {
   padding: 8px 12px;
   font: inherit;
   resize: vertical;
}

h3 {
   margin: 20px 0 8px;
   font-size: 20px;
}

.pending {
   margin-top: 12px;
}

.check input {
   width: 32px;
   height: 32px;
}

.stepper {
   display: flex;
   align-items: center;
   gap: 12px;
}

.stepper output {
   min-width: 2ch;
   text-align: center;
   font-size: 26px;
   font-weight: 700;
}

.buttons {
   display: flex;
   flex-wrap: wrap;
   gap: 12px;
}

.note {
   color: var(--muted);
   font-size: 17px;
   margin: 6px 0;
}

.credit {
   font-size: 16px;
}

.danger {
   color: var(--danger);
}
</style>
