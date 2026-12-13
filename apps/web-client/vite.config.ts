import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const COOP_COEP_HEADERS = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@guitar/music-core': resolve(__dirname, '../../packages/music-core/src/index.ts'),
      '@guitar/audio-dsp': resolve(__dirname, '../../packages/audio-dsp/src/index.ts'),
      '@guitar/tab-engine': resolve(__dirname, '../../packages/tab-engine/src/index.ts'),
      '@guitar/platform-adapter': resolve(__dirname, '../../packages/platform-adapter/src/index.ts'),
    },
  },
  server: {
    headers: COOP_COEP_HEADERS,
  },
  preview: {
    headers: COOP_COEP_HEADERS,
  },
});
