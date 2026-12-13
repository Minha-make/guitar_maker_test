/**
 * Pre-allocated iterative radix-2 Cooley-Tukey FFT (in-place) with Hann window.
 */
export class PreallocatedFft {
  public readonly size: number;
  private readonly bitRev: Uint32Array;
  private readonly cosTable: Float32Array;
  private readonly sinTable: Float32Array;
  private readonly hannWindow: Float32Array;

  public constructor(size = 512) {
    if ((size & (size - 1)) !== 0 || size < 16) {
      throw new RangeError(`FFT size must be power of two >= 16, got ${size}`);
    }
    this.size = size;
    this.bitRev = new Uint32Array(size);
    this.cosTable = new Float32Array(size / 2);
    this.sinTable = new Float32Array(size / 2);
    this.hannWindow = new Float32Array(size);

    const bits = Math.round(Math.log2(size));
    for (let i = 0; i < size; i++) {
      let rev = 0;
      for (let b = 0; b < bits; b++) {
        rev = (rev << 1) | ((i >> b) & 1);
      }
      this.bitRev[i] = rev;
      this.hannWindow[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (size - 1)));
    }

    for (let k = 0; k < size / 2; k++) {
      const angle = (-2 * Math.PI * k) / size;
      this.cosTable[k] = Math.cos(angle);
      this.sinTable[k] = Math.sin(angle);
    }
  }

  public applyHannWindow(input: Float32Array, outReal: Float32Array, outImag: Float32Array): void {
    for (let i = 0; i < this.size; i++) {
      outReal[i] = input[i]! * this.hannWindow[i]!;
      outImag[i] = 0;
    }
  }

  public transformInPlace(real: Float32Array, imag: Float32Array): void {
    const n = this.size;
    for (let i = 0; i < n; i++) {
      const j = this.bitRev[i]!;
      if (j > i) {
        const tr = real[i]!;
        real[i] = real[j]!;
        real[j] = tr;
        const ti = imag[i]!;
        imag[i] = imag[j]!;
        imag[j] = ti;
      }
    }

    for (let halfSize = 1; halfSize < n; halfSize <<= 1) {
      const step = halfSize << 1;
      const tableStep = n / step;
      for (let group = 0; group < n; group += step) {
        for (let k = 0; k < halfSize; k++) {
          const twIdx = k * tableStep;
          const wr = this.cosTable[twIdx]!;
          const wi = this.sinTable[twIdx]!;

          const evenIdx = group + k;
          const oddIdx = evenIdx + halfSize;
          const or = real[oddIdx]!;
          const oi = imag[oddIdx]!;

          const tr = wr * or - wi * oi;
          const ti = wr * oi + wi * or;

          real[oddIdx] = real[evenIdx]! - tr;
          imag[oddIdx] = imag[evenIdx]! - ti;
          real[evenIdx] = real[evenIdx]! + tr;
          imag[evenIdx] = imag[evenIdx]! + ti;
        }
      }
    }
  }
}

export interface OnsetDetectionResult {
  isOnset: boolean;
  timeSec: number;
  flux: number;
}

export interface SpectralFluxOptions {
  sampleRate: number;
  frameSize?: number;
  minFreqHz?: number;
  maxFreqHz?: number;
  refractorySec?: number;
  thresholdMultiplier?: number;
  minFluxThreshold?: number;
}

/**
 * Half-wave rectified Spectral Flux onset detector (default 512-sample Hann frame).
 * Zero allocations per frame.
 */
export class SpectralFluxOnsetDetector {
  private readonly sampleRate: number;
  private readonly fft: PreallocatedFft;
  private readonly minBin: number;
  private readonly maxBin: number;
  private readonly refractorySec: number;
  private readonly thresholdMultiplier: number;
  private readonly minFluxThreshold: number;

  private readonly real: Float32Array;
  private readonly imag: Float32Array;
  private readonly prevMag: Float32Array;
  private readonly currMag: Float32Array;
  private readonly fluxHistory = new Float32Array(16);

  private historyPos = 0;
  private historyFilled = 0;
  private prevFlux = 0;
  private prevPrevFlux = 0;
  private prevFrameTimeSec = 0;
  private lastOnsetTimeSec = -10;

  public constructor(options: SpectralFluxOptions) {
    const frameSize = options.frameSize ?? 512;
    this.sampleRate = options.sampleRate;
    this.fft = new PreallocatedFft(frameSize);

    const nyquistBins = frameSize / 2;
    const minFreq = options.minFreqHz ?? 70;
    const maxFreq = options.maxFreqHz ?? 4500;
    this.minBin = Math.max(1, Math.floor((minFreq * frameSize) / this.sampleRate));
    this.maxBin = Math.min(nyquistBins - 1, Math.ceil((maxFreq * frameSize) / this.sampleRate));

    this.refractorySec = options.refractorySec ?? 0.09;
    this.thresholdMultiplier = options.thresholdMultiplier ?? 2.5;
    this.minFluxThreshold = options.minFluxThreshold ?? 0.04;

    this.real = new Float32Array(frameSize);
    this.imag = new Float32Array(frameSize);
    this.prevMag = new Float32Array(nyquistBins);
    this.currMag = new Float32Array(nyquistBins);
  }

  public reset(): void {
    this.prevMag.fill(0);
    this.currMag.fill(0);
    this.fluxHistory.fill(0);
    this.historyPos = 0;
    this.historyFilled = 0;
    this.prevFlux = 0;
    this.prevPrevFlux = 0;
    this.prevFrameTimeSec = 0;
    this.lastOnsetTimeSec = -10;
  }

  public processFrame(frame: Float32Array, frameEndTimeSec: number): OnsetDetectionResult {
    this.fft.applyHannWindow(frame, this.real, this.imag);
    this.fft.transformInPlace(this.real, this.imag);

    const norm = 2 / this.fft.size;
    let flux = 0;
    for (let k = this.minBin; k <= this.maxBin; k++) {
      const re = this.real[k]!;
      const im = this.imag[k]!;
      const mag = Math.sqrt(re * re + im * im) * norm;
      this.currMag[k] = mag;
      const diff = mag - this.prevMag[k]!;
      if (diff > 0) {
        flux += diff;
      }
      this.prevMag[k] = mag;
    }

    // Compute adaptive threshold over prior frames
    let meanFlux = 0;
    if (this.historyFilled > 0) {
      let sum = 0;
      for (let i = 0; i < this.historyFilled; i++) {
        sum += this.fluxHistory[i]!;
      }
      meanFlux = sum / this.historyFilled;
    }

    const adaptiveThreshold = Math.max(
      this.minFluxThreshold,
      meanFlux * this.thresholdMultiplier + this.minFluxThreshold * 0.75,
    );

    // 3-point local peak picking on prevFlux so transient peaks trigger cleanly
    const isPeak =
      this.prevFlux >= this.prevPrevFlux &&
      this.prevFlux > flux &&
      this.prevFlux >= adaptiveThreshold &&
      this.prevFrameTimeSec - this.lastOnsetTimeSec >= this.refractorySec;

    this.fluxHistory[this.historyPos] = flux;
    this.historyPos = (this.historyPos + 1) % this.fluxHistory.length;
    if (this.historyFilled < this.fluxHistory.length) {
      this.historyFilled++;
    }

    const detectedTimeSec = this.prevFrameTimeSec;
    const detectedFlux = this.prevFlux;

    this.prevPrevFlux = this.prevFlux;
    this.prevFlux = flux;
    this.prevFrameTimeSec = frameEndTimeSec;

    if (isPeak) {
      this.lastOnsetTimeSec = detectedTimeSec;
      return {
        isOnset: true,
        timeSec: detectedTimeSec,
        flux: detectedFlux,
      };
    }

    return {
      isOnset: false,
      timeSec: frameEndTimeSec,
      flux,
    };
  }
}

/**
 * Suppresses false onset detections caused by speaker metronome click bleed
 * during Play-Along when wired headphones are not in use.
 */
export class MetronomeBlanker {
  private readonly clickTimestamps = new Float64Array(64);
  private writeIdx = 0;
  private count = 0;
  private enabled = true;
  private readonly preWindowSec: number;
  private readonly postWindowSec: number;

  public constructor(preWindowSec = 0.012, postWindowSec = 0.022) {
    this.preWindowSec = preWindowSec;
    this.postWindowSec = postWindowSec;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public recordClick(scheduledTimeSec: number): void {
    this.clickTimestamps[this.writeIdx] = scheduledTimeSec;
    this.writeIdx = (this.writeIdx + 1) % this.clickTimestamps.length;
    if (this.count < this.clickTimestamps.length) {
      this.count++;
    }
  }

  public clear(): void {
    this.clickTimestamps.fill(0);
    this.writeIdx = 0;
    this.count = 0;
  }

  public shouldSuppress(detectedTimeSec: number): boolean {
    if (!this.enabled || this.count === 0) return false;
    for (let i = 0; i < this.count; i++) {
      const dt = detectedTimeSec - this.clickTimestamps[i]!;
      if (dt >= -this.preWindowSec && dt <= this.postWindowSec) {
        return true;
      }
    }
    return false;
  }
}
