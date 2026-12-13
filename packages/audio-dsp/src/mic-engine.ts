import type { ChordFrame } from './chord-chromagram.js';
import type { DspWorkerInboundMessage, DspWorkerOutboundMessage } from './dsp-worker-runtime.js';
import type { MasterAudioClock } from './master-clock.js';
import type { DetectedNoteEvent, PitchFrame } from './monophonic-pipeline.js';
import { SharedRingBuffer } from './ring-buffer.js';
import { detectPreferredTransportMode } from './transport.js';
import type { AudioTransportMode } from './types.js';

export interface AcousticMicEngineOptions {
  clock: MasterAudioClock;
  createWorker: () => Worker;
  workletUrl?: string;
  audioLatencyMs?: number;
  noiseFloorDb?: number;
  polyphonicEnabled?: boolean;
  onPitchFrame?: (frame: PitchFrame) => void;
  onChordFrame?: (frame: ChordFrame) => void;
  onNoteOnset?: (event: DetectedNoteEvent) => void;
  onNoiseCalibrationResult?: (noiseFloorDb: number) => void;
  onLatencyCalibrationResult?: (result: {
    audioLatencyMs: number;
    detected: boolean;
    isBluetoothSuspected: boolean;
  }) => void;
}

const WORKLET_PROCESSOR_NAME = 'acoustic-capture-processor';

/**
 * Manages raw Acoustic Guitar microphone capture via AudioWorklet + AudioRingTransport
 * (SharedArrayBuffer or direct Worklet <-> Worker MessagePort fallback).
 */
export class AcousticMicEngine {
  private readonly clock: MasterAudioClock;
  private readonly createWorker: () => Worker;
  private readonly workletUrl: string;
  private readonly options: AcousticMicEngineOptions;

  private stream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private silentSink: GainNode | null = null;
  private worker: Worker | null = null;
  private transportMode: AudioTransportMode = detectPreferredTransportMode();
  private running = false;
  private disposed = false;

  public constructor(options: AcousticMicEngineOptions) {
    this.clock = options.clock;
    this.createWorker = options.createWorker;
    this.workletUrl = options.workletUrl ?? '/worklets/acoustic-capture-processor.js';
    this.options = options;
  }

  public isRunning(): boolean {
    return this.running;
  }

  public getTransportMode(): AudioTransportMode {
    return this.transportMode;
  }

  public getStream(): MediaStream | null {
    return this.stream;
  }

  public async start(deviceId?: string): Promise<{ sampleRate: number; transportMode: AudioTransportMode }> {
    if (this.disposed) {
      throw new Error('AcousticMicEngine has been disposed');
    }
    if (this.running) {
      return {
        sampleRate: this.clock.getSampleRate(),
        transportMode: this.transportMode,
      };
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone capture (getUserMedia) is unavailable');
    }

    const ctx = await this.clock.resume();
    const constraints: MediaTrackConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 1,
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
    };

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: constraints,
      video: false,
    });
    this.stream = stream;

    await ctx.audioWorklet.addModule(this.workletUrl);

    const sourceNode = ctx.createMediaStreamSource(stream);
    const workletNode = new AudioWorkletNode(ctx, WORKLET_PROCESSOR_NAME, {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      channelCount: 1,
    });

    // Connect to a muted sink so Chromium/WebKit keeps pulling audioWorklet frames
    const silentSink = ctx.createGain();
    silentSink.gain.value = 0;
    sourceNode.connect(workletNode);
    workletNode.connect(silentSink);
    silentSink.connect(ctx.destination);

    this.sourceNode = sourceNode;
    this.workletNode = workletNode;
    this.silentSink = silentSink;

    const worker = this.createWorker();
    this.worker = worker;

    worker.onmessage = (event: MessageEvent<DspWorkerOutboundMessage>) => {
      const msg = event.data;
      switch (msg.type) {
        case 'pitch-frame':
          this.options.onPitchFrame?.(msg.frame);
          break;
        case 'chord-frame':
          this.options.onChordFrame?.(msg.frame);
          break;
        case 'note-onset':
          this.options.onNoteOnset?.(msg.event);
          break;
        case 'noise-calibration-result':
          this.options.onNoiseCalibrationResult?.(msg.noiseFloorDb);
          break;
        case 'latency-calibration-result':
          this.options.onLatencyCalibrationResult?.({
            audioLatencyMs: msg.audioLatencyMs,
            detected: msg.detected,
            isBluetoothSuspected: msg.audioLatencyMs > 120,
          });
          break;
      }
    };

    const mode = detectPreferredTransportMode();
    this.transportMode = mode;

    if (mode === 'shared-array-buffer') {
      const sab = SharedRingBuffer.createSharedArrayBuffer(16384);
      workletNode.port.postMessage({
        type: 'init',
        transportMode: 'shared-array-buffer',
        sharedBuffer: sab,
      });
      const initMsg: DspWorkerInboundMessage = {
        type: 'init',
        sampleRate: ctx.sampleRate,
        transportMode: 'shared-array-buffer',
        sharedBuffer: sab,
        audioLatencyMs: this.options.audioLatencyMs ?? 0,
        noiseFloorDb: this.options.noiseFloorDb ?? -55,
        polyphonicEnabled: Boolean(this.options.polyphonicEnabled),
      };
      worker.postMessage(initMsg);
    } else {
      const channel = new MessageChannel();
      workletNode.port.postMessage(
        {
          type: 'init',
          transportMode: 'message-port',
          workerPort: channel.port1,
        },
        [channel.port1],
      );
      const initMsg: DspWorkerInboundMessage = {
        type: 'init',
        sampleRate: ctx.sampleRate,
        transportMode: 'message-port',
        workletPort: channel.port2,
        audioLatencyMs: this.options.audioLatencyMs ?? 0,
        noiseFloorDb: this.options.noiseFloorDb ?? -55,
        polyphonicEnabled: Boolean(this.options.polyphonicEnabled),
      };
      worker.postMessage(initMsg, [channel.port2]);
    }

    this.running = true;
    return {
      sampleRate: ctx.sampleRate,
      transportMode: mode,
    };
  }

  public setCalibration(audioLatencyMs: number, noiseFloorDb: number): void {
    this.worker?.postMessage({
      type: 'set-calibration',
      audioLatencyMs,
      noiseFloorDb,
    } satisfies DspWorkerInboundMessage);
  }

  public setMetronomeBlanking(enabled: boolean): void {
    this.worker?.postMessage({
      type: 'set-blanking',
      enabled,
    } satisfies DspWorkerInboundMessage);
  }

  public setPolyphonicEnabled(enabled: boolean): void {
    this.worker?.postMessage({
      type: 'set-polyphonic',
      enabled,
    } satisfies DspWorkerInboundMessage);
  }

  public recordMetronomeClick(scheduledTimeSec: number): void {
    this.worker?.postMessage({
      type: 'metronome-click',
      scheduledTimeSec,
    } satisfies DspWorkerInboundMessage);
  }

  public startNoiseCalibration(durationMs = 1500): void {
    this.worker?.postMessage({
      type: 'start-noise-calibration',
      durationMs,
    } satisfies DspWorkerInboundMessage);
  }

  public triggerLatencyCalibrationPulse(baselineNoiseFloorDb = -55): void {
    const ctx = this.clock.getAudioContext();
    const pulseTime = ctx.currentTime + 0.04;

    // Emit short sharp calibration click on Master AudioContext
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1600, pulseTime);
    gain.gain.setValueAtTime(0.0001, pulseTime);
    gain.gain.linearRampToValueAtTime(0.9, pulseTime + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, pulseTime + 0.018);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(pulseTime);
    osc.stop(pulseTime + 0.022);

    this.worker?.postMessage({
      type: 'start-latency-calibration',
      pulseSentAtSec: pulseTime,
      baselineNoiseFloorDb,
    } satisfies DspWorkerInboundMessage);
  }

  public stop(): void {
    this.running = false;

    try {
      this.worker?.postMessage({ type: 'dispose' } satisfies DspWorkerInboundMessage);
      this.worker?.terminate();
    } catch {
      // Ignore worker termination errors
    }
    this.worker = null;

    try {
      this.workletNode?.port.postMessage({ type: 'dispose' });
      this.workletNode?.disconnect();
      this.sourceNode?.disconnect();
      this.silentSink?.disconnect();
    } catch {
      // Ignore Web Audio disconnect errors
    }
    this.workletNode = null;
    this.sourceNode = null;
    this.silentSink = null;

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stop();
  }
}
