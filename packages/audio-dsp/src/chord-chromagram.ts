import { midiToFreq } from '@guitar/music-core';
import { computeGoertzelEnergy } from './pitch-yin.js';
import { computeRms, rmsToDb } from './wav.js';

export interface ChordFrame {
  timeSec: number;
  chordName: string | null;
  root: string;
  quality: 'major' | 'minor';
  confidence: number;
  chroma: readonly number[];
  isSilent: boolean;
}

export interface ChromagramDetectorOptions {
  sampleRate: number;
  frameSize?: number;
  noiseFloorDb?: number;
  minConfidence?: number;
}

const PITCH_CLASS_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

interface ChordTemplate {
  name: string;
  root: string;
  rootPc: number;
  quality: 'major' | 'minor';
  weights: Float32Array;
  mask: Uint8Array;
}

function buildTemplates(): ChordTemplate[] {
  const templates: ChordTemplate[] = [];
  for (let rootPc = 0; rootPc < 12; rootPc++) {
    const root = PITCH_CLASS_NAMES[rootPc]!;
    for (const quality of ['major', 'minor'] as const) {
      const thirdPc = (rootPc + (quality === 'major' ? 4 : 3)) % 12;
      const fifthPc = (rootPc + 7) % 12;

      const weights = new Float32Array(12);
      weights[rootPc] = 1.0;
      weights[thirdPc] = 0.85;
      weights[fifthPc] = 0.9;

      let norm = 0;
      for (let i = 0; i < 12; i++) norm += weights[i]! * weights[i]!;
      norm = Math.sqrt(norm);
      for (let i = 0; i < 12; i++) weights[i] = weights[i]! / norm;

      const mask = new Uint8Array(12);
      mask[rootPc] = 1;
      mask[thirdPc] = 1;
      mask[fifthPc] = 1;

      templates.push({
        name: quality === 'major' ? root : `${root}m`,
        root,
        rootPc,
        quality,
        weights,
        mask,
      });
    }
  }
  return templates;
}

/**
 * Real-time Constant-Q Chromagram + Bass-Weighted Goertzel Chord Recognizer.
 * Evaluates semitone-spaced CQT resonators across guitar range (E2..E5) with zero hot-path allocations.
 */
export class ChromagramChordDetector {
  public readonly sampleRate: number;
  public readonly frameSize: number;
  private noiseFloorDb: number;
  private readonly minConfidence: number;

  private readonly hannWindow: Float32Array;
  private readonly windowedFrame: Float32Array;
  private readonly chroma = new Float32Array(12);
  private readonly bassEnergy = new Float32Array(12);
  private readonly cqtMidis: Int32Array;
  private readonly cqtFreqs: Float32Array;
  private readonly cqtWeights: Float32Array;
  private readonly bassMidis: Int32Array;
  private readonly bassFreqs: Float32Array;
  private readonly templates: readonly ChordTemplate[];

  public constructor(options: ChromagramDetectorOptions) {
    this.sampleRate = options.sampleRate;
    this.frameSize = options.frameSize ?? 4096;
    this.noiseFloorDb = options.noiseFloorDb ?? -55;
    this.minConfidence = options.minConfidence ?? 0.42;

    this.hannWindow = new Float32Array(this.frameSize);
    this.windowedFrame = new Float32Array(this.frameSize);
    for (let i = 0; i < this.frameSize; i++) {
      this.hannWindow[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (this.frameSize - 1)));
    }

    // Constant-Q pitch bank from Drop D (MIDI 38) through E5 (MIDI 76)
    const minMidi = 38;
    const maxMidi = 76;
    const count = maxMidi - minMidi + 1;
    this.cqtMidis = new Int32Array(count);
    this.cqtFreqs = new Float32Array(count);
    this.cqtWeights = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const midi = minMidi + i;
      this.cqtMidis[i] = midi;
      this.cqtFreqs[i] = midiToFreq(midi);
      // Slight de-emphasis on upper overtone octave (MIDI > 64)
      this.cqtWeights[i] = midi <= 64 ? 1.0 : 0.72;
    }

    // Bass root resonators from D2 (38) through D#3 (51)
    const bassCount = 51 - 38 + 1;
    this.bassMidis = new Int32Array(bassCount);
    this.bassFreqs = new Float32Array(bassCount);
    for (let i = 0; i < bassCount; i++) {
      const midi = 38 + i;
      this.bassMidis[i] = midi;
      this.bassFreqs[i] = midiToFreq(midi);
    }

    this.templates = buildTemplates();
  }

  public setNoiseFloorDb(noiseFloorDb: number): void {
    this.noiseFloorDb = noiseFloorDb;
  }

  public detect(frame: Float32Array, timeSec = 0): ChordFrame {
    const rms = computeRms(frame);
    const rmsDb = rmsToDb(rms);
    if (rmsDb < this.noiseFloorDb + 7 || frame.length < this.frameSize) {
      this.chroma.fill(0);
      return {
        timeSec,
        chordName: null,
        root: '',
        quality: 'major',
        confidence: 0,
        chroma: Array.from(this.chroma),
        isSilent: true,
      };
    }

    for (let i = 0; i < this.frameSize; i++) {
      this.windowedFrame[i] = frame[i]! * this.hannWindow[i]!;
    }

    this.chroma.fill(0);
    for (let i = 0; i < this.cqtMidis.length; i++) {
      const midi = this.cqtMidis[i]!;
      const pc = ((midi % 12) + 12) % 12;
      const mag = Math.sqrt(
        computeGoertzelEnergy(this.windowedFrame, this.sampleRate, this.cqtFreqs[i]!),
      );
      this.chroma[pc] = this.chroma[pc]! + mag * this.cqtWeights[i]!;
    }

    let chromaNorm = 0;
    for (let i = 0; i < 12; i++) {
      chromaNorm += this.chroma[i]! * this.chroma[i]!;
    }
    chromaNorm = Math.sqrt(chromaNorm);
    if (chromaNorm <= 1e-6) {
      return {
        timeSec,
        chordName: null,
        root: '',
        quality: 'major',
        confidence: 0,
        chroma: Array.from(this.chroma),
        isSilent: true,
      };
    }

    for (let i = 0; i < 12; i++) {
      this.chroma[i] = this.chroma[i]! / chromaNorm;
    }

    // Semitone-resolved bass root power (squared magnitude sharpens mainlobe selectivity)
    this.bassEnergy.fill(0);
    let bassSum = 0;
    for (let i = 0; i < this.bassMidis.length; i++) {
      const midi = this.bassMidis[i]!;
      const pc = ((midi % 12) + 12) % 12;
      const energy = computeGoertzelEnergy(
        this.windowedFrame,
        this.sampleRate,
        this.bassFreqs[i]!,
      );
      this.bassEnergy[pc] = this.bassEnergy[pc]! + energy;
      bassSum += energy;
    }

    let bestTemplate = this.templates[0]!;
    let bestScore = -1;
    let secondScore = -1;

    for (let t = 0; t < this.templates.length; t++) {
      const tpl = this.templates[t]!;
      let dot = 0;
      let outPenalty = 0;
      for (let i = 0; i < 12; i++) {
        const cVal = this.chroma[i]!;
        dot += cVal * tpl.weights[i]!;
        if (tpl.mask[i] === 0) {
          outPenalty += cVal * cVal;
        }
      }

      const bassRatio = bassSum > 1e-6 ? this.bassEnergy[tpl.rootPc]! / bassSum : 0;
      const score = 0.68 * dot + 0.32 * bassRatio - 0.12 * Math.sqrt(outPenalty);

      if (score > bestScore) {
        secondScore = bestScore;
        bestScore = score;
        bestTemplate = tpl;
      } else if (score > secondScore) {
        secondScore = score;
      }
    }

    const margin = Math.max(0, bestScore - secondScore);
    const confidence = Math.max(0, Math.min(1, bestScore * 0.9 + margin * 1.1));

    if (confidence < this.minConfidence) {
      return {
        timeSec,
        chordName: null,
        root: '',
        quality: 'major',
        confidence,
        chroma: Array.from(this.chroma),
        isSilent: false,
      };
    }

    return {
      timeSec,
      chordName: bestTemplate.name,
      root: bestTemplate.root,
      quality: bestTemplate.quality,
      confidence,
      chroma: Array.from(this.chroma),
      isSilent: false,
    };
  }
}
