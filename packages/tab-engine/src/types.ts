import type { GuitarConfig } from '@guitar/music-core';

export interface MasterClock {
  getCurrentTimeSec(): number;
  getSampleRate(): number;
}

export type PlaybackMode = 'listen' | 'wait' | 'play-along';

export interface LoopRange {
  startMeasure: number;
  endMeasure: number;
}

export interface SpeedTrainerConfig {
  enabled: boolean;
  startPct: number;
  targetPct: number;
  stepPct: number;
  passThresholdPct: number;
}

export interface TabEngineOptions {
  clock: MasterClock;
  soundFontUrl: string;
  muteGuitarOnPlayAlong?: boolean;
}

export interface LoadedScoreSummary {
  title: string;
  tempoBpm: number;
  measureCount: number;
  guitarConfig: GuitarConfig;
}

export interface TabEngine {
  loadScore(data: ArrayBuffer | Uint8Array): Promise<LoadedScoreSummary>;
  play(mode: PlaybackMode): Promise<void>;
  pause(): void;
  stop(): void;
  setSpeedPct(speedPct: number): void;
  setLoopRange(range: LoopRange | null): void;
  dispose(): void;
}
