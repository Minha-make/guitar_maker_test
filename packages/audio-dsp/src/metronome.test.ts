import { describe, expect, it } from 'vitest';
import { LookaheadMetronome, TIME_SIGNATURES, type ScheduledBeatEvent } from './index.js';

describe('@guitar/audio-dsp LookaheadMetronome', () => {
  it('maintains <= 5 ms scheduling drift over a 5-minute (300 s) run with noisy tick jitter', () => {
    let virtualNowSec = 10.0;
    const scheduled: ScheduledBeatEvent[] = [];

    const metronome = new LookaheadMetronome({
      clock: { getCurrentTimeSec: () => virtualNowSec },
      initialConfig: {
        bpm: 120,
        timeSignature: TIME_SIGNATURES['4/4'],
        countInBars: 0,
        lookaheadSec: 0.1,
        schedulerIntervalMs: 25,
      },
      onScheduleBeat: (event) => scheduled.push(event),
    });

    const startDelay = 0.02;
    const expectedOrigin = virtualNowSec + startDelay;
    metronome.start(startDelay);

    // Simulate 300 seconds with deterministic pseudo-random jitter between 15 ms and 45 ms
    let step = 0;
    while (virtualNowSec < 10.0 + 300.0) {
      const jitterMs = 15 + ((step * 17) % 31); // 15..45 ms
      virtualNowSec += jitterMs / 1000;
      metronome.tick();
      step++;
    }

    metronome.dispose();

    // At 120 BPM (0.5 s/beat), 300 s + 0.1 s lookahead schedules >= 600 beats
    expect(scheduled.length).toBeGreaterThanOrEqual(600);

    let maxDriftSec = 0;
    for (let i = 0; i < 600; i++) {
      const expectedTime = expectedOrigin + i * 0.5;
      const drift = Math.abs(scheduled[i]!.scheduledTimeSec - expectedTime);
      if (drift > maxDriftSec) {
        maxDriftSec = drift;
      }
      if (i > 0) {
        expect(scheduled[i]!.scheduledTimeSec).toBeGreaterThan(scheduled[i - 1]!.scheduledTimeSec);
      }
    }

    expect(maxDriftSec).toBeLessThanOrEqual(0.005); // <= 5 ms Phase 1 Gate
  });

  it('tracks count-in bars before resetting to bar 0 beat 0', () => {
    let virtualNowSec = 0;
    const events: ScheduledBeatEvent[] = [];

    const metronome = new LookaheadMetronome({
      clock: { getCurrentTimeSec: () => virtualNowSec },
      initialConfig: {
        bpm: 120,
        timeSignature: TIME_SIGNATURES['3/4'],
        countInBars: 2,
        lookaheadSec: 0.1,
      },
      onScheduleBeat: (e) => events.push(e),
    });

    metronome.start(0);
    for (let i = 0; i < 160; i++) {
      virtualNowSec += 0.025;
      metronome.tick();
    }
    metronome.dispose();

    // 2 bars of 3/4 = 6 count-in beats
    const countInEvents = events.slice(0, 6);
    expect(countInEvents.every((e) => e.isCountIn)).toBe(true);
    expect(countInEvents.map((e) => e.countInBeatsRemaining)).toEqual([6, 5, 4, 3, 2, 1]);

    const firstPlayBeat = events[6]!;
    expect(firstPlayBeat.isCountIn).toBe(false);
    expect(firstPlayBeat.barIndex).toBe(0);
    expect(firstPlayBeat.beatInBar).toBe(0);
    expect(firstPlayBeat.isAccent).toBe(true);
  });

  it('reports active visual pulse via getVisualStateAt', () => {
    let virtualNowSec = 1.0;
    const metronome = new LookaheadMetronome({
      clock: { getCurrentTimeSec: () => virtualNowSec },
      initialConfig: {
        bpm: 60,
        timeSignature: TIME_SIGNATURES['4/4'],
        countInBars: 0,
        lookaheadSec: 0.1,
      },
    });

    metronome.start(0);
    const atBeat = metronome.getVisualStateAt(1.01);
    expect(atBeat.isRunning).toBe(true);
    expect(atBeat.currentBeat?.beatInBar).toBe(0);
    expect(atBeat.beatPulse).toBeGreaterThan(0.8);

    const late = metronome.getVisualStateAt(1.5);
    expect(late.beatPulse).toBe(0);
    metronome.dispose();
  });
});
