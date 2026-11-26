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

test('build a sentence, page a topic, change grid and size, and keep them after reload', async ({ page }, testInfo) => {
   const name = testInfo.project.name;
   const sentence = page.getByTestId('sentence');
   const grid = page.getByTestId('grid');
   await page.goto('./');
   await expect(page.getByRole('button', { name: 'Open Eat & Drink' })).toBeVisible();
   await page.screenshot({ path: `${SCREEN_DIR}/board-${name}-home.png` });

   // The home page shows only topics; core words and suggestions appear inside a topic.
   await expect(page.getByRole('navigation', { name: 'Core words' })).toBeHidden();
   await expect(page.getByTestId('suggestions')).toBeHidden();
   await tap(page, page.getByRole('button', { name: 'Open Eat & Drink' }));
   await tap(page, page.getByRole('navigation', { name: 'Core words' }).getByRole('button', { name: 'I', exact: true }));
   await tap(page, page.getByRole('navigation', { name: 'Core words' }).getByRole('button', { name: 'want', exact: true }));
   await tap(page, grid.getByRole('button', { name: 'water', exact: true }));
   await expect(sentence).toHaveText(/I\s+want\s+water/u);

   await expect(page.getByTestId('where')).toContainText('1 / 2');
   await page.screenshot({ path: `${SCREEN_DIR}/board-${name}-topic.png` });
   await tap(page, page.getByRole('button', { name: 'Next page' }));
   await expect(page.getByTestId('where')).toContainText('2 / 2');
   await expect(grid.getByRole('button', { name: 'straw', exact: true })).toBeVisible();
   await tap(page, page.getByRole('button', { name: 'Previous page' }));
   await expect(page.getByTestId('where')).toContainText('1 / 2');

   await tap(page, page.getByRole('button', { name: 'Delete last word' }));
   await expect(sentence).toHaveText(/^\s*I\s+want\s*$/u);
   await tap(page, grid.getByRole('button', { name: 'tea', exact: true }));
   await tap(page, page.getByRole('button', { name: 'Show big' }));
   await expect(page.getByTestId('big-text')).toHaveText('I want tea');
   await page.screenshot({ path: `${SCREEN_DIR}/big-${name}.png` });
   await tap(page, page.getByRole('button', { name: 'Close' }));

   await openSettings(page);
   await page.screenshot({ path: `${SCREEN_DIR}/settings-${name}.png` });
   await page.getByRole('heading', { name: 'Words and content' }).scrollIntoViewIfNeeded();
   await page.screenshot({ path: `${SCREEN_DIR}/settings-${name}-editor.png` });
   await page.getByRole('button', { name: 'Fewer columns' }).click();
   await page.getByRole('button', { name: 'Fewer rows' }).click();
   await page.getByTestId('scale').fill('1.5');
   await expect(page.getByTestId('cols')).toHaveText('4');
   await expect(page.getByTestId('rows')).toHaveText('3');
   await expect(page.getByTestId('scale-value')).toHaveText('150%');
   await page.getByRole('button', { name: 'Done' }).click();

   await expect(grid).toHaveAttribute('style', /--cols: 4; --rows: 3/u);
   await page.screenshot({ path: `${SCREEN_DIR}/board-${name}-scaled.png` });

   await page.reload();
   await expect(grid).toHaveAttribute('style', /--cols: 4; --rows: 3/u);
   const tileMin = await page.evaluate(() => document.documentElement.style.getPropertyValue('--tile-min'));
   expect(tileMin).toBe('96px');
   await openSettings(page);
   await expect(page.getByTestId('scale-value')).toHaveText('150%');
});

test('open the Chat and Places topics, and build a sentence on the word page', async ({ page }, testInfo) => {
   const name = testInfo.project.name;
   const sentence = page.getByTestId('sentence');
   const grid = page.getByTestId('grid');
   await page.goto('./');

   await tap(page, page.getByRole('button', { name: 'Open Chat' }));
   await tap(page, grid.getByRole('button', { name: 'Thank you', exact: true }));
   await expect(sentence).toHaveText(/Thank you\./u);
   await page.screenshot({ path: `${SCREEN_DIR}/chat-${name}.png` });
   await tap(page, page.getByRole('button', { name: 'Home' }));
   await tap(page, page.getByRole('button', { name: 'Open Places' }));
   await expect(grid.getByRole('button', { name: 'living room', exact: true })).toBeVisible();
   await page.screenshot({ path: `${SCREEN_DIR}/places-${name}.png` });
   await tap(page, page.getByRole('button', { name: 'Clear sentence' }));

   await tap(page, page.getByTestId('mode-words'));
   const guesses = page.getByTestId('guesses');
   const lower = page.getByTestId('builder-lower');
   await expect(page.getByTestId('where')).toContainText('Sentence builder');
   await expect(page.getByRole('navigation', { name: 'Core words' })).toBeHidden();
   await expect(guesses.getByRole('button')).toHaveCount(5);
   await tap(page, guesses.getByRole('button', { name: 'Add I', exact: true }));
   await page.screenshot({ path: `${SCREEN_DIR}/builder-${name}-guesses.png` });
   await tap(page, lower.getByRole('button', { name: 'Open Actions' }));
   await expect(lower.getByRole('button', { name: 'Back to groups' })).toBeVisible();
   await page.screenshot({ path: `${SCREEN_DIR}/builder-${name}-group.png` });
   await tap(page, lower.getByRole('button', { name: 'Add love', exact: true }));
   await tap(page, lower.getByRole('button', { name: 'Open Things & hobbies' }));
   await tap(page, lower.getByRole('button', { name: 'Add music', exact: true }));
   await expect(sentence).toHaveText(/I\s+love\s+music/u);

   await tap(page, lower.getByRole('button', { name: 'Spell a word' }));
   for (const letter of ['V', 'E', 'R']) {
      await tap(page, lower.getByRole('button', { name: letter, exact: true }));
   }
   await page.screenshot({ path: `${SCREEN_DIR}/builder-${name}-spell.png` });
   await tap(page, guesses.getByRole('button', { name: 'Add very', exact: true }));
   await expect(sentence).toHaveText(/I\s+love\s+music\s+very/u);
   await tap(page, page.getByTestId('mode-board'));
   await expect(page.getByTestId('where')).toContainText('Places');
});

test('drill down from a topic to a full sentence and back', async ({ page }, testInfo) => {
   const name = testInfo.project.name;
   const sentence = page.getByTestId('sentence');
   const panel = page.getByTestId('drill-panel');
   await page.goto('./');

   await tap(page, page.getByTestId('mode-sentences'));
   await expect(page.getByTestId('where')).toContainText('Sentences');
   await page.screenshot({ path: `${SCREEN_DIR}/drill-${name}-start.png` });
   await tap(page, panel.getByRole('button', { name: 'Open Need' }));
   await expect(panel.getByRole('button', { name: 'More sentences' })).toBeVisible();
   await tap(page, panel.getByRole('button', { name: 'I need help', exact: true }));
   await expect(sentence).toHaveText(/^\s*I\s+need\s+help\s*$/u);
   await expect(panel.getByRole('button')).toHaveCount(4);
   await page.screenshot({ path: `${SCREEN_DIR}/drill-${name}-follow-ups.png` });
   await tap(page, panel.getByRole('button', { name: 'I need help getting up', exact: true }));
   await expect(sentence).toHaveText(/I\s+need\s+help\s+getting\s+up/u);
   await expect(page.getByTestId('drill-crumbs')).toContainText('Need › I need help › I need help getting up');

   await tap(page, page.getByRole('button', { name: 'Back one step' }));
   await expect(sentence).toHaveText(/^\s*I\s+need\s+help\s*$/u);
   await tap(page, page.getByRole('button', { name: 'Clear sentence' }));
   await expect(panel.getByRole('button', { name: 'Open Need' })).toBeVisible();
});
