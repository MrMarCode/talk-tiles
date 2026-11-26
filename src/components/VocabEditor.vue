<script setup lang="ts">
import { computed, ref } from 'vue';
import IconPicker from './IconPicker.vue';
import { createId } from '../lib/config';
import { getIconSrc } from '../lib/icons';
import { CATEGORY_COLORS, type Category, type ContentPackage, type Tile, type TileIcon } from '../lib/types';

const content = defineModel<ContentPackage>('content', { required: true });

const CORE = '__core__';
const selectedId = ref<string>(content.value.categories[0]?.id ?? CORE);
/** Whose icon the picker edits: the topic itself, or one of its tiles. */
const pickerTarget = ref<{ owner: Category | null; tile: Tile | null; term: string } | null>(null);

const category = computed(() => content.value.categories.find((cat) => cat.id === selectedId.value) ?? null);
const tiles = computed<Tile[]>(() => (selectedId.value === CORE ? content.value.core : (category.value?.tiles ?? [])));

/** Swaps an item with its neighbour; does nothing at either end. */
function move<T>(list: T[], index: number, delta: number): void {
   const target = index + delta;
   if ((target < 0) || (target >= list.length)) {
      return;
   }
   [list[index], list[target]] = [list[target], list[index]];
}

function addTopic(): void {
   const topic: Category = { id: createId('topic'), label: 'New topic', icon: null, color: 'gray', tiles: [] };
   content.value.categories.push(topic);
   selectedId.value = topic.id;
}

function deleteTopic(): void {
   const current = category.value;
   if (!current || !window.confirm(`Delete the topic "${current.label}" and its ${current.tiles.length} words?`)) {
      return;
   }
   const list = content.value.categories;
   list.splice(list.indexOf(current), 1);
   selectedId.value = list[0]?.id ?? CORE;
}

function moveTopic(delta: number): void {
   const list = content.value.categories;
   if (category.value) {
      move(list, list.indexOf(category.value), delta);
   }
}

function addTile(): void {
   tiles.value.push({ id: createId('tile'), label: 'new word', icon: null });
}

function deleteTile(index: number): void {
   if (window.confirm(`Delete "${tiles.value[index].label}"?`)) {
      tiles.value.splice(index, 1);
   }
}

function onSpeak(tile: Tile, value: string): void {
   const text = value.trim();
   if (text && (text !== tile.label)) {
      tile.speak = text;
      return;
   }
   delete tile.speak;
}

function onPhrase(tile: Tile, checked: boolean): void {
   if (checked) {
      tile.phrase = true;
      return;
   }
   delete tile.phrase;
}

function onPick(icon: TileIcon | null): void {
   const target = pickerTarget.value;
   if (target?.tile) {
      target.tile.icon = icon;
   } else if (target?.owner) {
      target.owner.icon = icon;
   }
   pickerTarget.value = null;
}
</script>

<template>
   <div class="editor">
      <div class="topics" role="tablist" aria-label="Topics">
         <button
            type="button"
            role="tab"
            class="topic"
            :aria-selected="selectedId === CORE"
            @click="selectedId = CORE"
         >
            Core row
         </button>
         <button
            v-for="cat in content.categories"
            :key="cat.id"
            type="button"
            role="tab"
            class="topic"
            :class="`c-${cat.color}`"
            :aria-selected="selectedId === cat.id"
            @click="selectedId = cat.id"
         >
            {{ cat.label }}
         </button>
         <button type="button" class="topic add" @click="addTopic">+ Topic</button>
      </div>

      <div v-if="category" class="topic-props">
         <button type="button" class="icon-btn" aria-label="Change topic picture" @click="pickerTarget = { owner: category, tile: null, term: category.label }">
            <img v-if="getIconSrc(category.icon)" :src="getIconSrc(category.icon)!" alt="" />
            <span v-else>Picture</span>
         </button>
         <label class="field">
            <span>Topic name</span>
            <input v-model.trim="category.label" type="text" maxlength="60" />
         </label>
         <label class="field small">
            <span>Color</span>
            <select v-model="category.color">
               <option v-for="color in CATEGORY_COLORS" :key="color" :value="color">{{ color }}</option>
            </select>
         </label>
         <div class="tools">
            <button type="button" class="big-btn" aria-label="Move topic up" @click="moveTopic(-1)">▲</button>
            <button type="button" class="big-btn" aria-label="Move topic down" @click="moveTopic(1)">▼</button>
            <button type="button" class="big-btn danger" @click="deleteTopic">Delete topic</button>
         </div>
      </div>

      <ol class="tiles">
         <li v-for="(tile, index) in tiles" :key="tile.id" class="tile-row">
            <button type="button" class="icon-btn" :aria-label="`Change picture for ${tile.label}`" @click="pickerTarget = { owner: null, tile, term: tile.label }">
               <img v-if="getIconSrc(tile.icon)" :src="getIconSrc(tile.icon)!" alt="" />
               <span v-else>Picture</span>
            </button>
            <label class="field">
               <span>Label</span>
               <input v-model.trim="tile.label" type="text" maxlength="60" />
            </label>
            <label class="field">
               <span>Says (if different)</span>
               <input type="text" maxlength="300" :value="tile.speak ?? ''" :placeholder="tile.label" @change="onSpeak(tile, ($event.target as HTMLInputElement).value)" />
            </label>
            <label class="say-now">
               <input type="checkbox" :checked="tile.phrase === true" @change="onPhrase(tile, ($event.target as HTMLInputElement).checked)" />
               <span>Say at once</span>
            </label>
            <div class="tools">
               <button type="button" class="big-btn" :aria-label="`Move ${tile.label} up`" @click="move(tiles, index, -1)">▲</button>
               <button type="button" class="big-btn" :aria-label="`Move ${tile.label} down`" @click="move(tiles, index, 1)">▼</button>
               <button type="button" class="big-btn danger" :aria-label="`Delete ${tile.label}`" @click="deleteTile(index)">🗑</button>
            </div>
         </li>
      </ol>
      <button type="button" class="big-btn" @click="addTile">+ Add word</button>

      <IconPicker v-if="pickerTarget" :term="pickerTarget.term" @pick="onPick" @close="pickerTarget = null" />
   </div>
</template>

<style scoped>
.topics {
   display: flex;
   flex-wrap: wrap;
   gap: 8px;
   margin-bottom: 14px;
}

.topic {
   min-height: 52px;
   padding: 0 16px;
   border: 3px solid var(--cat, var(--border));
   border-radius: 26px;
   background: var(--surface);
   font-weight: 600;
}

.topic[aria-selected="true"] {
   background: var(--accent);
   border-color: var(--accent);
   color: var(--accent-text);
}

.topic.add {
   border-style: dashed;
}

.topic-props,
.tile-row {
   display: flex;
   flex-wrap: wrap;
   align-items: flex-end;
   gap: 10px;
   padding: 10px 0;
   border-bottom: 1px solid var(--border);
}

.tiles {
   list-style: none;
   margin: 0 0 12px;
   padding: 0;
}

.field {
   flex: 1 1 180px;
   display: flex;
   flex-direction: column;
   gap: 4px;
   font-size: 15px;
   color: var(--muted);
}

.field.small {
   flex: 0 1 140px;
}

.field input,
.field select {
   min-height: 48px;
   padding: 0 10px;
   border: 2px solid var(--border);
   border-radius: 10px;
   background: var(--surface);
   color: var(--text);
   font-size: 19px;
}

.icon-btn {
   width: 72px;
   height: 72px;
   flex: 0 0 auto;
   padding: 4px;
   border: 2px dashed var(--border);
   border-radius: 12px;
   background: #ffffff;
   color: #444444;
   font-size: 14px;
}

.icon-btn img {
   width: 100%;
   height: 100%;
   object-fit: contain;
}

.say-now {
   display: flex;
   align-items: center;
   gap: 6px;
   min-height: 48px;
   font-size: 16px;
}

.say-now input {
   width: 28px;
   height: 28px;
}

.tools {
   display: flex;
   gap: 6px;
}

.tools .big-btn {
   min-width: 52px;
   min-height: 48px;
   padding: 0 12px;
}

.danger {
   color: var(--danger);
}

.c-yellow { --cat: var(--cat-yellow); }
.c-green { --cat: var(--cat-green); }
.c-blue { --cat: var(--cat-blue); }
.c-orange { --cat: var(--cat-orange); }
.c-pink { --cat: var(--cat-pink); }
.c-purple { --cat: var(--cat-purple); }
.c-red { --cat: var(--cat-red); }
.c-gray { --cat: var(--cat-gray); }
</style>
