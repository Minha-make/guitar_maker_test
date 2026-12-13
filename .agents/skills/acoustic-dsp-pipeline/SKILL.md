---
name: acoustic-dsp-pipeline
description: >-
  Use when implementing, modifying, or debugging packages/audio-dsp, including
  AudioWorklet capture, AudioRingTransport (SharedArrayBuffer or MessagePort
  fallback), High-Pass Filter, Noise Gate, Spectral Flux onset detection,
  YIN/MPM monophonic pitch detection, octave-error suppression, CQT/Chromagram
  chord recognition, Metronome Blanking, or the Audio Latency Calibration Wizard.
  (Dùng khi xây dựng hoặc gỡ lỗi pipeline xử lý âm thanh Acoustic qua micro).
---

# Acoustic DSP Pipeline

Follow this runbook whenever working on real-time microphone capture, pitch/onset extraction, chord recognition, or latency calibration in `packages/audio-dsp`.

## 1. Capture & Transport Architecture

1. **Microphone Constraints:** Request `getUserMedia` with:
   * `echoCancellation: false`
   * `noiseSuppression: false`
   * `autoGainControl: false`
2. **Dynamic Sample Rate:** Read `audioContext.sampleRate` at initialization (typically `44100` or `48000`) and pass it to both the `AudioWorkletNode` and DSP `Web Worker`. Never hardcode `44100`.
3. **AudioRingTransport:**
   * If `globalThis.crossOriginIsolated` is `true` and `SharedArrayBuffer` is available, allocate a lock-free ring buffer shared between `AudioWorklet` and `Web Worker`.
   * Otherwise, attach a `MessageChannel` (`port1` to `AudioWorkletNode`, `port2` transferred to `Web Worker`) so frames flow directly **Worklet ↔ Worker** without touching the Main Thread.
   * Reuse pre-allocated `Float32Array` chunks to prevent GC spikes.

## 2. Acoustic Pre-Processing (Worklet / Worker Entry)

1. **High-Pass Filter (~70 Hz):** Attenuate sub-70 Hz rumble (AC hum, desk thumps, wind) while preserving standard E2 (`82.41 Hz`) and Drop D (`73.42 Hz`) fundamentals.
2. **Adaptive Noise Gate:** Compare frame RMS energy against the calibrated `noiseFloorDb` from `device_profiles` (plus configurable margin). Mark sub-threshold frames as silence (`clarity = 0`).

## 3. Dual-Window Analysis (Worker)

1. **Onset Detection (512-sample frame, Hann window, 75% overlap / hop 128):**
   * Compute half-wave rectified Spectral Flux to detect pluck transients (`t_detected` in `AudioContext` clock seconds).
   * **Metronome Blanking:** If Play-Along uses speakers and `t_detected` falls inside the narrow blanking window around a scheduled metronome click without harmonic guitar sustain, suppress the false trigger.
2. **Monophonic Pitch (2048-sample frame, hop 256–512):**
   * Run **YIN** or **MPM** to cover $\ge 2$ periods of low E2 (`82.41 Hz`).
   * **Octave-Error Guard:** Check sub-harmonic lag candidates (`2 * tau`) on low acoustic strings (E2, A2, D3) where the 2nd harmonic can exceed the fundamental amplitude.
   * Convert frequency $f_0$ to MIDI & cents:
     ```ts
     const midiFloat = 69 + 12 * Math.log2(f0 / 440);
     const midiNote = Math.round(midiFloat);
     const cents = (midiFloat - midiNote) * 100;
     ```
3. **Polyphonic Real-Time Path (v1.1 — CQT / Chromagram):**
   * Compute a 12-bin Chromagram across guitar range (E2–E5) and score against bass-weighted chord templates (prioritizing the expected bass root).
   * Do **not** run Basic Pitch (ONNX/TF.js) inside the real-time streaming worker.

## 4. Calibration & Compensation

1. **Latency Compensation:** `t_actual = t_detected - (audioLatencyMs / 1000)`.
2. **Calibration Wizard:** Measure `noiseFloorDb` during 1–2 seconds of room silence, then measure round-trip loopback click latency (`audioLatencyMs`). Surface a Bluetooth warning if `audioLatencyMs > 120`.

## 5. Validation Checklist

* Run `packages/audio-dsp` unit tests and `.wav` fixture benchmarks (see `audio-fixture-testing`).
* Confirm zero React/DOM imports in `packages/audio-dsp`.
* Confirm `AudioContext`, `MediaStream`, `AudioWorkletNode`, and `Worker` are cleanly disposed on stop/unmount.
