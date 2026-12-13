import { ChromagramChordDetector, type ChordFrame } from './chord-chromagram.js';
import {
  MonophonicDspPipeline,
  type DetectedNoteEvent,
  type PitchFrame,
} from './monophonic-pipeline.js';
import { LocalRingBuffer, SharedRingBuffer } from './ring-buffer.js';
import type { AudioTransportMode } from './types.js';
import { computeRms, rmsToDb } from './wav.js';

export type DspWorkerInboundMessage =
  | {
      type: 'init';
      sampleRate: number;
      transportMode: AudioTransportMode;
      sharedBuffer?: SharedArrayBuffer;
      workletPort?: MessagePort;
      audioLatencyMs?: number;
      noiseFloorDb?: number;
      polyphonicEnabled?: boolean;
    }
  | {
      type: 'set-calibration';
      audioLatencyMs: number;
      noiseFloorDb: number;
    }
  | {
      type: 'set-blanking';
      enabled: boolean;
    }
  | {
      type: 'set-polyphonic';
      enabled: boolean;
    }
  | {
      type: 'metronome-click';
      scheduledTimeSec: number;
    }
  | {
      type: 'start-noise-calibration';
      durationMs: number;
    }
  | {
      type: 'start-latency-calibration';
      pulseSentAtSec: number;
      baselineNoiseFloorDb: number;
    }
  | {
      type: 'dispose';
    };

export type DspWorkerOutboundMessage =
  | { type: 'ready'; transportMode: AudioTransportMode }
  | { type: 'pitch-frame'; frame: PitchFrame }
  | { type: 'chord-frame'; frame: ChordFrame }
  | { type: 'note-onset'; event: DetectedNoteEvent }
  | { type: 'noise-calibration-result'; noiseFloorDb: number }
  | { type: 'latency-calibration-result'; audioLatencyMs: number; detected: boolean };

interface WorkerScopeLike {
  postMessage(message: DspWorkerOutboundMessage): void;
  onmessage: ((event: MessageEvent<DspWorkerInboundMessage>) => void) | null;
}

/**
 * Attach the real-time DSP processing runtime inside a dedicated Web Worker.
 * Consumes audio directly from SharedArrayBuffer or Worklet MessagePort (never Main Thread).
 */
export function attachDspWorker(scope: WorkerScopeLike): void {
  let pipeline: MonophonicDspPipeline | null = null;
  let chordDetector: ChromagramChordDetector | null = null;
  let polyphonicEnabled = false;
  const chordRing = new LocalRingBuffer(4096);
  const chordScratch = new Float32Array(4096);
  let samplesSinceChordHop = 0;

  let sharedRing: SharedRingBuffer | null = null;
  let workletPort: MessagePort | null = null;
  let sabTimer: ReturnType<typeof globalThis.setInterval> | null = null;
  const sabScratch = new Float32Array(512);

  let sampleRate = 48000;
  let totalSabSamples = 0;
  let totalProcessedSamples = 0;

  // Noise calibration state
  let noiseCalActive = false;
  let noiseCalTargetSamples = 0;
  let noiseCalAccumSamples = 0;
  let noiseCalSumSq = 0;

  // Latency loopback calibration state
  let latencyCalActive = false;
  let latencyPulseSentAtSec = 0;
  let latencyThresholdRms = 0.05;
  let latencySamplesSinceStart = 0;
  let latencyTimeoutId: ReturnType<typeof globalThis.setTimeout> | null = null;

  const processSamples = (chunk: Float32Array, length: number, clockEndTimeSec?: number) => {
    if (noiseCalActive) {
      for (let i = 0; i < length; i++) {
        const s = chunk[i]!;
        noiseCalSumSq += s * s;
      }
      noiseCalAccumSamples += length;
      if (noiseCalAccumSamples >= noiseCalTargetSamples) {
        noiseCalActive = false;
        const rms = Math.sqrt(noiseCalSumSq / Math.max(1, noiseCalAccumSamples));
        const noiseFloorDb = Math.max(-90, Math.min(-20, rmsToDb(rms)));
        scope.postMessage({ type: 'noise-calibration-result', noiseFloorDb });
      }
    }

    if (latencyCalActive) {
      const rms = computeRms(chunk, 0, length);
      if (rms >= latencyThresholdRms) {
        latencyCalActive = false;
        if (latencyTimeoutId !== null) {
          globalThis.clearTimeout(latencyTimeoutId);
          latencyTimeoutId = null;
        }
        const detectedLatencyMs = Math.max(
          4,
          Math.min(400, Math.round((latencySamplesSinceStart / sampleRate) * 1000)),
        );
        scope.postMessage({
          type: 'latency-calibration-result',
          audioLatencyMs: detectedLatencyMs,
          detected: true,
        });
      } else {
        latencySamplesSinceStart += length;
      }
    }

    pipeline?.processChunk(chunk, length, clockEndTimeSec);

    if (polyphonicEnabled && chordDetector) {
      chordRing.pushChunk(chunk, length);
      samplesSinceChordHop += length;
      totalProcessedSamples += length;
      if (samplesSinceChordHop >= 2048) {
        samplesSinceChordHop -= 2048;
        if (chordRing.copyLatest(chordScratch)) {
          const timeSec = clockEndTimeSec ?? totalProcessedSamples / sampleRate;
          const chordFrame = chordDetector.detect(chordScratch, timeSec);
          scope.postMessage({ type: 'chord-frame', frame: chordFrame });
        }
      }
    }
  };

  const cleanup = () => {
    if (sabTimer !== null) {
      globalThis.clearInterval(sabTimer);
      sabTimer = null;
    }
    if (latencyTimeoutId !== null) {
      globalThis.clearTimeout(latencyTimeoutId);
      latencyTimeoutId = null;
    }
    if (workletPort) {
      workletPort.onmessage = null;
      workletPort.close();
      workletPort = null;
    }
    sharedRing = null;
    pipeline?.reset();
    pipeline = null;
    chordDetector = null;
    chordRing.reset();
    samplesSinceChordHop = 0;
    totalProcessedSamples = 0;
  };

  scope.onmessage = (event: MessageEvent<DspWorkerInboundMessage>) => {
    const msg = event.data;
    switch (msg.type) {
      case 'init': {
        cleanup();
        sampleRate = msg.sampleRate;
        totalSabSamples = 0;
        polyphonicEnabled = Boolean(msg.polyphonicEnabled);

        pipeline = new MonophonicDspPipeline({
          sampleRate,
          audioLatencyMs: msg.audioLatencyMs ?? 0,
          noiseFloorDb: msg.noiseFloorDb ?? -55,
          onPitchFrame: (frame) => scope.postMessage({ type: 'pitch-frame', frame }),
          onNoteOnset: (ev) => scope.postMessage({ type: 'note-onset', event: ev }),
        });

        chordDetector = new ChromagramChordDetector({
          sampleRate,
          noiseFloorDb: msg.noiseFloorDb ?? -55,
        });

        if (msg.transportMode === 'shared-array-buffer' && msg.sharedBuffer) {
          sharedRing = new SharedRingBuffer(msg.sharedBuffer);
          sabTimer = globalThis.setInterval(() => {
            if (!sharedRing) return;
            while (sharedRing.availableRead() >= 128) {
              const pulled = sharedRing.pullUpTo(sabScratch);
              if (pulled <= 0) break;
              totalSabSamples += pulled;
              processSamples(sabScratch, pulled, totalSabSamples / sampleRate);
            }
          }, 4);
        } else if (msg.workletPort) {
          workletPort = msg.workletPort;
          workletPort.onmessage = (portEvent: MessageEvent<{ samples: Float32Array; clockEndTimeSec?: number }>) => {
            const payload = portEvent.data;
            if (!payload?.samples) return;
            processSamples(payload.samples, payload.samples.length, payload.clockEndTimeSec);
          };
          workletPort.start();
        }

        scope.postMessage({ type: 'ready', transportMode: msg.transportMode });
        break;
      }

      case 'set-calibration':
        pipeline?.setCalibration(msg.audioLatencyMs, msg.noiseFloorDb);
        chordDetector?.setNoiseFloorDb(msg.noiseFloorDb);
        break;

      case 'set-blanking':
        pipeline?.setMetronomeBlanking(msg.enabled);
        break;

      case 'set-polyphonic':
        polyphonicEnabled = msg.enabled;
        chordRing.reset();
        samplesSinceChordHop = 0;
        break;

      case 'metronome-click':
        pipeline?.recordMetronomeClick(msg.scheduledTimeSec);
        break;

      case 'start-noise-calibration':
        noiseCalActive = true;
        noiseCalTargetSamples = Math.max(1024, Math.floor((msg.durationMs / 1000) * sampleRate));
        noiseCalAccumSamples = 0;
        noiseCalSumSq = 0;
        break;

      case 'start-latency-calibration': {
        latencyCalActive = true;
        latencyPulseSentAtSec = msg.pulseSentAtSec;
        void latencyPulseSentAtSec;
        const floorLinear = Math.pow(10, msg.baselineNoiseFloorDb / 20);
        latencyThresholdRms = Math.max(0.02, floorLinear * 4.5);
        latencySamplesSinceStart = 0;
        if (latencyTimeoutId !== null) {
          globalThis.clearTimeout(latencyTimeoutId);
        }
        latencyTimeoutId = globalThis.setTimeout(() => {
          if (!latencyCalActive) return;
          latencyCalActive = false;
          scope.postMessage({
            type: 'latency-calibration-result',
            audioLatencyMs: 25,
            detected: false,
          });
        }, 1200);
        break;
      }

      case 'dispose':
        cleanup();
        break;
    }
  };
}
