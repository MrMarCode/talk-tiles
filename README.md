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
- **Config**: all settings plus all topics and tiles, stored as one JSON object.

## Run and build

```sh
npm ci
npm run dev        # dev server at http://localhost:5173/
npm run build      # type check, then write the static site to dist/
npm run preview    # serve dist/ at http://localhost:4173/
```

## Deploy as a static site

1. Run `npm run build`.
2. Copy the contents of `dist/` to any static host: a web server folder, GitHub Pages,
   Netlify, or an S3 bucket. All paths are relative, so a subfolder such as
   `https://example.org/aac/` works too.
3. On the iPad, open the URL in Safari, tap Share, then "Add to Home Screen". The app
   then opens full screen.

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

## Edit the vocabulary

In the app: Settings, "Words and topics".

- Add, rename, delete, and reorder topics and tiles.
- "Says (if different)" sets the text that goes in the sentence. Example: label
  "hungry", says "I'm hungry."
- "Say at once" speaks the tile on tap, for quick phrases such as "Thank you".
- Tap a tile's picture to change it. You can search ARASAAC (needs internet) or use your
  own photo. The app stores the chosen picture inside the config (max 500 px), so it
  works offline and is part of the export.
- "Export to file" saves the config as JSON. "Import from file" loads it. The export
  never contains the AI key.

Storage is the browser's `localStorage`, which holds about 5 MB. Many own photos can
fill it. Settings then shows "Could not save on this device".

To change the built-in defaults, edit `src/lib/default-vocab.json`. Each tile has a
`label`, an optional `speak`, and an `icon` (an ARASAAC pictogram id). Then run:

```sh
node scripts/find-icons.mjs    # picks an ARASAAC id for each tile with "icon": null
node scripts/fetch-icons.mjs   # downloads used pictograms to public/icons/arasaac/
```

`find-icons.mjs` searches by the tile's `search` field, or by its label. Check each
pick: the first search hit is sometimes wrong.

## AI suggestions (optional)

Settings, "AI suggestions". Turn it on and paste an [OpenRouter][openrouter] API key.
The default model is `anthropic/claude-haiku-5.5`.

- After each tap (600 ms pause), the app sends the tapped words and the last 10
  sentences to OpenRouter. It shows 3-4 likely sentences and a few next words.
- Without a key, offline, or on any error, the app uses the local suggestions. It shows
  no error.
- The key is stored only in this browser. Anyone with the iPad can read it.

## Tests

```sh
npm test                   # Vitest unit tests for the pure logic
npx playwright install chromium && npm run test:e2e   # iPad smoke test, both orientations
```

To use an installed Chrome instead of Playwright's browser, set `CHROME_PATH`, for
example `CHROME_PATH=/usr/bin/google-chrome-stable npm run test:e2e`.

## License

- The code in this repository is our own. No code, board, or phrase set was copied from
  [AsTeRICS-AAC][asterics], which was used as inspiration only.
- Pictographic symbols: Sergio Palao, [ARASAAC][arasaac] (arasaac.org), [CC BY-NC-SA
  4.0][cc-by-nc-sa], Government of Aragon. The pictograms in `public/icons/arasaac/` are
  unchanged copies.
- **The CC BY-NC-SA license allows non-commercial use only.** Do not sell this app, or a
  board built with these pictograms, without other pictograms or a separate license. If
  you share changed pictograms, share them under the same license.
- The app shows the ARASAAC credit in Settings, "About".

[openrouter]: https://openrouter.ai/
[asterics]: https://github.com/asterics/AsTeRICS-AAC
[arasaac]: https://arasaac.org/
[cc-by-nc-sa]: https://creativecommons.org/licenses/by-nc-sa/4.0/
