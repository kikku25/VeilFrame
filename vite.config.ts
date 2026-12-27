import { defineConfig } from 'vite';
import { createCspPlugin } from './vite-plugins/csp.ts';

export default defineConfig({
  base: './',
  plugins: [createCspPlugin()],
  build: {
    outDir: 'dist',
    assetsInlineLimit: 0,
    sourcemap: false,
    target: 'es2022',
  },
  server: {
    port: 5173,
    strictPort: false,
  },
  preview: {
    port: 4173,
    strictPort: true,
  },
});
