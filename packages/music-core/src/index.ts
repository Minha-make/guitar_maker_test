export {
  ALTERNATE_TUNINGS,
  DEFAULT_GUITAR_CONFIG,
  SCORING_TOLERANCES,
  STANDARD_TUNING,
  type DifficultyTier,
  type GuitarConfig,
  type MidiNote,
  type ScoringTolerance,
  type Tuning,
  type TuningPresetKey,
} from './types.js';

export {
  effectiveOpenMidi,
  freqToMidiAndCents,
  midiToFreq,
  midiToNoteName,
  type PitchConversionResult,
} from './pitch.js';

export {
  COMMON_SCALE_TYPES,
  buildFretboardGrid,
  getFretMidi,
  getScaleFretboardNotes,
  getVisualColumnIndex,
  type CommonScaleType,
  type FretPosition,
} from './fretboard.js';

export {
  CHORD_KEYS,
  COMMON_CHORD_SUFFIXES,
  formatChordName,
  getChordVoicings,
  listChordKeys,
  listChordSuffixes,
  solveChordVoicingsForTuning,
  type ChordVoicing,
} from './chords.js';

export {
  MAX_SPEED_PCT,
  MIN_SPEED_PCT,
  SpeedTrainerFsm,
  type SpeedTrainerOptions,
  type SpeedTrainerStepResult,
} from './speed-trainer.js';

export {
  WaitModeFsm,
  type FretHighlightPosition,
  type WaitFrameInput,
  type WaitModeFrameResult,
  type WaitModeOptions,
  type WaitTargetEvent,
} from './wait-mode.js';

export {
  evaluateNoteHit,
  summarizeSession,
  type NoteEvaluationInput,
  type NoteJudgment,
  type NoteJudgmentLabel,
  type SessionScoreSummary,
} from './scoring.js';
