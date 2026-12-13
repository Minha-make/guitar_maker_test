import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@guitar/music-core': resolve(__dirname, 'packages/music-core/src/index.ts'),
      '@guitar/audio-dsp': resolve(__dirname, 'packages/audio-dsp/src/index.ts'),
      '@guitar/tab-engine': resolve(__dirname, 'packages/tab-engine/src/index.ts'),
      '@guitar/platform-adapter': resolve(__dirname, 'packages/platform-adapter/src/index.ts'),
    },
  },
  test: {
    include: [
      'packages/**/*.test.ts',
      'apps/**/*.test.ts',
      'apps/**/*.test.tsx',
    ],
  },
});
