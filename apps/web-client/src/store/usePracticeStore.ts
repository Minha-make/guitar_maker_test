import { create } from 'zustand';
import type { TimeSignatureKey } from '@guitar/audio-dsp';
import {
  ALTERNATE_TUNINGS,
  type CommonScaleType,
  type DifficultyTier,
  type TuningPresetKey,
} from '@guitar/music-core';
import type { GuitarPresetKey } from '@guitar/tab-engine';

const CALIBRATION_STORAGE_KEY = 'guitar-nopro:calibration:v1';

interface PersistedCalibration {
  audioLatencyMs: number;
  noiseFloorDb: number;
  isBluetoothSuspected: boolean;
  difficultyTier: DifficultyTier;
}

function loadCalibrationFromStorage(): PersistedCalibration {
  const defaults: PersistedCalibration = {
    audioLatencyMs: 22,
    noiseFloorDb: -54,
    isBluetoothSuspected: false,
    difficultyTier: 'standard',
  };
  if (typeof globalThis.localStorage === 'undefined') {
    return defaults;
  }
  try {
    const raw = globalThis.localStorage.getItem(CALIBRATION_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistedCalibration>;
    return {
      audioLatencyMs:
        typeof parsed.audioLatencyMs === 'number' && Number.isFinite(parsed.audioLatencyMs)
          ? Math.max(0, Math.min(400, parsed.audioLatencyMs))
          : defaults.audioLatencyMs,
      noiseFloorDb:
        typeof parsed.noiseFloorDb === 'number' && Number.isFinite(parsed.noiseFloorDb)
          ? Math.max(-90, Math.min(-20, parsed.noiseFloorDb))
          : defaults.noiseFloorDb,
      isBluetoothSuspected: Boolean(parsed.isBluetoothSuspected),
      difficultyTier:
        parsed.difficultyTier === 'easy' ||
        parsed.difficultyTier === 'standard' ||
        parsed.difficultyTier === 'strict'
          ? parsed.difficultyTier
          : defaults.difficultyTier,
    };
  } catch {
    return defaults;
  }
}

function saveCalibrationToStorage(cal: PersistedCalibration): void {
  if (typeof globalThis.localStorage === 'undefined') return;
  try {
    globalThis.localStorage.setItem(CALIBRATION_STORAGE_KEY, JSON.stringify(cal));
  } catch {
    // Ignore storage quota errors
  }
}

export interface PendingStrumLaunch {
  title: string;
  chords: readonly string[];
  patternId: string;
  bpm: number;
  drillPair?: readonly [string, string];
}

export interface PracticeUiState {
  tuningPreset: TuningPresetKey;
  capo: number;
  leftHanded: boolean;
  guitarPreset: GuitarPresetKey;
  selectedChordKey: string;
  selectedChordSuffix: string;
  selectedVoicingIndex: number;
  showScaleOverlay: boolean;
  scaleTonic: string;
  scaleType: CommonScaleType;
  bpm: number;
  timeSignatureKey: TimeSignatureKey;
  countInBars: number;

  // Phase 3 Calibration & Acoustic Scoring settings
  audioLatencyMs: number;
  noiseFloorDb: number;
  isBluetoothSuspected: boolean;
  difficultyTier: DifficultyTier;
  quickTunePassed: boolean;

  // Cross-tab navigation presets (from Chord Exercises & Song Recommender)
  pendingTabSongId: string | null;
  pendingStrumLaunch: PendingStrumLaunch | null;

  setTuningPreset: (preset: TuningPresetKey) => void;
  setCapo: (capo: number) => void;
  setLeftHanded: (leftHanded: boolean) => void;
  setGuitarPreset: (preset: GuitarPresetKey) => void;
  setSelectedChord: (key: string, suffix: string) => void;
  setSelectedVoicingIndex: (index: number) => void;
  setShowScaleOverlay: (show: boolean) => void;
  setScaleTonic: (tonic: string) => void;
  setScaleType: (scaleType: CommonScaleType) => void;
  setBpm: (bpm: number) => void;
  setTimeSignatureKey: (key: TimeSignatureKey) => void;
  setCountInBars: (bars: number) => void;
  setCalibrationProfile: (patch: Partial<PersistedCalibration>) => void;
  setDifficultyTier: (tier: DifficultyTier) => void;
  setQuickTunePassed: (passed: boolean) => void;
  requestOpenTabSong: (songId: string) => void;
  clearPendingTabSong: () => void;
  requestOpenStrumLaunch: (payload: PendingStrumLaunch) => void;
  clearPendingStrumLaunch: () => void;
}

const initialCal = loadCalibrationFromStorage();

export const usePracticeStore = create<PracticeUiState>((set, get) => ({
  tuningPreset: 'standard',
  capo: 0,
  leftHanded: false,
  guitarPreset: 'steel',
  selectedChordKey: 'C',
  selectedChordSuffix: 'major',
  selectedVoicingIndex: 0,
  showScaleOverlay: false,
  scaleTonic: 'C',
  scaleType: 'major',
  bpm: 90,
  timeSignatureKey: '4/4',
  countInBars: 1,

  audioLatencyMs: initialCal.audioLatencyMs,
  noiseFloorDb: initialCal.noiseFloorDb,
  isBluetoothSuspected: initialCal.isBluetoothSuspected,
  difficultyTier: initialCal.difficultyTier,
  quickTunePassed: false,
  pendingTabSongId: null,
  pendingStrumLaunch: null,

  setTuningPreset: (tuningPreset) =>
    set({
      tuningPreset,
      selectedVoicingIndex: 0,
      quickTunePassed: false,
    }),
  setCapo: (capo) =>
    set({
      capo: Math.max(0, Math.min(12, Math.round(capo))),
      selectedVoicingIndex: 0,
      quickTunePassed: false,
    }),
  setLeftHanded: (leftHanded) => set({ leftHanded }),
  setGuitarPreset: (guitarPreset) => set({ guitarPreset }),
  setSelectedChord: (selectedChordKey, selectedChordSuffix) =>
    set({
      selectedChordKey,
      selectedChordSuffix,
      selectedVoicingIndex: 0,
    }),
  setSelectedVoicingIndex: (selectedVoicingIndex) => set({ selectedVoicingIndex }),
  setShowScaleOverlay: (showScaleOverlay) => set({ showScaleOverlay }),
  setScaleTonic: (scaleTonic) => set({ scaleTonic }),
  setScaleType: (scaleType) => set({ scaleType }),
  setBpm: (bpm) => set({ bpm: Math.max(30, Math.min(260, Math.round(bpm))) }),
  setTimeSignatureKey: (timeSignatureKey) => set({ timeSignatureKey }),
  setCountInBars: (countInBars) =>
    set({ countInBars: Math.max(0, Math.min(2, Math.round(countInBars))) }),

  setCalibrationProfile: (patch) => {
    const state = get();
    const nextLatency =
      patch.audioLatencyMs !== undefined ? patch.audioLatencyMs : state.audioLatencyMs;
    const nextFloor =
      patch.noiseFloorDb !== undefined ? patch.noiseFloorDb : state.noiseFloorDb;
    const nextBt =
      patch.isBluetoothSuspected !== undefined
        ? patch.isBluetoothSuspected
        : nextLatency > 120;
    const nextDiff =
      patch.difficultyTier !== undefined ? patch.difficultyTier : state.difficultyTier;

    saveCalibrationToStorage({
      audioLatencyMs: nextLatency,
      noiseFloorDb: nextFloor,
      isBluetoothSuspected: nextBt,
      difficultyTier: nextDiff,
    });

    set({
      audioLatencyMs: nextLatency,
      noiseFloorDb: nextFloor,
      isBluetoothSuspected: nextBt,
      difficultyTier: nextDiff,
    });
  },

  setDifficultyTier: (difficultyTier) => {
    const state = get();
    saveCalibrationToStorage({
      audioLatencyMs: state.audioLatencyMs,
      noiseFloorDb: state.noiseFloorDb,
      isBluetoothSuspected: state.isBluetoothSuspected,
      difficultyTier,
    });
    set({ difficultyTier });
  },

  setQuickTunePassed: (quickTunePassed) => set({ quickTunePassed }),
  requestOpenTabSong: (pendingTabSongId) => set({ pendingTabSongId }),
  clearPendingTabSong: () => set({ pendingTabSongId: null }),
  requestOpenStrumLaunch: (pendingStrumLaunch) => set({ pendingStrumLaunch }),
  clearPendingStrumLaunch: () => set({ pendingStrumLaunch: null }),
}));

export function getActiveTuning(preset: TuningPresetKey) {
  return ALTERNATE_TUNINGS[preset];
}
