import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT_DIR = resolve(import.meta.dirname, '..');
const CHORDS_DIR = resolve(ROOT_DIR, 'test-fixtures/chords');

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function encodeWav16(samples, sampleRate) {
  const dataByteLength = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  view.setUint32(0, 0x52494646, false);
  view.setUint32(4, 36 + dataByteLength, true);
  view.setUint32(8, 0x57415645, false);
  view.setUint32(12, 0x666d7420, false);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(36, 0x64617461, false);
  view.setUint32(40, dataByteLength, true);

  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, s < 0 ? Math.round(s * 32768) : Math.round(s * 32767), true);
  }
  return new Uint8Array(buffer);
}

function synthesizeStrummedChord(samples, sampleRate, onsetSec, durationSec, midiNotes) {
  const harmonicWeights = [1.0, 0.52, 0.28, 0.14, 0.06];
  const strumStaggerSec = 0.022;
  const perNoteScale = 0.72 / Math.max(1, midiNotes.length);

  for (let sIdx = 0; sIdx < midiNotes.length; sIdx++) {
    const freqHz = midiToFreq(midiNotes[sIdx]);
    const noteStartSec = onsetSec + sIdx * strumStaggerSec;
    const startSample = Math.floor(noteStartSec * sampleRate);
    const length = Math.floor(Math.max(0.2, durationSec - sIdx * strumStaggerSec) * sampleRate);
    const attackSamples = Math.max(1, Math.floor(0.005 * sampleRate));

    for (let n = 0; n < length; n++) {
      const idx = startSample + n;
      if (idx >= samples.length) break;

      const t = n / sampleRate;
      const attack = n < attackSamples ? n / attackSamples : 1;
      const env = attack * Math.exp(-2.1 * t);

      let wave = 0;
      let weightSum = 0;
      for (let h = 0; h < harmonicWeights.length; h++) {
        const w = harmonicWeights[h];
        wave += w * Math.exp(-0.65 * h * t) * Math.sin(2 * Math.PI * freqHz * (h + 1) * t);
        weightSum += w;
      }

      samples[idx] += perNoteScale * env * (wave / weightSum);
    }
  }
}

const OPEN_CHORDS_8 = [
  { chord: 'C', midiNotes: [48, 52, 55, 60, 64] },
  { chord: 'G', midiNotes: [43, 47, 50, 55, 59, 67] },
  { chord: 'D', midiNotes: [50, 57, 62, 66] },
  { chord: 'A', midiNotes: [45, 52, 57, 61, 64] },
  { chord: 'E', midiNotes: [40, 47, 52, 56, 59, 64] },
  { chord: 'Am', midiNotes: [45, 52, 57, 60, 64] },
  { chord: 'Em', midiNotes: [40, 47, 52, 55, 59, 64] },
  { chord: 'Dm', midiNotes: [50, 57, 62, 65] },
];

const sampleRate = 48000;
const slotSec = 1.25;
const totalDurationSec = 0.3 + OPEN_CHORDS_8.length * slotSec + 0.3;
const totalSamples = Math.floor(totalDurationSec * sampleRate);
const samples = new Float32Array(totalSamples);

// Light deterministic room floor (~-48 dBFS)
let seed = 9001;
for (let i = 0; i < totalSamples; i++) {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  samples[i] = 0.0038 * ((seed / 0xffffffff) * 2 - 1);
}

const events = OPEN_CHORDS_8.map((item, idx) => {
  const onsetSec = Number((0.25 + idx * slotSec).toFixed(2));
  const durationSec = 1.0;
  synthesizeStrummedChord(samples, sampleRate, onsetSec, durationSec, item.midiNotes);
  return {
    onsetSec,
    durationSec,
    type: 'chord',
    chord: item.chord,
    midiNotes: item.midiNotes,
  };
});

mkdirSync(CHORDS_DIR, { recursive: true });
const wavBytes = encodeWav16(samples, sampleRate);
const meta = {
  fixtureId: 'open-chords-8set',
  sampleRate,
  instrument: 'acoustic-steel-strum',
  tuning: [40, 45, 50, 55, 59, 64],
  capo: 0,
  events,
};

writeFileSync(resolve(CHORDS_DIR, 'open-chords-8set.wav'), wavBytes);
writeFileSync(resolve(CHORDS_DIR, 'open-chords-8set.json'), `${JSON.stringify(meta, null, 2)}\n`, 'utf8');

console.log(
  `Generated open-chords-8set.wav (${sampleRate} Hz, ${wavBytes.length} bytes, ${events.length} chords)`,
);
