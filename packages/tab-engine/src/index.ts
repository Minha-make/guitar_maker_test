import type { SpeedTrainerConfig } from './types.js';

export const TAB_ENGINE_VERSION = '0.2.0';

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

export {
  extractZoneFloat32,
  parseSoundFont2,
  resolveNoteZone,
  type ParsedSoundFont,
  type ResolvedSampleZone,
  type Sf2Bag,
  type Sf2Generator,
  type Sf2InstrumentHeader,
  type Sf2PresetHeader,
  type Sf2SampleHeader,
} from './soundfont-parser.js';

export {
  GUITAR_PRESETS,
  SoundFontPlayer,
  type GuitarPresetKey,
  type PlayChordOptions,
  type PlayNoteOptions,
} from './soundfont-player.js';

export {
  computeLoopTickRange,
  extractBeatFretPositions,
  extractScoreTimeline,
  normalizeScoreInputBytes,
  parseScoreBytes,
  type ExtractedScoreTimeline,
  type MeasureTickRange,
} from './score-extractor.js';

export {
  convertMidiToMusicXmlBytes,
  isStandardMidiBytes,
} from './midi-importer.js';

export {
  AlphaTabController,
  type AlphaTabControllerCallbacks,
  type AlphaTabControllerConfig,
} from './alphatab-controller.js';
