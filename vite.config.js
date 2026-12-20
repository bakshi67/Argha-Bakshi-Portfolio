import { defineConfig } from 'vite';

export default defineConfig({
  root: 'app',
  base: './',
  build: {
    outDir: '..',
    assetsDir: 'assets',
    emptyOutDir: false,
  },
});
