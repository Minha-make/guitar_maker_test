---
description: Strict invariants for Web Audio, AudioWorklet, Web Worker DSP, acoustic bleed protection, and fixture testing in packages/audio-dsp.
---

# Audio & DSP Invariants

Apply these rules whenever creating, editing, or reviewing code in `packages/audio-dsp` or any Web Audio scheduling/capture path.

## 1. Timing & Master Clock

* **Ban JS Timers for Musical Time:** Never use `setInterval` or `setTimeout` to play metronome clicks, count-in beats, or compute note hit timestamps.
* **Lookahead Scheduling:** Use the Two Clocks pattern—a lightweight ~25 ms scheduler tick looking ~100 ms ahead to enqueue events directly on `AudioContext.currentTime`.
* **Single Master Clock:** Share the primary `AudioContext.currentTime` with `packages/tab-engine` (`alphaTab` / `AlphaSynth`). Do not create independent audio clocks for metronome vs. score playback.

## 2. Threading & Transport

* **Zero DSP on Main Thread:** All sample processing runs in `AudioWorklet` (capture + pre-filtering) and a dedicated `Web Worker` (onset, pitch, chromagram).
* **AudioRingTransport Abstraction:**
  * Prefer `SharedArrayBuffer` ring buffer when `crossOriginIsolated === true`.
  * Automatically fall back to a direct `MessagePort` channel between `AudioWorkletProcessor` and the DSP `Web Worker` (never relay audio frames through the Main Thread).
* **Zero-GC Hot Path:** Pre-allocate `Float32Array` frame buffers and ring storage at initialization. Do not allocate arrays, objects, or closures inside `process()` or per-hop analysis loops.

## 3. Acoustic Capture & Pre-Processing

* **Disable Voice Processing:** Request mic access with `echoCancellation: false`, `noiseSuppression: false`, and `autoGainControl: false` so acoustic guitar transients and harmonics are preserved.
* **Dynamic Sample Rate:** Derive all window sizes, filter coefficients, bin mappings, and lag bounds from the live `AudioContext.sampleRate`. Never hardcode `44100`.
* **Pre-Filtering:** Apply a High-Pass Filter around `70 Hz` (below standard E2 at `82.41 Hz`) and an adaptive RMS Noise Gate calibrated from `noise_floor_db`.

## 4. Dual-Window Analysis & Acoustic Challenges

* **Dual-Window Monophonic Strategy:**
  * **Onset:** Compute Spectral Flux on a short `512-sample` Hann-windowed frame (~10–12 ms) with 75% overlap to timestamp `t_detected` accurately.
  * **Pitch:** Run YIN or MPM on a `2048-sample` window (hop `256–512`) so low strings (E2 `82.41 Hz`) span $\ge 2$ full periods; associate pitch with the onset timestamp.
* **Octave-Error Guard:** Acoustic steel/nylon strings produce strong 2nd harmonics on strings 5 and 6 (A2, E2). Include sub-harmonic / octave validation in YIN/MPM so E2 is not misclassified as E3.
* **Polyphonic Strategy (v1.1):** Real-time chord recognition uses CQT/Chromagram (12 pitch classes) + Bass-weighted Chord Template Matching in the Worker. Do **not** run Basic Pitch (ONNX/TF.js) in the real-time streaming loop.
* **Latency Compensation & MIDI Formula:**
  * Compensate timestamps with `t_actual = t_detected - (audioLatencyMs / 1000)`.
  * Convert frequency to MIDI/cents with `m = 69 + 12 * Math.log2(f / 440)`.

## 5. Acoustic Bleed & Hardware Safeguards

* **Play-Along Bleed Mitigation:** Default to muting the sample guitar track in `alphaTab` during microphone-scored Play-Along. Keep metronome clicks short (`< 15 ms`) and apply a Metronome Blanking window around scheduled click times when headphones are not guaranteed.
* **Headphone & Bluetooth Guidance:** Prompt users to wear wired headphones for Play-Along and surface a clear warning if calibrated latency indicates Bluetooth (`> 120 ms`).

## 6. Mandatory Verification

* Every modification to onset, pitch, octave-error guard, or chord recognition must include or pass `.wav` + `.json` ground-truth tests in `test-fixtures/`.
* Always verify `AudioContext`, `MediaStream`, `AudioWorkletNode`, and `Worker` termination on teardown.
