/** 4 x 32-bit header words = 16 bytes: [writeIdx, readIdx, overflowCount, reserved] */
export const SHARED_RING_HEADER_BYTES = 16;

const HEADER_WRITE_IDX = 0;
const HEADER_READ_IDX = 1;
const HEADER_OVERFLOW_IDX = 2;

function isPowerOfTwo(n: number): boolean {
  return Number.isInteger(n) && n > 0 && (n & (n - 1)) === 0;
}

/**
 * Lock-free Single-Producer Single-Consumer (SPSC) ring buffer backed by SharedArrayBuffer.
 * Capacity must be a power of two for bitwise index wrapping.
 */
export class SharedRingBuffer {
  private readonly control: Int32Array;
  private readonly data: Float32Array;
  private readonly mask: number;

  public constructor(buffer: SharedArrayBuffer) {
    const capacity = (buffer.byteLength - SHARED_RING_HEADER_BYTES) / Float32Array.BYTES_PER_ELEMENT;
    if (!isPowerOfTwo(capacity)) {
      throw new RangeError(
        `SharedRingBuffer sample capacity must be a power of 2, got ${capacity}`,
      );
    }
    this.control = new Int32Array(buffer, 0, 4);
    this.data = new Float32Array(buffer, SHARED_RING_HEADER_BYTES, capacity);
    this.mask = capacity - 1;
  }

  public static createSharedArrayBuffer(capacitySamples = 16384): SharedArrayBuffer {
    if (!isPowerOfTwo(capacitySamples)) {
      throw new RangeError(`Capacity must be power of two, got ${capacitySamples}`);
    }
    if (typeof SharedArrayBuffer === 'undefined') {
      throw new Error('SharedArrayBuffer is unavailable in this runtime');
    }
    return new SharedArrayBuffer(
      SHARED_RING_HEADER_BYTES + capacitySamples * Float32Array.BYTES_PER_ELEMENT,
    );
  }

  public get capacity(): number {
    return this.data.length;
  }

  public availableRead(): number {
    const w = Atomics.load(this.control, HEADER_WRITE_IDX);
    const r = Atomics.load(this.control, HEADER_READ_IDX);
    return (w - r) >>> 0;
  }

  public getOverflowCount(): number {
    return Atomics.load(this.control, HEADER_OVERFLOW_IDX);
  }

  public push(input: Float32Array): number {
    const w = Atomics.load(this.control, HEADER_WRITE_IDX);
    const r = Atomics.load(this.control, HEADER_READ_IDX);
    const used = (w - r) >>> 0;
    const free = this.data.length - used;

    if (input.length > free) {
      Atomics.add(this.control, HEADER_OVERFLOW_IDX, 1);
      return 0;
    }

    for (let i = 0; i < input.length; i++) {
      this.data[(w + i) & this.mask] = input[i]!;
    }

    Atomics.store(this.control, HEADER_WRITE_IDX, (w + input.length) | 0);
    return input.length;
  }

  public pull(target: Float32Array): number {
    const w = Atomics.load(this.control, HEADER_WRITE_IDX);
    const r = Atomics.load(this.control, HEADER_READ_IDX);
    const available = (w - r) >>> 0;
    if (available < target.length) {
      return 0;
    }

    for (let i = 0; i < target.length; i++) {
      target[i] = this.data[(r + i) & this.mask]!;
    }

    Atomics.store(this.control, HEADER_READ_IDX, (r + target.length) | 0);
    return target.length;
  }

  public pullUpTo(target: Float32Array): number {
    const w = Atomics.load(this.control, HEADER_WRITE_IDX);
    const r = Atomics.load(this.control, HEADER_READ_IDX);
    const available = (w - r) >>> 0;
    const count = Math.min(available, target.length);
    if (count === 0) return 0;

    for (let i = 0; i < count; i++) {
      target[i] = this.data[(r + i) & this.mask]!;
    }

    Atomics.store(this.control, HEADER_READ_IDX, (r + count) | 0);
    return count;
  }
}

/**
 * Zero-allocation sliding window ring buffer for Worker and test-fixture analysis.
 */
export class LocalRingBuffer {
  private readonly buffer: Float32Array;
  private writePos = 0;
  private filled = 0;

  public constructor(capacity: number) {
    if (!Number.isInteger(capacity) || capacity <= 0) {
      throw new RangeError(`LocalRingBuffer capacity must be > 0, got ${capacity}`);
    }
    this.buffer = new Float32Array(capacity);
  }

  public get capacity(): number {
    return this.buffer.length;
  }

  public isFull(): boolean {
    return this.filled >= this.buffer.length;
  }

  public reset(): void {
    this.buffer.fill(0);
    this.writePos = 0;
    this.filled = 0;
  }

  public pushSample(sample: number): void {
    this.buffer[this.writePos] = sample;
    this.writePos = (this.writePos + 1) % this.buffer.length;
    if (this.filled < this.buffer.length) {
      this.filled++;
    }
  }

  public pushChunk(samples: Float32Array, length = samples.length): void {
    const cap = this.buffer.length;
    for (let i = 0; i < length; i++) {
      this.buffer[this.writePos] = samples[i]!;
      this.writePos = (this.writePos + 1) % cap;
    }
    this.filled = Math.min(cap, this.filled + length);
  }

  /**
   * Copy the most recent `target.length` samples in chronological order into `target`
   * without allocating.
   */
  public copyLatest(target: Float32Array): boolean {
    if (target.length > this.filled) {
      return false;
    }
    const cap = this.buffer.length;
    let readPos = (this.writePos - target.length + cap) % cap;
    for (let i = 0; i < target.length; i++) {
      target[i] = this.buffer[readPos]!;
      readPos = (readPos + 1) % cap;
    }
    return true;
  }
}
