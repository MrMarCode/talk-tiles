<script setup lang="ts">
import { getIconSrc } from '../lib/icons';
import type { SentenceItem } from '../lib/sentence';

defineProps<{ items: SentenceItem[]; canSpeak: boolean }>();
const emit = defineEmits<{ speak: []; showBig: []; deleteLast: []; clear: [] }>();
</script>

<template>
   <header class="bar">
      <div class="sentence" role="status" aria-live="polite" aria-label="Sentence" data-testid="sentence">
         <span v-if="!items.length" class="placeholder">Tap pictures to build a sentence</span>
         <span v-for="item in items" :key="item.key" class="word">
            <img v-if="getIconSrc(item.icon)" :src="getIconSrc(item.icon)!" alt="" class="word-icon" />
            {{ item.speak }}
         </span>
      </div>
      <div class="actions">
         <button type="button" class="big-btn primary" :disabled="!items.length || !canSpeak" @click="emit('speak')">
            <span aria-hidden="true">🔊</span> Speak
         </button>
         <button type="button" class="big-btn" :disabled="!items.length" @click="emit('showBig')">
            <span aria-hidden="true">⛶</span> Show big
         </button>
         <button type="button" class="big-btn" :disabled="!items.length" aria-label="Delete last word" @click="emit('deleteLast')">
            <span aria-hidden="true">⌫</span> Delete
         </button>
         <button type="button" class="big-btn danger" :disabled="!items.length" aria-label="Clear sentence" @click="emit('clear')">
            <span aria-hidden="true">✕</span> Clear
         </button>
      </div>
      <slot />
   </header>
</template>

<style scoped>
.bar {
   display: flex;
   align-items: stretch;
   gap: var(--gap);
   /* Caps keep room for the board when a big scale meets a short screen. */
   height: min(var(--bar-height), 19vh);
   padding: var(--gap);
   padding-top: max(var(--gap), env(safe-area-inset-top));
   background: var(--surface);
   border-bottom: 3px solid var(--border);
   box-sizing: content-box;
}

.sentence {
   flex: 1 1 auto;
   min-width: 0;
   display: flex;
   flex-wrap: wrap;
   /* With too many words, the oldest line overflows at the top and the newest stays visible. */
   align-content: flex-end;
   align-items: center;
   gap: 0 0.35em;
   overflow: hidden;
   padding: 0 calc(var(--gap) * 0.8);
   border: 3px solid var(--border);
   border-radius: var(--radius);
   background: var(--bg);
   font-size: var(--sentence-text);
   font-weight: 700;
   line-height: 1.25;
}

.placeholder {
   color: var(--muted);
   font-weight: 400;
   font-size: 0.7em;
   align-self: center;
}

.word {
   display: inline-flex;
   align-items: center;
   gap: 0.15em;
   white-space: nowrap;
}

.word-icon {
   height: 1.15em;
   width: 1.15em;
   object-fit: contain;
}

:root[data-theme="contrast"] .word-icon {
   background: #ffffff;
   border-radius: 4px;
}

.actions {
   flex: 0 0 auto;
   display: grid;
   grid-template-columns: auto auto;
   gap: calc(var(--gap) * 0.6);
}

.actions .big-btn {
   min-height: 0;
   font-size: calc(var(--label) * 0.9);
}

.danger {
   color: var(--danger);
}
</style>
