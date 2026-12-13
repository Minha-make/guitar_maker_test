---
description: Monorepo dependency boundaries, Unified SoundFont, PlatformAdapter portability, parameterized music-core, and 60 fps UI rules.
---

# Architecture, Package Boundaries & UI Performance

Apply these rules across all packages and apps in `guitar_nopro`.

## 1. Package Dependency Boundaries (DAG)

* `packages/music-core` must stay **100% pure TypeScript**: no `window`, `document`, React, `AudioContext`, `alphaTab`, or Capacitor imports. All music theory (`tonal`), fretboard math, chord/scale definitions, scoring tolerances, Wait-Mode FSM, and Speed Trainer FSM belong here.
* `packages/audio-dsp` may import pure types/constants from `music-core`, but must **never** import React or UI components.
* `packages/tab-engine` wraps `alphaTab` and coordinates playback/cursor events; it must **never** contain React JSX or raw mic DSP algorithms.
* `packages/platform-adapter` defines clean async interfaces for file open/save, mic permission, audio session hints, IndexedDB/local persistence, JSON backup export/import, and self-review audio recording. UI/domain layers talk to `PlatformAdapter`, never directly to Capacitor or raw browser quirks where portability matters.
* `apps/web-client` handles presentation, user controls, and Canvas/SVG rendering. **Never** embed DSP math or music-theory calculations inside React components or Zustand stores.

## 2. Unified SoundFont & Single Master Clock

* Use **one trimmed `.sf2` SoundFont (`<= 8 MB`, target `3–5 MB`)** containing Acoustic Nylon, Acoustic Steel, Clean Electric, and Percussion/Metronome.
* Do not bundle a second SoundFont or run an independent Web Audio synthesizer clock alongside `alphaTab` (`AlphaSynth`). Fretboard previews, metronome clicks, count-in, and score playback must stay synchronized to the Single Master Clock.

## 3. Parameterized Guitar State (`tuning`, `capo`, `leftHanded`)

* Every fretboard layout, chord voicing resolver, scale/CAGED overlay, and scoring note mapper must take explicit `tuning: number[]` (MIDI pitches low-to-high), `capo: number` (`0–12`), and `leftHanded: boolean`.
* Never hardcode standard 6-string tuning `[40, 45, 50, 55, 59, 64]` inside UI or scoring logic; read it from the active song/exercise profile with Standard tuning as default.

## 4. 60 FPS UI & Memory Lifecycle

* **Keep High-Frequency Data Out of React State:** Do not dispatch Zustand updates or `setState` at 30–60 Hz for tuner needles, VU meters, cursor interpolation, or live pitch trails. Store high-frequency telemetry in mutable refs/typed buffers and draw directly in `requestAnimationFrame` Canvas/SVG loops.
* **Bundle Budget:** Keep total app bundle `<= 60 MB`. Keep Built-in Starter Pack exercises as lightweight MusicXML/MIDI files.
* **Strict Lifecycle Cleanup:** On route change, exercise exit, or component unmount, cancel `requestAnimationFrame`, destroy `alphaTab` API instances, stop `MediaStream` tracks, close/disconnect audio nodes, terminate `Worker`s, and revoke any `URL.createObjectURL` blobs.
