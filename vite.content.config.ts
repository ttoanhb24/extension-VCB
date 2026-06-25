import { defineConfig } from 'vite';
import { resolve } from 'path';

// Build content script (IIFE - inject vào TikTok page)
export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    lib: {
      entry: resolve(__dirname, 'src/content/tiktok.ts'),
      name: 'content',
      formats: ['iife'],
      fileName: () => 'content.js',
    },
  },
});
