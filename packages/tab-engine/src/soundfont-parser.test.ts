import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  GUITAR_PRESETS,
  extractZoneFloat32,
  parseSoundFont2,
  resolveNoteZone,
} from './index.js';

const SOUNDFONT_PATH = resolve(
  __dirname,
  '../../../apps/web-client/public/soundfont/guitar-unified.sf2',
);

const MAX_SOUNDFONT_BYTES = 8 * 1024 * 1024;

describe('@guitar/tab-engine Unified SoundFont2 parser', () => {
  it('verifies unified SoundFont file size is <= 8 MB', () => {
    const stats = statSync(SOUNDFONT_PATH);
    expect(stats.size).toBeGreaterThan(0);
    expect(stats.size).toBeLessThanOrEqual(MAX_SOUNDFONT_BYTES);
  });

  it('parses guitar-unified.sf2 and resolves Nylon, Steel, and Clean Electric across guitar MIDI range', () => {
    const bytes = readFileSync(SOUNDFONT_PATH);
    const sf = parseSoundFont2(bytes);

    expect(sf.presets.length).toBeGreaterThan(10);
    expect(sf.samples.length).toBeGreaterThan(10);

    const programs = [
      GUITAR_PRESETS.nylon.program,
      GUITAR_PRESETS.steel.program,
      GUITAR_PRESETS.clean.program,
    ];

    // Guitar range from Drop D (38) to fret 20 on high E (84)
    const testNotes = [38, 40, 45, 50, 55, 59, 64, 72, 84];

    for (const program of programs) {
      for (const midi of testNotes) {
        const zone = resolveNoteZone(sf, program, midi);
        expect(zone).not.toBeNull();
        expect(zone!.sampleRate).toBeGreaterThan(0);

        const pcm = extractZoneFloat32(sf, zone!);
        expect(pcm.length).toBeGreaterThan(0);

        let energy = 0;
        for (let i = 0; i < Math.min(2000, pcm.length); i++) {
          energy += pcm[i]! * pcm[i]!;
        }
        expect(energy).toBeGreaterThan(0);
      }
    }
  });
});
