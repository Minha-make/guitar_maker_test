---
name: audio-fixture-testing
description: >-
  Use when creating, updating, or running automated audio DSP unit and
  regression tests using .wav files and .json ground-truth labels in
  test-fixtures/ for onset accuracy, monophonic pitch F1-score, octave-error
  guards, fret-buzz tolerance, or open-chord recognition. (Dùng khi tạo hoặc
  chạy test tự động bằng file .wav + .json trong test-fixtures/).
---

# Audio Fixture Testing

Use this workflow to validate any DSP algorithm or threshold change objectively against deterministic `.wav` + `.json` ground-truth fixtures instead of manual guessing.

## 1. Fixture Structure (`test-fixtures/`)

Keep paired files with matching basenames:

```text
test-fixtures/
├── monophonic/
│   ├── clean-scale-48k.wav
│   ├── clean-scale-48k.json
│   ├── low-strings-octave-trap-44k.wav
│   ├── low-strings-octave-trap-44k.json
│   ├── fret-buzz-beginner.wav
│   └── fret-buzz-beginner.json
└── chords/
    ├── open-chords-8set.wav
    └── open-chords-8set.json
```

### Ground-Truth `.json` Schema

```json
{
  "fixtureId": "low-strings-octave-trap-44k",
  "sampleRate": 44100,
  "instrument": "acoustic-steel",
  "tuning": [40, 45, 50, 55, 59, 64],
  "capo": 0,
  "events": [
    {
      "onsetSec": 0.50,
      "durationSec": 0.90,
      "type": "note",
      "midi": 40,
      "label": "E2"
    }
  ]
}
```

For chord fixtures, set `"type": "chord"`, `"chord": "Am"`, and `"midiNotes": [45, 52, 57, 60, 64]`.

## 2. Required Test Coverage

Include fixtures covering all four acoustic scenarios before signing off on Phase 3 / Phase 4:

1. **Multi-sample-rate validation:** Fixtures at both `44100 Hz` and `48000 Hz`.
2. **Octave-error traps:** Sustained and plucked `E2` (`82.41 Hz`) and `A2` (`110 Hz`) acoustic notes where the 2nd harmonic is strong.
3. **Fret buzz & beginner imperfections:** Slight pitch drift (`±35–50 cents`) and high-frequency fret rattle tested across all 3 difficulty tiers (`easy`, `standard`, `strict`).
4. **Open chords (Phase 4):** `C, G, D, A, E, Am, Em, Dm` in normal room acoustics.

## 3. Running & Evaluating Benchmarks

1. Decode `.wav` fixtures to normalized `Float32Array` PCM and stream frames through the exact same pure DSP pipeline used by the Worker (using the fixture's `sampleRate`).
2. Compute and report:
   * **Monophonic F1-score** (onset within tier tolerance AND pitch within `±50 cents` / tier tolerance).
   * **Octave Error Rate** (percentage of frames/notes off by `±12` semitones).
   * **Timing MAE (ms)** between predicted onset and `onsetSec`.
   * **Open-Chord Accuracy (%)** across the 8 basic open chords.
3. **Pass Criteria:**
   * Phase 3 Gate: Monophonic **F1-score $\ge 90\%$**.
   * Phase 4 Gate: Open-chord accuracy **$\ge 80\%$**.

## 4. Verification Step

Never finish a task that modifies `packages/audio-dsp` or `packages/music-core` scoring tolerances without running the Vitest fixture suite and reporting exact F1/accuracy numbers from the run output.
