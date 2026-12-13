import * as alphaTab from '@coderline/alphatab';
import {
  MAX_SPEED_PCT,
  MIN_SPEED_PCT,
  type FretHighlightPosition,
} from '@guitar/music-core';
import {
  computeLoopTickRange,
  extractBeatFretPositions,
  extractScoreTimeline,
  normalizeScoreInputBytes,
  type ExtractedScoreTimeline,
} from './score-extractor.js';
import type { LoopRange, PlaybackMode } from './types.js';

export interface AlphaTabControllerCallbacks {
  onScoreLoaded?: (timeline: ExtractedScoreTimeline) => void;
  onActiveFretPositions?: (positions: readonly FretHighlightPosition[]) => void;
  onPlayerStateChanged?: (isPlaying: boolean) => void;
  onPlayerReadyChanged?: (isReady: boolean) => void;
  onLoopWrapped?: () => void;
  onPositionTick?: (currentTick: number, currentTimeMs: number) => void;
  onError?: (error: unknown) => void;
}

export interface AlphaTabControllerConfig {
  container: HTMLElement;
  soundFontUrl?: string;
  fontDirectory?: string;
  callbacks?: AlphaTabControllerCallbacks;
}

/**
 * Lifecycle-managed wrapper around alphaTab.AlphaTabApi.
 * Enforces unified SoundFont usage, acoustic Play-Along guitar mute defaults,
 * A-B Loop tick calculation, and clean disposal on unmount.
 */
export class AlphaTabController {
  private api: alphaTab.AlphaTabApi | null;
  private timeline: ExtractedScoreTimeline | null = null;
  private activeLoopRange: LoopRange | null = null;
  private lastReportedTick = 0;
  private disposed = false;
  private readonly callbacks: AlphaTabControllerCallbacks;
  private readonly unsubscribers: Array<() => void> = [];

  public constructor(config: AlphaTabControllerConfig) {
    this.callbacks = config.callbacks ?? {};

    const settings = new alphaTab.Settings();
    settings.core.fontDirectory = config.fontDirectory ?? '/font/';
    settings.core.useWorkers = true;
    settings.player.enablePlayer = true;
    settings.player.enableCursor = true;
    settings.player.enableUserInteraction = true;
    settings.player.soundFont = config.soundFontUrl ?? '/soundfont/guitar-unified.sf2';

    const api = new alphaTab.AlphaTabApi(config.container, settings);
    this.api = api;

    this.unsubscribers.push(
      api.scoreLoaded.on((score) => {
        if (this.disposed) return;
        const extracted = extractScoreTimeline(score);
        this.timeline = extracted;
        this.lastReportedTick = 0;
        this.callbacks.onScoreLoaded?.(extracted);
      }),
    );

    this.unsubscribers.push(
      api.playedBeatChanged.on((beat) => {
        if (this.disposed || !this.timeline || !beat) return;
        const positions = extractBeatFretPositions(
          beat,
          this.timeline.tuning,
          this.timeline.capo,
        );
        this.callbacks.onActiveFretPositions?.(positions);
      }),
    );

    this.unsubscribers.push(
      api.playerStateChanged.on((args) => {
        if (this.disposed) return;
        this.callbacks.onPlayerStateChanged?.(
          args.state === alphaTab.synth.PlayerState.Playing,
        );
      }),
    );

    this.unsubscribers.push(
      api.playerReady.on(() => {
        if (this.disposed) return;
        this.callbacks.onPlayerReadyChanged?.(true);
      }),
    );

    this.unsubscribers.push(
      api.playerPositionChanged.on((args) => {
        if (this.disposed) return;
        if (
          this.activeLoopRange &&
          this.lastReportedTick > 0 &&
          args.currentTick + 120 < this.lastReportedTick
        ) {
          this.callbacks.onLoopWrapped?.();
        }
        this.lastReportedTick = args.currentTick;
        this.callbacks.onPositionTick?.(args.currentTick, args.currentTime);
      }),
    );

    this.unsubscribers.push(
      api.error.on((err) => {
        if (this.disposed) return;
        this.callbacks.onError?.(err);
      }),
    );
  }

  public getTimeline(): ExtractedScoreTimeline | null {
    return this.timeline;
  }

  public loadBytes(bytes: Uint8Array, title?: string): void {
    if (this.disposed || !this.api) return;
    this.lastReportedTick = 0;
    this.api.load(normalizeScoreInputBytes(bytes, title));
  }

  public play(mode: PlaybackMode): boolean {
    if (this.disposed || !this.api) return false;
    if (mode === 'play-along') {
      this.setMuteGuitarTrack(true);
    }
    return this.api.play();
  }

  public pause(): void {
    if (this.disposed || !this.api) return;
    this.api.pause();
  }

  public stop(): void {
    if (this.disposed || !this.api) return;
    this.lastReportedTick = 0;
    this.api.stop();
  }

  public setSpeedPct(speedPct: number): void {
    if (this.disposed || !this.api) return;
    const clamped = Math.max(MIN_SPEED_PCT, Math.min(MAX_SPEED_PCT, speedPct));
    this.api.playbackSpeed = clamped / 100;
  }

  public setLoopRange(range: LoopRange | null): void {
    if (this.disposed || !this.api) return;
    this.activeLoopRange = range;
    if (!range || !this.timeline) {
      this.api.isLooping = false;
      this.api.playbackRange = null;
      return;
    }

    const tickRange = computeLoopTickRange(this.timeline.measures, range);
    if (!tickRange) {
      this.api.isLooping = false;
      this.api.playbackRange = null;
      return;
    }

    this.api.playbackRange = {
      startTick: tickRange.startTick,
      endTick: tickRange.endTick,
    };
    this.api.isLooping = true;
  }

  public setCountIn(enabled: boolean): void {
    if (this.disposed || !this.api) return;
    this.api.countInVolume = enabled ? 0.8 : 0;
  }

  public setMetronomeVolume(volume: number): void {
    if (this.disposed || !this.api) return;
    this.api.metronomeVolume = Math.max(0, Math.min(1, volume));
  }

  public setMuteGuitarTrack(muted: boolean): void {
    if (this.disposed || !this.api || !this.api.score) return;
    const firstTrack = this.api.score.tracks[0];
    if (firstTrack) {
      this.api.changeTrackMute([firstTrack], muted);
    }
  }

  public jumpToTick(tick: number): void {
    if (this.disposed || !this.api) return;
    this.api.tickPosition = Math.max(0, tick);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const unsub of this.unsubscribers) {
      try {
        unsub();
      } catch {
        // Ignore cleanup errors
      }
    }
    this.unsubscribers.length = 0;
    try {
      this.api?.stop();
      this.api?.destroy();
    } catch {
      // Ignore destroy errors during teardown
    }
    this.api = null;
    this.timeline = null;
  }
}
