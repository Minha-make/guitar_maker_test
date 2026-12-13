import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const MAX_SOUNDFONT_BYTES = 8 * 1024 * 1024; // 8 MB Verification Gate limit
const ROOT_DIR = resolve(import.meta.dirname, '..');

const CANDIDATE_SF2_PATHS = [
  resolve(ROOT_DIR, 'node_modules/@coderline/alphatab/dist/soundfont/sonivox.sf2'),
  resolve(ROOT_DIR, 'packages/tab-engine/node_modules/@coderline/alphatab/dist/soundfont/sonivox.sf2'),
];

const sourceSf2 = CANDIDATE_SF2_PATHS.find((p) => existsSync(p));
if (!sourceSf2) {
  throw new Error(
    `Could not locate @coderline/alphatab sonivox.sf2. Checked:\n${CANDIDATE_SF2_PATHS.join('\n')}`,
  );
}

const stats = statSync(sourceSf2);
if (stats.size <= 0 || stats.size > MAX_SOUNDFONT_BYTES) {
  throw new Error(
    `SoundFont size ${stats.size} bytes violates 0 < size <= ${MAX_SOUNDFONT_BYTES} bytes limit`,
  );
}

const destSf2 = resolve(ROOT_DIR, 'apps/web-client/public/soundfont/guitar-unified.sf2');
mkdirSync(dirname(destSf2), { recursive: true });
copyFileSync(sourceSf2, destSf2);

console.log(
  `Synced unified SoundFont: ${sourceSf2} -> ${destSf2} (${stats.size} bytes / ${(stats.size / (1024 * 1024)).toFixed(2)} MB)`,
);

// Sync Bravura music notation fonts for alphaTab score rendering
const CANDIDATE_FONT_DIRS = [
  resolve(ROOT_DIR, 'node_modules/@coderline/alphatab/dist/font'),
  resolve(ROOT_DIR, 'packages/tab-engine/node_modules/@coderline/alphatab/dist/font'),
];

const sourceFontDir = CANDIDATE_FONT_DIRS.find((p) => existsSync(p));
if (!sourceFontDir) {
  throw new Error('Could not locate @coderline/alphatab font directory');
}

const destFontDir = resolve(ROOT_DIR, 'apps/web-client/public/font');
mkdirSync(destFontDir, { recursive: true });

for (const fontFile of ['Bravura.woff2', 'Bravura.woff']) {
  const src = resolve(sourceFontDir, fontFile);
  if (existsSync(src)) {
    const dest = resolve(destFontDir, fontFile);
    copyFileSync(src, dest);
    console.log(`Synced Bravura font: ${fontFile} (${statSync(dest).size} bytes)`);
  }
}
