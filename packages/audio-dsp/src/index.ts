export type {
  AudioFixtureMetadata,
  AudioRingTransport,
  AudioRingTransportConfig,
  AudioTransportMode,
  DecodedWav,
  FixtureChordEvent,
  FixtureEvent,
  FixtureNoteEvent,
} from './types.js';

export { detectPreferredTransportMode } from './transport.js';

export {
  computeRms,
  decodeWavToFloat32,
  encodeFloat32ToWav16,
  rmsToDb,
} from './wav.js';

export { MasterAudioClock } from './master-clock.js';

export {
  LookaheadMetronome,
  TIME_SIGNATURES,
  type LookaheadMetronomeOptions,
  type MetronomeClockSource,
  type MetronomeConfig,
  type MetronomeVisualState,
  type ScheduledBeatEvent,
  type TimeSignature,
  type TimeSignatureKey,
} from './metronome.js';

export {
  LocalRingBuffer,
  SHARED_RING_HEADER_BYTES,
  SharedRingBuffer,
} from './ring-buffer.js';

export {
  AdaptiveNoiseGate,
  BiquadHighPassFilter,
  type NoiseGateState,
} from './filters.js';

export {
  MetronomeBlanker,
  PreallocatedFft,
  SpectralFluxOnsetDetector,
  type OnsetDetectionResult,
  type SpectralFluxOptions,
} from './onset.js';

export {
  YinPitchDetector,
  computeGoertzelEnergy,
  type YinDetectorOptions,
  type YinPitchEstimate,
} from './pitch-yin.js';

export {
  MonophonicDspPipeline,
  type DetectedNoteEvent,
  type MonophonicPipelineOptions,
  type PitchFrame,
} from './monophonic-pipeline.js';

export {
  attachDspWorker,
  type DspWorkerInboundMessage,
  type DspWorkerOutboundMessage,
} from './dsp-worker-runtime.js';

export {
  AcousticMicEngine,
  type AcousticMicEngineOptions,
} from './mic-engine.js';

export {
  ChromagramChordDetector,
  type ChordFrame,
  type ChromagramDetectorOptions,
} from './chord-chromagram.js';
