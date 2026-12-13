import type { DecodedWav } from './types.js';

const RIFF_MAGIC = 0x52494646; // "RIFF"
const WAVE_MAGIC = 0x57415645; // "WAVE"
const FMT_CHUNK = 0x666d7420; // "fmt "
const DATA_CHUNK = 0x64617461; // "data"

const WAVE_FORMAT_PCM = 1;
const WAVE_FORMAT_IEEE_FLOAT = 3;
const WAVE_FORMAT_EXTENSIBLE = 0xfffe;

function toDataView(input: ArrayBuffer | Uint8Array): DataView {
  if (input instanceof ArrayBuffer) {
    return new DataView(input);
  }
  return new DataView(input.buffer, input.byteOffset, input.byteLength);
}

function clampSample(value: number): number {
  if (value > 1) return 1;
  if (value < -1) return -1;
  return value;
}

/**
 * Decode a RIFF/WAVE binary buffer into a mono normalized Float32Array in [-1, 1].
 * Supports 16-bit PCM, 24-bit PCM, and 32-bit IEEE float, safely skipping metadata chunks.
 */
export function decodeWavToFloat32(input: ArrayBuffer | Uint8Array): DecodedWav {
  const view = toDataView(input);
  if (view.byteLength < 44) {
    throw new Error(`Invalid WAV buffer: length ${view.byteLength} is smaller than 44-byte header`);
  }

  if (view.getUint32(0, false) !== RIFF_MAGIC || view.getUint32(8, false) !== WAVE_MAGIC) {
    throw new Error('Invalid WAV header: missing RIFF/WAVE signature');
  }

  let audioFormat = 0;
  let numChannels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let fmtFound = false;
  let dataOffset = -1;
  let dataSize = 0;

  let offset = 12;
  while (offset + 8 <= view.byteLength) {
    const chunkId = view.getUint32(offset, false);
    const chunkSize = view.getUint32(offset + 4, true);
    const payloadOffset = offset + 8;

    if (payloadOffset + chunkSize > view.byteLength) {
      throw new Error(`Truncated WAV chunk at offset ${offset}: expected ${chunkSize} bytes`);
    }

    if (chunkId === FMT_CHUNK) {
      if (chunkSize < 16) {
        throw new Error(`Invalid fmt chunk size: ${chunkSize}`);
      }
      audioFormat = view.getUint16(payloadOffset, true);
      numChannels = view.getUint16(payloadOffset + 2, true);
      sampleRate = view.getUint32(payloadOffset + 4, true);
      bitsPerSample = view.getUint16(payloadOffset + 14, true);

      if (audioFormat === WAVE_FORMAT_EXTENSIBLE && chunkSize >= 40) {
        audioFormat = view.getUint16(payloadOffset + 24, true);
      }
      fmtFound = true;
    } else if (chunkId === DATA_CHUNK) {
      dataOffset = payloadOffset;
      dataSize = chunkSize;
      break;
    }

    // RIFF chunks are word-aligned (even byte boundary)
    offset = payloadOffset + chunkSize + (chunkSize % 2);
  }

  if (!fmtFound || dataOffset < 0) {
    throw new Error('Invalid WAV file: missing fmt or data chunk');
  }
  if (numChannels <= 0 || sampleRate <= 0) {
    throw new Error(`Invalid WAV metadata: channels=${numChannels}, sampleRate=${sampleRate}`);
  }

  const bytesPerSample = bitsPerSample / 8;
  if (!Number.isInteger(bytesPerSample) || bytesPerSample <= 0) {
    throw new Error(`Unsupported bitsPerSample: ${bitsPerSample}`);
  }

  const frameByteStride = bytesPerSample * numChannels;
  const totalFrames = Math.floor(dataSize / frameByteStride);
  const samples = new Float32Array(totalFrames);

  for (let frame = 0; frame < totalFrames; frame++) {
    let monoSum = 0;
    for (let ch = 0; ch < numChannels; ch++) {
      const samplePos = dataOffset + frame * frameByteStride + ch * bytesPerSample;
      let val = 0;

      if (audioFormat === WAVE_FORMAT_PCM && bitsPerSample === 16) {
        val = view.getInt16(samplePos, true) / 32768;
      } else if (audioFormat === WAVE_FORMAT_PCM && bitsPerSample === 24) {
        const b0 = view.getUint8(samplePos);
        const b1 = view.getUint8(samplePos + 1);
        const b2 = view.getUint8(samplePos + 2);
        let signed = b0 | (b1 << 8) | (b2 << 16);
        if (signed & 0x800000) {
          signed |= ~0xffffff;
        }
        val = signed / 8388608;
      } else if (audioFormat === WAVE_FORMAT_IEEE_FLOAT && bitsPerSample === 32) {
        val = view.getFloat32(samplePos, true);
      } else {
        throw new Error(`Unsupported WAV format=${audioFormat}, bitsPerSample=${bitsPerSample}`);
      }

      monoSum += val;
    }
    samples[frame] = clampSample(monoSum / numChannels);
  }

  return {
    sampleRate,
    numChannels,
    bitsPerSample,
    samples,
    durationSec: totalFrames / sampleRate,
  };
}

/**
 * Encode a mono Float32Array [-1, 1] into a standard 16-bit PCM RIFF/WAVE binary buffer.
 */
export function encodeFloat32ToWav16(samples: Float32Array, sampleRate: number): Uint8Array {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new RangeError(`Invalid sampleRate: ${sampleRate}`);
  }

  const dataByteLength = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  view.setUint32(0, RIFF_MAGIC, false);
  view.setUint32(4, 36 + dataByteLength, true);
  view.setUint32(8, WAVE_MAGIC, false);
  view.setUint32(12, FMT_CHUNK, false);
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, WAVE_FORMAT_PCM, true);
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, Math.round(sampleRate), true);
  view.setUint32(28, Math.round(sampleRate) * 2, true); // byteRate
  view.setUint16(32, 2, true); // blockAlign
  view.setUint16(34, 16, true); // bitsPerSample
  view.setUint32(36, DATA_CHUNK, false);
  view.setUint32(40, dataByteLength, true);

  for (let i = 0; i < samples.length; i++) {
    const s = clampSample(samples[i]);
    const pcm16 = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
    view.setInt16(44 + i * 2, pcm16, true);
  }

  return new Uint8Array(buffer);
}

/**
 * Compute Root Mean Square amplitude over a slice of samples.
 */
export function computeRms(
  samples: Float32Array,
  startIndex = 0,
  endIndex = samples.length,
): number {
  const start = Math.max(0, startIndex);
  const end = Math.min(samples.length, endIndex);
  const count = end - start;
  if (count <= 0) {
    return 0;
  }

  let sumSquares = 0;
  for (let i = start; i < end; i++) {
    const s = samples[i];
    sumSquares += s * s;
  }
  return Math.sqrt(sumSquares / count);
}

/**
 * Convert linear RMS amplitude into dBFS (clamped at -120 dB floor).
 */
export function rmsToDb(rms: number): number {
  if (rms <= 1e-6) {
    return -120;
  }
  return 20 * Math.log10(rms);
}
