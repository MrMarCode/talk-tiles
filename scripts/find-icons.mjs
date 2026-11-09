// Dev-time helper: for every default tile without an icon, search ARASAAC and
// pick the best match. Writes the picks back into src/lib/default-vocab.json
// and all candidates to .tmp/icon-candidates.json, for the contact sheet.
// Usage: node scripts/find-icons.mjs [--all]   (--all re-picks tiles that have an icon)
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const VOCAB_PATH = new URL('../src/lib/default-vocab.json', import.meta.url);
const CANDIDATES_PATH = new URL('../.tmp/icon-candidates.json', import.meta.url);
const API = 'https://api.arasaac.org/v1/pictograms/en/search/';
const CANDIDATE_COUNT = 8;

function getSearchTerm(item) {
   return (item.search ?? item.label).replace(/[?!.,]/gu, '').trim().toLowerCase();
}

/** Exact keyword matches first; drop pictograms flagged sex or violence. */
function rankResults(results, term) {
   const safe = results.filter((pic) => !pic.sex && !pic.violence);
   const isExact = (pic) => pic.keywords?.some((kw) => kw.keyword?.toLowerCase() === term);
   return [...safe.filter(isExact), ...safe.filter((pic) => !isExact(pic))];
}

async function search(term) {
   const res = await fetch(`${API}${encodeURIComponent(term)}`);
   if (!res.ok) {
      return [];
   }
   return res.json();
}

const all = process.argv.includes('--all');
const vocab = JSON.parse(await readFile(VOCAB_PATH, 'utf8'));
const items = [
   ...vocab.core.map((tile) => ({ group: 'core', item: tile })),
   ...vocab.categories.flatMap((cat) => [
      { group: 'categories', item: cat },
      ...cat.tiles.map((tile) => ({ group: cat.id, item: tile })),
   ]),
];
const candidates = [];
for (const { group, item } of items) {
   if ((item.icon !== null) && !all) {
      continue;
   }
   const term = getSearchTerm(item);
   const ranked = rankResults(await search(term), term).slice(0, CANDIDATE_COUNT);
   item.icon = ranked[0]?._id ?? null;
   candidates.push({ group, label: item.label, term, ids: ranked.map((pic) => pic._id), keywords: ranked.map((pic) => pic.keywords?.[0]?.keyword ?? '') });
   console.info(`${group}\t${item.label}\t${term}\t${item.icon}`);
}
await mkdir(new URL('../.tmp/', import.meta.url), { recursive: true });
await writeFile(CANDIDATES_PATH, JSON.stringify(candidates, null, 1));
await writeFile(VOCAB_PATH, `${JSON.stringify(vocab, null, 2)}\n`);
