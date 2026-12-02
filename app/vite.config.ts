import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// PREVIEW_SINGLE_FILE=1 (set by scripts/build-preview.mjs) bundles everything into one script,
// so the preview page can inline it without chunks clashing.
const single = process.env.PREVIEW_SINGLE_FILE === '1';

export default defineConfig({
  plugins: [react()],
  server: { host: true, port: 5173 },
  build: single ? { rollupOptions: { output: { inlineDynamicImports: true } } } : undefined,
});
