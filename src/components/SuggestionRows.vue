<script setup lang="ts">
import type { Suggestions } from '../lib/predictor';

defineProps<{ suggestions: Suggestions; source: 'ai' | 'local'; loading?: boolean }>();
const emit = defineEmits<{ pickSentence: [text: string]; pickWord: [word: string] }>();
</script>

<template>
   <section class="suggest" aria-label="Suggestions" data-testid="suggestions">
      <span class="source" :title="source === 'ai' ? 'AI suggestions' : 'From recent sentences'" aria-hidden="true">
         {{ source === 'ai' ? '✨' : '💡' }}
      </span>
      <span v-if="loading" class="loading" role="status">
         <span class="spinner" aria-hidden="true"></span> Finding suggestions…
      </span>
      <template v-else>
         <button
            v-for="text in suggestions.sentences"
            :key="`s-${text}`"
            type="button"
            class="chip sentence"
            @click="emit('pickSentence', text)"
         >
            {{ text }}
         </button>
         <button
            v-for="word in suggestions.words"
            :key="`w-${word}`"
            type="button"
            class="chip word"
            :aria-label="`Add ${word}`"
            @click="emit('pickWord', word)"
         >
            + {{ word }}
         </button>
      </template>
   </section>
</template>

<style scoped>
/* One fixed-height row: the board below never jumps when suggestions change. */
.suggest {
   flex: 0 0 auto;
   display: flex;
   gap: calc(var(--gap) * 0.6);
   height: min(var(--suggest-height), 8vh);
   margin: var(--gap) var(--gap) 0;
   overflow: hidden;
}

.source {
   flex: 0 0 auto;
   width: 1.4em;
   display: flex;
   align-items: center;
   justify-content: center;
   font-size: var(--label);
}

.chip {
   flex: 0 0 auto;
   min-width: var(--tile-min);
   max-width: 45%;
   border: 3px solid var(--accent);
   border-radius: calc(var(--suggest-height) / 2);
   background: var(--chip);
   font-size: var(--label);
   font-weight: 700;
   padding: 0 0.8em;
   white-space: nowrap;
   overflow: hidden;
   text-overflow: ellipsis;
   transition: transform 60ms ease-out;
}

.chip:active {
   transform: scale(0.95);
   filter: brightness(0.85);
}

.loading {
   display: flex;
   align-items: center;
   gap: 0.5em;
   font-size: var(--label);
   font-weight: 700;
   color: var(--muted);
}

.spinner {
   width: 1.2em;
   height: 1.2em;
   border: 0.2em solid var(--border);
   border-top-color: var(--accent);
   border-radius: 50%;
   animation: spin 0.8s linear infinite;
}

@keyframes spin {
   to {
      transform: rotate(360deg);
   }
}

.sentence {
   background: var(--surface);
   border-color: var(--speak);
}
</style>
