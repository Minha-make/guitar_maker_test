import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AcousticMicEngine,
  MasterAudioClock,
  type AudioTransportMode,
  type DetectedNoteEvent,
  type PitchFrame,
} from '@guitar/audio-dsp';
import { usePracticeStore } from '../store/usePracticeStore.js';

export interface MicEngineHandle {
  isRunning: boolean;
  sampleRate: number | null;
  transportMode: AudioTransportMode | null;
  micError: string | null;
  pitchFrameRef: React.MutableRefObject<PitchFrame | null>;
  startMic: () => Promise<void>;
  stopMic: () => void;
  startNoiseCalibration: () => Promise<number>;
  runLatencyLoopbackCalibration: () => Promise<{
    audioLatencyMs: number;
    detected: boolean;
    isBluetoothSuspected: boolean;
  }>;
  subscribePitchFrames: (cb: (frame: PitchFrame) => void) => () => void;
  subscribeNoteOnsets: (cb: (event: DetectedNoteEvent) => void) => () => void;
  setMetronomeBlanking: (enabled: boolean) => void;
  recordMetronomeClick: (scheduledTimeSec: number) => void;
}

export function useMicEngine(): MicEngineHandle {
  const clockRef = useRef<MasterAudioClock | null>(null);
  const engineRef = useRef<AcousticMicEngine | null>(null);
  const pitchFrameRef = useRef<PitchFrame | null>(null);

  const pitchListenersRef = useRef(new Set<(frame: PitchFrame) => void>());
  const onsetListenersRef = useRef(new Set<(event: DetectedNoteEvent) => void>());
  const noiseResolverRef = useRef<((db: number) => void) | null>(null);
  const latencyResolverRef = useRef<
    ((res: { audioLatencyMs: number; detected: boolean; isBluetoothSuspected: boolean }) => void) | null
  >(null);

  const [isRunning, setIsRunning] = useState(false);
  const [sampleRate, setSampleRate] = useState<number | null>(null);
  const [transportMode, setTransportMode] = useState<AudioTransportMode | null>(null);
  const [micError, setMicError] = useState<string | null>(null);

  const audioLatencyMs = usePracticeStore((s) => s.audioLatencyMs);
  const noiseFloorDb = usePracticeStore((s) => s.noiseFloorDb);

  const ensureEngine = useCallback(() => {
    if (!clockRef.current) {
      clockRef.current = new MasterAudioClock();
    }
    if (!engineRef.current) {
      const state = usePracticeStore.getState();
      engineRef.current = new AcousticMicEngine({
        clock: clockRef.current,
        createWorker: () =>
          new Worker(new URL('./dsp.worker.ts', import.meta.url), {
            type: 'module',
          }),
        audioLatencyMs: state.audioLatencyMs,
        noiseFloorDb: state.noiseFloorDb,
        onPitchFrame: (frame) => {
          // Store latest 60 Hz frame in ref (never push into React/Zustand state)
          pitchFrameRef.current = frame;
          pitchListenersRef.current.forEach((cb) => cb(frame));
        },
        onNoteOnset: (event) => {
          onsetListenersRef.current.forEach((cb) => cb(event));
        },
        onNoiseCalibrationResult: (db) => {
          noiseResolverRef.current?.(db);
          noiseResolverRef.current = null;
        },
        onLatencyCalibrationResult: (res) => {
          latencyResolverRef.current?.(res);
          latencyResolverRef.current = null;
        },
      });
    }
    return engineRef.current;
  }, []);

  useEffect(() => {
    engineRef.current?.setCalibration(audioLatencyMs, noiseFloorDb);
  }, [audioLatencyMs, noiseFloorDb]);

  // Mandatory cleanup on unmount
  useEffect(() => {
    return () => {
      engineRef.current?.dispose();
      engineRef.current = null;
      void clockRef.current?.dispose();
      clockRef.current = null;
      pitchListenersRef.current.clear();
      onsetListenersRef.current.clear();
    };
  }, []);

  const startMic = useCallback(async () => {
    setMicError(null);
    try {
      const engine = ensureEngine();
      const info = await engine.start();
      setSampleRate(info.sampleRate);
      setTransportMode(info.transportMode);
      setIsRunning(true);
    } catch (err: unknown) {
      setMicError(err instanceof Error ? err.message : String(err));
      setIsRunning(false);
    }
  }, [ensureEngine]);

  const stopMic = useCallback(() => {
    engineRef.current?.stop();
    pitchFrameRef.current = null;
    setIsRunning(false);
  }, []);

  const startNoiseCalibration = useCallback(async () => {
    const engine = ensureEngine();
    if (!engine.isRunning()) {
      await startMic();
    }
    return new Promise<number>((resolve) => {
      noiseResolverRef.current = resolve;
      engine.startNoiseCalibration(1500);
    });
  }, [ensureEngine, startMic]);

  const runLatencyLoopbackCalibration = useCallback(async () => {
    const engine = ensureEngine();
    if (!engine.isRunning()) {
      await startMic();
    }
    const floorDb = usePracticeStore.getState().noiseFloorDb;
    return new Promise<{
      audioLatencyMs: number;
      detected: boolean;
      isBluetoothSuspected: boolean;
    }>((resolve) => {
      latencyResolverRef.current = resolve;
      engine.triggerLatencyCalibrationPulse(floorDb);
    });
  }, [ensureEngine, startMic]);

  const subscribePitchFrames = useCallback((cb: (frame: PitchFrame) => void) => {
    pitchListenersRef.current.add(cb);
    return () => {
      pitchListenersRef.current.delete(cb);
    };
  }, []);

  const subscribeNoteOnsets = useCallback((cb: (event: DetectedNoteEvent) => void) => {
    onsetListenersRef.current.add(cb);
    return () => {
      onsetListenersRef.current.delete(cb);
    };
  }, []);

  const setMetronomeBlanking = useCallback((enabled: boolean) => {
    engineRef.current?.setMetronomeBlanking(enabled);
  }, []);

  const recordMetronomeClick = useCallback((scheduledTimeSec: number) => {
    engineRef.current?.recordMetronomeClick(scheduledTimeSec);
  }, []);

  return {
    isRunning,
    sampleRate,
    transportMode,
    micError,
    pitchFrameRef,
    startMic,
    stopMic,
    startNoiseCalibration,
    runLatencyLoopbackCalibration,
    subscribePitchFrames,
    subscribeNoteOnsets,
    setMetronomeBlanking,
    recordMetronomeClick,
  };
}
