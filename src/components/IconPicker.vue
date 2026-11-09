<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { ARASAAC_CREDIT, fetchArasaacDataUrl, getArasaacUrl, resizeImageFile, searchArasaac } from '../lib/icons';
import type { TileIcon } from '../lib/types';

const props = defineProps<{ term: string }>();
const emit = defineEmits<{ pick: [icon: TileIcon | null]; close: [] }>();

const query = ref(props.term.replace(/[?!.,]/gu, '').trim());
const results = ref<number[]>([]);
const status = ref('');
const isBusy = ref(false);
const fileInput = ref<HTMLInputElement | null>(null);
let controller: AbortController | null = null;

async function runSearch(): Promise<void> {
   controller?.abort();
   controller = new AbortController();
   status.value = 'Searching…';
   try {
      results.value = await searchArasaac(query.value, controller.signal);
      status.value = results.value.length ? '' : 'No pictures found. Try another word.';
   } catch (err) {
      if (!controller.signal.aborted) {
         status.value = 'Search needs an internet connection.';
         console.info('INFO ARASAAC search failed', err);
      }
   }
}

async function pickArasaac(id: number): Promise<void> {
   isBusy.value = true;
   status.value = 'Saving picture…';
   try {
      emit('pick', { kind: 'image', src: await fetchArasaacDataUrl(id) });
   } catch (err) {
      status.value = 'Could not download this picture.';
      console.info('INFO ARASAAC download failed', err);
   } finally {
      isBusy.value = false;
   }
}

async function onUpload(event: Event): Promise<void> {
   const input = event.target as HTMLInputElement;
   const file = input.files?.[0];
   input.value = '';
   if (!file) {
      return;
   }
   isBusy.value = true;
   try {
      emit('pick', { kind: 'image', src: await resizeImageFile(file) });
   } catch (err) {
      status.value = 'Could not read this image.';
      console.info('INFO image upload failed', err);
   } finally {
      isBusy.value = false;
   }
}

onMounted(() => {
   if (query.value) {
      void runSearch();
   }
});
onBeforeUnmount(() => controller?.abort());
</script>

<template>
   <div class="picker" role="dialog" aria-modal="true" aria-label="Choose a picture">
      <div class="panel">
         <form class="search" @submit.prevent="runSearch">
            <input v-model="query" type="search" placeholder="Search pictures (English)" aria-label="Search pictures" />
            <button type="submit" class="big-btn primary">Search</button>
            <button type="button" class="big-btn" @click="emit('close')">Cancel</button>
         </form>
         <div class="other">
            <button type="button" class="big-btn" :disabled="isBusy" @click="fileInput?.click()">Use my own photo…</button>
            <button type="button" class="big-btn" :disabled="isBusy" @click="emit('pick', null)">No picture</button>
            <input ref="fileInput" class="visually-hidden" type="file" accept="image/*" @change="onUpload" />
         </div>
         <p v-if="status" class="status" role="status">{{ status }}</p>
         <div class="results">
            <button
               v-for="id in results"
               :key="id"
               type="button"
               class="result"
               :disabled="isBusy"
               :aria-label="`Picture ${id}`"
               @click="pickArasaac(id)"
            >
               <img :src="getArasaacUrl(id, 300)" alt="" loading="lazy" />
            </button>
         </div>
         <p class="credit">{{ ARASAAC_CREDIT }}</p>
      </div>
   </div>
</template>

<style scoped>
.picker {
   position: fixed;
   inset: 0;
   z-index: 40;
   display: flex;
   align-items: stretch;
   justify-content: center;
   padding: max(16px, env(safe-area-inset-top)) 16px 16px;
   background: rgb(0 0 0 / 0.55);
}

.panel {
   width: min(940px, 100%);
   display: flex;
   flex-direction: column;
   gap: 12px;
   padding: 16px;
   border-radius: 16px;
   background: var(--surface);
   overflow: hidden;
}

.search,
.other {
   display: flex;
   flex-wrap: wrap;
   gap: 10px;
}

.search input {
   flex: 1 1 240px;
   min-height: 56px;
   padding: 0 14px;
   border: 2px solid var(--border);
   border-radius: 12px;
   font-size: 20px;
   background: var(--surface);
}

.results {
   flex: 1 1 auto;
   overflow-y: auto;
   display: grid;
   grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
   gap: 10px;
}

.result {
   aspect-ratio: 1;
   padding: 6px;
   border: 3px solid var(--border);
   border-radius: 12px;
   background: #ffffff;
}

.result:active {
   border-color: var(--accent);
   transform: scale(0.96);
}

.result img {
   width: 100%;
   height: 100%;
   object-fit: contain;
}

.status {
   margin: 0;
   font-size: 18px;
}

.credit {
   margin: 0;
   font-size: 14px;
   color: var(--muted);
}
</style>
