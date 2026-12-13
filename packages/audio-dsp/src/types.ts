import type { MidiNote, Tuning } from '@guitar/music-core';

export type AudioTransportMode = 'shared-array-buffer' | 'message-port';

export interface AudioRingTransportConfig {
  sampleRate: number;
  frameSize: number;
  hopSize: number;
  capacitySamples: number;
}

export interface AudioRingTransport {
  readonly mode: AudioTransportMode;
  push(samples: Float32Array): number;
  pull(target: Float32Array): number;
  availableRead(): number;
  dispose(): void;
}

export interface DecodedWav {
  sampleRate: number;
  numChannels: number;
  bitsPerSample: number;
  samples: Float32Array;
  durationSec: number;
}

export interface FixtureNoteEvent {
  onsetSec: number;
  durationSec: number;
  type: 'note';
  midi: MidiNote;
  label: string;
}

export interface FixtureChordEvent {
  onsetSec: number;
  durationSec: number;
  type: 'chord';
  chord: string;
  midiNotes: readonly MidiNote[];
}

export type FixtureEvent = FixtureNoteEvent | FixtureChordEvent;

export interface AudioFixtureMetadata {
  fixtureId: string;
  sampleRate: number;
  instrument: string;
  tuning: Tuning;
  capo: number;
  events: readonly FixtureEvent[];
}
