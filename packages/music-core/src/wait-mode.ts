import { SCORING_TOLERANCES, type DifficultyTier, type MidiNote } from './types.js';

export interface FretHighlightPosition {
  stringIndex: number;
  fret: number;
  midi: MidiNote;
  finger?: number;
}

export interface WaitTargetEvent {
  id: string;
  measureIndex: number;
  beatIndex: number;
  tickStart: number;
  expectedMidi: readonly MidiNote[];
  positions: readonly FretHighlightPosition[];
  label: string;
}

export interface WaitFrameInput {
  detectedMidi: readonly MidiNote[];
  centsOffsets?: readonly number[];
  clarity?: number;
}

export interface WaitModeFrameResult {
  unlocked: boolean;
  completed: boolean;
  consecutiveValidFrames: number;
  requiredFrames: number;
  currentIndex: number;
  currentTarget: WaitTargetEvent | null;
}

export interface WaitModeOptions {
  requiredConsecutiveFrames?: number;
  difficulty?: DifficultyTier;
  minClarity?: number;
}

/**
 * Wait-Mode FSM: locks score cursor on the active target event until the player
 * sustains the expected pitch(es) for 3-5 consecutive valid frames.
 */
export class WaitModeFsm {
  private readonly events: readonly WaitTargetEvent[];
  private readonly requiredFrames: number;
  private difficulty: DifficultyTier;
  private readonly minClarity: number;

  private currentIndex = 0;
  private consecutiveValidFrames = 0;

  public constructor(events: readonly WaitTargetEvent[], options: WaitModeOptions = {}) {
    this.events = events;
    this.requiredFrames = Math.max(1, Math.min(10, options.requiredConsecutiveFrames ?? 3));
    this.difficulty = options.difficulty ?? 'standard';
    this.minClarity = options.minClarity ?? 0.7;
  }

  public getCurrentTarget(): WaitTargetEvent | null {
    return this.events[this.currentIndex] ?? null;
  }

  public getCurrentIndex(): number {
    return this.currentIndex;
  }

  public getTotalEvents(): number {
    return this.events.length;
  }

  public getConsecutiveValidFrames(): number {
    return this.consecutiveValidFrames;
  }

  public isCompleted(): boolean {
    return this.currentIndex >= this.events.length;
  }

  public setDifficulty(difficulty: DifficultyTier): void {
    this.difficulty = difficulty;
  }

  public seekToEvent(index: number): void {
    if (this.events.length === 0) {
      this.currentIndex = 0;
      this.consecutiveValidFrames = 0;
      return;
    }
    this.currentIndex = Math.max(0, Math.min(this.events.length, Math.round(index)));
    this.consecutiveValidFrames = 0;
  }

  public reset(): void {
    this.currentIndex = 0;
    this.consecutiveValidFrames = 0;
  }

  public processFrame(input: WaitFrameInput): WaitModeFrameResult {
    const target = this.getCurrentTarget();
    if (!target) {
      return {
        unlocked: false,
        completed: true,
        consecutiveValidFrames: 0,
        requiredFrames: this.requiredFrames,
        currentIndex: this.currentIndex,
        currentTarget: null,
      };
    }

    const clarityOk = input.clarity === undefined || input.clarity >= this.minClarity;
    const pitchOk = clarityOk && this.matchesTarget(target, input);

    if (!pitchOk) {
      this.consecutiveValidFrames = 0;
      return {
        unlocked: false,
        completed: false,
        consecutiveValidFrames: 0,
        requiredFrames: this.requiredFrames,
        currentIndex: this.currentIndex,
        currentTarget: target,
      };
    }

    this.consecutiveValidFrames += 1;
    if (this.consecutiveValidFrames >= this.requiredFrames) {
      this.currentIndex += 1;
      this.consecutiveValidFrames = 0;
      return {
        unlocked: true,
        completed: this.isCompleted(),
        consecutiveValidFrames: 0,
        requiredFrames: this.requiredFrames,
        currentIndex: this.currentIndex,
        currentTarget: this.getCurrentTarget(),
      };
    }

    return {
      unlocked: false,
      completed: false,
      consecutiveValidFrames: this.consecutiveValidFrames,
      requiredFrames: this.requiredFrames,
      currentIndex: this.currentIndex,
      currentTarget: target,
    };
  }

  /**
   * Deterministic virtual input helper (for keyboard/MIDI testing in Phase 2).
   * Counts one discrete press as satisfying the required consecutive frame threshold.
   */
  public submitVirtualInput(midiNotes: readonly MidiNote[]): WaitModeFrameResult {
    let lastResult = this.processFrame({ detectedMidi: midiNotes, clarity: 1 });
    while (!lastResult.unlocked && !lastResult.completed && lastResult.consecutiveValidFrames > 0) {
      lastResult = this.processFrame({ detectedMidi: midiNotes, clarity: 1 });
    }
    return lastResult;
  }

  private matchesTarget(target: WaitTargetEvent, input: WaitFrameInput): boolean {
    if (target.expectedMidi.length === 0) return true;
    if (input.detectedMidi.length === 0) return false;

    const maxCents = SCORING_TOLERANCES[this.difficulty].pitchCents;

    for (const expected of target.expectedMidi) {
      const idx = input.detectedMidi.indexOf(expected);
      if (idx < 0) {
        return false;
      }
      const cents = input.centsOffsets?.[idx];
      if (cents !== undefined && Math.abs(cents) > maxCents) {
        return false;
      }
    }
    return true;
  }
}
