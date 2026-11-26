// Downloads every ARASAAC pictogram used by the default vocabulary, the builder
// word groups, the sentence topics, and any package in private-packages/ into
// public/icons/arasaac/{id}.png, so the built app needs no network at runtime.
// Removes downloaded pictograms that the vocabulary no longer uses.
// Usage: node scripts/fetch-icons.mjs
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const VOCAB_PATH = new URL('../src/lib/default-vocab.json', import.meta.url);
const GROUPS_PATH = new URL('../src/lib/builder/groups.json', import.meta.url);
const DRILL_PATH = new URL('../src/lib/drill/sentences.json', import.meta.url);
const PRIVATE_DIR = new URL('../private-packages/', import.meta.url);
const ICON_DIR = new URL('../public/icons/arasaac/', import.meta.url);

function getUrl(id) {
   return `https://static.arasaac.org/pictograms/${id}/${id}_500.png`;
}

const vocab = JSON.parse(await readFile(VOCAB_PATH, 'utf8'));
const groups = JSON.parse(await readFile(GROUPS_PATH, 'utf8'));
const drill = JSON.parse(await readFile(DRILL_PATH, 'utf8'));
const privateNames = existsSync(PRIVATE_DIR) ? (await readdir(PRIVATE_DIR)).filter((name) => name.endsWith('.json')) : [];
const privatePackages = await Promise.all(privateNames.map(async (name) => JSON.parse(await readFile(new URL(name, PRIVATE_DIR), 'utf8'))));
const packages = [{ ...vocab, groups, starters: drill.starters }, ...privatePackages];
const items = packages.flatMap((pkg) => [
   ...(pkg.core ?? []),
   ...(pkg.categories ?? []),
   ...(pkg.categories ?? []).flatMap((cat) => cat.tiles),
   ...(pkg.groups ?? []),
   ...(pkg.groups ?? []).flatMap((group) => group.words),
   ...(pkg.starters ?? []),
]);
// Packages write icons as { kind: 'arasaac', id }; the bundled JSON files as a bare id.
const getId = (icon) => ((icon?.kind === 'arasaac') ? icon.id : icon);
// Pictures used in code, not in a JSON file: the Spell tile in BuilderPage.vue.
const CODE_ICON_IDS = [3050];
const ids = new Set([...items.map((item) => getId(item.icon)), ...CODE_ICON_IDS].filter((id) => Number.isInteger(id)));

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
const unused = [...existing].filter((name) => name.endsWith('.png') && !ids.has(Number(name.replace('.png', ''))));
await Promise.all(unused.map((name) => rm(new URL(name, ICON_DIR))));
console.info(`${ids.size} pictograms in use, ${unused.length} removed`);
