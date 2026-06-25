import { defineConfig } from 'vite';
import { resolve } from 'path';

// Build auth-sync content script (IIFE - inject vào web app để auto-lấy token)
export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    lib: {
      entry: resolve(__dirname, 'src/content/auth-sync.ts'),
      name: 'authsync',
      formats: ['iife'],
      fileName: () => 'auth-sync.js',
    },
  },
});
