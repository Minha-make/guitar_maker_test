export interface YinDetectorOptions {
  sampleRate: number;
  frameSize?: number;
  minFreqHz?: number;
  maxFreqHz?: number;
  yinThreshold?: number;
}

export interface YinPitchEstimate {
  freqHz: number;
  clarity: number;
  tau: number;
}

/**
 * Compute single-frequency energy using the Goertzel algorithm (zero allocations).
 */
export function computeGoertzelEnergy(
  frame: Float32Array,
  sampleRate: number,
  targetFreqHz: number,
): number {
  const n = frame.length;
  const omega = (2 * Math.PI * targetFreqHz) / sampleRate;
  const coeff = 2 * Math.cos(omega);
  let q0 = 0;
  let q1 = 0;
  let q2 = 0;

  for (let i = 0; i < n; i++) {
    q0 = coeff * q1 - q2 + frame[i]!;
    q2 = q1;
    q1 = q0;
  }

  return q1 * q1 + q2 * q2 - q1 * q2 * coeff;
}

/**
 * YIN Monophonic Pitch Detector with Acoustic Sub-Harmonic Octave-Error Guard.
 * Pre-allocates all difference/CMNDF buffers; derives lag bounds dynamically from sampleRate.
 */
export class YinPitchDetector {
  public readonly sampleRate: number;
  public readonly frameSize: number;
  private readonly minTau: number;
  private readonly maxTau: number;
  private readonly yinThreshold: number;
  private readonly halfFrame: number;
  private readonly diffBuffer: Float32Array;
  private readonly cmndfBuffer: Float32Array;

  public constructor(options: YinDetectorOptions) {
    this.sampleRate = options.sampleRate;
    this.frameSize = options.frameSize ?? 2048;
    this.halfFrame = Math.floor(this.frameSize / 2);

    const minFreqHz = options.minFreqHz ?? 65; // Covers Drop D (73.42 Hz) & E2 (82.41 Hz)
    const maxFreqHz = options.maxFreqHz ?? 1350;

    this.minTau = Math.max(2, Math.floor(this.sampleRate / maxFreqHz));
    this.maxTau = Math.min(this.halfFrame - 2, Math.ceil(this.sampleRate / minFreqHz));
    this.yinThreshold = options.yinThreshold ?? 0.15;

    this.diffBuffer = new Float32Array(this.halfFrame);
    this.cmndfBuffer = new Float32Array(this.halfFrame);
  }

  public detect(frame: Float32Array): YinPitchEstimate | null {
    if (frame.length < this.frameSize) {
      return null;
    }

    const diff = this.diffBuffer;
    const cmndf = this.cmndfBuffer;
    const limit = this.maxTau + 1;

    diff[0] = 0;
    cmndf[0] = 1;

    let runningSum = 0;
    for (let tau = 1; tau <= limit; tau++) {
      let sumSq = 0;
      const windowLen = this.halfFrame;
      for (let j = 0; j < windowLen; j++) {
        const delta = frame[j]! - frame[j + tau]!;
        sumSq += delta * delta;
      }
      diff[tau] = sumSq;
      runningSum += sumSq;
      cmndf[tau] = runningSum > 0 ? (sumSq * tau) / runningSum : 1;
    }

    // Step 1: Absolute threshold search in [minTau .. maxTau]
    let tauEstimate = -1;
    for (let tau = this.minTau; tau <= this.maxTau; tau++) {
      if (cmndf[tau]! < this.yinThreshold) {
        while (tau + 1 <= this.maxTau && cmndf[tau + 1]! < cmndf[tau]!) {
          tau++;
        }
        tauEstimate = tau;
        break;
      }
    }

    // Fallback to global minimum if slightly above threshold
    if (tauEstimate < 0) {
      let bestTau = this.minTau;
      let bestVal = cmndf[this.minTau]!;
      for (let tau = this.minTau + 1; tau <= this.maxTau; tau++) {
        if (cmndf[tau]! < bestVal) {
          bestVal = cmndf[tau]!;
          bestTau = tau;
        }
      }
      if (bestVal > 0.38) {
        return null;
      }
      tauEstimate = bestTau;
    }

    // Step 2: Acoustic Octave-Error Guard (rescue E2/A2/D2 when 2nd harmonic is stronger than fundamental)
    const doubledCenter = tauEstimate * 2;
    if (doubledCenter <= this.maxTau - 2) {
      let bestSubTau = doubledCenter;
      let bestSubVal = cmndf[doubledCenter]!;
      const searchStart = Math.max(this.minTau, doubledCenter - 4);
      const searchEnd = Math.min(this.maxTau, doubledCenter + 4);
      for (let t = searchStart; t <= searchEnd; t++) {
        if (cmndf[t]! < bestSubVal) {
          bestSubVal = cmndf[t]!;
          bestSubTau = t;
        }
      }

      if (bestSubVal < Math.max(0.28, cmndf[tauEstimate]! + 0.14)) {
        const freqCandidate = this.sampleRate / tauEstimate;
        const freqSub = this.sampleRate / bestSubTau;
        if (freqSub >= 65 && freqSub <= 220) {
          const energySub = computeGoertzelEnergy(frame, this.sampleRate, freqSub);
          const energyCand = computeGoertzelEnergy(frame, this.sampleRate, freqCandidate);
          if (energyCand > 0 && energySub / energyCand >= 0.18) {
            tauEstimate = bestSubTau;
          }
        }
      }
    }

    // Step 3: Parabolic interpolation around tauEstimate
    const refinedTau = this.parabolicInterpolate(tauEstimate);
    const freqHz = this.sampleRate / refinedTau;
    const clarity = Math.max(0, Math.min(1, 1 - cmndf[tauEstimate]!));

    return {
      freqHz,
      clarity,
      tau: refinedTau,
    };
  }

  private parabolicInterpolate(tau: number): number {
    if (tau <= this.minTau || tau >= this.maxTau) {
      return tau;
    }
    const s0 = this.cmndfBuffer[tau - 1]!;
    const s1 = this.cmndfBuffer[tau]!;
    const s2 = this.cmndfBuffer[tau + 1]!;
    const denom = 2 * (2 * s1 - s2 - s0);
    if (Math.abs(denom) < 1e-9) {
      return tau;
    }
    const shift = (s2 - s0) / denom;
    return tau + Math.max(-1, Math.min(1, shift));
  }
}
