export interface ChordDrillOptions {
  chordA: string;
  chordB: string;
  durationSec?: number;
  requiredConsecutiveFrames?: number;
  minConfidence?: number;
}

export interface ChordDrillSnapshot {
  isRunning: boolean;
  completed: boolean;
  currentTargetChord: string;
  completedTransitions: number;
  attempts: number;
  avgTransitionMs: number;
  transitionsPerMinute: number;
  elapsedMs: number;
  remainingSec: number;
}

/**
 * Finite-state machine for the 60-second Chord Transition Drill (A <-> B).
 */
export class ChordTransitionDrillFsm {
  private chordA: string;
  private chordB: string;
  private readonly durationMs: number;
  private readonly requiredFrames: number;
  private readonly minConfidence: number;

  private running = false;
  private completed = false;
  private targetIsA = true;
  private streak = 0;
  private completedTransitions = 0;
  private attempts = 0;
  private lastSwitchMs = 0;
  private elapsedMs = 0;
  private readonly transitionDurationsMs: number[] = [];

  public constructor(options: ChordDrillOptions) {
    this.chordA = options.chordA;
    this.chordB = options.chordB;
    this.durationMs = Math.max(10, options.durationSec ?? 60) * 1000;
    this.requiredFrames = Math.max(1, options.requiredConsecutiveFrames ?? 2);
    this.minConfidence = options.minConfidence ?? 0.42;
  }

  public start(chordA = this.chordA, chordB = this.chordB): void {
    this.chordA = chordA;
    this.chordB = chordB;
    this.running = true;
    this.completed = false;
    this.targetIsA = true;
    this.streak = 0;
    this.completedTransitions = 0;
    this.attempts = 0;
    this.lastSwitchMs = 0;
    this.elapsedMs = 0;
    this.transitionDurationsMs.length = 0;
  }

  public stop(): void {
    this.running = false;
  }

  public getSnapshot(nowElapsedMs = this.elapsedMs): ChordDrillSnapshot {
    this.elapsedMs = Math.min(this.durationMs, Math.max(0, nowElapsedMs));
    if (this.running && this.elapsedMs >= this.durationMs) {
      this.running = false;
      this.completed = true;
    }

    const avgTransitionMs =
      this.transitionDurationsMs.length > 0
        ? Math.round(
            this.transitionDurationsMs.reduce((sum, v) => sum + v, 0) /
              this.transitionDurationsMs.length,
          )
        : 0;

    const elapsedMinutes = Math.max(1 / 60, this.elapsedMs / 60_000);
    const transitionsPerMinute =
      this.elapsedMs > 0
        ? Math.round((this.completedTransitions / elapsedMinutes) * 10) / 10
        : 0;

    return {
      isRunning: this.running,
      completed: this.completed,
      currentTargetChord: this.targetIsA ? this.chordA : this.chordB,
      completedTransitions: this.completedTransitions,
      attempts: this.attempts,
      avgTransitionMs,
      transitionsPerMinute,
      elapsedMs: this.elapsedMs,
      remainingSec: Math.max(0, Math.ceil((this.durationMs - this.elapsedMs) / 1000)),
    };
  }

  public processDetectedChord(
    chordName: string | null,
    confidence: number,
    elapsedMs: number,
  ): { switched: boolean; snapshot: ChordDrillSnapshot } {
    this.elapsedMs = Math.min(this.durationMs, Math.max(0, elapsedMs));
    if (!this.running) {
      return { switched: false, snapshot: this.getSnapshot(this.elapsedMs) };
    }
    if (this.elapsedMs >= this.durationMs) {
      this.running = false;
      this.completed = true;
      return { switched: false, snapshot: this.getSnapshot(this.durationMs) };
    }

    const expected = this.targetIsA ? this.chordA : this.chordB;
    const matched =
      chordName !== null &&
      confidence >= this.minConfidence &&
      chordName.toLowerCase() === expected.toLowerCase();

    if (!matched) {
      if (chordName !== null && confidence >= this.minConfidence) {
        this.attempts++;
      }
      this.streak = 0;
      return { switched: false, snapshot: this.getSnapshot(this.elapsedMs) };
    }

    this.streak++;
    if (this.streak >= this.requiredFrames) {
      this.streak = 0;
      this.attempts++;
      this.completedTransitions++;
      const dt = Math.max(120, this.elapsedMs - this.lastSwitchMs);
      this.transitionDurationsMs.push(dt);
      this.lastSwitchMs = this.elapsedMs;
      this.targetIsA = !this.targetIsA;
      return { switched: true, snapshot: this.getSnapshot(this.elapsedMs) };
    }

    return { switched: false, snapshot: this.getSnapshot(this.elapsedMs) };
  }
}
