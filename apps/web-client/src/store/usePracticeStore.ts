import { create } from 'zustand';
import type { TimeSignatureKey } from '@guitar/audio-dsp';
import {
  ALTERNATE_TUNINGS,
  type CommonScaleType,
  type TuningPresetKey,
} from '@guitar/music-core';
import type { GuitarPresetKey } from '@guitar/tab-engine';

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
}

export const usePracticeStore = create<PracticeUiState>((set) => ({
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

  setTuningPreset: (tuningPreset) =>
    set({
      tuningPreset,
      selectedVoicingIndex: 0,
    }),
  setCapo: (capo) =>
    set({
      capo: Math.max(0, Math.min(12, Math.round(capo))),
      selectedVoicingIndex: 0,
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
}));

export function getActiveTuning(preset: TuningPresetKey) {
  return ALTERNATE_TUNINGS[preset];
}
