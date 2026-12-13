import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT_DIR = resolve(import.meta.dirname, '..');
const MONO_DIR = resolve(ROOT_DIR, 'test-fixtures/monophonic');

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function encodeWav16(samples, sampleRate) {
  const dataByteLength = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  view.setUint32(0, 0x52494646, false); // RIFF
  view.setUint32(4, 36 + dataByteLength, true);
  view.setUint32(8, 0x57415645, false); // WAVE
  view.setUint32(12, 0x666d7420, false); // fmt
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(36, 0x64617461, false); // data
  view.setUint32(40, dataByteLength, true);

  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, s < 0 ? Math.round(s * 32768) : Math.round(s * 32767), true);
  }

  return new Uint8Array(buffer);
}

function synthesizePluckedNote(
  samples,
  sampleRate,
  onsetSec,
  durationSec,
  freqHz,
  harmonicWeights,
  options = {},
) {
  const start = Math.floor(onsetSec * sampleRate);
  const length = Math.floor(durationSec * sampleRate);
  const attackSamples = Math.max(1, Math.floor(0.004 * sampleRate));
  const centsOffset = options.centsOffset ?? 0;
  const effectiveFreq = freqHz * Math.pow(2, centsOffset / 1200);
  const buzzLevel = options.buzzLevel ?? 0;

  // Deterministic LCG PRNG for reproducible fret-buzz high-frequency rattle
  let seed = 1337 + start;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  for (let n = 0; n < length; n++) {
    const idx = start + n;
    if (idx >= samples.length) break;

    const t = n / sampleRate;
    const attack = n < attackSamples ? n / attackSamples : 1;
    const env = attack * Math.exp(-3.2 * t);

    let wave = 0;
    let weightSum = 0;
    for (let h = 0; h < harmonicWeights.length; h++) {
      const w = harmonicWeights[h];
      const harmonicNumber = h + 1;
      const harmonicDecay = Math.exp(-0.8 * h * t);
      wave += w * harmonicDecay * Math.sin(2 * Math.PI * effectiveFreq * harmonicNumber * t);
      weightSum += w;
    }

    let sample = 0.65 * env * (wave / weightSum);
    if (buzzLevel > 0 && t < 0.32) {
      // Simulate metallic fret buzz rattle modulated at string frequency
      const buzzGate = Math.max(0, Math.sin(2 * Math.PI * effectiveFreq * t));
      const rattle =
        0.5 * Math.sin(2 * Math.PI * 3400 * t) + 0.5 * nextRand();
      sample += buzzLevel * buzzGate * Math.exp(-6.5 * t) * rattle;
    }

    samples[idx] += sample;
  }
}

function generateFixture({
  fixtureId,
  sampleRate,
  totalDurationSec,
  notes,
  harmonicWeights,
  roomNoiseLevel = 0,
}) {
  const totalSamples = Math.floor(totalDurationSec * sampleRate);
  const samples = new Float32Array(totalSamples);

  if (roomNoiseLevel > 0) {
    let seed = 4242;
    for (let i = 0; i < totalSamples; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      samples[i] = roomNoiseLevel * ((seed / 0xffffffff) * 2 - 1);
    }
  }

  const events = notes.map((note) => {
    const freq = midiToFreq(note.midi);
    synthesizePluckedNote(samples, sampleRate, note.onsetSec, note.durationSec, freq, harmonicWeights, {
      centsOffset: note.centsOffset ?? 0,
      buzzLevel: note.buzzLevel ?? 0,
    });
    return {
      onsetSec: note.onsetSec,
      durationSec: note.durationSec,
      type: 'note',
      midi: note.midi,
      label: note.label,
    };
  });

  const wavBytes = encodeWav16(samples, sampleRate);
  const metadata = {
    fixtureId,
    sampleRate,
    instrument: 'acoustic-steel-synth',
    tuning: [40, 45, 50, 55, 59, 64],
    capo: 0,
    events,
  };

  writeFileSync(resolve(MONO_DIR, `${fixtureId}.wav`), wavBytes);
  writeFileSync(resolve(MONO_DIR, `${fixtureId}.json`), `${JSON.stringify(metadata, null, 2)}\n`, 'utf8');
  return { fixtureId, sampleRate, bytes: wavBytes.length, events: events.length };
}

mkdirSync(MONO_DIR, { recursive: true });

const results = [
  generateFixture({
    fixtureId: 'clean-scale-48k',
    sampleRate: 48000,
    totalDurationSec: 4.5,
    harmonicWeights: [1.0, 0.55, 0.3, 0.18, 0.08],
    notes: [
      { onsetSec: 0.25, durationSec: 0.55, midi: 40, label: 'E2' },
      { onsetSec: 0.9, durationSec: 0.55, midi: 45, label: 'A2' },
      { onsetSec: 1.55, durationSec: 0.55, midi: 50, label: 'D3' },
      { onsetSec: 2.2, durationSec: 0.55, midi: 55, label: 'G3' },
      { onsetSec: 2.85, durationSec: 0.55, midi: 59, label: 'B3' },
      { onsetSec: 3.5, durationSec: 0.65, midi: 64, label: 'E4' },
    ],
  }),
  generateFixture({
    fixtureId: 'low-strings-octave-trap-44k',
    sampleRate: 44100,
    totalDurationSec: 3.2,
    // Boosted 2nd harmonic to simulate acoustic bass octave-error traps in Phase 3
    harmonicWeights: [0.65, 1.15, 0.5, 0.25],
    notes: [
      { onsetSec: 0.3, durationSec: 0.85, midi: 40, label: 'E2' },
      { onsetSec: 1.35, durationSec: 0.85, midi: 45, label: 'A2' },
      { onsetSec: 2.35, durationSec: 0.65, midi: 38, label: 'D2' },
    ],
  }),
  generateFixture({
    fixtureId: 'fret-buzz-beginner',
    sampleRate: 48000,
    totalDurationSec: 4.1,
    harmonicWeights: [0.9, 0.65, 0.35, 0.2, 0.1],
    roomNoiseLevel: 0.0025, // ~-52 dBFS room floor
    notes: [
      { onsetSec: 0.25, durationSec: 0.6, midi: 40, label: 'E2', centsOffset: 24, buzzLevel: 0.14 },
      { onsetSec: 1.0, durationSec: 0.6, midi: 45, label: 'A2', centsOffset: -30, buzzLevel: 0.16 },
      { onsetSec: 1.75, durationSec: 0.6, midi: 50, label: 'D3', centsOffset: 32, buzzLevel: 0.14 },
      { onsetSec: 2.5, durationSec: 0.6, midi: 55, label: 'G3', centsOffset: -22, buzzLevel: 0.12 },
      { onsetSec: 3.25, durationSec: 0.65, midi: 59, label: 'B3', centsOffset: 18, buzzLevel: 0.1 },
    ],
  }),
];

for (const r of results) {
  console.log(`Generated ${r.fixtureId}.wav (${r.sampleRate} Hz, ${r.bytes} bytes, ${r.events} events)`);
}
