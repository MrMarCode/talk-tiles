<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';

/** Opens only after a long press, so a stray tap never leaves the board. */
const props = withDefaults(defineProps<{ holdMs?: number; label: string }>(), { holdMs: 1000 });
const emit = defineEmits<{ hold: [] }>();

const isHolding = ref(false);
const showHint = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;
let hintTimer: ReturnType<typeof setTimeout> | undefined;

function start(): void {
   isHolding.value = true;
   timer = setTimeout(() => {
      isHolding.value = false;
      emit('hold');
   }, props.holdMs);
}

function cancel(): void {
   if (isHolding.value) {
      showHint.value = true;
      clearTimeout(hintTimer);
      hintTimer = setTimeout(() => {
         showHint.value = false;
      }, 1800);
   }
   isHolding.value = false;
   clearTimeout(timer);
}

onBeforeUnmount(() => {
   clearTimeout(timer);
   clearTimeout(hintTimer);
});
</script>

<template>
   <button
      type="button"
      class="hold"
      :class="{ holding: isHolding }"
      :style="{ '--hold-ms': `${holdMs}ms` }"
      :aria-label="`${label} (press and hold)`"
      @pointerdown.prevent="start"
      @pointerup="cancel"
      @pointerleave="cancel"
      @pointercancel="cancel"
      @contextmenu.prevent
      @keydown.enter.prevent="emit('hold')"
   >
      <svg viewBox="0 0 24 24" aria-hidden="true" class="gear">
         <path
            fill="currentColor"
            d="M19.4 13a7.7 7.7 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3.3h-4l-.4 2.6a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.7 7.7 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1c.5.4 1.1.7 1.7 1l.4 2.6h4l.4-2.6c.6-.3 1.2-.6 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z"
         />
      </svg>
      <span class="ring" aria-hidden="true"></span>
      <span v-if="showHint" class="hint" role="status">Hold to open</span>
   </button>
</template>

<style scoped>
.hold {
   position: relative;
   width: 56px;
   height: 56px;
   flex: 0 0 auto;
   border: none;
   border-radius: 50%;
   background: transparent;
   color: var(--muted);
}

.gear {
   width: 30px;
   height: 30px;
}

.ring {
   position: absolute;
   inset: 4px;
   border-radius: 50%;
   border: 4px solid var(--accent);
   clip-path: inset(0 100% 0 0);
}

.holding .ring {
   animation: fill var(--hold-ms) linear forwards;
}

@keyframes fill {
   to {
      clip-path: inset(0 0 0 0);
   }
}

.hint {
   position: absolute;
   top: 100%;
   right: 0;
   z-index: 5;
   white-space: nowrap;
   padding: 6px 10px;
   border-radius: 8px;
   background: var(--accent);
   color: var(--accent-text);
   font-size: 16px;
}
</style>
