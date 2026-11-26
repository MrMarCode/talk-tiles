import { expect, test, type Locator, type Page } from '@playwright/test';

const SCREEN_DIR = '.tmp/screens';
/** Longer than the default 300 ms repeat-tap guard, so each tap counts. */
const TAP_GAP_MS = 350;

async function tap(page: Page, target: Locator): Promise<void> {
   await target.click();
   await page.waitForTimeout(TAP_GAP_MS);
}

async function openSettings(page: Page): Promise<void> {
   const box = await page.getByRole('button', { name: 'Settings (press and hold)' }).boundingBox();
   if (!box) {
      throw new Error('Settings button is not visible');
   }
   await page.mouse.move(box.x + (box.width / 2), box.y + (box.height / 2));
   await page.mouse.down();
   await page.waitForTimeout(1300);
   await page.mouse.up();
   await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
}

test('build a sentence from guesses and concepts, page a concept, and keep grid and size after reload', async ({ page }, testInfo) => {
   const name = testInfo.project.name;
   const sentence = page.getByTestId('sentence');
   const guesses = page.getByTestId('guesses');
   const concepts = page.getByTestId('concepts');
   await page.goto('./');
   await expect(concepts.getByRole('button').first()).toHaveAccessibleName('Spell a word');
   await expect(page.getByRole('button', { name: 'Show big' })).toHaveCount(0);
   await page.screenshot({ path: `${SCREEN_DIR}/main-${name}-home.png` });

   await expect(guesses.getByRole('button')).toHaveCount(5);
   await tap(page, guesses.getByRole('button', { name: 'Add I', exact: true }));
   await tap(page, concepts.getByRole('button', { name: 'Open Actions' }));
   await tap(page, concepts.getByRole('button', { name: 'Add love', exact: true }));
   // After a word from an open concept, the concept stays open.
   await expect(page.getByTestId('where')).toContainText('Actions');
   await tap(page, page.getByRole('button', { name: 'Home' }));
   await tap(page, concepts.getByRole('button', { name: 'Open Eat & Drink' }));
   await expect(page.getByTestId('where')).toContainText('1 / 2');
   await tap(page, page.getByRole('button', { name: 'Next page' }));
   await expect(page.getByTestId('where')).toContainText('2 / 2');
   await expect(concepts.getByRole('button', { name: 'Add straw', exact: true })).toBeVisible();
   await tap(page, page.getByRole('button', { name: 'Previous page' }));
   await tap(page, concepts.getByRole('button', { name: 'Add tea', exact: true }));
   await expect(sentence).toHaveText(/I\s+love\s+tea/u);
   await page.screenshot({ path: `${SCREEN_DIR}/main-${name}-concept.png` });

   await openSettings(page);
   await page.screenshot({ path: `${SCREEN_DIR}/settings-${name}.png` });
   await page.getByRole('button', { name: 'Fewer columns' }).click();
   await page.getByRole('button', { name: 'Fewer rows' }).click();
   await page.getByTestId('scale').fill('1.5');
   await expect(page.getByTestId('cols')).toHaveText('4');
   await expect(page.getByTestId('rows')).toHaveText('3');
   await page.getByRole('button', { name: 'Done' }).click();

   const grid = concepts.getByTestId('grid');
   await tap(page, page.getByRole('button', { name: 'Home' }));
   await expect(grid).toHaveAttribute('style', /--cols: 4; --rows: 3/u);
   await page.screenshot({ path: `${SCREEN_DIR}/main-${name}-scaled.png` });
   await page.reload();
   await expect(grid).toHaveAttribute('style', /--cols: 4; --rows: 3/u);
   const tileMin = await page.evaluate(() => document.documentElement.style.getPropertyValue('--tile-min'));
   expect(tileMin).toBe('96px');
});

test('Speak shows 2 similar and 2 contrast alternatives, and a pick replaces the sentence', async ({ page }, testInfo) => {
   const name = testInfo.project.name;
   const sentence = page.getByTestId('sentence');
   const concepts = page.getByTestId('concepts');
   await page.goto('./');

   // "Needs & Help" merges the picture topic and the "Need" sentences; the sentences come after its 20 tiles.
   await tap(page, concepts.getByRole('button', { name: 'Open Needs & Help' }));
   await tap(page, page.getByRole('button', { name: 'Next page' }));
   await expect(concepts.getByRole('button', { name: 'Say I need water', exact: true })).toBeVisible();
   await tap(page, concepts.getByRole('button', { name: 'Say I need water', exact: true }));
   await expect(sentence).toHaveText(/^\s*I\s+need\s+water\s*$/u);
   await tap(page, page.getByRole('button', { name: 'Speak' }));

   const alternatives = page.getByTestId('alternatives');
   await expect(alternatives.getByRole('button')).toHaveCount(4);
   await expect(alternatives.getByRole('button', { name: /^Similar: / })).toHaveCount(2);
   await expect(alternatives.getByRole('button', { name: /^Contrast: / })).toHaveCount(2);
   await page.screenshot({ path: `${SCREEN_DIR}/alternatives-${name}.png` });
   await tap(page, alternatives.getByRole('button', { name: 'Contrast: I am not thirsty' }));
   await expect(sentence).toHaveText(/^\s*I\s+am\s+not\s+thirsty\s*$/u);
   await expect(alternatives.getByRole('button')).toHaveCount(4);

   // Any other tap leaves the alternatives.
   await tap(page, page.getByRole('button', { name: 'Delete', exact: true }));
   await expect(page.getByTestId('guesses')).toBeVisible();

   await tap(page, page.getByRole('button', { name: 'Clear sentence' }));
   await tap(page, page.getByRole('button', { name: 'Home' }));
   await expect(concepts.getByRole('button', { name: 'Open Said before' })).toBeVisible();
   await tap(page, concepts.getByRole('button', { name: 'Open Chat' }));
   await tap(page, concepts.getByRole('button', { name: 'Add Thank you', exact: true }));
   await expect(sentence).toHaveText(/Thank you\./u);
});

test('Spell completes a word from word memory', async ({ page }, testInfo) => {
   const name = testInfo.project.name;
   const sentence = page.getByTestId('sentence');
   const concepts = page.getByTestId('concepts');
   const guesses = page.getByTestId('guesses');
   await page.goto('./');

   await tap(page, concepts.getByRole('button', { name: 'Spell a word' }));
   for (const letter of ['Z', 'I', 'X']) {
      await tap(page, concepts.getByRole('button', { name: letter, exact: true }));
   }
   // The bar's one Delete button erases a typed letter before it erases a word.
   await tap(page, page.getByRole('button', { name: 'Delete', exact: true }));
   await expect(page.getByText('Spelling: ZI')).toBeVisible();
   await tap(page, concepts.getByRole('button', { name: 'B', exact: true }));
   await tap(page, guesses.getByRole('button', { name: 'Add zib', exact: true }));
   await expect(sentence).toHaveText(/^\s*zib\s*$/u);

   // With a word in the bar and letters typed, Delete erases the letters first.
   const erase = page.getByRole('button', { name: 'Delete', exact: true });
   for (const letter of ['Q', 'U']) {
      await tap(page, concepts.getByRole('button', { name: letter, exact: true }));
   }
   await tap(page, erase);
   await expect(page.getByText('Spelling: Q')).toBeVisible();
   await expect(sentence).toHaveText(/^\s*zib\s*$/u);
   await tap(page, erase);
   await expect(page.getByText('Spelling: …')).toBeVisible();
   await expect(sentence).toHaveText(/^\s*zib\s*$/u);
   await tap(page, erase);
   await expect(sentence).not.toHaveText(/zib/u);

   for (const letter of ['Z', 'I']) {
      await tap(page, concepts.getByRole('button', { name: letter, exact: true }));
   }
   await expect(guesses.getByRole('button').first()).toHaveAccessibleName('Add zib');
   await page.screenshot({ path: `${SCREEN_DIR}/spell-${name}.png` });
});

test('touch and hold opens no browser menu, except in text fields', async ({ page }) => {
   await page.goto('./');
   const isBlocked = (selector: string) => page.evaluate((sel) => {
      const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      document.querySelector(sel)!.dispatchEvent(event);
      return event.defaultPrevented;
   }, selector);
   await page.evaluate(() => document.body.append(Object.assign(document.createElement('input'), { id: 'probe' })));

   expect(await isBlocked('[data-testid="concepts"] button')).toBe(true);
   expect(await isBlocked('#probe')).toBe(false);
});
