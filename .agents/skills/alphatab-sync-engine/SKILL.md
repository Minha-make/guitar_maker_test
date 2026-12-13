---
name: alphatab-sync-engine
description: >-
  Use when integrating or modifying packages/tab-engine, alphaTab score
  rendering (.gp, .musicxml, .mid), unified SoundFont playback, Single Master
  Clock synchronization, Count-in, A-B Loop, Speed Trainer, Live Fretboard
  Sync, or Wait Mode / Play-Along Mode state machines. (Dùng khi làm việc với
  alphaTab, SoundFont, đồng bộ cần đàn, A-B Loop, Speed Trainer và Wait Mode).
---

# alphaTab Sync Engine

Follow this procedure when building or modifying `packages/tab-engine` and its integration with `packages/music-core` and `apps/web-client`.

## 1. Single Master Clock & Unified SoundFont

1. **One SoundFont Only:** Load a single trimmed `.sf2` file (`<= 8 MB`, target `3–5 MB`) containing Acoustic Nylon, Acoustic Steel, Clean Electric, and Percussion/Metronome.
2. **One Master Clock:** Anchor score cursor position, count-in clicks, metronome beats, and scoring reference timestamps to the shared `AudioContext.currentTime` clock. Never spin up a parallel `setInterval` or separate synth `AudioContext`.

## 2. Score Loading, Capo & Tuning Propagation

1. Support `.gp` (Guitar Pro), `.musicxml`, and `.mid` inputs from both user uploads and the Built-in Starter Pack.
2. Extract track tuning and capo metadata from the parsed score (or user overrides) and propagate `tuning: number[]` and `capo: number` to `packages/music-core` so Live Fretboard Sync and scoring remain aligned.

## 3. Acoustic Play-Along Defaults & Count-in

1. **Count-in:** Before playback starts in practice modes, schedule 1–2 bars of Lookahead metronome clicks (plus visual beat indicator) before advancing the score cursor to bar 1.
2. **Acoustic Bleed Protection:** When entering microphone-scored **Play-Along Mode**, default to muting the sample guitar track (`alphaTab` track volume/mute) while keeping percussion/metronome active.

## 4. A–B Loop, Speed Trainer & Live Fretboard Sync

1. **A–B Loop & Tempo:** Support `50%–125%` playback speed without pitch shifting.
2. **Speed Trainer FSM (`music-core`):**
   * Configure `startPct`, `targetPct`, `stepPct` (e.g., `+5%`), and `passThresholdPct` (default `85%`).
   * At each loop wrap from B back to A, evaluate loop accuracy; if `accuracy >= passThresholdPct`, increment speed up to `targetPct`.
3. **Live Fretboard Sync:** Emit active beat/note string-fret positions to a ref-backed canvas/SVG controller so the interactive fretboard highlights played frets at `60 fps` (respecting `leftHanded`, `tuning`, and `capo`).

## 5. Wait Mode State Machine (`music-core`)

1. Lock playback/cursor advancement at the active target note or chord event.
2. Require `3–5` consecutive valid analysis frames matching the target pitch/chord (using the active difficulty tier tolerance) before unlocking and advancing to the next event.
3. Verify Wait Mode transitions first using deterministic virtual keyboard/MIDI test events (Phase 2) before wiring live mic input (Phase 3).

## 6. Verification Checklist

* Test loading 5+ varied `.gp`/`.musicxml`/`.mid` scores + Starter Pack without layout glitches.
* Verify `60 fps` cursor & Live Fretboard updates during A–B Loop at `70%` speed.
* Confirm `alphaTab` API instance and audio nodes are destroyed cleanly on unmount.
