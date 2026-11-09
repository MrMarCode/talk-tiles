<script setup lang="ts">
import { computed, ref } from 'vue';
import VocabEditor from './VocabEditor.vue';
import { DEFAULT_AI_MODEL } from '../lib/ai';
import { parseConfigJson, serializeConfig } from '../lib/config';
import { getDefaultConfig } from '../lib/defaults';
import { ARASAAC_CREDIT } from '../lib/icons';
import { clampCols, clampRows, GRID_LIMITS } from '../lib/paging';
import { formatPercent, SCALE_MAX, SCALE_MIN, SCALE_STEP } from '../lib/scale';
import { isSpeechSupported, speak, voices } from '../lib/speech';
import type { AiSettings, Config } from '../lib/types';

const config = defineModel<Config>('config', { required: true });
const props = defineProps<{ aiSettings: AiSettings; historyCount: number; isSaved: boolean }>();
const emit = defineEmits<{ close: []; clearHistory: [] }>();

const settings = computed(() => config.value.settings);
const importMessage = ref('');
const fileInput = ref<HTMLInputElement | null>(null);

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

function exportConfig(): void {
   const blob = new Blob([serializeConfig(config.value)], { type: 'application/json' });
   const url = URL.createObjectURL(blob);
   const link = document.createElement('a');
   link.href = url;
   link.download = `talk-tiles-${new Date().toISOString().slice(0, 10)}.json`;
   document.body.append(link);
   link.click();
   link.remove();
   setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function importConfig(event: Event): Promise<void> {
   const input = event.target as HTMLInputElement;
   const file = input.files?.[0];
   input.value = '';
   if (!file) {
      return;
   }
   const result = parseConfigJson(await file.text());
   if (!result.ok) {
      importMessage.value = `Not imported: ${result.errors.join(' ')}`;
      return;
   }
   config.value = result.config;
   const skipped = result.warnings.length ? ` Skipped: ${result.warnings.join('; ')}.` : '';
   importMessage.value = `Imported ${result.config.categories.length} topics.${skipped}`;
}

function resetAll(): void {
   if (!window.confirm('Reset all words, topics, and settings to the defaults? Your changes will be lost.')) {
      return;
   }
   config.value = getDefaultConfig();
   importMessage.value = 'Reset to defaults.';
}

function clearHistory(): void {
   if (window.confirm('Delete the list of recent sentences?')) {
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
               <span>Show suggestions above the board</span>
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
               Optional. Sends the tapped words and the last 10 sentences to OpenRouter to guess full sentences.
               Without a key, offline, or on any error, suggestions come from this device only.
            </p>
            <label class="row check">
               <input v-model="props.aiSettings.enabled" type="checkbox" />
               <span>Use AI suggestions</span>
            </label>
            <label class="row">
               <span class="name">OpenRouter API key</span>
               <input v-model.trim="props.aiSettings.apiKey" type="password" autocomplete="off" placeholder="sk-or-..." />
            </label>
            <p class="note">The key is stored only in this browser. Anyone with this iPad can read it. It is never in the export file.</p>
            <label class="row">
               <span class="name">Model</span>
               <input v-model.trim="props.aiSettings.model" type="text" autocomplete="off" :placeholder="DEFAULT_AI_MODEL" />
            </label>
            <div class="row">
               <span class="name">Recent sentences: {{ historyCount }}</span>
               <button type="button" class="big-btn" :disabled="!historyCount" @click="clearHistory">Clear history</button>
            </div>
         </section>

         <section class="card">
            <h2>Words and topics</h2>
            <VocabEditor v-model:config="config" />
         </section>

         <section class="card">
            <h2>Backup</h2>
            <div class="buttons">
               <button type="button" class="big-btn" @click="exportConfig">Export to file</button>
               <button type="button" class="big-btn" @click="fileInput?.click()">Import from file</button>
               <button type="button" class="big-btn danger" @click="resetAll">Reset to defaults</button>
            </div>
            <input ref="fileInput" class="visually-hidden" type="file" accept="application/json,.json" @change="importConfig" />
            <p v-if="importMessage" class="note" role="status">{{ importMessage }}</p>
         </section>

         <section class="card">
            <h2>About</h2>
            <p class="note">Talk Tiles. Hold the gear for 1 second to open these settings.</p>
            <p class="note credit">{{ ARASAAC_CREDIT }}</p>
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
.row select {
   flex: 2 1 260px;
   min-height: 48px;
   padding: 0 12px;
   border: 2px solid var(--border);
   border-radius: 10px;
   background: var(--surface);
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
