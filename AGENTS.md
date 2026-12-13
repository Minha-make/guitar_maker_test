# Acoustic Guitar Learning App — Project Guide

This workspace builds a **100% offline/local-first Acoustic Guitar Learning App** using a **Web-first Monorepo** (`apps/web-client`), engineered for future Capacitor Mobile packaging (`apps/mobile-cap` in Phase 5).

Read the master plan before making architectural decisions: [docs/PROJECT_PLAN.md](docs/PROJECT_PLAN.md).

## Monorepo Package Boundaries

| Package / Directory | Responsibility | Strict Dependency Rule |
| --- | --- | --- |
| `packages/music-core` | Pure TS music theory (`tonal`), Fretboard Solver (`tuning`, `capo`, `leftHanded`), Scale/CAGED, 3-tier Scoring Engine, Wait-Mode & Speed Trainer FSMs | **Zero** DOM, React, Web Audio, or Capacitor imports |
| `packages/audio-dsp` | `AudioWorklet`, `AudioRingTransport` (SAB + `MessagePort` fallback), HPF, Noise Gate, Spectral Flux Onset, YIN/MPM + Octave Guard, CQT/Chromagram | **Zero** React or UI component imports |
| `packages/tab-engine` | `alphaTab` wrapper, Unified SoundFont (`AlphaSynth`), Single Master Clock, Count-in, A–B Loop, Speed Trainer hook, Live Fretboard Sync | Shares the single `AudioContext` master clock; no duplicate synth |
| `packages/platform-adapter` | Interfaces & implementations for File I/O, Mic Permissions, Audio Session, Local Storage/IndexedDB, Backup Export/Import, Self-Review Recording | `WebPlatformAdapter` in v1.0; keeps domain code platform-agnostic |
| `apps/web-client` | React + TypeScript + Vite UI, Canvas/SVG Fretboard, Tuner, Calibration Wizard, Starter Pack assets | Owns UI only; **no** DSP math or music theory logic inside components |
| `test-fixtures/` | `.wav` audio recordings + `.json` ground-truth labels for automated DSP regression | Required for every pitch/onset/chord change |

## Top 7 Non-Negotiable Rules

1. **Two Clocks Lookahead Only:** Never use `setInterval` or `setTimeout` directly for metronome beats, count-in clicks, or scoring timestamps. Schedule against `AudioContext.currentTime` (~100 ms lookahead, ~25 ms scheduler tick).
2. **Off-Main-Thread DSP:** Never run FFT, YIN/MPM, Onset, CQT/Chromagram, or audio frame loops on the React Main Thread. Always capture in `AudioWorklet` and analyze in a `Web Worker`.
3. **Dynamic Sample Rate:** Read `AudioContext.sampleRate` dynamically (44.1 kHz, 48 kHz, 96 kHz). Never hardcode `44100`.
4. **Zero-Allocation Audio Hot Path:** Pre-allocate and reuse `Float32Array` buffers in `AudioWorklet` and DSP `Web Worker`. Never push 30–60 Hz audio/pitch streams into React/Zustand state—update Canvas/SVG via refs and `requestAnimationFrame`.
5. **Parameterized Guitar State Everywhere:** All fretboard, chord, scale, and scoring logic must accept `tuning: number[]`, `capo: number`, and `leftHanded: boolean`. Never hardcode standard E-A-D-G-B-E.
6. **Mandatory Resource Cleanup:** Every screen or engine wrapper must dispose `AudioContext` nodes, `MediaStream` tracks, `AudioWorkletNode`, `Worker`, `alphaTab` instances, `requestAnimationFrame` loops, and Blob URLs on unmount/navigation.
7. **Verification Gate & Fixtures First:** Any change to pitch, onset, or chord detection requires passing `.wav` + `.json` fixture benchmarks (`test-fixtures/`). Follow the active phase gate in [docs/PROJECT_PLAN.md](docs/PROJECT_PLAN.md).

## Modular Rules & Skills

* Detailed rules live in `.agents/rules/audio-dsp-invariants.md` and `.agents/rules/architecture-and-boundaries.md`.
* Specialized runbooks live in `.agents/skills/`: `acoustic-dsp-pipeline`, `audio-fixture-testing`, `alphatab-sync-engine`, and `phase-gate-verification`.
