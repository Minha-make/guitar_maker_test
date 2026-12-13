/** Integer MIDI note number (0–127), where A4 = 69. */
export type MidiNote = number;

/** String tunings ordered from lowest-pitched string (index 0) to highest. */
export type Tuning = readonly MidiNote[];

/** Standard 6-string guitar tuning: E2-A2-D3-G3-B3-E4. */
export const STANDARD_TUNING: Tuning = [40, 45, 50, 55, 59, 64] as const;

export const ALTERNATE_TUNINGS = {
  standard: [40, 45, 50, 55, 59, 64],
  dropD: [38, 45, 50, 55, 59, 64],
  ebStandard: [39, 44, 49, 54, 58, 63],
  openG: [38, 43, 50, 55, 59, 62],
} as const satisfies Record<string, Tuning>;

export type TuningPresetKey = keyof typeof ALTERNATE_TUNINGS;

export interface GuitarConfig {
  tuning: Tuning;
  capo: number;
  leftHanded: boolean;
}

export const DEFAULT_GUITAR_CONFIG: GuitarConfig = {
  tuning: STANDARD_TUNING,
  capo: 0,
  leftHanded: false,
};

export type DifficultyTier = 'easy' | 'standard' | 'strict';

export interface ScoringTolerance {
  perfectTimingMs: number;
  goodTimingMs: number;
  pitchCents: number;
}

export const SCORING_TOLERANCES: Record<DifficultyTier, ScoringTolerance> = {
  easy: {
    perfectTimingMs: 80,
    goodTimingMs: 150,
    pitchCents: 50,
  },
  standard: {
    perfectTimingMs: 50,
    goodTimingMs: 100,
    pitchCents: 40,
  },
  strict: {
    perfectTimingMs: 30,
    goodTimingMs: 65,
    pitchCents: 25,
  },
};
