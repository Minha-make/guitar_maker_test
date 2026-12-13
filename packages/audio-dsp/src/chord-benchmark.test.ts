import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ChromagramChordDetector,
  LocalRingBuffer,
  decodeWavToFloat32,
  type AudioFixtureMetadata,
  type FixtureChordEvent,
} from './index.js';

const ROOT_DIR = resolve(__dirname, '../../..');

describe('@guitar/audio-dsp Phase 4 polyphonic Chromagram benchmark', () => {
  it('recognizes >= 80% of the 8 basic open chords (C, G, D, A, E, Am, Em, Dm)', () => {
    const wavBytes = readFileSync(resolve(ROOT_DIR, 'test-fixtures/chords/open-chords-8set.wav'));
    const meta = JSON.parse(
      readFileSync(resolve(ROOT_DIR, 'test-fixtures/chords/open-chords-8set.json'), 'utf8'),
    ) as AudioFixtureMetadata;

    const decoded = decodeWavToFloat32(wavBytes);
    expect(decoded.sampleRate).toBe(meta.sampleRate);

    const detector = new ChromagramChordDetector({
      sampleRate: decoded.sampleRate,
      frameSize: 4096,
      noiseFloorDb: -48,
    });

    const chordEvents = meta.events.filter((e): e is FixtureChordEvent => e.type === 'chord');
    expect(chordEvents).toHaveLength(8);

    const frame = new Float32Array(4096);
    let correct = 0;

    for (const ev of chordEvents) {
      // Sample ~220 ms after strum start so all staggered strings are ringing together
      const startSample = Math.floor((ev.onsetSec + 0.22) * decoded.sampleRate);
      frame.set(decoded.samples.subarray(startSample, startSample + 4096));
      const est = detector.detect(frame, ev.onsetSec + 0.22);
      if (est.chordName === ev.chord) {
        correct++;
      }
    }

    const accuracy = correct / chordEvents.length;
    expect(accuracy).toBeGreaterThanOrEqual(0.8);
  });

  it('maintains bounded streaming behavior over 120 seconds of continuous audio', () => {
    const sampleRate = 48000;
    const detector = new ChromagramChordDetector({ sampleRate, frameSize: 4096 });
    const ring = new LocalRingBuffer(4096);
    const chunk = new Float32Array(2048);
    const frame = new Float32Array(4096);

    const totalHops = Math.floor((120 * sampleRate) / 2048);
    let detectedCount = 0;
    for (let hop = 0; hop < totalHops; hop++) {
      const baseSample = hop * 2048;
      for (let i = 0; i < chunk.length; i++) {
        const t = (baseSample + i) / sampleRate;
        chunk[i] =
          0.25 * Math.sin(2 * Math.PI * 130.81 * t) +
          0.25 * Math.sin(2 * Math.PI * 164.81 * t) +
          0.25 * Math.sin(2 * Math.PI * 196.0 * t);
      }
      ring.pushChunk(chunk);
      if (ring.copyLatest(frame)) {
        const res = detector.detect(frame, baseSample / sampleRate);
        if (res.chordName === 'C') detectedCount++;
      }
    }

    expect(detectedCount).toBeGreaterThan(totalHops * 0.9);
  });
});
