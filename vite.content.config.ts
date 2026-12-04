import { defineConfig } from 'vite';
import { resolve } from 'node:path';

/** Content script: single self-contained IIFE, no code splitting. */
export default defineConfig({
  resolve: { alias: { '@': resolve(import.meta.dirname, 'src') } },
  define: {
    __GLYPH_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.1.0'),
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  publicDir: false,
  build: {
    outDir: resolve(import.meta.dirname, 'dist'),
    emptyOutDir: false,
    target: 'chrome116',
    sourcemap: false,
    lib: {
      entry: resolve(import.meta.dirname, 'src/content/index.ts'),
      formats: ['iife'],
      name: 'GlyphContent',
      fileName: () => 'content.js',
    },
  },
});
