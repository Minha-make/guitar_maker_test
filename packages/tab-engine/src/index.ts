import type { SpeedTrainerConfig } from './types.js';

export const TAB_ENGINE_VERSION = '0.1.0';

export const DEFAULT_SPEED_TRAINER_CONFIG: SpeedTrainerConfig = {
  enabled: false,
  startPct: 60,
  targetPct: 100,
  stepPct: 5,
  passThresholdPct: 85,
};

export type {
  LoadedScoreSummary,
  LoopRange,
  MasterClock,
  PlaybackMode,
  SpeedTrainerConfig,
  TabEngine,
  TabEngineOptions,
} from './types.js';
