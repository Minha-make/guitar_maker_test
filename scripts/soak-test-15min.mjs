import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ChromagramChordDetector,
  LocalRingBuffer,
  MonophonicDspPipeline,
  SharedRingBuffer,
  decodeWavToFloat32,
} from '../packages/audio-dsp/dist/index.js';

const ROOT_DIR = resolve(import.meta.dirname, '..');
const SAMPLE_RATE = 48000;
const SOAK_SECONDS = 900; // Full 15-minute Phase 4 Gate Soak Test
const CHUNK_SIZE = 512;
const CHECKPOINT_SECONDS = [0, 180, 360, 540, 720, 900];

const wavBytes = readFileSync(resolve(ROOT_DIR, 'test-fixtures/chords/open-chords-8set.wav'));
const decoded = decodeWavToFloat32(wavBytes);
const sourceLoop = decoded.samples;

const sab = SharedRingBuffer.createSharedArrayBuffer(16384);
const sharedRing = new SharedRingBuffer(sab);
const pullChunk = new Float32Array(CHUNK_SIZE);
const pushChunk = new Float32Array(CHUNK_SIZE);
const chordRing = new LocalRingBuffer(4096);
const chordFrame = new Float32Array(4096);

let pitchFramesCount = 0;
let chordFramesCount = 0;
let onsetCount = 0;

const monoPipeline = new MonophonicDspPipeline({
  sampleRate: SAMPLE_RATE,
  noiseFloorDb: -54,
  onPitchFrame: () => {
    pitchFramesCount++;
  },
  onNoteOnset: () => {
    onsetCount++;
  },
});

const chordDetector = new ChromagramChordDetector({
  sampleRate: SAMPLE_RATE,
  frameSize: 4096,
  noiseFloorDb: -54,
});

const totalChunks = Math.floor((SOAK_SECONDS * SAMPLE_RATE) / CHUNK_SIZE);
const chunksPerMinute = Math.floor((60 * SAMPLE_RATE) / CHUNK_SIZE);

const snapshots = [];
const startWallMs = Date.now();
let srcOffset = 0;

for (let step = 0; step <= totalChunks; step++) {
  if (step % (chunksPerMinute * 3) === 0) {
    if (typeof globalThis.gc === 'function') {
      globalThis.gc();
    }
    const elapsedAudioSec = Math.round((step * CHUNK_SIZE) / SAMPLE_RATE);
    const mem = process.memoryUsage();
    snapshots.push({
      audioSec: elapsedAudioSec,
      heapUsedMb: Number((mem.heapUsed / (1024 * 1024)).toFixed(2)),
      rssMb: Number((mem.rss / (1024 * 1024)).toFixed(2)),
    });
  }

  if (step === totalChunks) break;

  for (let i = 0; i < CHUNK_SIZE; i++) {
    pushChunk[i] = sourceLoop[srcOffset];
    srcOffset = (srcOffset + 1) % sourceLoop.length;
  }

  sharedRing.push(pushChunk);
  const pulled = sharedRing.pull(pullChunk);
  if (pulled > 0) {
    monoPipeline.processChunk(pullChunk, pulled, (step * CHUNK_SIZE) / SAMPLE_RATE);
    chordRing.pushChunk(pullChunk, pulled);
    if (step % 4 === 0 && chordRing.copyLatest(chordFrame)) {
      chordDetector.detect(chordFrame, (step * CHUNK_SIZE) / SAMPLE_RATE);
      chordFramesCount++;
    }
  }
}

monoPipeline.reset();
chordRing.reset();

const durationWallSec = ((Date.now() - startWallMs) / 1000).toFixed(2);
const baselineHeapMb = snapshots[1]?.heapUsedMb ?? snapshots[0].heapUsedMb;
const finalHeapMb = snapshots[snapshots.length - 1].heapUsedMb;
const heapDeltaMb = Number((finalHeapMb - baselineHeapMb).toFixed(2));

console.log(`15-Minute Soak Test (${SOAK_SECONDS}s @ ${SAMPLE_RATE} Hz) completed in ${durationWallSec}s wall time`);
console.log('Checkpoints (audioSec | heapUsedMb | rssMb):');
for (const s of snapshots) {
  console.log(`  ${String(s.audioSec).padStart(4)}s | ${s.heapUsedMb.toFixed(2)} MB | ${s.rssMb.toFixed(2)} MB`);
}
console.log(`Processed: pitchFrames=${pitchFramesCount}, chordFrames=${chordFramesCount}, onsets=${onsetCount}, overflows=${sharedRing.getOverflowCount()}`);
console.log(`Heap delta (min 3 -> min 15): ${heapDeltaMb} MB`);

if (sharedRing.getOverflowCount() > 0) {
  throw new Error(`Unexpected ring buffer overflows: ${sharedRing.getOverflowCount()}`);
}
if (heapDeltaMb > 15) {
  throw new Error(`Potential memory leak detected: heap grew by ${heapDeltaMb} MB`);
}
void CHECKPOINT_SECONDS;
