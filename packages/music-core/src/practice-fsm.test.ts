import { describe, expect, it } from 'vitest';
import {
  SpeedTrainerFsm,
  WaitModeFsm,
  evaluateNoteHit,
  summarizeSession,
  type WaitTargetEvent,
} from './index.js';

const SAMPLE_EVENTS: WaitTargetEvent[] = [
  {
    id: 'e1',
    measureIndex: 0,
    beatIndex: 0,
    tickStart: 0,
    expectedMidi: [40],
    positions: [{ stringIndex: 0, fret: 0, midi: 40 }],
    label: 'E2',
  },
  {
    id: 'e2',
    measureIndex: 0,
    beatIndex: 1,
    tickStart: 960,
    expectedMidi: [48, 52, 55],
    positions: [
      { stringIndex: 1, fret: 3, midi: 48 },
      { stringIndex: 2, fret: 2, midi: 52 },
      { stringIndex: 3, fret: 0, midi: 55 },
    ],
    label: 'C triad',
  },
];

describe('@guitar/music-core practice FSMs & scoring', () => {
  it('advances SpeedTrainerFsm only when loop accuracy meets threshold', () => {
    const trainer = new SpeedTrainerFsm({
      startPct: 70,
      targetPct: 85,
      stepPct: 5,
      passThresholdPct: 85,
    });

    const failLoop = trainer.recordLoopResult(80);
    expect(failLoop.advanced).toBe(false);
    expect(failLoop.nextSpeedPct).toBe(70);

    const pass1 = trainer.recordLoopResult(90);
    expect(pass1.advanced).toBe(true);
    expect(pass1.nextSpeedPct).toBe(75);

    trainer.recordLoopResult(95); // 80
    const reached = trainer.recordLoopResult(88); // 85
    expect(reached.nextSpeedPct).toBe(85);
    expect(reached.reachedTarget).toBe(true);
    expect(trainer.getCompletedLoops()).toBe(4);
    expect(trainer.getPassedLoops()).toBe(3);
  });

  it('keeps WaitModeFsm locked until 3 consecutive valid frames and resets on noise spikes', () => {
    const wait = new WaitModeFsm(SAMPLE_EVENTS, {
      requiredConsecutiveFrames: 3,
      difficulty: 'standard',
    });

    // Wrong note stays locked
    expect(wait.processFrame({ detectedMidi: [41], clarity: 0.95 }).unlocked).toBe(false);
    expect(wait.getCurrentIndex()).toBe(0);

    // 2 valid frames, then 1 transient drop resets streak
    expect(wait.processFrame({ detectedMidi: [40], clarity: 0.95 }).consecutiveValidFrames).toBe(1);
    expect(wait.processFrame({ detectedMidi: [40], clarity: 0.95 }).consecutiveValidFrames).toBe(2);
    expect(wait.processFrame({ detectedMidi: [41], clarity: 0.9 }).consecutiveValidFrames).toBe(0);
    expect(wait.getCurrentIndex()).toBe(0);

    // 3 consecutive valid frames unlock e1 -> e2
    wait.processFrame({ detectedMidi: [40], clarity: 0.95 });
    wait.processFrame({ detectedMidi: [40], clarity: 0.95 });
    const unlocked = wait.processFrame({ detectedMidi: [40], clarity: 0.95 });
    expect(unlocked.unlocked).toBe(true);
    expect(unlocked.currentIndex).toBe(1);
    expect(unlocked.currentTarget?.id).toBe('e2');

    // Virtual input unlocks chord e2 and completes sequence
    const completed = wait.submitVirtualInput([48, 52, 55]);
    expect(completed.unlocked).toBe(true);
    expect(completed.completed).toBe(true);
  });

  it('evaluates hits across Easy, Standard, and Strict tiers and ranks problem measures', () => {
    const common = {
      eventId: 'n1',
      measureIndex: 2,
      expectedMidi: 48,
      expectedTimeMs: 1000,
      detectedMidi: 48,
      detectedTimeMs: 1060, // +60 ms
      pitchErrorCents: 30,
    };

    expect(evaluateNoteHit({ ...common, difficulty: 'easy' }).label).toBe('perfect');
    expect(evaluateNoteHit({ ...common, difficulty: 'standard' }).label).toBe('good');
    expect(evaluateNoteHit({ ...common, difficulty: 'strict' }).label).toBe('miss');

    const summary = summarizeSession([
      evaluateNoteHit({ ...common, eventId: 'a', measureIndex: 0, detectedTimeMs: 1010, pitchErrorCents: 5, difficulty: 'standard' }),
      evaluateNoteHit({ ...common, eventId: 'b', measureIndex: 1, detectedMidi: 49, difficulty: 'standard' }),
      evaluateNoteHit({ ...common, eventId: 'c', measureIndex: 1, detectedMidi: null, detectedTimeMs: null, difficulty: 'standard' }),
    ]);

    expect(summary.perfectCount).toBe(1);
    expect(summary.missCount).toBe(2);
    expect(summary.problemMeasures[0]).toBe(1);
  });
});
