/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
   // Relative base so dist/ works from any static host path, including a subfolder.
   base: './',
   plugins: [vue()],
   test: {
      include: ['tests/unit/**/*.test.ts'],
      environment: 'node',
   },
});
