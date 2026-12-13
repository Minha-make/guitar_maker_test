import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { evaluateNoteHit, summarizeSession } from '@guitar/music-core';
import {
  BiquadHighPassFilter,
  LocalRingBuffer,
  MetronomeBlanker,
  MonophonicDspPipeline,
  SharedRingBuffer,
  YinPitchDetector,
  decodeWavToFloat32,
  type AudioFixtureMetadata,
  type DetectedNoteEvent,
  type FixtureNoteEvent,
} from './index.js';

const ROOT_DIR = resolve(__dirname, '../../..');

function runFixtureThroughPipeline(relativeBase: string): {
  meta: AudioFixtureMetadata;
  expected: FixtureNoteEvent[];
  detected: DetectedNoteEvent[];
} {
  const wavBytes = readFileSync(resolve(ROOT_DIR, `${relativeBase}.wav`));
  const meta = JSON.parse(
    readFileSync(resolve(ROOT_DIR, `${relativeBase}.json`), 'utf8'),
  ) as AudioFixtureMetadata;

  const decoded = decodeWavToFloat32(wavBytes);
  expect(decoded.sampleRate).toBe(meta.sampleRate);

  const detected: DetectedNoteEvent[] = [];
  const pipeline = new MonophonicDspPipeline({
    sampleRate: decoded.sampleRate,
    noiseFloorDb: -54,
    gateMarginDb: 7,
    onNoteOnset: (ev) => detected.push(ev),
  });

  // Stream in 128-sample Web Audio worklet blocks
  const chunk = new Float32Array(128);
  for (let i = 0; i < decoded.samples.length; i += 128) {
    const len = Math.min(128, decoded.samples.length - i);
    chunk.set(decoded.samples.subarray(i, i + len), 0);
    pipeline.processChunk(chunk, len);
  }

  const expected = meta.events.filter((e): e is FixtureNoteEvent => e.type === 'note');
  return { meta, expected, detected };
}

function matchEvents(
  expected: readonly FixtureNoteEvent[],
  detected: readonly DetectedNoteEvent[],
  timingToleranceSec = 0.08,
) {
  const usedDetected = new Set<number>();
  let tp = 0;
  let octaveErrors = 0;
  let absTimingErrSumMs = 0;

  for (const exp of expected) {
    let bestIdx = -1;
    let bestDelta = Number.POSITIVE_INFINITY;

    for (let i = 0; i < detected.length; i++) {
      if (usedDetected.has(i)) continue;
      const dt = Math.abs(detected[i]!.compensatedOnsetSec - exp.onsetSec);
      if (dt <= timingToleranceSec && dt < bestDelta) {
        bestDelta = dt;
        bestIdx = i;
      }
    }

    if (bestIdx >= 0) {
      usedDetected.add(bestIdx);
      const det = detected[bestIdx]!;
      const midiDiff = det.midi - exp.midi;
      if (midiDiff === 0) {
        tp++;
        absTimingErrSumMs += Math.abs(det.compensatedOnsetSec - exp.onsetSec) * 1000;
      } else if (Math.abs(midiDiff) === 12) {
        octaveErrors++;
      }
    }
  }

  const precision = detected.length > 0 ? tp / detected.length : 0;
  const recall = expected.length > 0 ? tp / expected.length : 0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  const maeMs = tp > 0 ? absTimingErrSumMs / tp : 0;
  const octaveErrorRate = expected.length > 0 ? octaveErrors / expected.length : 0;

  return { tp, precision, recall, f1, maeMs, octaveErrors, octaveErrorRate };
}

describe('@guitar/audio-dsp Phase 3 DSP components & monophonic benchmarks', () => {
  it('attenuates sub-70 Hz hum while passing E2 (82.41 Hz) in BiquadHighPassFilter', () => {
    const sampleRate = 48000;
    const hpf = new BiquadHighPassFilter(sampleRate, 70);
    const len = 4800;

    const hum = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      hum[i] = Math.sin((2 * Math.PI * 30 * i) / sampleRate);
    }
    hpf.processInPlace(hum);

    let humOutSq = 0;
    for (let i = 2400; i < len; i++) {
      humOutSq += hum[i]! * hum[i]!;
    }
    const humRms = Math.sqrt(humOutSq / 2400);
    expect(humRms).toBeLessThan(0.25);

    hpf.reset();
    const e2 = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      e2[i] = Math.sin((2 * Math.PI * 82.41 * i) / sampleRate);
    }
    hpf.processInPlace(e2);

    let e2OutSq = 0;
    for (let i = 2400; i < len; i++) {
      e2OutSq += e2[i]! * e2[i]!;
    }
    const e2Rms = Math.sqrt(e2OutSq / 2400);
    expect(e2Rms).toBeGreaterThan(0.55);
  });

  it('transfers audio cleanly through SharedRingBuffer and LocalRingBuffer', () => {
    const sab = SharedRingBuffer.createSharedArrayBuffer(1024);
    const ring = new SharedRingBuffer(sab);
    const src = new Float32Array(128).map((_, idx) => idx / 128);
    expect(ring.push(src)).toBe(128);
    expect(ring.availableRead()).toBe(128);

    const dst = new Float32Array(128);
    expect(ring.pull(dst)).toBe(128);
    expect(dst[42]).toBeCloseTo(42 / 128, 5);

    const local = new LocalRingBuffer(256);
    local.pushChunk(src);
    local.pushChunk(src);
    const copy = new Float32Array(256);
    expect(local.copyLatest(copy)).toBe(true);
    expect(copy[128 + 42]).toBeCloseTo(42 / 128, 5);
  });

  it('suppresses speaker metronome bleed clicks in MetronomeBlanker', () => {
    const blanker = new MetronomeBlanker();
    blanker.recordClick(1.0);
    expect(blanker.shouldSuppress(1.005)).toBe(true);
    expect(blanker.shouldSuppress(0.992)).toBe(true);
    expect(blanker.shouldSuppress(1.12)).toBe(false);
  });

  it('prevents false octave drops on clean E3 while rescuing octave-trapped E2', () => {
    const sampleRate = 48000;
    const detector = new YinPitchDetector({ sampleRate, frameSize: 2048 });

    // Clean E3 (164.81 Hz) must NOT drop to E2 (82.41 Hz)
    const cleanE3 = new Float32Array(2048);
    for (let i = 0; i < 2048; i++) {
      cleanE3[i] = Math.sin((2 * Math.PI * 164.81 * i) / sampleRate);
    }
    const estE3 = detector.detect(cleanE3);
    expect(estE3).not.toBeNull();
    expect(estE3!.freqHz).toBeCloseTo(164.81, 0);

    // Acoustic E2 (82.41 Hz) with boosted 2nd harmonic (164.81 Hz) must resolve to E2
    const trappedE2 = new Float32Array(2048);
    for (let i = 0; i < 2048; i++) {
      const t = i / sampleRate;
      trappedE2[i] =
        0.55 * Math.sin(2 * Math.PI * 82.41 * t) +
        1.15 * Math.sin(2 * Math.PI * 164.82 * t) +
        0.3 * Math.sin(2 * Math.PI * 247.23 * t);
    }
    const estE2 = detector.detect(trappedE2);
    expect(estE2).not.toBeNull();
    expect(estE2!.freqHz).toBeCloseTo(82.41, 0);
  });

  it('achieves >= 90% F1-score, 0% octave errors on bass traps, and <= 35 ms MAE across monophonic fixtures', () => {
    const clean = runFixtureThroughPipeline('test-fixtures/monophonic/clean-scale-48k');
    const trap = runFixtureThroughPipeline('test-fixtures/monophonic/low-strings-octave-trap-44k');
    const buzz = runFixtureThroughPipeline('test-fixtures/monophonic/fret-buzz-beginner');

    const cleanMetrics = matchEvents(clean.expected, clean.detected);
    const trapMetrics = matchEvents(trap.expected, trap.detected);
    const buzzMetrics = matchEvents(buzz.expected, buzz.detected);

    const totalExpected = clean.expected.length + trap.expected.length + buzz.expected.length;
    const totalDetected = clean.detected.length + trap.detected.length + buzz.detected.length;
    const totalTp = cleanMetrics.tp + trapMetrics.tp + buzzMetrics.tp;
    const precision = totalDetected > 0 ? totalTp / totalDetected : 0;
    const recall = totalExpected > 0 ? totalTp / totalExpected : 0;
    const overallF1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
    const weightedMaeMs =
      totalTp > 0
        ? (cleanMetrics.maeMs * cleanMetrics.tp +
            trapMetrics.maeMs * trapMetrics.tp +
            buzzMetrics.maeMs * buzzMetrics.tp) /
          totalTp
        : 0;

    expect(trapMetrics.octaveErrors).toBe(0);
    expect(overallF1).toBeGreaterThanOrEqual(0.9);
    expect(weightedMaeMs).toBeLessThanOrEqual(35);

    // Verify difficulty tiers distinguish beginner pitch drift on fret-buzz-beginner
    const easySummary = summarizeSession(
      buzz.expected.map((exp, idx) => {
        const det = buzz.detected[idx];
        return evaluateNoteHit({
          eventId: `fb-${idx}`,
          measureIndex: 0,
          expectedMidi: exp.midi,
          expectedTimeMs: exp.onsetSec * 1000,
          detectedMidi: det?.midi ?? null,
          detectedTimeMs: det ? det.compensatedOnsetSec * 1000 : null,
          pitchErrorCents: det?.cents ?? 0,
          difficulty: 'easy',
        });
      }),
    );

    const strictSummary = summarizeSession(
      buzz.expected.map((exp, idx) => {
        const det = buzz.detected[idx];
        return evaluateNoteHit({
          eventId: `fb-${idx}`,
          measureIndex: 0,
          expectedMidi: exp.midi,
          expectedTimeMs: exp.onsetSec * 1000,
          detectedMidi: det?.midi ?? null,
          detectedTimeMs: det ? det.compensatedOnsetSec * 1000 : null,
          pitchErrorCents: det?.cents ?? 0,
          difficulty: 'strict',
        });
      }),
    );

    expect(easySummary.accuracyPct).toBeGreaterThan(strictSummary.accuracyPct);
  });
});
