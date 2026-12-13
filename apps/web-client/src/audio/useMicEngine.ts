import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AcousticMicEngine,
  MasterAudioClock,
  type AudioTransportMode,
  type ChordFrame,
  type DetectedNoteEvent,
  type PitchFrame,
} from '@guitar/audio-dsp';
import { getRuntimePlatformAdapter } from '../platform/runtime-adapter.js';
import { usePracticeStore } from '../store/usePracticeStore.js';

export interface MicEngineHandle {
  isRunning: boolean;
  sampleRate: number | null;
  transportMode: AudioTransportMode | null;
  micError: string | null;
  pitchFrameRef: React.MutableRefObject<PitchFrame | null>;
  chordFrameRef: React.MutableRefObject<ChordFrame | null>;
  startMic: () => Promise<void>;
  stopMic: () => void;
  getMediaStream: () => MediaStream | null;
  setPolyphonicEnabled: (enabled: boolean) => void;
  startNoiseCalibration: () => Promise<number>;
  runLatencyLoopbackCalibration: () => Promise<{
    audioLatencyMs: number;
    detected: boolean;
    isBluetoothSuspected: boolean;
  }>;
  subscribePitchFrames: (cb: (frame: PitchFrame) => void) => () => void;
  subscribeChordFrames: (cb: (frame: ChordFrame) => void) => () => void;
  subscribeNoteOnsets: (cb: (event: DetectedNoteEvent) => void) => () => void;
  setMetronomeBlanking: (enabled: boolean) => void;
  recordMetronomeClick: (scheduledTimeSec: number) => void;
}

export function useMicEngine(): MicEngineHandle {
  const runtimeAdapter = useMemo(() => getRuntimePlatformAdapter(), []);
  const clockRef = useRef<MasterAudioClock | null>(null);
  const engineRef = useRef<AcousticMicEngine | null>(null);
  const pitchFrameRef = useRef<PitchFrame | null>(null);
  const chordFrameRef = useRef<ChordFrame | null>(null);
  const polyphonicRequestedRef = useRef<boolean>(false);

  const pitchListenersRef = useRef(new Set<(frame: PitchFrame) => void>());
  const chordListenersRef = useRef(new Set<(frame: ChordFrame) => void>());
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
        polyphonicEnabled: polyphonicRequestedRef.current,
        onPitchFrame: (frame) => {
          // Store latest 60 Hz frame in ref (never push into React/Zustand state)
          pitchFrameRef.current = frame;
          pitchListenersRef.current.forEach((cb) => cb(frame));
        },
        onChordFrame: (frame) => {
          chordFrameRef.current = frame;
          chordListenersRef.current.forEach((cb) => cb(frame));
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
      void runtimeAdapter.audioSession.teardownAudioSession();
      void clockRef.current?.dispose();
      clockRef.current = null;
      pitchListenersRef.current.clear();
      chordListenersRef.current.clear();
      onsetListenersRef.current.clear();
    };
  }, [runtimeAdapter]);

  const startMic = useCallback(async () => {
    setMicError(null);
    try {
      await runtimeAdapter.audioSession.prepareAcousticPlayAlong();
      const engine = ensureEngine();
      const info = await engine.start();
      setSampleRate(info.sampleRate);
      setTransportMode(info.transportMode);
      setIsRunning(true);
    } catch (err: unknown) {
      await runtimeAdapter.audioSession.teardownAudioSession();
      setMicError(err instanceof Error ? err.message : String(err));
      setIsRunning(false);
    }
  }, [ensureEngine, runtimeAdapter]);

  const stopMic = useCallback(() => {
    engineRef.current?.stop();
    void runtimeAdapter.audioSession.teardownAudioSession();
    pitchFrameRef.current = null;
    chordFrameRef.current = null;
    setIsRunning(false);
  }, [runtimeAdapter]);

  const getMediaStream = useCallback(() => {
    return engineRef.current?.getStream() ?? null;
  }, []);

  const setPolyphonicEnabled = useCallback((enabled: boolean) => {
    polyphonicRequestedRef.current = enabled;
    engineRef.current?.setPolyphonicEnabled(enabled);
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

  const subscribeChordFrames = useCallback((cb: (frame: ChordFrame) => void) => {
    chordListenersRef.current.add(cb);
    return () => {
      chordListenersRef.current.delete(cb);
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
    chordFrameRef,
    startMic,
    stopMic,
    getMediaStream,
    setPolyphonicEnabled,
    startNoiseCalibration,
    runLatencyLoopbackCalibration,
    subscribePitchFrames,
    subscribeChordFrames,
    subscribeNoteOnsets,
    setMetronomeBlanking,
    recordMetronomeClick,
  };
}
