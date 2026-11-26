<script setup lang="ts">
import { computed } from 'vue';
import { getIconSrc } from '../lib/icons';
import type { CategoryColor, TileIcon } from '../lib/types';

const props = defineProps<{
   label: string;
   icon: TileIcon | null;
   color?: CategoryColor;
   /**
    * Category tiles get a full colored fill; word tiles a colored border; nav
    * tiles (More, Groups) a dashed gray look, so they never read as a word to pick.
    */
   variant?: 'word' | 'category' | 'nav';
   ariaLabel?: string;
   /** Small mark in the top corner, e.g. "≈" on a similar alternative. */
   tag?: string;
}>();

const emit = defineEmits<{ press: [] }>();

const src = computed(() => getIconSrc(props.icon));
const colorClass = computed(() => `c-${props.color ?? 'gray'}`);
/** A 1-2 character label, such as a keyboard letter, can fill the tile. */
const isShort = computed(() => Array.from(props.label.trim()).length <= 2);
</script>

<template>
   <button
      type="button"
      class="tile"
      :class="[colorClass, `v-${variant ?? 'word'}`, { 'no-icon': !src, short: !src && isShort }]"
      :aria-label="ariaLabel ?? label"
      @click="emit('press')"
   >
      <span v-if="tag" class="tile-tag" aria-hidden="true">{{ tag }}</span>
      <span class="inner">
         <img v-if="src" class="tile-icon" :src="src" alt="" draggable="false" />
         <span class="tile-label">{{ label }}</span>
      </span>
   </button>
</template>

<style scoped>
.tile {
   position: relative;
   container-type: size;
   width: 100%;
   height: 100%;
   /* No min size here: a big grid at a big scale must shrink tiles, not overlap them. */
   min-width: 0;
   min-height: 0;
   padding: calc(var(--gap) * 0.5);
   border: 4px solid var(--cat);
   border-radius: var(--radius);
   background: var(--surface);
   overflow: hidden;
   transition: transform 60ms ease-out, filter 60ms ease-out;
}

.tile:active {
   transform: scale(0.94);
   filter: brightness(0.82);
}

/* The button is the size container; a container cannot query itself, so layout lives here. */
.inner {
   width: 100%;
   height: 100%;
   display: flex;
   flex-direction: column;
   align-items: center;
   justify-content: center;
   gap: 2%;
}

.v-nav {
   border-style: dashed;
   border-color: var(--muted);
   background: var(--bg);
   color: var(--muted);
}

.v-category {
   background: var(--cat-bg);
   border-width: 6px;
}

.tile-tag {
   position: absolute;
   top: 4%;
   right: 4%;
   font-size: calc(var(--label) * 1.1);
   font-weight: 700;
   line-height: 1;
   color: var(--muted);
}

.tile-icon {
   /* The picture takes what the label leaves, but never more than half the tile. */
   flex: 1 1 0;
   min-height: 0;
   max-height: 52%;
   width: 100%;
   object-fit: contain;
   pointer-events: none;
}

:root[data-theme="contrast"] .tile-icon {
   background: #ffffff;
   border-radius: calc(var(--radius) * 0.6);
}

.tile-label {
   flex: 0 0 auto;
   max-width: 100%;
   /* About 1.5x the base size; shrinks with small tiles so 2 lines still fit under the picture. */
   font-size: min(calc(var(--label) * 1.5), 21cqh, 17cqw);
   font-weight: 700;
   line-height: 1.1;
   text-align: center;
   overflow: hidden;
   text-overflow: ellipsis;
   display: -webkit-box;
   -webkit-line-clamp: 2;
   -webkit-box-orient: vertical;
   overflow-wrap: anywhere;
}

/* Wide, short tiles (landscape, many columns): picture left, word right, both bigger. */
@container (min-aspect-ratio: 2 / 1) {
   .inner {
      flex-direction: row;
      gap: 6%;
   }

   .tile-icon {
      width: auto;
      height: 100%;
      flex: 0 0 auto;
      max-height: 100%;
      max-width: 34%;
   }

   .tile-label {
      flex: 0 1 auto;
      min-width: 0;
      font-size: min(calc(var(--label) * 1.7), 38cqh, 11cqw);
      text-align: left;
   }
}

.no-icon .tile-label {
   font-size: min(calc(var(--label) * 1.6), 40cqh, 16cqw);
}

.short .tile-label {
   font-size: min(calc(var(--label) * 2.4), 60cqh, 70cqw);
}

.c-yellow { --cat: var(--cat-yellow); --cat-bg: var(--cat-yellow-bg); }
.c-green { --cat: var(--cat-green); --cat-bg: var(--cat-green-bg); }
.c-blue { --cat: var(--cat-blue); --cat-bg: var(--cat-blue-bg); }
.c-orange { --cat: var(--cat-orange); --cat-bg: var(--cat-orange-bg); }
.c-pink { --cat: var(--cat-pink); --cat-bg: var(--cat-pink-bg); }
.c-purple { --cat: var(--cat-purple); --cat-bg: var(--cat-purple-bg); }
.c-red { --cat: var(--cat-red); --cat-bg: var(--cat-red-bg); }
.c-gray { --cat: var(--cat-gray); --cat-bg: var(--cat-gray-bg); }
</style>
