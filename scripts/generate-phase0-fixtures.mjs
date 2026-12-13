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

function synthesizePluckedNote(samples, sampleRate, onsetSec, durationSec, freqHz, harmonicWeights) {
  const start = Math.floor(onsetSec * sampleRate);
  const length = Math.floor(durationSec * sampleRate);
  const attackSamples = Math.max(1, Math.floor(0.004 * sampleRate));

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
      wave += w * harmonicDecay * Math.sin(2 * Math.PI * freqHz * harmonicNumber * t);
      weightSum += w;
    }

    samples[idx] += 0.65 * env * (wave / weightSum);
  }
}

function generateFixture({ fixtureId, sampleRate, totalDurationSec, notes, harmonicWeights }) {
  const totalSamples = Math.floor(totalDurationSec * sampleRate);
  const samples = new Float32Array(totalSamples);

  const events = notes.map((note) => {
    const freq = midiToFreq(note.midi);
    synthesizePluckedNote(samples, sampleRate, note.onsetSec, note.durationSec, freq, harmonicWeights);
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
];

for (const r of results) {
  console.log(`Generated ${r.fixtureId}.wav (${r.sampleRate} Hz, ${r.bytes} bytes, ${r.events} events)`);
}
