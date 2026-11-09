// Renders public/icon.svg to the PNG sizes iOS and the web manifest need.
// Usage: node scripts/render-app-icons.mjs   (CHROME_PATH=... to pick a browser binary)
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const svg = await readFile(new URL('../public/icon.svg', import.meta.url), 'utf8');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
for (const [size, name] of [[180, 'apple-touch-icon.png'], [512, 'icon-512.png']]) {
   const page = await browser.newPage({ viewport: { width: size, height: size } });
   await page.setContent(`<style>body{margin:0}svg{width:${size}px;height:${size}px;display:block}</style>${svg}`);
   await page.screenshot({ path: new URL(`../public/${name}`, import.meta.url).pathname });
   await page.close();
}
await browser.close();
