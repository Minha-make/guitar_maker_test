import { useCallback, useEffect, useRef, useState } from 'react';
import {
  LookaheadMetronome,
  MasterAudioClock,
  TIME_SIGNATURES,
  type MetronomeVisualState,
} from '@guitar/audio-dsp';
import { GUITAR_PRESETS, SoundFontPlayer, type GuitarPresetKey } from '@guitar/tab-engine';
import { usePracticeStore } from '../store/usePracticeStore.js';

export type SoundFontStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface AudioEngineHandle {
  soundFontStatus: SoundFontStatus;
  soundFontError: string | null;
  metronomeRunning: boolean;
  playFretNote: (midiNote: number) => Promise<void>;
  playChordVoicing: (
    midiNotes: readonly number[],
    direction: 'down' | 'up',
    arpeggio?: boolean,
  ) => Promise<void>;
  toggleMetronome: () => Promise<void>;
  getMetronomeVisualState: () => MetronomeVisualState;
}

const SOUNDFONT_URL = '/soundfont/guitar-unified.sf2';

export function useAudioEngine(): AudioEngineHandle {
  const clockRef = useRef<MasterAudioClock | null>(null);
  const playerRef = useRef<SoundFontPlayer | null>(null);
  const metronomeRef = useRef<LookaheadMetronome | null>(null);
  const loadPromiseRef = useRef<Promise<void> | null>(null);

  const [soundFontStatus, setSoundFontStatus] = useState<SoundFontStatus>('idle');
  const [soundFontError, setSoundFontError] = useState<string | null>(null);
  const [metronomeRunning, setMetronomeRunning] = useState(false);

  const bpm = usePracticeStore((s) => s.bpm);
  const timeSignatureKey = usePracticeStore((s) => s.timeSignatureKey);
  const countInBars = usePracticeStore((s) => s.countInBars);
  const guitarPreset = usePracticeStore((s) => s.guitarPreset);

  const ensureEngineReady = useCallback(async (): Promise<{
    clock: MasterAudioClock;
    player: SoundFontPlayer;
    metronome: LookaheadMetronome;
  }> => {
    if (!clockRef.current) {
      clockRef.current = new MasterAudioClock();
    }
    const clock = clockRef.current;
    const ctx = await clock.resume();

    if (!playerRef.current) {
      playerRef.current = new SoundFontPlayer(ctx);
    }
    if (!metronomeRef.current) {
      const state = usePracticeStore.getState();
      metronomeRef.current = new LookaheadMetronome({
        clock,
        initialConfig: {
          bpm: state.bpm,
          timeSignature: TIME_SIGNATURES[state.timeSignatureKey],
          countInBars: state.countInBars,
        },
      });
    }

    const player = playerRef.current;
    if (!player.isLoaded()) {
      if (!loadPromiseRef.current) {
        setSoundFontStatus('loading');
        setSoundFontError(null);
        loadPromiseRef.current = player
          .load(SOUNDFONT_URL)
          .then(() => {
            setSoundFontStatus('ready');
          })
          .catch((err: unknown) => {
            loadPromiseRef.current = null;
            setSoundFontStatus('error');
            setSoundFontError(err instanceof Error ? err.message : String(err));
            throw err;
          });
      }
      await loadPromiseRef.current;
    }

    return { clock, player, metronome: metronomeRef.current };
  }, []);

  // Sync metronome parameters without recreating the MasterAudioClock
  useEffect(() => {
    const met = metronomeRef.current;
    if (!met) return;
    met.setBpm(bpm);
    met.setTimeSignature(TIME_SIGNATURES[timeSignatureKey]);
    met.setCountInBars(countInBars);
  }, [bpm, timeSignatureKey, countInBars]);

  // Mandatory resource cleanup on unmount
  useEffect(() => {
    return () => {
      metronomeRef.current?.dispose();
      metronomeRef.current = null;
      playerRef.current?.dispose();
      playerRef.current = null;
      void clockRef.current?.dispose();
      clockRef.current = null;
      loadPromiseRef.current = null;
    };
  }, []);

  const resolveProgram = (preset: GuitarPresetKey) => GUITAR_PRESETS[preset].program;

  const playFretNote = useCallback(
    async (midiNote: number) => {
      const { player } = await ensureEngineReady();
      player.playNote(midiNote, {
        program: resolveProgram(guitarPreset),
        durationSec: 1.6,
      });
    },
    [ensureEngineReady, guitarPreset],
  );

  const playChordVoicing = useCallback(
    async (midiNotes: readonly number[], direction: 'down' | 'up', arpeggio = false) => {
      const { player } = await ensureEngineReady();
      player.playChord(midiNotes, {
        direction,
        strumDelaySec: arpeggio ? 0.14 : 0.024,
        durationSec: 2.2,
        program: resolveProgram(guitarPreset),
      });
    },
    [ensureEngineReady, guitarPreset],
  );

  const toggleMetronome = useCallback(async () => {
    const { metronome } = await ensureEngineReady();
    if (metronome.isRunning()) {
      metronome.stop();
      setMetronomeRunning(false);
    } else {
      metronome.setBpm(bpm);
      metronome.setTimeSignature(TIME_SIGNATURES[timeSignatureKey]);
      metronome.setCountInBars(countInBars);
      metronome.start(0.03);
      setMetronomeRunning(true);
    }
  }, [ensureEngineReady, bpm, timeSignatureKey, countInBars]);

  const getMetronomeVisualState = useCallback((): MetronomeVisualState => {
    const clock = clockRef.current;
    const met = metronomeRef.current;
    if (!clock || !met) {
      return { isRunning: false, currentBeat: null, beatPulse: 0 };
    }
    return met.getVisualStateAt(clock.getCurrentTimeSec());
  }, []);

  return {
    soundFontStatus,
    soundFontError,
    metronomeRunning,
    playFretNote,
    playChordVoicing,
    toggleMetronome,
    getMetronomeVisualState,
  };
}
