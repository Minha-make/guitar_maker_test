import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  STANDARD_TUNING,
  SpeedTrainerFsm,
  WaitModeFsm,
  evaluateNoteHit,
  midiToNoteName,
  summarizeSession,
  type DifficultyTier,
  type FretHighlightPosition,
  type NoteJudgment,
  type SessionScoreSummary,
  type Tuning,
  type WaitTargetEvent,
} from '@guitar/music-core';
import {
  createLocalProgressRepository,
  createWebPlatformAdapter,
} from '@guitar/platform-adapter';
import {
  AlphaTabController,
  DEFAULT_SPEED_TRAINER_CONFIG,
  type ExtractedScoreTimeline,
  type PlaybackMode,
} from '@guitar/tab-engine';
import type { MicEngineHandle } from '../audio/useMicEngine.js';
import { STARTER_PACK_EXERCISES } from '../starter-pack/catalog.js';
import { usePracticeStore } from '../store/usePracticeStore.js';
import { Fretboard } from './Fretboard.js';

interface TabPracticeStudioProps {
  leftHanded: boolean;
  mic: MicEngineHandle;
  difficultyTier: DifficultyTier;
  quickTunePassed: boolean;
  audioLatencyMs: number;
  isBluetoothSuspected: boolean;
  onChangeDifficultyTier: (tier: DifficultyTier) => void;
  onOpenTunerView: () => void;
  onPlayPreviewNote: (midiNote: number) => void;
  onSessionSaved?: () => void;
}

const KEYBOARD_MIDI_MAP: Record<string, number> = {
  a: 40, // E2
  s: 45, // A2
  d: 50, // D3
  f: 55, // G3
  g: 59, // B3
  h: 64, // E4
  j: 48, // C3
  k: 43, // G2
};

const DIFFICULTY_LABELS: Record<DifficultyTier, string> = {
  easy: 'Dễ (±80/150 ms · ±50 cents)',
  standard: 'Chuẩn (±50/100 ms · ±40 cents)',
  strict: 'Khắt khe (±30/65 ms · ±25 cents)',
};

export function TabPracticeStudio({
  leftHanded,
  mic,
  difficultyTier,
  quickTunePassed,
  audioLatencyMs,
  isBluetoothSuspected,
  onChangeDifficultyTier,
  onOpenTunerView,
  onPlayPreviewNote,
  onSessionSaved,
}: TabPracticeStudioProps) {
  const scoreContainerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<AlphaTabController | null>(null);
  const tickReadoutRef = useRef<HTMLSpanElement | null>(null);

  const waitFsmRef = useRef<WaitModeFsm | null>(null);
  const speedTrainerFsmRef = useRef<SpeedTrainerFsm>(
    new SpeedTrainerFsm({
      startPct: 60,
      targetPct: 100,
      stepPct: 5,
      passThresholdPct: DEFAULT_SPEED_TRAINER_CONFIG.passThresholdPct,
    }),
  );

  // Live Play-Along scoring tracking refs
  const currentTimeMsRef = useRef<number>(0);
  const lastAudioOnsetEpochMsRef = useRef<number | null>(null);
  const playAlongJudgmentsRef = useRef<NoteJudgment[]>([]);
  const judgedEventIdsRef = useRef<Set<string>>(new Set());

  const [selectedStarterId, setSelectedStarterId] = useState<string>(
    STARTER_PACK_EXERCISES[0]!.id,
  );
  const pendingTabSongId = usePracticeStore((s) => s.pendingTabSongId);
  const clearPendingTabSong = usePracticeStore((s) => s.clearPendingTabSong);

  useEffect(() => {
    if (!pendingTabSongId) return;
    if (STARTER_PACK_EXERCISES.some((e) => e.id === pendingTabSongId)) {
      setSelectedStarterId(pendingTabSongId);
    }
    clearPendingTabSong();
  }, [pendingTabSongId, clearPendingTabSong]);
  const [scoreSourceLabel, setScoreSourceLabel] = useState<string>(
    STARTER_PACK_EXERCISES[0]!.title,
  );
  const [timeline, setTimeline] = useState<ExtractedScoreTimeline | null>(null);
  const [playerReady, setPlayerReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [mode, setMode] = useState<PlaybackMode>('listen');
  const [speedPct, setSpeedPct] = useState<number>(100);
  const [loopEnabled, setLoopEnabled] = useState<boolean>(false);
  const [loopStartMeasure, setLoopStartMeasure] = useState<number>(1);
  const [loopEndMeasure, setLoopEndMeasure] = useState<number>(2);
  const [countInEnabled, setCountInEnabled] = useState<boolean>(true);
  const [metronomeEnabled, setMetronomeEnabled] = useState<boolean>(true);
  const [muteGuitarTrack, setMuteGuitarTrack] = useState<boolean>(false);

  const [speedTrainerEnabled, setSpeedTrainerEnabled] = useState<boolean>(false);
  const [trainerStartPct, setTrainerStartPct] = useState<number>(70);
  const [trainerTargetPct, setTrainerTargetPct] = useState<number>(100);
  const [trainerStepPct, setTrainerStepPct] = useState<number>(5);
  const [trainerPassPct, setTrainerPassPct] = useState<number>(85);
  const [simulatedLoopAccuracy, setSimulatedLoopAccuracy] = useState<number>(92);
  const [trainerLoops, setTrainerLoops] = useState<{ completed: number; passed: number }>({
    completed: 0,
    passed: 0,
  });

  const [liveHighlights, setLiveHighlights] = useState<readonly FretHighlightPosition[]>([]);
  const [waitTarget, setWaitTarget] = useState<WaitTargetEvent | null>(null);
  const [waitIndex, setWaitIndex] = useState<number>(0);
  const [waitStreak, setWaitStreak] = useState<number>(0);
  const [waitCompleted, setWaitCompleted] = useState<boolean>(false);
  const [virtualStatus, setVirtualStatus] = useState<string>('Sẵn sàng nhận Mic hoặc Virtual Input');
  const [lastJudgmentText, setLastJudgmentText] = useState<string>('—');
  const [scoreSummary, setScoreSummary] = useState<SessionScoreSummary | null>(null);
  const [isRecordingReview, setIsRecordingReview] = useState<boolean>(false);
  const [reviewClipUrl, setReviewClipUrl] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const recordingStartMsRef = useRef<number>(0);

  const platformAdapter = useMemo(() => createWebPlatformAdapter(), []);
  const progressRepo = useMemo(() => createLocalProgressRepository(), []);

  useEffect(() => {
    return () => {
      if (reviewClipUrl) {
        URL.revokeObjectURL(reviewClipUrl);
      }
    };
  }, [reviewClipUrl]);

  const speedTrainerStateRef = useRef({
    enabled: speedTrainerEnabled,
    simAccuracy: simulatedLoopAccuracy,
  });
  speedTrainerStateRef.current = {
    enabled: speedTrainerEnabled,
    simAccuracy: simulatedLoopAccuracy,
  };

  const resetPlayAlongScore = useCallback(() => {
    playAlongJudgmentsRef.current = [];
    judgedEventIdsRef.current.clear();
    lastAudioOnsetEpochMsRef.current = null;
    setLastJudgmentText('—');
    setScoreSummary(null);
  }, []);

  const applyScoreTimeline = useCallback(
    (extracted: ExtractedScoreTimeline) => {
      setTimeline(extracted);
      setLoopStartMeasure(1);
      setLoopEndMeasure(Math.min(2, Math.max(1, extracted.measureCount)));
      resetPlayAlongScore();

      const fsm = new WaitModeFsm(extracted.events, {
        requiredConsecutiveFrames: 3,
        difficulty: difficultyTier,
      });
      waitFsmRef.current = fsm;
      const firstTarget = fsm.getCurrentTarget();
      setWaitTarget(firstTarget);
      setWaitIndex(0);
      setWaitStreak(0);
      setWaitCompleted(extracted.events.length === 0);
      setLiveHighlights(firstTarget?.positions ?? []);
    },
    [difficultyTier, resetPlayAlongScore],
  );

  // Sync difficulty tier to active WaitModeFsm
  useEffect(() => {
    waitFsmRef.current?.setDifficulty(difficultyTier);
  }, [difficultyTier]);

  // Initialize alphaTab AlphaTabController once on mount & dispose strictly on unmount
  useEffect(() => {
    const container = scoreContainerRef.current;
    if (!container) return;

    const controller = new AlphaTabController({
      container,
      soundFontUrl: '/soundfont/guitar-unified.sf2',
      fontDirectory: '/font/',
      callbacks: {
        onScoreLoaded: (extracted) => {
          setLoadError(null);
          applyScoreTimeline(extracted);
        },
        onActiveFretPositions: (positions) => {
          setLiveHighlights(positions);
        },
        onPlayerReadyChanged: (ready) => {
          setPlayerReady(ready);
        },
        onPlayerStateChanged: (playing) => {
          setIsPlaying(playing);
        },
        onPositionTick: (currentTick, currentTimeMs) => {
          currentTimeMsRef.current = currentTimeMs;
          if (tickReadoutRef.current) {
            tickReadoutRef.current.textContent = `Tick ${Math.round(currentTick)} · ${(currentTimeMs / 1000).toFixed(1)}s`;
          }
        },
        onLoopWrapped: () => {
          const liveAcc =
            playAlongJudgmentsRef.current.length > 0
              ? summarizeSession(playAlongJudgmentsRef.current).accuracyPct
              : speedTrainerStateRef.current.simAccuracy;

          playAlongJudgmentsRef.current = [];
          judgedEventIdsRef.current.clear();

          if (!speedTrainerStateRef.current.enabled) return;
          const stepResult = speedTrainerFsmRef.current.recordLoopResult(liveAcc);
          setTrainerLoops({
            completed: stepResult.completedLoops,
            passed: stepResult.passedLoops,
          });
          if (stepResult.advanced) {
            setSpeedPct(stepResult.nextSpeedPct);
            controllerRef.current?.setSpeedPct(stepResult.nextSpeedPct);
          }
        },
        onError: (err) => {
          setLoadError(err instanceof Error ? err.message : String(err));
        },
      },
    });

    controllerRef.current = controller;

    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, [applyScoreTimeline]);

  // Load selected Built-in Starter Pack exercise
  useEffect(() => {
    const starter = STARTER_PACK_EXERCISES.find((e) => e.id === selectedStarterId);
    if (!starter || !controllerRef.current) return;

    let cancelled = false;
    setLoadError(null);
    setScoreSourceLabel(starter.title);

    fetch(starter.url)
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`Không tải được bài tập mẫu (${res.status})`);
        }
        return new Uint8Array(await res.arrayBuffer());
      })
      .then((bytes) => {
        if (!cancelled) {
          controllerRef.current?.loadBytes(bytes, starter.title);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : String(err));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedStarterId]);

  // Sync playback parameters to AlphaTabController
  useEffect(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    ctrl.setSpeedPct(speedPct);
    ctrl.setCountIn(countInEnabled);
    ctrl.setMetronomeVolume(metronomeEnabled ? 0.75 : 0);
    ctrl.setMuteGuitarTrack(muteGuitarTrack);
  }, [speedPct, countInEnabled, metronomeEnabled, muteGuitarTrack, timeline]);

  // Sync A-B Loop range
  useEffect(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    if (!loopEnabled || !timeline || timeline.measureCount === 0) {
      ctrl.setLoopRange(null);
      return;
    }
    const startIdx = Math.max(0, Math.min(timeline.measureCount - 1, loopStartMeasure - 1));
    const endIdx = Math.max(startIdx, Math.min(timeline.measureCount - 1, loopEndMeasure - 1));
    ctrl.setLoopRange({ startMeasure: startIdx, endMeasure: endIdx });
  }, [loopEnabled, loopStartMeasure, loopEndMeasure, timeline]);

  // Sync Speed Trainer FSM config
  useEffect(() => {
    speedTrainerFsmRef.current.reset({
      startPct: trainerStartPct,
      targetPct: trainerTargetPct,
      stepPct: trainerStepPct,
      passThresholdPct: trainerPassPct,
    });
    setTrainerLoops({ completed: 0, passed: 0 });
    if (speedTrainerEnabled) {
      setLoopEnabled(true);
      setSpeedPct(trainerStartPct);
    }
  }, [
    speedTrainerEnabled,
    trainerStartPct,
    trainerTargetPct,
    trainerStepPct,
    trainerPassPct,
  ]);

  // Wire Live Acoustic Microphone into Wait Mode (real-time 3-frame unlock)
  useEffect(() => {
    if (!mic.isRunning || mode !== 'wait') return;

    let lastStreakReported = -1;
    return mic.subscribePitchFrames((frame) => {
      const fsm = waitFsmRef.current;
      if (!fsm || fsm.isCompleted()) return;

      const res = fsm.processFrame({
        detectedMidi: !frame.isSilent && frame.midi > 0 ? [frame.midi] : [],
        centsOffsets: [frame.cents],
        clarity: frame.clarity,
      });

      if (res.unlocked) {
        lastStreakReported = 0;
        setWaitStreak(0);
        setWaitIndex(res.currentIndex);
        setWaitTarget(res.currentTarget);
        setWaitCompleted(res.completed);
        if (res.currentTarget) {
          controllerRef.current?.jumpToTick(res.currentTarget.tickStart);
          setLiveHighlights(res.currentTarget.positions);
          setVirtualStatus(
            `Mic mở khóa! Tiếp theo (${res.currentIndex + 1}/${fsm.getTotalEvents()}): ${res.currentTarget.label}`,
          );
        } else {
          setLiveHighlights([]);
          setVirtualStatus('Hoàn thành toàn bộ bài tập bằng Micro Acoustic!');
        }
      } else if (res.consecutiveValidFrames !== lastStreakReported) {
        lastStreakReported = res.consecutiveValidFrames;
        setWaitStreak(res.consecutiveValidFrames);
      }
    });
  }, [mic, mode]);

  // Wire Live Acoustic Microphone Onsets into Play-Along Mode Scoring
  useEffect(() => {
    if (!mic.isRunning || mode !== 'play-along' || !isPlaying || !timeline) return;

    return mic.subscribeNoteOnsets((onset) => {
      // Map score event tickStart to expected time in ms using current tempo & speedPct
      const effectiveBpm = Math.max(30, (timeline.tempoBpm * speedPct) / 100);
      const msPerTick = 60_000 / (effectiveBpm * 960);

      // Compensate onset timestamp against current alphaTab playback clock
      const rawDeltaSec = onset.onsetSec - onset.compensatedOnsetSec;
      const estimatedHitTimeMs = Math.max(
        0,
        currentTimeMsRef.current - rawDeltaSec * 1000,
      );

      let nearestEvent: WaitTargetEvent | null = null;
      let nearestTimeMs = 0;
      let minAbsDiff = Number.POSITIVE_INFINITY;

      for (const ev of timeline.events) {
        if (judgedEventIdsRef.current.has(ev.id)) continue;
        const evTimeMs = ev.tickStart * msPerTick;
        const diff = Math.abs(evTimeMs - estimatedHitTimeMs);
        if (diff < minAbsDiff) {
          minAbsDiff = diff;
          nearestEvent = ev;
          nearestTimeMs = evTimeMs;
        }
      }

      if (!nearestEvent || minAbsDiff > 350) return;

      judgedEventIdsRef.current.add(nearestEvent.id);
      const judgment = evaluateNoteHit({
        eventId: nearestEvent.id,
        measureIndex: nearestEvent.measureIndex,
        expectedMidi: nearestEvent.expectedMidi[0] ?? 0,
        expectedTimeMs: nearestTimeMs,
        detectedMidi: onset.midi,
        detectedTimeMs: estimatedHitTimeMs,
        pitchErrorCents: onset.cents,
        difficulty: difficultyTier,
      });

      playAlongJudgmentsRef.current.push(judgment);
      const summary = summarizeSession(playAlongJudgmentsRef.current);
      setLastJudgmentText(
        `${judgment.label.toUpperCase()} (${onset.noteName}, ${judgment.timingDeltaMs >= 0 ? '+' : ''}${Math.round(judgment.timingDeltaMs)} ms)`,
      );
      setScoreSummary(summary);
    });
  }, [mic, mode, isPlaying, timeline, speedPct, difficultyTier]);

  const handleModeChange = (nextMode: PlaybackMode) => {
    setMode(nextMode);
    resetPlayAlongScore();
    if (nextMode === 'play-along') {
      // Acoustic Bleed protection: mute sample guitar track by default
      setMuteGuitarTrack(true);
    } else if (nextMode === 'listen') {
      setMuteGuitarTrack(false);
    }
    if (nextMode === 'wait') {
      controllerRef.current?.pause();
      const target = waitFsmRef.current?.getCurrentTarget() ?? null;
      if (target) {
        controllerRef.current?.jumpToTick(target.tickStart);
        setLiveHighlights(target.positions);
      }
    }
  };

  const handleVirtualMidiInput = useCallback(
    (midiNotes: readonly number[], sourceLabel: string) => {
      if (midiNotes.length > 0) {
        onPlayPreviewNote(midiNotes[0]!);
      }

      const fsm = waitFsmRef.current;
      if (!fsm || mode !== 'wait') {
        setVirtualStatus(
          `${sourceLabel}: ${midiNotes.map((m) => midiToNoteName(m)).join(' + ')} (chuyển sang Wait Mode để test mở khóa)`,
        );
        return;
      }

      const result = fsm.processFrame({ detectedMidi: midiNotes, clarity: 1 });
      setWaitStreak(result.consecutiveValidFrames);
      setWaitIndex(result.currentIndex);
      setWaitTarget(result.currentTarget);
      setWaitCompleted(result.completed);

      if (result.unlocked) {
        if (result.currentTarget) {
          controllerRef.current?.jumpToTick(result.currentTarget.tickStart);
          setLiveHighlights(result.currentTarget.positions);
          setVirtualStatus(
            `Mở khóa! Đang chờ sự kiện ${result.currentIndex + 1}/${fsm.getTotalEvents()}: ${result.currentTarget.label}`,
          );
        } else {
          setLiveHighlights([]);
          setVirtualStatus('Hoàn thành toàn bộ bài tập trong Wait Mode!');
        }
      } else if (result.consecutiveValidFrames > 0) {
        setVirtualStatus(
          `Đúng cao độ (${result.consecutiveValidFrames}/${result.requiredFrames} khung liên tiếp)`,
        );
      } else {
        setVirtualStatus(
          `Chưa khớp (${midiNotes.map((m) => midiToNoteName(m)).join(' + ')}) — cần ${result.currentTarget?.label ?? ''}`,
        );
      }
    },
    [mode, onPlayPreviewNote],
  );

  // Keyboard virtual input listener while in Wait Mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (mode !== 'wait') return;
      const targetEl = e.target as HTMLElement | null;
      if (
        targetEl &&
        (targetEl.tagName === 'INPUT' ||
          targetEl.tagName === 'SELECT' ||
          targetEl.tagName === 'TEXTAREA')
      ) {
        return;
      }
      const midi = KEYBOARD_MIDI_MAP[e.key.toLowerCase()];
      if (midi !== undefined) {
        e.preventDefault();
        handleVirtualMidiInput([midi], `Phím ${e.key.toUpperCase()}`);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mode, handleVirtualMidiInput]);

  // Optional Web MIDI input listener
  useEffect(() => {
    if (typeof navigator.requestMIDIAccess !== 'function') return;

    let cancelled = false;
    const attachedInputs: MIDIInput[] = [];

    navigator
      .requestMIDIAccess()
      .then((access) => {
        if (cancelled) return;
        access.inputs.forEach((input) => {
          input.onmidimessage = (ev: MIDIMessageEvent) => {
            if (!ev.data || ev.data.length < 3) return;
            const status = ev.data[0] ?? 0;
            const note = ev.data[1] ?? 0;
            const velocity = ev.data[2] ?? 0;
            if ((status & 0xf0) === 0x90 && velocity > 0) {
              handleVirtualMidiInput([note], 'Web MIDI');
            }
          };
          attachedInputs.push(input);
        });
      })
      .catch(() => {
        // Web MIDI permission denied or unavailable
      });

    return () => {
      cancelled = true;
      for (const input of attachedInputs) {
        input.onmidimessage = null;
      }
    };
  }, [handleVirtualMidiInput]);

  const handleOpenLocalScore = async () => {
    const picked = await platformAdapter.files.pickScoreFile();
    if (!picked) return;
    setScoreSourceLabel(`${picked.name} (${picked.format.toUpperCase()})`);
    controllerRef.current?.loadBytes(picked.bytes, picked.name);
  };

  const activeTuning: Tuning = timeline?.tuning ?? STANDARD_TUNING;
  const activeCapo = timeline?.capo ?? 0;
  const totalWaitEvents = timeline?.events.length ?? 0;

  return (
    <div className="workspace">
      <section className="panel" aria-labelledby="score-loader-heading">
        <div className="panel-header">
          <h2 id="score-loader-heading">
            Trình đọc bản nhạc alphaTab &amp; Acoustic Scoring (v1.0)
          </h2>
          <div className="action-buttons">
            <span className="status-pill" data-status={quickTunePassed ? 'ready' : 'idle'}>
              {quickTunePassed ? '6 dây chuẩn' : 'Chưa check dây'}
            </span>
            <button type="button" onClick={onOpenTunerView}>
              Tuner / Hiệu chuẩn ({audioLatencyMs} ms)
            </button>
            <button
              type="button"
              className={mic.isRunning ? 'danger-btn' : 'primary-btn'}
              onClick={() => {
                if (mic.isRunning) {
                  mic.stopMic();
                } else {
                  void mic.startMic();
                }
              }}
            >
              {mic.isRunning ? 'Tắt Micro' : 'Bật Micro Acoustic'}
            </button>
          </div>
        </div>

        {isBluetoothSuspected && mode === 'play-along' && (
          <p role="alert" className="error-banner">
            Độ trễ hiệu chuẩn đang ở mức cao ({audioLatencyMs} ms &gt; 120 ms, nghi ngờ Bluetooth). Hãy dùng tai nghe có dây để chấm điểm Play-Along chính xác.
          </p>
        )}

        {mic.micError && (
          <p role="alert" className="error-banner">
            {mic.micError}
          </p>
        )}

        {loadError && (
          <p role="alert" className="error-banner">
            {loadError}
          </p>
        )}

        <div className="controls-row">
          <div className="field field-wide">
            <label htmlFor="starter-pack-select">Bài tập mẫu (Starter Pack)</label>
            <select
              id="starter-pack-select"
              value={selectedStarterId}
              onChange={(e) => setSelectedStarterId(e.target.value)}
            >
              {STARTER_PACK_EXERCISES.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.title} ({ex.tempoBpm} BPM · {ex.timeSig} · {ex.tuningLabel})
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <button type="button" onClick={() => void handleOpenLocalScore()}>
              Mở file (.gp / .musicxml / .mid)
            </button>
          </div>

          <div className="field">
            <label htmlFor="practice-mode-select">Chế độ tập</label>
            <select
              id="practice-mode-select"
              value={mode}
              onChange={(e) => handleModeChange(e.target.value as PlaybackMode)}
            >
              <option value="listen">Listen (Nghe mẫu)</option>
              <option value="wait">Wait Mode (Chờ đúng nốt)</option>
              <option value="play-along">Play-Along (Chấm theo nhịp)</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="difficulty-tier-select">Mức độ khó chấm điểm</label>
            <select
              id="difficulty-tier-select"
              value={difficultyTier}
              onChange={(e) => onChangeDifficultyTier(e.target.value as DifficultyTier)}
            >
              {(Object.keys(DIFFICULTY_LABELS) as DifficultyTier[]).map((tier) => (
                <option key={tier} value={tier}>
                  {DIFFICULTY_LABELS[tier]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="controls-row studio-transport-row">
          <div className="action-buttons">
            <button
              type="button"
              className="primary-btn"
              disabled={!playerReady || mode === 'wait'}
              onClick={() => {
                if (isPlaying) {
                  controllerRef.current?.pause();
                } else {
                  if (mode === 'play-along') {
                    resetPlayAlongScore();
                  }
                  controllerRef.current?.play(mode);
                }
              }}
            >
              {isPlaying ? 'Tạm dừng' : 'Phát Tab'}
            </button>
            <button
              type="button"
              onClick={() => {
                controllerRef.current?.stop();
                resetPlayAlongScore();
                waitFsmRef.current?.reset();
                const first = waitFsmRef.current?.getCurrentTarget() ?? null;
                setWaitTarget(first);
                setWaitIndex(0);
                setWaitStreak(0);
                setWaitCompleted(false);
                setLiveHighlights(first?.positions ?? []);
              }}
            >
              Dừng / Về đầu
            </button>
          </div>

          <div className="field field-wide">
            <label htmlFor="speed-pct-range">Tốc độ phát: {speedPct}%</label>
            <input
              id="speed-pct-range"
              type="range"
              min={50}
              max={125}
              step={5}
              value={speedPct}
              onChange={(e) => setSpeedPct(Number(e.target.value))}
            />
          </div>

          <div className="field field-toggle">
            <label htmlFor="count-in-toggle" className="checkbox-label">
              <input
                id="count-in-toggle"
                type="checkbox"
                checked={countInEnabled}
                onChange={(e) => setCountInEnabled(e.target.checked)}
              />
              <span>Count-in</span>
            </label>
          </div>

          <div className="field field-toggle">
            <label htmlFor="tab-metronome-toggle" className="checkbox-label">
              <input
                id="tab-metronome-toggle"
                type="checkbox"
                checked={metronomeEnabled}
                onChange={(e) => setMetronomeEnabled(e.target.checked)}
              />
              <span>Metronome</span>
            </label>
          </div>

          <div className="field field-toggle">
            <label htmlFor="mute-guitar-toggle" className="checkbox-label">
              <input
                id="mute-guitar-toggle"
                type="checkbox"
                checked={muteGuitarTrack}
                onChange={(e) => setMuteGuitarTrack(e.target.checked)}
              />
              <span>Mute Guitar mẫu</span>
            </label>
          </div>
        </div>

        {mode === 'play-along' && (
          <div className="scoring-hud">
            <div>
              <strong>Play-Along HUD:</strong> {lastJudgmentText}
            </div>
            <div className="action-buttons">
              {scoreSummary ? (
                <span>
                  Chính xác: <strong>{scoreSummary.accuracyPct}%</strong> &bull; Perfect:{' '}
                  {scoreSummary.perfectCount} &bull; Good: {scoreSummary.goodCount} &bull; Miss:{' '}
                  {scoreSummary.missCount}
                  {scoreSummary.problemMeasures.length > 0 &&
                    ` · Ô nhịp cần ôn: ${scoreSummary.problemMeasures.map((m) => m + 1).join(', ')}`}
                </span>
              ) : (
                <span className="muted-text">
                  Khuyên dùng tai nghe có dây. Bấm Phát Tab và gảy theo nhịp để chấm điểm.
                </span>
              )}

              <button
                type="button"
                onClick={() => {
                  const summary = scoreSummary ?? summarizeSession(playAlongJudgmentsRef.current);
                  void progressRepo
                    .savePracticeSession({
                      id: `sess-${Date.now()}`,
                      songId: selectedStarterId,
                      songTitle: scoreSourceLabel,
                      mode: 'play-along',
                      difficultyTier,
                      speedPct,
                      accuracyPct: summary.accuracyPct,
                      perfectCount: summary.perfectCount,
                      goodCount: summary.goodCount,
                      missCount: summary.missCount,
                      problemMeasures: [...summary.problemMeasures],
                      durationSec: Math.round(currentTimeMsRef.current / 1000),
                      playedAt: new Date().toISOString(),
                    })
                    .then(() => {
                      setSavedBanner('Đã lưu phiên tập vào Dashboard!');
                      onSessionSaved?.();
                    });
                }}
              >
                Lưu phiên tập
              </button>

              {platformAdapter.recording.isSupported() && (
                <button
                  type="button"
                  className={isRecordingReview ? 'danger-btn' : ''}
                  disabled={!mic.isRunning && !isRecordingReview}
                  onClick={() => {
                    if (isRecordingReview) {
                      void platformAdapter.recording.stopRecording().then(async (blob) => {
                        setIsRecordingReview(false);
                        if (!blob) return;
                        const durationSec = Math.max(
                          1,
                          Math.round((performance.now() - recordingStartMsRef.current) / 1000),
                        );
                        await progressRepo.saveRecording({
                          id: `rec-${Date.now()}`,
                          sessionId: `sess-${Date.now()}`,
                          songTitle: scoreSourceLabel,
                          mimeType: blob.type || 'audio/webm',
                          audioBlob: blob,
                          durationSec,
                          createdAt: new Date().toISOString(),
                        });
                        setReviewClipUrl((prev) => {
                          if (prev) URL.revokeObjectURL(prev);
                          return URL.createObjectURL(blob);
                        });
                        setSavedBanner('Đã lưu bản thu Self-Review!');
                        onSessionSaved?.();
                      });
                    } else {
                      const stream = mic.getMediaStream();
                      if (!stream) return;
                      recordingStartMsRef.current = performance.now();
                      void platformAdapter.recording
                        .startRecording(stream)
                        .then(() => setIsRecordingReview(true));
                    }
                  }}
                >
                  {isRecordingReview ? 'Dừng Ghi âm' : 'Ghi âm Self-Review'}
                </button>
              )}
            </div>
          </div>
        )}

        {savedBanner && <p className="muted-text" style={{ marginTop: '0.5rem' }}>{savedBanner}</p>}
        {reviewClipUrl && (
          <div style={{ marginTop: '0.5rem' }}>
            <audio controls src={reviewClipUrl} />
          </div>
        )}

        <div className="two-col-grid studio-subpanels">
          <div className="subpanel">
            <h3>A–B Loop &amp; Speed Trainer</h3>
            <div className="controls-row">
              <div className="field field-toggle">
                <label htmlFor="ab-loop-toggle" className="checkbox-label">
                  <input
                    id="ab-loop-toggle"
                    type="checkbox"
                    checked={loopEnabled}
                    onChange={(e) => setLoopEnabled(e.target.checked)}
                  />
                  <span>Bật A–B Loop</span>
                </label>
              </div>

              <div className="field">
                <label htmlFor="loop-start-input">Ô nhịp A</label>
                <input
                  id="loop-start-input"
                  type="number"
                  min={1}
                  max={Math.max(1, timeline?.measureCount ?? 1)}
                  value={loopStartMeasure}
                  onChange={(e) => setLoopStartMeasure(Number(e.target.value))}
                />
              </div>

              <div className="field">
                <label htmlFor="loop-end-input">Ô nhịp B</label>
                <input
                  id="loop-end-input"
                  type="number"
                  min={loopStartMeasure}
                  max={Math.max(1, timeline?.measureCount ?? 1)}
                  value={loopEndMeasure}
                  onChange={(e) => setLoopEndMeasure(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="controls-row" style={{ marginTop: '0.75rem' }}>
              <div className="field field-toggle">
                <label htmlFor="speed-trainer-toggle" className="checkbox-label">
                  <input
                    id="speed-trainer-toggle"
                    type="checkbox"
                    checked={speedTrainerEnabled}
                    onChange={(e) => setSpeedTrainerEnabled(e.target.checked)}
                  />
                  <span>Speed Trainer (+{trainerStepPct}% khi &ge; {trainerPassPct}%)</span>
                </label>
              </div>

              <div className="field">
                <label htmlFor="trainer-start-input">Start %</label>
                <input
                  id="trainer-start-input"
                  type="number"
                  min={50}
                  max={120}
                  step={5}
                  value={trainerStartPct}
                  onChange={(e) => setTrainerStartPct(Number(e.target.value))}
                />
              </div>

              <div className="field">
                <label htmlFor="trainer-target-input">Target %</label>
                <input
                  id="trainer-target-input"
                  type="number"
                  min={55}
                  max={125}
                  step={5}
                  value={trainerTargetPct}
                  onChange={(e) => setTrainerTargetPct(Number(e.target.value))}
                />
              </div>

              <div className="field">
                <label htmlFor="trainer-sim-acc">Sim Loop Accuracy %</label>
                <input
                  id="trainer-sim-acc"
                  type="number"
                  min={0}
                  max={100}
                  value={simulatedLoopAccuracy}
                  onChange={(e) => setSimulatedLoopAccuracy(Number(e.target.value))}
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  const res = speedTrainerFsmRef.current.recordLoopResult(simulatedLoopAccuracy);
                  setTrainerLoops({
                    completed: res.completedLoops,
                    passed: res.passedLoops,
                  });
                  setSpeedPct(res.nextSpeedPct);
                }}
              >
                Giả lập hết vòng lặp
              </button>
            </div>
            <p className="muted-text" style={{ marginTop: '0.5rem' }}>
              Speed Trainer: {trainerLoops.passed}/{trainerLoops.completed} vòng đạt &bull; Tốc độ hiện tại {speedPct}%
            </p>
          </div>

          <div className="subpanel">
            <h3>Wait Mode (Acoustic Mic / Virtual Input)</h3>
            <p className="muted-text">
              Sự kiện: <strong>{Math.min(waitIndex + 1, Math.max(1, totalWaitEvents))} / {totalWaitEvents}</strong> &bull; Mục tiêu:{' '}
              <strong>{waitCompleted ? 'Hoàn tất!' : waitTarget?.label ?? '—'}</strong> &bull; Streak: <strong>{waitStreak} / 3</strong>
            </p>
            <div className="action-buttons" style={{ marginTop: '0.75rem' }}>
              <button
                type="button"
                className="primary-btn"
                disabled={waitCompleted || !waitTarget}
                onClick={() => {
                  if (!waitTarget) return;
                  if (mode !== 'wait') {
                    handleModeChange('wait');
                  }
                  const res = waitFsmRef.current?.submitVirtualInput(waitTarget.expectedMidi);
                  if (!res) return;
                  onPlayPreviewNote(waitTarget.expectedMidi[0]!);
                  setWaitStreak(res.consecutiveValidFrames);
                  setWaitIndex(res.currentIndex);
                  setWaitTarget(res.currentTarget);
                  setWaitCompleted(res.completed);
                  if (res.currentTarget) {
                    controllerRef.current?.jumpToTick(res.currentTarget.tickStart);
                    setLiveHighlights(res.currentTarget.positions);
                  } else {
                    setLiveHighlights([]);
                  }
                  setVirtualStatus(
                    res.completed
                      ? 'Hoàn thành toàn bộ bài tập trong Wait Mode!'
                      : `Virtual Hit mở khóa -> ${res.currentTarget?.label ?? ''}`,
                  );
                }}
              >
                Gửi đúng nốt mục tiêu (Virtual Hit)
              </button>

              <button
                type="button"
                onClick={() => {
                  waitFsmRef.current?.reset();
                  const first = waitFsmRef.current?.getCurrentTarget() ?? null;
                  setWaitIndex(0);
                  setWaitTarget(first);
                  setWaitStreak(0);
                  setWaitCompleted(false);
                  setLiveHighlights(first?.positions ?? []);
                  if (first) {
                    controllerRef.current?.jumpToTick(first.tickStart);
                  }
                  setVirtualStatus('Đã đặt lại Wait Mode về đầu bài');
                }}
              >
                Reset Wait Mode
              </button>
            </div>
            <p className="muted-text" style={{ marginTop: '0.5rem' }}>
              {virtualStatus} &bull; Phím tắt: <code>A S D F G H J K</code> hoặc gảy trực tiếp vào Mic.
            </p>
          </div>
        </div>
      </section>

      <section className="panel" aria-labelledby="live-fretboard-heading">
        <div className="panel-header">
          <h2 id="live-fretboard-heading">
            Live Fretboard Sync &mdash; {scoreSourceLabel}
          </h2>
          <span className="muted-text">
            Capo {activeCapo} &bull; {timeline ? `${timeline.tempoBpm} BPM · ${timeline.measureCount} ô nhịp` : 'Loading...'}
          </span>
        </div>

        <Fretboard
          tuning={activeTuning}
          capo={activeCapo}
          leftHanded={leftHanded}
          activeVoicing={null}
          liveHighlights={liveHighlights}
          showScaleOverlay={false}
          scaleTonic="C"
          scaleType="major"
          onPlayNote={(midi) => handleVirtualMidiInput([midi], 'Cần đàn')}
        />
      </section>

      <section className="panel" aria-labelledby="alphatab-score-heading">
        <div className="panel-header">
          <h2 id="alphatab-score-heading">Tablature &amp; Bản nhạc</h2>
          <span ref={tickReadoutRef} className="status-pill">
            Tick 0 · 0.0s
          </span>
        </div>
        <div className="alphatab-viewport">
          <div ref={scoreContainerRef} className="alphatab-surface" />
        </div>
      </section>
    </div>
  );
}
