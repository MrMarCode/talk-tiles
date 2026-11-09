// Downloads every ARASAAC pictogram used by the default vocabulary into
// public/icons/arasaac/{id}.png, so the built app needs no network at runtime.
// Removes downloaded pictograms that the vocabulary no longer uses.
// Usage: node scripts/fetch-icons.mjs
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';

const VOCAB_PATH = new URL('../src/lib/default-vocab.json', import.meta.url);
const ICON_DIR = new URL('../public/icons/arasaac/', import.meta.url);

function getUrl(id) {
   return `https://static.arasaac.org/pictograms/${id}/${id}_500.png`;
}

const vocab = JSON.parse(await readFile(VOCAB_PATH, 'utf8'));
const items = [...vocab.core, ...vocab.categories, ...vocab.categories.flatMap((cat) => cat.tiles)];
const ids = new Set(items.map((item) => item.icon).filter((id) => Number.isInteger(id)));

await mkdir(ICON_DIR, { recursive: true });
const existing = new Set(await readdir(ICON_DIR));
for (const id of ids) {
   const name = `${id}.png`;
   if (existing.has(name)) {
      continue;
   }
   const res = await fetch(getUrl(id));
   if (!res.ok) {
      throw new Error(`Could not download pictogram ${id}: HTTP ${res.status}`);
   }
   await writeFile(new URL(name, ICON_DIR), Buffer.from(await res.arrayBuffer()));
   console.info(`downloaded ${name}`);
}
const unused = [...existing].filter((name) => !ids.has(Number(name.replace('.png', ''))));
await Promise.all(unused.map((name) => rm(new URL(name, ICON_DIR))));
console.info(`${ids.size} pictograms in use, ${unused.length} removed`);
