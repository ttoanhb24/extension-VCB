import { defineConfig } from 'vite';
import { resolve } from 'path';

// Build background service worker (IIFE - single entry, no dynamic imports)
export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    lib: {
      entry: resolve(__dirname, 'src/background/service-worker.ts'),
      name: 'background',
      formats: ['iife'],
      fileName: () => 'background.js',
    },
  },
});
