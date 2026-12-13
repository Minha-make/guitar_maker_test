import { freqToMidiAndCents, type MidiNote } from '@guitar/music-core';
import { AdaptiveNoiseGate, BiquadHighPassFilter } from './filters.js';
import { MetronomeBlanker, SpectralFluxOnsetDetector } from './onset.js';
import { YinPitchDetector } from './pitch-yin.js';
import { LocalRingBuffer } from './ring-buffer.js';
import { computeRms, rmsToDb } from './wav.js';

export interface PitchFrame {
  timeSec: number;
  freqHz: number;
  midi: MidiNote;
  cents: number;
  noteName: string;
  clarity: number;
  rmsDb: number;
  isSilent: boolean;
}

export interface DetectedNoteEvent {
  onsetSec: number;
  compensatedOnsetSec: number;
  freqHz: number;
  midi: MidiNote;
  cents: number;
  noteName: string;
  clarity: number;
}

export interface MonophonicPipelineOptions {
  sampleRate: number;
  audioLatencyMs?: number;
  noiseFloorDb?: number;
  gateMarginDb?: number;
  minClarity?: number;
  metronomeBlankingEnabled?: boolean;
  onPitchFrame?: (frame: PitchFrame) => void;
  onNoteOnset?: (event: DetectedNoteEvent) => void;
}

const ONSET_FRAME_SIZE = 512;
const ONSET_HOP_SIZE = 128;
const PITCH_FRAME_SIZE = 2048;
const PITCH_HOP_SIZE = 256;

/**
 * Dual-Window Acoustic Guitar Monophonic DSP Pipeline.
 * Combines 70 Hz HPF, Adaptive Noise Gate, 512-sample Spectral Flux onset detection,
 * 2048-sample YIN + Goertzel Octave-Error Guard, Metronome Blanking, and Latency Compensation.
 */
export class MonophonicDspPipeline {
  public readonly sampleRate: number;
  private audioLatencyMs: number;
  private readonly minClarity: number;

  private readonly hpf: BiquadHighPassFilter;
  private readonly noiseGate: AdaptiveNoiseGate;
  private readonly onsetDetector: SpectralFluxOnsetDetector;
  private readonly yinDetector: YinPitchDetector;
  private readonly blanker: MetronomeBlanker;

  private readonly onsetRing = new LocalRingBuffer(ONSET_FRAME_SIZE);
  private readonly pitchRing = new LocalRingBuffer(PITCH_FRAME_SIZE);
  private readonly onsetScratch = new Float32Array(ONSET_FRAME_SIZE);
  private readonly pitchScratch = new Float32Array(PITCH_FRAME_SIZE);
  private readonly filteredScratch = new Float32Array(4096);

  private readonly onPitchFrame?: (frame: PitchFrame) => void;
  private readonly onNoteOnset?: (event: DetectedNoteEvent) => void;

  private processedSamples = 0;
  private samplesSinceOnsetHop = 0;
  private samplesSincePitchHop = 0;
  private pendingOnsetSec: number | null = null;

  public constructor(options: MonophonicPipelineOptions) {
    if (!Number.isFinite(options.sampleRate) || options.sampleRate <= 0) {
      throw new RangeError(`Invalid sampleRate: ${options.sampleRate}`);
    }
    this.sampleRate = options.sampleRate;
    this.audioLatencyMs = Math.max(0, options.audioLatencyMs ?? 0);
    this.minClarity = options.minClarity ?? 0.65;

    this.hpf = new BiquadHighPassFilter(this.sampleRate, 70);
    this.noiseGate = new AdaptiveNoiseGate(
      options.noiseFloorDb ?? -55,
      options.gateMarginDb ?? 8,
    );
    this.onsetDetector = new SpectralFluxOnsetDetector({
      sampleRate: this.sampleRate,
      frameSize: ONSET_FRAME_SIZE,
    });
    this.yinDetector = new YinPitchDetector({
      sampleRate: this.sampleRate,
      frameSize: PITCH_FRAME_SIZE,
    });
    this.blanker = new MetronomeBlanker();
    this.blanker.setEnabled(options.metronomeBlankingEnabled ?? true);

    this.onPitchFrame = options.onPitchFrame;
    this.onNoteOnset = options.onNoteOnset;
  }

  public setCalibration(audioLatencyMs: number, noiseFloorDb: number): void {
    this.audioLatencyMs = Math.max(0, audioLatencyMs);
    this.noiseGate.setNoiseFloorDb(noiseFloorDb);
  }

  public setMetronomeBlanking(enabled: boolean): void {
    this.blanker.setEnabled(enabled);
  }

  public recordMetronomeClick(scheduledTimeSec: number): void {
    this.blanker.recordClick(scheduledTimeSec);
  }

  public reset(): void {
    this.hpf.reset();
    this.noiseGate.reset();
    this.onsetDetector.reset();
    this.blanker.clear();
    this.onsetRing.reset();
    this.pitchRing.reset();
    this.processedSamples = 0;
    this.samplesSinceOnsetHop = 0;
    this.samplesSincePitchHop = 0;
    this.pendingOnsetSec = null;
  }

  /**
   * Push an arbitrary chunk of PCM samples (typically 128 samples from AudioWorklet).
   */
  public processChunk(samples: Float32Array, length = samples.length, clockEndTimeSec?: number): void {
    let offset = 0;
    while (offset < length) {
      const sliceLen = Math.min(ONSET_HOP_SIZE, length - offset);
      for (let i = 0; i < sliceLen; i++) {
        this.filteredScratch[i] = this.hpf.processSample(samples[offset + i]!);
      }

      this.onsetRing.pushChunk(this.filteredScratch, sliceLen);
      this.pitchRing.pushChunk(this.filteredScratch, sliceLen);

      this.processedSamples += sliceLen;
      this.samplesSinceOnsetHop += sliceLen;
      this.samplesSincePitchHop += sliceLen;

      const streamTimeSec =
        clockEndTimeSec !== undefined
          ? clockEndTimeSec - (length - (offset + sliceLen)) / this.sampleRate
          : this.processedSamples / this.sampleRate;

      if (this.samplesSinceOnsetHop >= ONSET_HOP_SIZE) {
        this.samplesSinceOnsetHop -= ONSET_HOP_SIZE;
        this.runOnsetHop(streamTimeSec);
      }

      if (this.samplesSincePitchHop >= PITCH_HOP_SIZE) {
        this.samplesSincePitchHop -= PITCH_HOP_SIZE;
        this.runPitchHop(streamTimeSec);
      }

      offset += sliceLen;
    }
  }

  private runOnsetHop(frameEndTimeSec: number): void {
    if (!this.onsetRing.copyLatest(this.onsetScratch)) return;

    const rms = computeRms(this.onsetScratch);
    const rmsDb = rmsToDb(rms);
    const onset = this.onsetDetector.processFrame(this.onsetScratch, frameEndTimeSec);

    if (onset.isOnset && rmsDb >= this.noiseGate.getThresholdDb() - 4) {
      if (!this.blanker.shouldSuppress(onset.timeSec)) {
        this.pendingOnsetSec = onset.timeSec;
      }
    }
  }

  private runPitchHop(frameEndTimeSec: number): void {
    if (!this.pitchRing.copyLatest(this.pitchScratch)) return;

    const gate = this.noiseGate.evaluate(this.pitchScratch);
    if (!gate.isOpen) {
      this.onPitchFrame?.({
        timeSec: frameEndTimeSec,
        freqHz: 0,
        midi: 0,
        cents: 0,
        noteName: '',
        clarity: 0,
        rmsDb: gate.rmsDb,
        isSilent: true,
      });
      if (this.pendingOnsetSec !== null && frameEndTimeSec - this.pendingOnsetSec > 0.14) {
        this.pendingOnsetSec = null;
      }
      return;
    }

    const est = this.yinDetector.detect(this.pitchScratch);
    if (!est || est.clarity < this.minClarity) {
      this.onPitchFrame?.({
        timeSec: frameEndTimeSec,
        freqHz: est?.freqHz ?? 0,
        midi: 0,
        cents: 0,
        noteName: '',
        clarity: est?.clarity ?? 0,
        rmsDb: gate.rmsDb,
        isSilent: false,
      });
      if (this.pendingOnsetSec !== null && frameEndTimeSec - this.pendingOnsetSec > 0.14) {
        this.pendingOnsetSec = null;
      }
      return;
    }

    const pitchInfo = freqToMidiAndCents(est.freqHz);
    const frame: PitchFrame = {
      timeSec: frameEndTimeSec,
      freqHz: est.freqHz,
      midi: pitchInfo.midi,
      cents: pitchInfo.cents,
      noteName: pitchInfo.noteName,
      clarity: est.clarity,
      rmsDb: gate.rmsDb,
      isSilent: false,
    };
    this.onPitchFrame?.(frame);

    const pitchWindowSec = PITCH_FRAME_SIZE / this.sampleRate;
    if (
      this.pendingOnsetSec !== null &&
      frameEndTimeSec - this.pendingOnsetSec >= Math.max(0.044, pitchWindowSec * 0.95)
    ) {
      const onsetSec = this.pendingOnsetSec;
      const compensatedOnsetSec = Math.max(0, onsetSec - this.audioLatencyMs / 1000);
      this.pendingOnsetSec = null;
      this.onNoteOnset?.({
        onsetSec,
        compensatedOnsetSec,
        freqHz: est.freqHz,
        midi: pitchInfo.midi,
        cents: pitchInfo.cents,
        noteName: pitchInfo.noteName,
        clarity: est.clarity,
      });
    }
  }
}
