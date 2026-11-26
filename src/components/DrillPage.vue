<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import BoardGrid, { type GridItem } from './BoardGrid.vue';
import { fetchAiFollowUps, isAiReady } from '../lib/ai';
import { getGroupIcons } from '../lib/builder/groups';
import {
   DRILL_COUNT,
   getIconWord,
   getLocalFollowUps,
   getStarterSentences,
   pickFour,
   type FollowUps,
   type Starter,
   type Suggestion,
} from '../lib/drill/drill';
import { createTapGuard } from '../lib/tap-guard';
import type { AiSettings, ContentPackage, TileIcon } from '../lib/types';

/** After this long, the local follow-ups show without the AI ones. */
const AI_TIMEOUT_MS = 4000;

/** One step down: a topic, or a picked sentence with the sentences shown next to it. */
type Step =
   | { kind: 'topic'; starter: Starter; page: number }
   | { kind: 'sentence'; text: string; siblings: string[] };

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
const emit = defineEmits<{ set: [text: string] }>();

const path = ref<Step[]>([]);
const aiFollowUps = ref<FollowUps | null>(null);
/** True while AI follow-ups are on the way: a spinner shows, so no tile changes after it shows. */
const isLoading = ref(false);

const current = computed(() => path.value.at(-1) ?? null);

/** Lower-case word → picture: group words, then board tiles. */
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

const starters = computed(() => props.content.starters.filter((starter) => getStarterSentences(starter, props.history).length > 0));

/** A topic with more than 4 sentences shows 3 and a "More" tile. */
const topicPage = computed(() => {
   const step = current.value;
   if (step?.kind !== 'topic') {
      return null;
   }
   const all = getStarterSentences(step.starter, props.history);
   const size = (all.length > DRILL_COUNT) ? DRILL_COUNT - 1 : DRILL_COUNT;
   const pageCount = Math.max(1, Math.ceil(all.length / size));
   return { all, pageCount, sentences: all.slice(step.page * size, (step.page + 1) * size) };
});

const suggestions = computed<Suggestion[]>(() => {
   const step = current.value;
   if (step?.kind !== 'sentence') {
      return [];
   }
   return pickFour(aiFollowUps.value ?? getLocalFollowUps(step.text, step.siblings, props.history));
});

const items = computed<GridItem[]>(() => {
   const step = current.value;
   if (!step) {
      return starters.value.map((starter) => ({
         key: `starter:${starter.id}`,
         label: starter.label,
         icon: starter.icon,
         color: 'gray',
         variant: 'category',
         ariaLabel: `Open ${starter.label}`,
      }));
   }
   if (step.kind === 'topic') {
      const page = topicPage.value!;
      const tiles: GridItem[] = page.sentences.map((text) => ({
         key: `say:${text}`,
         label: text,
         icon: getSentenceIcon(text),
         color: 'blue',
         variant: 'word',
      }));
      if (page.pageCount > 1) {
         const isLast = step.page >= page.pageCount - 1;
         tiles.push({
            key: 'nav:more',
            label: isLast ? '◀ Page 1' : `More ▶ ${step.page + 1}/${page.pageCount}`,
            icon: null,
            color: 'gray',
            variant: 'nav',
            ariaLabel: isLast ? 'Back to page 1' : 'More sentences',
         });
      }
      return tiles;
   }
   return suggestions.value.map((suggestion) => ({
      key: `say:${suggestion.text}`,
      label: suggestion.text,
      icon: getSentenceIcon(suggestion.text),
      // Blue adds detail, purple changes the thought; the corner tag says it in words.
      color: (suggestion.kind === 'detail') ? 'blue' : 'purple',
      variant: 'word',
      tag: (suggestion.kind === 'detail') ? 'more detail' : 'change',
   }));
});

const grid = computed(() => (current.value ? { cols: 2, rows: 2 } : { cols: 4, rows: 3 }));

const crumbs = computed(() => ['Start', ...path.value.map((step) => ((step.kind === 'topic') ? step.starter.label : step.text))]);

/** The sentences the user saw next to the one she picked: they feed "change". */
function getVisibleSentences(): string[] {
   const step = current.value;
   if (step?.kind === 'topic') {
      return topicPage.value?.all ?? [];
   }
   return suggestions.value.map((suggestion) => suggestion.text);
}

function pickSentence(text: string): void {
   const siblings = getVisibleSentences().filter((line) => line !== text);
   path.value = [...path.value, { kind: 'sentence', text, siblings }];
   emit('set', text);
   refreshAi();
}

/** A bounce or tremor must not jump two steps down. */
const tapGuard = createTapGuard(() => props.tapGuardMs);

function onPress(key: string): void {
   if (!tapGuard()) {
      return;
   }
   const value = key.slice(key.indexOf(':') + 1);
   const step = current.value;
   if (key.startsWith('starter:')) {
      const starter = props.content.starters.find((item) => item.id === value);
      if (starter) {
         path.value = [...path.value, { kind: 'topic', starter, page: 0 }];
      }
      return;
   }
   if ((key === 'nav:more') && (step?.kind === 'topic')) {
      const pageCount = topicPage.value?.pageCount ?? 1;
      path.value = [...path.value.slice(0, -1), { ...step, page: (step.page + 1) % pageCount }];
      return;
   }
   pickSentence(value);
}

/** Up one step; the bar shows the sentence of the step she returns to. */
function goBack(): void {
   if (!tapGuard()) {
      return;
   }
   path.value = path.value.slice(0, -1);
   const last = [...path.value].reverse().find((step) => step.kind === 'sentence');
   emit('set', (last?.kind === 'sentence') ? last.text : '');
   refreshAi();
}

let timer: ReturnType<typeof setTimeout> | undefined;
let controller: AbortController | null = null;
/** AI follow-ups per sentence, so Back shows them again at once. */
const aiCache = new Map<string, FollowUps>();

function stopAi(): void {
   clearTimeout(timer);
   controller?.abort();
   controller = null;
}

/**
 * Gets AI follow-ups for the picked sentence. Until they arrive, a spinner
 * shows; on failure or after AI_TIMEOUT_MS, the local follow-ups show.
 */
function refreshAi(): void {
   stopAi();
   aiFollowUps.value = null;
   isLoading.value = false;
   const step = current.value;
   if ((step?.kind !== 'sentence') || !isAiReady(props.aiSettings, props.hasKey) || !navigator.onLine) {
      return;
   }
   const cached = aiCache.get(step.text);
   if (cached) {
      aiFollowUps.value = cached;
      return;
   }
   const own = new AbortController();
   controller = own;
   isLoading.value = true;
   timer = setTimeout(() => own.abort(), AI_TIMEOUT_MS);
   const trail = crumbs.value.slice(1);
   fetchAiFollowUps(props.aiSettings, step.text, trail, props.history, own.signal)
      .then((result) => {
         aiCache.set(step.text, result);
         if (controller === own) {
            aiFollowUps.value = result;
         }
      })
      .catch((err) => console.info('INFO AI follow-ups unavailable, using local ones', err))
      .finally(() => {
         if (controller === own) {
            clearTimeout(timer);
            controller = null;
            isLoading.value = false;
         }
      });
}

// Clear (or Delete down to nothing) in the sentence bar starts over here too.
watch(() => props.sentenceText, (text) => {
   if (!text && path.value.some((step) => step.kind === 'sentence')) {
      stopAi();
      path.value = [];
      aiFollowUps.value = null;
      isLoading.value = false;
   }
});
onBeforeUnmount(stopAi);
</script>

<template>
   <section class="drill" aria-label="Pick a sentence" data-testid="drill">
      <div class="head">
         <button type="button" class="big-btn back" :disabled="!path.length" aria-label="Back one step" @click="goBack">
            <span aria-hidden="true">◀</span> Back
         </button>
         <p class="crumbs" data-testid="drill-crumbs">
            <template v-for="(crumb, index) in crumbs" :key="index">
               <span v-if="index" aria-hidden="true"> › </span>
               <b v-if="index === crumbs.length - 1">{{ crumb }}</b>
               <span v-else>{{ crumb }}</span>
            </template>
         </p>
      </div>
      <div class="panel" data-testid="drill-panel">
         <div v-if="isLoading" class="loading" role="status">
            <span class="spinner" aria-hidden="true"></span>
            Finding sentences…
         </div>
         <BoardGrid v-else :items="items" :cols="grid.cols" :rows="grid.rows" @press="onPress" />
      </div>
   </section>
</template>

<style scoped>
.drill {
   height: 100%;
   display: flex;
   flex-direction: column;
   gap: calc(var(--gap) * 0.6);
}

.head {
   flex: 0 0 auto;
   display: flex;
   align-items: center;
   gap: var(--gap);
   min-height: calc(var(--tile-min) * 0.9);
}

.back {
   flex: 0 0 auto;
   min-height: calc(var(--tile-min) * 0.9);
   font-size: var(--label);
}

.crumbs {
   flex: 1 1 auto;
   min-width: 0;
   margin: 0;
   font-size: calc(var(--label) * 0.8);
   color: var(--muted);
   white-space: nowrap;
   overflow: hidden;
   text-overflow: ellipsis;
}

.crumbs b {
   color: var(--text);
}

.panel {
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
</style>
