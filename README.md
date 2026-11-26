# Talk Tiles

Talk Tiles is a picture board for an iPad touch screen. A person with limited motor
skills taps large picture tiles to build a sentence. The person next to them reads the
sentence in the top bar, or in full screen with "Show big". "Speak" reads the sentence
aloud with the browser voice.

The app is static. It has no backend and no accounts. The board makes no network calls,
except for two features that you turn on yourself: AI suggestions and the picture search
in the editor.

## Terms used in this document

- **Tile**: one picture button with a label, for example "water".
- **Topic**: a group of tiles, for example "Eat & Drink". The home page shows the topics.
- **Core row**: the row of common words (I, you, want, ...) that is always visible.
- **Content package**: all words and sentences the app shows or learns from: tiles,
  topics, word groups, sentence topics, and the corpus. One JSON file.
- **Settings**: the device settings (size, grid, voice, ...). They are not part of a
  package.
- **History**: the sentences said on this device. It helps the guesses.

## Run and build

```sh
npm ci
npm run dev        # dev server at http://localhost:5173/
npm run build      # type check, then write the static site to dist/
npm run preview    # serve dist/ at http://localhost:4173/
```

The build holds no secrets. The AI key is typed on the device, never built in.

## Deploy

### GitHub Pages

`.github/workflows/pages.yml` builds the site on every push to `main`, and deploys
`dist/` to GitHub Pages. You can also start it by hand from the Actions tab. Turn it on
once: repository Settings, Pages, Source "GitHub Actions". The workflow needs no
secrets.

### Other static hosts

1. Run `npm run build`.
2. Copy the contents of `dist/` to any static host: a web server folder, Netlify, or an
   S3 bucket. All paths are relative, so a subfolder such as `https://example.org/aac/`
   works too.

On the iPad, open the URL in Safari, tap Share, then "Add to Home Screen". The app then
opens full screen.

## Use the board

- Tap a topic to open it. "Home" goes back to the topics.
- A topic with more tiles than fit shows "Prev" and "Next". The board never scrolls.
- "Delete" removes the last word. "Clear" removes the full sentence.
- "Show big" shows the sentence full screen. "Flip" turns it upside down for a partner
  on the other side of a table.
- Suggestions above the board come from the sentences this device said before. Tap a
  sentence chip to use it, or a "+ word" chip to add the word.
- Hold the gear (top right) for 1 second to open Settings. A short tap does nothing, so
  the user does not open Settings by accident.

## Sentence builder

"Words" in the bottom bar opens the sentence builder. "Pictures" goes back to the board.

- The top row shows the 5 best guesses for the next word. A green tile adds several
  words at once. It shows only when the board is sure: the person said that sentence
  before, and the past sentences agree on the next words.
- Below are the word groups of the package, such as "People" and "Feelings". An open
  group puts its most likely words first. "More" shows the next page.
- "Spell" opens an ABC keyboard. The top row then shows completions, and the typed
  letters as the last tile, for a word the board does not know yet.
- Guesses come from the package's corpus sentences and the sentences said on this
  device. Past sentences can decide at most 45% of a guess, so a history full of one
  topic does not push other words away.
- With AI on, AI words fill the last 2 guess slots when they arrive. The first 3 guesses
  never move, so a tile does not change under the finger.

To tune the default guesses, edit `src/lib/builder/corpus.json` or
`src/lib/builder/groups.json`, then run
`npx vitest run tests/unit/builder-eval.test.ts --silent=false`. It counts the taps to
say 50 test sentences and 20 holdout sentences. Keep the test sentences out of the
corpus; the test checks this.

## Sentences page

"Sentences" in the bottom bar opens the drill-down page. She picks a full short sentence,
then refines it.

1. The first screen shows sentence topics, such as "Need" and "Feel". "Said before"
   lists her latest sentences.
2. A topic shows its sentences, 4 at a time. "More" shows the next ones.
3. A picked sentence goes into the sentence bar, ready for Speak. The panel then shows 4
   follow-ups: 2 blue "more detail" tiles and 2 purple "change" tiles. Each follow-up can
   be refined again.
4. "Back" goes up one step. "Clear" in the sentence bar starts over.

With AI on, the AI writes the follow-ups from the path and her recent sentences. A
spinner shows until they arrive (about 1-1.5 s). Without AI, the follow-ups come from
the package and her past sentences.

## Edit the words on the device

In the app: Settings, "Words and content". No new deploy is needed.

- Change the name of the words, and the text about the person that the AI gets.
- Add, rename, delete, and reorder topics and tiles.
- "Says (if different)" sets the text that goes in the sentence. Example: label
  "hungry", says "I'm hungry."
- "Say at once" speaks the tile on tap, for quick phrases such as "Thank you".
- Tap a tile's picture to change it. You can search ARASAAC (needs internet) or use your
  own photo. The app stores the chosen picture inside the package (max 500 px), so it
  works offline and is part of the export.
- Edit the corpus sentences, one per line.
- Word groups and sentence topics change only through an import.

The package, settings, and history are in the browser's `localStorage`, which holds
about 5 MB. Pictures from an imported zip are in IndexedDB. Many own photos can fill the
storage. Settings then shows "Could not save on this device".

To change the built-in defaults, edit the JSON files in `src/lib/`:
`default-package.json` (name, description, about text), `default-vocab.json` (core row
and topics), `builder/groups.json`, `builder/corpus.json`, and `drill/sentences.json`.
Each tile has a `label`, an optional `speak`, and an `icon` (an ARASAAC pictogram id).
Then run:

```sh
node scripts/find-icons.mjs    # picks an ARASAAC id for each tile with "icon": null
node scripts/fetch-icons.mjs   # downloads used pictograms to public/icons/arasaac/
```

`find-icons.mjs` searches by the tile's `search` field, or by its label. Check each
pick: the first search hit is sometimes wrong.

## Content packages

A content package holds all words and sentences, so one app serves different people.
Settings, "Words and content" imports and exports them.

**Privacy: an export can contain private words and sentences. Keep the file private.**
Keep private packages outside the repository, for example in the git-ignored
`private-packages/` folder.

### Import

"Import file" takes a `.json` or a `.zip` file. Then choose:

- **Add to my words**: merges by id. A topic, word group, or sentence topic with a new
  id is added. One with an id you have gets only the tiles, words, or sentences it
  does not have yet. Corpus sentences and follow-ups are joined. Your core row and name
  stay. A new about text is added after yours. A summary shows what was added and what
  was skipped.
- **Replace my words**: the file replaces all your words. Settings and history stay.

A full backup file shows "Restore backup" instead. It replaces the words, settings, and
history, after a confirm. Old version 1 config files (`{"version": 1, ...}`) also load.
"Reset to defaults" resets the words only.

### Export

- **Export words**: the package only.
- **Export full backup**: the package, the settings, and the history.

Both are zip files. Neither ever holds the AI key or the AI address.

### File layout

A package zip holds `package.json` and an `images/` folder:

```text
pets.zip
├── package.json
└── images/
    ├── dog.png
    └── cat.jpg
```

`package.json` (all lists are optional; a plain `.json` file needs no zip):

```json
{
  "format": "talk-tiles-package",
  "version": 2,
  "name": "Pets",
  "description": "Words about our dog and cat.",
  "aboutUser": "They have a dog called Rex and a cat called Mia.",
  "core": [],
  "categories": [
    {
      "id": "pets",
      "label": "Pets",
      "color": "orange",
      "icon": { "kind": "file", "path": "images/dog.png" },
      "tiles": [
        { "id": "pets-1", "label": "Rex", "icon": { "kind": "file", "path": "images/dog.png" } },
        { "id": "pets-2", "label": "Mia", "icon": { "kind": "file", "path": "images/cat.jpg" } },
        { "id": "pets-3", "label": "walk the dog", "speak": "Can we walk the dog?", "icon": 2417 }
      ]
    }
  ],
  "groups": [
    { "id": "people", "label": "People", "color": "yellow", "icon": 7116, "words": [{ "label": "Rex", "icon": null }] }
  ],
  "starters": [
    { "id": "pets", "label": "Pets", "icon": { "kind": "file", "path": "images/dog.png" }, "sentences": ["Where is Rex?"] }
  ],
  "followUps": {
    "Where is Rex?": { "detail": ["Is Rex in the garden?"], "change": ["Where is Mia?"] }
  },
  "sentences": ["Rex wants to go out", "Mia is asleep"]
}
```

- An `icon` is a bundled ARASAAC id (a number), a picture in `public/icons/custom/` (a
  name), or `{ "kind": "file", "path": "images/..." }` in a zip.
- Pictures must be PNG, JPEG, WebP, or GIF, at most 1 MB each. The app checks the
  file content, not the name. SVG is not accepted. A zip may unpack to at most 50 MB.
- A bad item is skipped with a note; the rest still loads. Remote picture URLs are
  never loaded.
- A full backup zip holds `backup.json` instead:
  `{"format": "talk-tiles-backup", "version": 2, "package": {...}, "settings": {...},
  "history": [...]}`.

## AI suggestions (optional)

AI suggestions: paste your [OpenRouter][openrouter] key in Settings; it stays in this
browser only and is never shown again.

- AI is off by default. Turn it on in Settings, "AI suggestions".
- After you save a key, Settings shows only "A key is saved on this device", with
  "Replace key" and "Remove key".
- The default model is `anthropic/claude-haiku-5.5`. The default address is
  `https://openrouter.ai/api/v1/chat/completions`. You can change both. The address
  must use `https://` (`http://` only for localhost).
- After each tap (600 ms pause), the app sends the tapped words, the last 10 sentences,
  and the package's text about the person. It shows 3-4 likely sentences and a few next
  words.
- Without a key, offline, or on any error, the app uses the local suggestions. It shows
  no error.
- Anyone with the iPad and developer tools can read a stored key. Use a key with a low
  credit limit.

To measure the AI guesses (about 400 requests, about 1 US cent), put the key in the
`OPENROUTER_API_KEY` environment variable, then run:

```sh
AI_EVAL=1 npx vitest run tests/unit/builder-ai-eval.test.ts --silent=false
```

## Tests

```sh
npm test                   # Vitest unit tests for the pure logic
npx playwright install chromium && npm run test:e2e   # iPad smoke test, both orientations
```

To use an installed Chrome instead of Playwright's browser, set `CHROME_PATH`, for
example `CHROME_PATH=/usr/bin/google-chrome-stable npm run test:e2e`.

## License

- The code is under the [MIT license](LICENSE). No code, board, or phrase set was copied
  from [AsTeRICS-AAC][asterics], which was used as inspiration only.
- `public/icons/custom/pray.png` was AI-generated for this project. It is under the MIT
  license with the code.
- The ARASAAC pictograms in `public/icons/arasaac/` keep their own license, [CC
  BY-NC-SA 4.0][cc-by-nc-sa]. See `public/icons/arasaac/LICENSE.md`. Pictograms author:
  Sergio Palao. Origin: [ARASAAC][arasaac]. Owner: Government of Aragon (Spain). They
  are unchanged copies.
- **The CC BY-NC-SA license allows non-commercial use only.** Do not sell this app, or a
  board built with these pictograms, without other pictograms or a separate license. If
  you share changed pictograms, share them under the same license.
- The app shows the ARASAAC credit and a link to the license in Settings, "About".

[openrouter]: https://openrouter.ai/
[asterics]: https://github.com/asterics/AsTeRICS-AAC
[arasaac]: https://arasaac.org/
[cc-by-nc-sa]: https://creativecommons.org/licenses/by-nc-sa/4.0/
