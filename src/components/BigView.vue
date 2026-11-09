<script setup lang="ts">
import { computed, ref } from 'vue';
import { getBigTextSize } from '../lib/scale';

const props = defineProps<{ text: string }>();
const emit = defineEmits<{ close: [] }>();

/** Turned upside down, the partner across the table can read it. */
const isFlipped = ref(false);
const fontSize = computed(() => getBigTextSize(props.text.length));
</script>

<template>
   <div class="big" role="dialog" aria-modal="true" aria-label="Sentence, shown big">
      <p class="text" :class="{ flipped: isFlipped }" :style="{ fontSize }" data-testid="big-text">{{ text }}</p>
      <div class="controls">
         <button type="button" class="big-btn" @click="isFlipped = !isFlipped">
            <span aria-hidden="true">🔄</span> Flip
         </button>
         <button type="button" class="big-btn primary" @click="emit('close')">Close</button>
      </div>
   </div>
</template>

<style scoped>
.big {
   position: fixed;
   inset: 0;
   z-index: 20;
   display: flex;
   flex-direction: column;
   background: var(--surface);
   padding: max(var(--gap), env(safe-area-inset-top)) var(--gap) max(var(--gap), env(safe-area-inset-bottom));
}

.text {
   flex: 1 1 auto;
   margin: 0;
   display: flex;
   align-items: center;
   justify-content: center;
   text-align: center;
   font-weight: 800;
   line-height: 1.15;
   overflow-wrap: anywhere;
   overflow: hidden;
}

.flipped {
   transform: rotate(180deg);
}

.controls {
   display: flex;
   justify-content: flex-end;
   gap: var(--gap);
}
</style>
