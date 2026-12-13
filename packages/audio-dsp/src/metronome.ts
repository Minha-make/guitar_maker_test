export interface TimeSignature {
  beatsPerBar: number;
  beatUnit: number;
}

export const TIME_SIGNATURES = {
  '2/4': { beatsPerBar: 2, beatUnit: 4 },
  '3/4': { beatsPerBar: 3, beatUnit: 4 },
  '4/4': { beatsPerBar: 4, beatUnit: 4 },
  '6/8': { beatsPerBar: 6, beatUnit: 8 },
} as const satisfies Record<string, TimeSignature>;

export type TimeSignatureKey = keyof typeof TIME_SIGNATURES;

export interface MetronomeClockSource {
  getCurrentTimeSec(): number;
  getAudioContext?(): AudioContext;
}

export interface MetronomeConfig {
  bpm: number;
  timeSignature: TimeSignature;
  countInBars: number;
  lookaheadSec?: number;
  schedulerIntervalMs?: number;
  volume?: number;
}

export interface ScheduledBeatEvent {
  beatIndex: number;
  barIndex: number;
  beatInBar: number;
  isAccent: boolean;
  isCountIn: boolean;
  countInBeatsRemaining: number;
  scheduledTimeSec: number;
}

export interface MetronomeVisualState {
  isRunning: boolean;
  currentBeat: ScheduledBeatEvent | null;
  beatPulse: number;
}

export interface LookaheadMetronomeOptions {
  clock: MetronomeClockSource;
  initialConfig: MetronomeConfig;
  onScheduleBeat?: (event: ScheduledBeatEvent) => void;
}

const MAX_VISUAL_HISTORY = 32;
const CLICK_DURATION_SEC = 0.012; // < 15 ms short woodblock click to minimize acoustic bleed

/**
 * Two-Clocks Lookahead Metronome:
 * A lightweight ~25 ms wake-up loop schedules upcoming beats ~100 ms ahead
 * strictly onto AudioContext.currentTime, preventing JS Event Loop drift.
 */
export class LookaheadMetronome {
  private readonly clock: MetronomeClockSource;
  private readonly onScheduleBeat?: (event: ScheduledBeatEvent) => void;

  private bpm: number;
  private timeSignature: TimeSignature;
  private countInBars: number;
  private readonly lookaheadSec: number;
  private readonly schedulerIntervalMs: number;
  private volume: number;

  private running = false;
  private timerId: ReturnType<typeof globalThis.setInterval> | null = null;
  private originTimeSec = 0;
  private nextBeatTimeSec = 0;
  private beatCounter = 0;
  private readonly visualQueue: ScheduledBeatEvent[] = [];

  public constructor(options: LookaheadMetronomeOptions) {
    this.clock = options.clock;
    this.onScheduleBeat = options.onScheduleBeat;

    this.bpm = this.clampBpm(options.initialConfig.bpm);
    this.timeSignature = options.initialConfig.timeSignature;
    this.countInBars = Math.max(0, Math.floor(options.initialConfig.countInBars));
    this.lookaheadSec = options.initialConfig.lookaheadSec ?? 0.1;
    this.schedulerIntervalMs = options.initialConfig.schedulerIntervalMs ?? 25;
    this.volume = Math.max(0, Math.min(1, options.initialConfig.volume ?? 0.7));
  }

  public isRunning(): boolean {
    return this.running;
  }

  public start(startDelaySec = 0.02): void {
    if (this.running) {
      this.stop();
    }
    const now = this.clock.getCurrentTimeSec();
    this.originTimeSec = now + Math.max(0, startDelaySec);
    this.nextBeatTimeSec = this.originTimeSec;
    this.beatCounter = 0;
    this.visualQueue.length = 0;
    this.running = true;

    this.tick();
    this.timerId = globalThis.setInterval(() => {
      this.tick();
    }, this.schedulerIntervalMs);
  }

  public stop(): void {
    this.running = false;
    if (this.timerId !== null) {
      globalThis.clearInterval(this.timerId);
      this.timerId = null;
    }
    this.visualQueue.length = 0;
  }

  public setBpm(nextBpm: number): void {
    const clamped = this.clampBpm(nextBpm);
    if (clamped === this.bpm) return;
    if (this.running) {
      // Re-anchor origin to the next scheduled beat so tempo changes remain phase-continuous
      this.originTimeSec = this.nextBeatTimeSec;
      this.beatCounter = 0;
    }
    this.bpm = clamped;
  }

  public setTimeSignature(timeSignature: TimeSignature): void {
    this.timeSignature = timeSignature;
  }

  public setCountInBars(countInBars: number): void {
    this.countInBars = Math.max(0, Math.floor(countInBars));
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
  }

  /**
   * Advance lookahead scheduling up to clock.getCurrentTimeSec() + lookaheadSec.
   * Exposed publicly so deterministic tests can drive virtual time without real timers.
   */
  public tick(): void {
    if (!this.running) return;

    const nowSec = this.clock.getCurrentTimeSec();
    const horizonSec = nowSec + this.lookaheadSec;
    const beatPeriodSec = 60 / this.bpm;
    const beatsPerBar = this.timeSignature.beatsPerBar;
    const totalCountInBeats = this.countInBars * beatsPerBar;

    while (this.nextBeatTimeSec <= horizonSec) {
      const scheduledTimeSec = this.originTimeSec + this.beatCounter * beatPeriodSec;
      const isCountIn = this.beatCounter < totalCountInBeats;
      const effectiveBeatIndex = isCountIn
        ? this.beatCounter
        : this.beatCounter - totalCountInBeats;

      const barIndex = Math.floor(effectiveBeatIndex / beatsPerBar);
      const beatInBar = effectiveBeatIndex % beatsPerBar;
      const isAccent = beatInBar === 0;
      const countInBeatsRemaining = isCountIn ? totalCountInBeats - this.beatCounter : 0;

      const event: ScheduledBeatEvent = {
        beatIndex: this.beatCounter,
        barIndex,
        beatInBar,
        isAccent,
        isCountIn,
        countInBeatsRemaining,
        scheduledTimeSec,
      };

      this.scheduleClickAudio(event);
      this.pushVisualEvent(event);
      this.onScheduleBeat?.(event);

      this.beatCounter += 1;
      this.nextBeatTimeSec = this.originTimeSec + this.beatCounter * beatPeriodSec;
    }
  }

  /**
   * Poll active beat state for 60 fps requestAnimationFrame UI updates.
   */
  public getVisualStateAt(nowSec: number): MetronomeVisualState {
    if (!this.running || this.visualQueue.length === 0) {
      return { isRunning: this.running, currentBeat: null, beatPulse: 0 };
    }

    let latestTriggered: ScheduledBeatEvent | null = null;
    for (let i = 0; i < this.visualQueue.length; i++) {
      const evt = this.visualQueue[i]!;
      if (evt.scheduledTimeSec <= nowSec) {
        latestTriggered = evt;
      } else {
        break;
      }
    }

    if (!latestTriggered) {
      return { isRunning: true, currentBeat: null, beatPulse: 0 };
    }

    const elapsedSec = nowSec - latestTriggered.scheduledTimeSec;
    const pulseWindowSec = Math.min(0.18, (60 / this.bpm) * 0.45);
    const beatPulse =
      elapsedSec >= 0 && elapsedSec < pulseWindowSec
        ? 1 - elapsedSec / pulseWindowSec
        : 0;

    return {
      isRunning: true,
      currentBeat: latestTriggered,
      beatPulse,
    };
  }

  public dispose(): void {
    this.stop();
  }

  private clampBpm(bpm: number): number {
    if (!Number.isFinite(bpm)) return 90;
    return Math.max(30, Math.min(260, Math.round(bpm)));
  }

  private pushVisualEvent(event: ScheduledBeatEvent): void {
    this.visualQueue.push(event);
    if (this.visualQueue.length > MAX_VISUAL_HISTORY) {
      this.visualQueue.shift();
    }
  }

  private scheduleClickAudio(event: ScheduledBeatEvent): void {
    const ctx = this.clock.getAudioContext?.();
    if (!ctx || ctx.state === 'closed') return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    const freqHz = event.isCountIn
      ? event.isAccent
        ? 1560
        : 1180
      : event.isAccent
        ? 1320
        : 880;
    const peakGain = (event.isAccent ? 0.95 : 0.6) * this.volume;

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freqHz, event.scheduledTimeSec);

    gain.gain.setValueAtTime(0.0001, event.scheduledTimeSec);
    gain.gain.linearRampToValueAtTime(Math.max(0.0001, peakGain), event.scheduledTimeSec + 0.002);
    gain.gain.exponentialRampToValueAtTime(
      0.0001,
      event.scheduledTimeSec + CLICK_DURATION_SEC,
    );

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };

    osc.start(event.scheduledTimeSec);
    osc.stop(event.scheduledTimeSec + CLICK_DURATION_SEC + 0.002);
  }
}
