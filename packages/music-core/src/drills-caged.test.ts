import { describe, expect, it } from 'vitest';
import {
  ALTERNATE_TUNINGS,
  CAGED_SHAPES,
  ChordTransitionDrillFsm,
  STANDARD_TUNING,
  STRUMMING_PATTERNS,
  evaluateStrumHit,
  getCagedShapes,
} from './index.js';

describe('@guitar/music-core strumming, chord drill, and CAGED explorer', () => {
  it('evaluates strumming hits combining timing tolerance and chord match', () => {
    expect(STRUMMING_PATTERNS.length).toBeGreaterThanOrEqual(4);

    const perfect = evaluateStrumHit({
      expectedStroke: 'D',
      expectedChord: 'G',
      detectedChord: 'G',
      timingDeltaMs: 18,
      difficulty: 'standard',
    });
    expect(perfect.timingLabel).toBe('perfect');
    expect(perfect.chordMatched).toBe(true);
    expect(perfect.scorePoints).toBe(1);

    const wrongChord = evaluateStrumHit({
      expectedStroke: 'U',
      expectedChord: 'G',
      detectedChord: 'Em',
      timingDeltaMs: 25,
      difficulty: 'standard',
    });
    expect(wrongChord.chordMatched).toBe(false);
    expect(wrongChord.scorePoints).toBeLessThan(1);
  });

  it('tracks 60-second ChordTransitionDrillFsm switches and average transition ms', () => {
    const drill = new ChordTransitionDrillFsm({
      chordA: 'G',
      chordB: 'C',
      durationSec: 60,
      requiredConsecutiveFrames: 2,
    });
    drill.start();

    expect(drill.getSnapshot(0).currentTargetChord).toBe('G');
    expect(drill.processDetectedChord('G', 0.7, 400).switched).toBe(false);
    const firstSwitch = drill.processDetectedChord('G', 0.72, 950);
    expect(firstSwitch.switched).toBe(true);
    expect(firstSwitch.snapshot.completedTransitions).toBe(1);
    expect(firstSwitch.snapshot.currentTargetChord).toBe('C');

    drill.processDetectedChord('C', 0.7, 1800);
    const secondSwitch = drill.processDetectedChord('C', 0.75, 2150);
    expect(secondSwitch.switched).toBe(true);
    expect(secondSwitch.snapshot.completedTransitions).toBe(2);
    expect(secondSwitch.snapshot.avgTransitionMs).toBeGreaterThan(0);

    const expired = drill.getSnapshot(60_500);
    expect(expired.completed).toBe(true);
    expect(expired.isRunning).toBe(false);
  });

  it('computes all 5 CAGED shapes across standard, capo 2, and Drop D tunings', () => {
    const std = getCagedShapes('C', 'major', { tuning: STANDARD_TUNING, capo: 0 });
    expect(std.map((s) => s.shape)).toEqual([...CAGED_SHAPES]);
    for (const shape of std) {
      expect(shape.positions.length).toBeGreaterThan(0);
      expect(shape.positions.some((p) => p.isRoot)).toBe(true);
    }

    const capo2 = getCagedShapes('D', 'minor', { tuning: STANDARD_TUNING, capo: 2 });
    for (const shape of capo2) {
      expect(shape.startFret).toBeGreaterThanOrEqual(2);
    }

    const dropD = getCagedShapes('D', 'major', { tuning: ALTERNATE_TUNINGS.dropD, capo: 0 });
    expect(dropD).toHaveLength(5);
  });
});
