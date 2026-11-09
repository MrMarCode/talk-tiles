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

   await tap(page, page.getByRole('navigation', { name: 'Core words' }).getByRole('button', { name: 'I', exact: true }));
   await tap(page, page.getByRole('navigation', { name: 'Core words' }).getByRole('button', { name: 'want', exact: true }));
   await tap(page, page.getByRole('button', { name: 'Open Eat & Drink' }));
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
   await page.getByRole('heading', { name: 'Words and topics' }).scrollIntoViewIfNeeded();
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
