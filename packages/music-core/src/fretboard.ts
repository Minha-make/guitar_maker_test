import { Note, Scale } from 'tonal';
import { midiToNoteName } from './pitch.js';
import type { GuitarConfig, MidiNote } from './types.js';

export interface FretPosition {
  stringIndex: number;
  fret: number;
  relativeFret: number;
  midi: MidiNote;
  noteName: string;
  pitchClass: number;
  finger?: number;
  isRoot?: boolean;
  isOpen?: boolean;
}

export const COMMON_SCALE_TYPES = [
  'major',
  'minor',
  'major pentatonic',
  'minor pentatonic',
  'blues',
  'dorian',
  'mixolydian',
] as const;

export type CommonScaleType = (typeof COMMON_SCALE_TYPES)[number];

/**
 * Compute the sounding MIDI note at a physical fret on a given string,
 * enforcing that playable frets lie at or above the capo position.
 */
export function getFretMidi(
  stringIndex: number,
  fret: number,
  config: Pick<GuitarConfig, 'tuning' | 'capo'>,
): MidiNote {
  if (stringIndex < 0 || stringIndex >= config.tuning.length || !Number.isInteger(stringIndex)) {
    throw new RangeError(`Invalid string index ${stringIndex} for tuning length ${config.tuning.length}`);
  }
  if (!Number.isInteger(config.capo) || config.capo < 0 || config.capo > 12) {
    throw new RangeError(`Capo must be an integer between 0 and 12, got ${config.capo}`);
  }
  if (!Number.isInteger(fret) || fret < 0) {
    throw new RangeError(`Fret must be a non-negative integer, got ${fret}`);
  }
  const effectiveFret = Math.max(fret, config.capo);
  return config.tuning[stringIndex] + effectiveFret;
}

/**
 * Build a 2D fretboard grid [stringIndex][fret] across 0..maxFret.
 * Positions behind the capo reflect the capo-fretted open pitch with relativeFret <= 0.
 */
export function buildFretboardGrid(
  config: Pick<GuitarConfig, 'tuning' | 'capo'>,
  maxFret = 15,
): FretPosition[][] {
  if (!Number.isInteger(maxFret) || maxFret < 1) {
    throw new RangeError(`maxFret must be >= 1, got ${maxFret}`);
  }
  if (!Number.isInteger(config.capo) || config.capo < 0 || config.capo > 12) {
    throw new RangeError(`Capo must be an integer between 0 and 12, got ${config.capo}`);
  }

  return config.tuning.map((openMidi, stringIndex) => {
    const row: FretPosition[] = [];
    for (let fret = 0; fret <= maxFret; fret++) {
      const effectiveFret = Math.max(fret, config.capo);
      const midi = openMidi + effectiveFret;
      const pitchClass = ((midi % 12) + 12) % 12;
      row.push({
        stringIndex,
        fret,
        relativeFret: fret - config.capo,
        midi,
        noteName: midiToNoteName(midi),
        pitchClass,
        isOpen: fret === config.capo,
      });
    }
    return row;
  });
}

/**
 * Map a physical fret (0..maxFret) to a visual column index, honoring left-handed mode.
 */
export function getVisualColumnIndex(
  fret: number,
  maxFret: number,
  leftHanded: boolean,
): number {
  return leftHanded ? maxFret - fret : fret;
}

/**
 * Resolve all fretboard positions matching a tonal scale, flagging the scale tonic as isRoot.
 */
export function getScaleFretboardNotes(
  tonic: string,
  scaleType: string,
  config: Pick<GuitarConfig, 'tuning' | 'capo'>,
  maxFret = 15,
): FretPosition[] {
  const scale = Scale.get([tonic, scaleType]);
  if (scale.empty || scale.notes.length === 0) {
    return [];
  }

  const rootChroma = Note.chroma(tonic);
  const allowedChromas = new Set<number>();
  for (const n of scale.notes) {
    const chroma = Note.chroma(n);
    if (chroma !== undefined && !Number.isNaN(chroma)) {
      allowedChromas.add(chroma);
    }
  }

  const grid = buildFretboardGrid(config, maxFret);
  const matches: FretPosition[] = [];

  for (const row of grid) {
    for (const pos of row) {
      if (pos.fret < config.capo) {
        continue;
      }
      if (allowedChromas.has(pos.pitchClass)) {
        matches.push({
          ...pos,
          isRoot: rootChroma !== undefined && pos.pitchClass === rootChroma,
        });
      }
    }
  }

  return matches;
}
