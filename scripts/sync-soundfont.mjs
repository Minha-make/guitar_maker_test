import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const MAX_SOUNDFONT_BYTES = 8 * 1024 * 1024; // 8 MB Phase 1 Verification Gate limit
const ROOT_DIR = resolve(import.meta.dirname, '..');

const CANDIDATE_PATHS = [
  resolve(ROOT_DIR, 'node_modules/@coderline/alphatab/dist/soundfont/sonivox.sf2'),
  resolve(ROOT_DIR, 'packages/tab-engine/node_modules/@coderline/alphatab/dist/soundfont/sonivox.sf2'),
];

const sourcePath = CANDIDATE_PATHS.find((p) => existsSync(p));
if (!sourcePath) {
  throw new Error(
    `Could not locate @coderline/alphatab sonivox.sf2. Checked:\n${CANDIDATE_PATHS.join('\n')}`,
  );
}

const stats = statSync(sourcePath);
if (stats.size <= 0 || stats.size > MAX_SOUNDFONT_BYTES) {
  throw new Error(
    `SoundFont size ${stats.size} bytes violates 0 < size <= ${MAX_SOUNDFONT_BYTES} bytes limit`,
  );
}

const destPath = resolve(ROOT_DIR, 'apps/web-client/public/soundfont/guitar-unified.sf2');
mkdirSync(dirname(destPath), { recursive: true });
copyFileSync(sourcePath, destPath);

console.log(
  `Synced unified SoundFont: ${sourcePath} -> ${destPath} (${stats.size} bytes / ${(stats.size / (1024 * 1024)).toFixed(2)} MB)`,
);
