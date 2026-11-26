<script setup lang="ts">
import TileButton from './TileButton.vue';
import type { CategoryColor, TileIcon } from '../lib/types';

export interface GridItem {
   key: string;
   label: string;
   icon: TileIcon | null;
   color: CategoryColor;
   variant: 'word' | 'category' | 'nav';
   ariaLabel?: string;
   tag?: string;
}

defineProps<{ items: GridItem[]; cols: number; rows: number }>();
const emit = defineEmits<{ press: [key: string] }>();
</script>

<template>
   <div class="grid" :style="{ '--cols': cols, '--rows': rows }" data-testid="grid">
      <TileButton
         v-for="item in items"
         :key="item.key"
         :label="item.label"
         :icon="item.icon"
         :color="item.color"
         :variant="item.variant"
         :aria-label="item.ariaLabel"
         :tag="item.tag"
         @press="emit('press', item.key)"
      />
   </div>
</template>

<style scoped>
.grid {
   height: 100%;
   display: grid;
   grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
   grid-template-rows: repeat(var(--rows), minmax(0, 1fr));
   gap: var(--gap);
}
</style>
