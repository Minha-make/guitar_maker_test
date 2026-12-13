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
  FINGER_NAMES_VI,
  buildChordFingeringGuide,
  type ChordDifficultyHint,
  type ChordFingerStep,
  type ChordFingeringGuide,
  type FingerNumber,
  type OpenStringInfo,
} from './chord-guide.js';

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

export {
  STRUMMING_PATTERNS,
  evaluateStrumHit,
  type StrumEvaluationInput,
  type StrumEvaluationResult,
  type StrumStroke,
  type StrummingPattern,
} from './strumming.js';

export {
  ChordTransitionDrillFsm,
  type ChordDrillOptions,
  type ChordDrillSnapshot,
} from './chord-drill.js';

export {
  CAGED_SHAPES,
  getCagedShapes,
  type CagedFretPosition,
  type CagedShapeName,
  type CagedShapeView,
} from './caged.js';

export {
  CORE_LEARNABLE_CHORDS,
  buildChordCurriculum,
  evaluateChordLearningState,
  getCompanionChords,
  parseChordDisplayNameToKeySuffix,
  type ChordArpeggioStringTarget,
  type ChordCurriculum,
  type ChordExerciseLevelNumber,
  type ChordLearningRecordLike,
  type ChordLearningStatus,
  type ChordLevelExercise,
} from './chord-curriculum.js';

export {
  ACOUSTIC_SONG_CATALOG,
  recommendSongsByLearnedChords,
  type NextChordSuggestion,
  type RecommendedSongEntry,
  type SongRecommendationMatch,
  type SongRecommendationResult,
} from './song-recommender.js';
