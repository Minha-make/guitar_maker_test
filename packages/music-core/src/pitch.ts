import type { GuitarConfig, MidiNote } from './types.js';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export interface PitchConversionResult {
  midi: MidiNote;
  cents: number;
  noteName: string;
}

/**
 * Convert a MIDI note number to frequency in Hz using equal temperament.
 */
export function midiToFreq(midi: number, a4Hz = 440): number {
  if (!Number.isFinite(midi)) {
    throw new RangeError(`Expected finite MIDI value, got ${midi}`);
  }
  return a4Hz * Math.pow(2, (midi - 69) / 12);
}

/**
 * Convert a frequency in Hz to the nearest MIDI note, cent deviation, and note name.
 * Uses m = 69 + 12 * log2(f / a4Hz).
 */
export function freqToMidiAndCents(freqHz: number, a4Hz = 440): PitchConversionResult {
  if (!Number.isFinite(freqHz) || freqHz <= 0) {
    throw new RangeError(`Expected positive finite frequency in Hz, got ${freqHz}`);
  }
  const midiFloat = 69 + 12 * Math.log2(freqHz / a4Hz);
  const midi = Math.round(midiFloat);
  const cents = (midiFloat - midi) * 100;
  return {
    midi,
    cents,
    noteName: midiToNoteName(midi),
  };
}

/**
 * Format an integer MIDI note number into scientific pitch notation (e.g., 40 -> E2).
 */
export function midiToNoteName(midi: MidiNote): string {
  const rounded = Math.round(midi);
  const pitchClass = ((rounded % 12) + 12) % 12;
  const octave = Math.floor(rounded / 12) - 1;
  return `${NOTE_NAMES[pitchClass]}${octave}`;
}

/**
 * Compute the effective open-string MIDI pitch considering tuning and capo fret.
 */
export function effectiveOpenMidi(
  stringIndex: number,
  config: Pick<GuitarConfig, 'tuning' | 'capo'>,
): MidiNote {
  if (stringIndex < 0 || stringIndex >= config.tuning.length || !Number.isInteger(stringIndex)) {
    throw new RangeError(`Invalid string index ${stringIndex} for tuning length ${config.tuning.length}`);
  }
  if (!Number.isInteger(config.capo) || config.capo < 0 || config.capo > 12) {
    throw new RangeError(`Capo must be an integer between 0 and 12, got ${config.capo}`);
  }
  return config.tuning[stringIndex] + config.capo;
}
