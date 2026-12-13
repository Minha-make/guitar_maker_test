import { describe, expect, it } from 'vitest';
import {
  ALTERNATE_TUNINGS,
  SCORING_TOLERANCES,
  STANDARD_TUNING,
  effectiveOpenMidi,
  freqToMidiAndCents,
  midiToFreq,
  midiToNoteName,
} from './index.js';

describe('@guitar/music-core pitch & config', () => {
  it('converts standard reference MIDI pitches to frequencies', () => {
    expect(midiToFreq(69)).toBeCloseTo(440, 5);
    expect(midiToFreq(40)).toBeCloseTo(82.4069, 3); // E2
    expect(midiToFreq(38)).toBeCloseTo(73.4162, 3); // D2 (Drop D)
  });

  it('converts frequencies to MIDI, cents, and note names', () => {
    const a4 = freqToMidiAndCents(440);
    expect(a4.midi).toBe(69);
    expect(a4.cents).toBeCloseTo(0, 5);
    expect(a4.noteName).toBe('A4');

    const e2 = freqToMidiAndCents(82.41);
    expect(e2.midi).toBe(40);
    expect(e2.noteName).toBe('E2');
    expect(Math.abs(e2.cents)).toBeLessThan(1);

    const sharpA4 = freqToMidiAndCents(440 * Math.pow(2, 25 / 1200));
    expect(sharpA4.midi).toBe(69);
    expect(sharpA4.cents).toBeCloseTo(25, 3);
  });

  it('calculates effective open MIDI notes across tunings and capo', () => {
    expect(effectiveOpenMidi(0, { tuning: STANDARD_TUNING, capo: 0 })).toBe(40);
    expect(effectiveOpenMidi(0, { tuning: STANDARD_TUNING, capo: 2 })).toBe(42);
    expect(midiToNoteName(effectiveOpenMidi(0, { tuning: STANDARD_TUNING, capo: 2 }))).toBe('F#2');

    expect(effectiveOpenMidi(0, { tuning: ALTERNATE_TUNINGS.dropD, capo: 0 })).toBe(38);
    expect(midiToNoteName(effectiveOpenMidi(0, { tuning: ALTERNATE_TUNINGS.dropD, capo: 0 }))).toBe('D2');
  });

  it('exposes the 3 scoring difficulty tiers from PROJECT_PLAN.md', () => {
    expect(SCORING_TOLERANCES.easy).toEqual({
      perfectTimingMs: 80,
      goodTimingMs: 150,
      pitchCents: 50,
    });
    expect(SCORING_TOLERANCES.standard).toEqual({
      perfectTimingMs: 50,
      goodTimingMs: 100,
      pitchCents: 40,
    });
    expect(SCORING_TOLERANCES.strict).toEqual({
      perfectTimingMs: 30,
      goodTimingMs: 65,
      pitchCents: 25,
    });
  });
});
