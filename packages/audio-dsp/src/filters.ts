import { computeRms, rmsToDb } from './wav.js';

/**
 * 2nd-order Butterworth High-Pass Filter computed dynamically for any AudioContext.sampleRate.
 * Attenuates sub-70 Hz rumble while preserving Drop D (73.42 Hz) and E2 (82.41 Hz).
 */
export class BiquadHighPassFilter {
  private readonly b0: number;
  private readonly b1: number;
  private readonly b2: number;
  private readonly a1: number;
  private readonly a2: number;

  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;

  public constructor(sampleRate: number, cutoffHz = 70, q = Math.SQRT1_2) {
    if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
      throw new RangeError(`Invalid sampleRate: ${sampleRate}`);
    }
    const omega = (2 * Math.PI * cutoffHz) / sampleRate;
    const cosW = Math.cos(omega);
    const sinW = Math.sin(omega);
    const alpha = sinW / (2 * q);

    const a0 = 1 + alpha;
    this.b0 = ((1 + cosW) / 2) / a0;
    this.b1 = (-(1 + cosW)) / a0;
    this.b2 = ((1 + cosW) / 2) / a0;
    this.a1 = (-2 * cosW) / a0;
    this.a2 = (1 - alpha) / a0;
  }

  public reset(): void {
    this.x1 = 0;
    this.x2 = 0;
    this.y1 = 0;
    this.y2 = 0;
  }

  public processSample(x0: number): number {
    const y0 =
      this.b0 * x0 +
      this.b1 * this.x1 +
      this.b2 * this.x2 -
      this.a1 * this.y1 -
      this.a2 * this.y2;

    this.x2 = this.x1;
    this.x1 = x0;
    this.y2 = this.y1;
    this.y1 = y0;
    return y0;
  }

  public processInPlace(samples: Float32Array, length = samples.length): void {
    for (let i = 0; i < length; i++) {
      samples[i] = this.processSample(samples[i]!);
    }
  }
}

export interface NoiseGateState {
  isOpen: boolean;
  rms: number;
  rmsDb: number;
}

/**
 * Adaptive RMS Noise Gate driven by calibrated room noiseFloorDb.
 */
export class AdaptiveNoiseGate {
  private thresholdDb: number;
  private readonly hangoverFrames: number;
  private remainingHangover = 0;

  public constructor(noiseFloorDb = -55, marginDb = 8, hangoverFrames = 3) {
    this.thresholdDb = noiseFloorDb + marginDb;
    this.hangoverFrames = Math.max(0, hangoverFrames);
  }

  public setNoiseFloorDb(noiseFloorDb: number, marginDb = 8): void {
    this.thresholdDb = noiseFloorDb + marginDb;
  }

  public getThresholdDb(): number {
    return this.thresholdDb;
  }

  public reset(): void {
    this.remainingHangover = 0;
  }

  public evaluate(frame: Float32Array): NoiseGateState {
    const rms = computeRms(frame);
    const rmsDb = rmsToDb(rms);

    if (rmsDb >= this.thresholdDb) {
      this.remainingHangover = this.hangoverFrames;
      return { isOpen: true, rms, rmsDb };
    }

    if (this.remainingHangover > 0) {
      this.remainingHangover--;
      return { isOpen: true, rms, rmsDb };
    }

    return { isOpen: false, rms, rmsDb };
  }
}
