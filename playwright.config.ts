import { defineConfig } from '@playwright/test';

// CHROME_PATH points at a system Chrome when Playwright's own browser is not installed.
const executablePath = process.env.CHROME_PATH || undefined;

export default defineConfig({
   testDir: 'tests/e2e',
   timeout: 60_000,
   fullyParallel: false,
   reporter: 'list',
   use: {
      baseURL: 'http://localhost:4173/',
      hasTouch: true,
      launchOptions: { executablePath },
   },
   projects: [
      { name: 'ipad-landscape', use: { viewport: { width: 1024, height: 768 } } },
      { name: 'ipad-portrait', use: { viewport: { width: 768, height: 1024 } } },
   ],
   webServer: {
      command: 'npm run build && npx vite preview --port 4173 --strictPort',
      url: 'http://localhost:4173/',
      reuseExistingServer: false,
      // Vite prefers process env over .env.local: the e2e build never calls OpenRouter.
      env: { VITE_OPENROUTER_API_KEY: '' },
      timeout: 120_000,
   },
});
