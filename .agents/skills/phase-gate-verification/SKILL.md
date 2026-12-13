---
name: phase-gate-verification
description: >-
  Use when auditing completion of a development phase (Phase 0 through Phase 5)
  or verifying Verification Gates and SLAs from docs/PROJECT_PLAN.md before
  advancing to the next phase. (Dùng khi nghiệm thu từng Phase theo Verification
  Gates trong PROJECT_PLAN.md).
---

# Phase Gate Verification

Run this verification checklist before declaring any phase complete in `docs/PROJECT_PLAN.md`. Do not advance to the next phase while a gate criterion fails.

## Gate Checklist by Phase

### Phase 0 — Monorepo Web-First & Fixture Runner
* Workspace packages (`music-core`, `audio-dsp`, `tab-engine`, `platform-adapter`, `apps/web-client`) build cleanly.
* `WebPlatformAdapter` interfaces compile with zero mobile-specific imports in core packages.
* Vitest fixture runner reads a sample `.wav` in `test-fixtures/` into a normalized `Float32Array` PCM buffer alongside its `.json` metadata.

### Phase 1 — Music Core, Fretboard, Unified SoundFont & Metronome
* `music-core` unit tests pass across `tuning`, `capo`, and `leftHanded` combinations.
* Unified `.sf2` SoundFont size is `<= 8 MB`.
* Lookahead Metronome + Count-in 5-minute stability check shows scheduling drift `<= 5 ms` (using `AudioContext.currentTime`).
* Clicking any chord/fret on Canvas/SVG Fretboard renders accurate voicings and triggers clear sample audio.

### Phase 2 — Tab Engine, Starter Pack, A–B Loop, Speed Trainer & Virtual Wait Mode
* Built-in Starter Pack (6–10 lightweight MusicXML/MIDI exercises) + 5 varied `.gp`/`.musicxml`/`.mid` files render without layout errors.
* A–B Loop at `70%` speed + Live Fretboard Sync + Speed Trainer run at `60 fps` without audio drift.
* Wait Mode unlocks reliably via simulated keyboard/MIDI events.

### Phase 3 — Acoustic DSP, Tuner & Monophonic Scoring (v1.0 Gate)
* Automated `test-fixtures/` monophonic suite (including `44.1 kHz`/`48 kHz`, E2/A2 octave traps, and fret buzz) achieves **F1-score $\ge 90\%$**.
* Chromatic Tuner + Quick Pre-Play Tune Check + Calibration Wizard (`audioLatencyMs`, `noiseFloorDb`, Bluetooth warning `> 120 ms`) work end-to-end.
* Play-Along defaults to muting sample guitar track and runs smoothly at `60 fps` on Desktop Web with real acoustic guitar input across Easy/Standard/Strict tiers.

### Phase 4 — Polyphonic Strumming, Drills, Local Progress & Soak Test (v1.1 Gate)
* Real-time CQT/Chromagram recognizes **$\ge 80\%$** of the 8 basic open chords (`C, G, D, A, E, Am, Em, Dm`) in normal room acoustics.
* Strumming Pattern Trainer, 60s Chord Transition Drill, Scale & CAGED Explorer, Self-Review Recording, and Dexie Dashboard + JSON Backup Export/Import (`schemaVersion`) all pass tests.
* **15-Minute Soak Test:** Continuous run shows no linear RAM growth, no audio glitches, and clean teardown on exit.
* Total production bundle size `<= 60 MB`.

### Phase 5 — Capacitor Mobile Packaging (v1.2)
* `apps/mobile-cap` builds Android (and iOS checklist/CI verified) using `CapacitorPlatformAdapter` without modifying `music-core` or `audio-dsp`.
* Calibrated Android hardware round-trip latency achieves `<= 50 ms`.

## Reporting Format

When reporting a Gate audit, explicitly list:
1. **Commands run** (exact build/test/soak commands after the final edit).
2. **Measured numbers** (F1-score, chord %, metronome drift ms, RAM delta, SoundFont MB, bundle MB).
3. **Pass / Fail verdict** and any blocking gaps.
