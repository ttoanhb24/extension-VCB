import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';
import { copyFileSync } from 'fs';

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'rename-popup-html',
      // Sau khi build xong, đổi tên dist/src/popup/index.html → dist/popup.html
      closeBundle() {
        try {
          copyFileSync('dist/src/popup/index.html', 'dist/popup.html');
        } catch { /* ignore nếu đường dẫn khác */ }
      },
    },
  ],
  base: '',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        popup: resolve(__dirname, 'src/popup/index.html'),
      },
      output: {
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash].[ext]',
      },
    },
  },
});
