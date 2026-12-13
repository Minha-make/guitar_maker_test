import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  type AudioFixtureMetadata,
  computeRms,
  decodeWavToFloat32,
} from './index.js';

const ROOT_DIR = resolve(__dirname, '../../..');

const PHASE0_FIXTURES = [
  'test-fixtures/monophonic/clean-scale-48k',
  'test-fixtures/monophonic/low-strings-octave-trap-44k',
] as const;

describe('Phase 0 audio fixture runner', () => {
  it.each(PHASE0_FIXTURES)(
    'decodes %s (.wav + .json) into normalized Float32Array PCM',
    (relativeBase) => {
      const wavBytes = readFileSync(resolve(ROOT_DIR, `${relativeBase}.wav`));
      const meta = JSON.parse(
        readFileSync(resolve(ROOT_DIR, `${relativeBase}.json`), 'utf8'),
      ) as AudioFixtureMetadata;

      const decoded = decodeWavToFloat32(wavBytes);

      expect(decoded.sampleRate).toBe(meta.sampleRate);
      expect(decoded.numChannels).toBe(1);
      expect(decoded.samples).toBeInstanceOf(Float32Array);
      expect(decoded.samples.length).toBeGreaterThan(meta.sampleRate);
      expect(meta.events.length).toBeGreaterThan(0);

      for (let i = 0; i < decoded.samples.length; i++) {
        expect(decoded.samples[i]).toBeGreaterThanOrEqual(-1);
        expect(decoded.samples[i]).toBeLessThanOrEqual(1);
      }

      // Leading silence before first onset should have near-zero RMS
      const firstOnsetSample = Math.floor(meta.events[0].onsetSec * decoded.sampleRate);
      const silenceRms = computeRms(decoded.samples, 0, Math.max(1, firstOnsetSample - 64));
      expect(silenceRms).toBeLessThan(0.01);

      // Every labeled event window must contain audible signal energy
      for (const event of meta.events) {
        const startSample = Math.floor(event.onsetSec * decoded.sampleRate);
        const endSample = Math.floor(
          (event.onsetSec + Math.min(0.25, event.durationSec)) * decoded.sampleRate,
        );
        const eventRms = computeRms(decoded.samples, startSample, endSample);
        expect(eventRms).toBeGreaterThan(0.05);
      }
    },
  );
});
