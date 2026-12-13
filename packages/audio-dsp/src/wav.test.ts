import { describe, expect, it } from 'vitest';
import {
  computeRms,
  decodeWavToFloat32,
  encodeFloat32ToWav16,
  rmsToDb,
} from './index.js';

describe('@guitar/audio-dsp WAV codec & RMS', () => {
  it.each([44100, 48000])('round-trips 16-bit mono WAV at %i Hz', (sampleRate) => {
    const length = Math.floor(sampleRate * 0.1);
    const input = new Float32Array(length);
    for (let i = 0; i < length; i++) {
      input[i] = 0.5 * Math.sin((2 * Math.PI * 110 * i) / sampleRate);
    }

    const encoded = encodeFloat32ToWav16(input, sampleRate);
    const decoded = decodeWavToFloat32(encoded);

    expect(decoded.sampleRate).toBe(sampleRate);
    expect(decoded.numChannels).toBe(1);
    expect(decoded.bitsPerSample).toBe(16);
    expect(decoded.samples.length).toBe(length);
    expect(decoded.durationSec).toBeCloseTo(0.1, 4);

    for (let i = 0; i < length; i++) {
      expect(decoded.samples[i]).toBeCloseTo(input[i], 3);
    }
  });

  it('skips non-audio RIFF metadata chunks before reading data', () => {
    const base = encodeFloat32ToWav16(new Float32Array([0.25, -0.25]), 48000);
    const junkChunk = new Uint8Array(12);
    const junkView = new DataView(junkChunk.buffer);
    // "JUNK" + 4-byte payload
    junkView.setUint32(0, 0x4a554e4b, false);
    junkView.setUint32(4, 4, true);

    const combined = new Uint8Array(base.length + junkChunk.length);
    combined.set(base.slice(0, 36), 0);
    combined.set(junkChunk, 36);
    combined.set(base.slice(36), 36 + junkChunk.length);
    new DataView(combined.buffer).setUint32(4, combined.length - 8, true);

    const decoded = decodeWavToFloat32(combined);
    expect(decoded.sampleRate).toBe(48000);
    expect(decoded.samples.length).toBe(2);
    expect(decoded.samples[0]).toBeCloseTo(0.25, 3);
    expect(decoded.samples[1]).toBeCloseTo(-0.25, 3);
  });

  it('rejects invalid WAV headers', () => {
    expect(() => decodeWavToFloat32(new Uint8Array(16))).toThrow();
    const bad = new Uint8Array(44);
    expect(() => decodeWavToFloat32(bad)).toThrow(/RIFF\/WAVE/);
  });

  it('computes RMS and dBFS accurately', () => {
    const silent = new Float32Array(100);
    expect(computeRms(silent)).toBe(0);
    expect(rmsToDb(0)).toBe(-120);

    const dc = new Float32Array(100).fill(0.5);
    expect(computeRms(dc)).toBeCloseTo(0.5, 5);
    expect(rmsToDb(0.5)).toBeCloseTo(-6.0206, 3);
  });
});
