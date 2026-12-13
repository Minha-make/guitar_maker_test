import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LookaheadMetronome,
  MasterAudioClock,
  TIME_SIGNATURES,
} from '@guitar/audio-dsp';
import {
  SCORING_TOLERANCES,
  STRUMMING_PATTERNS,
  buildChordCurriculum,
  evaluateChordLearningState,
  type ChordExerciseLevelNumber,
  type ChordVoicing,
  type DifficultyTier,
  type StrumStroke,
} from '@guitar/music-core';
import type { ChordMasteryRecord } from '@guitar/platform-adapter';
import type { MicEngineHandle } from '../audio/useMicEngine.js';

interface ChordExercisePanelProps {
  voicing: ChordVoicing | null;
  difficultyTier: DifficultyTier;
  mic: MicEngineHandle;
  masteryRecord: ChordMasteryRecord | null;
  onPlayNote: (midi: number) => void;
  onPlayChord: (midiNotes: readonly number[], direction: 'down' | 'up', arpeggio?: boolean) => void;
  onCompleteLevel: (
    chordName: string,
    level: ChordExerciseLevelNumber,
    accuracyPct: number,
  ) => Promise<void>;
  onToggleLearned: (chordName: string, learned: boolean) => Promise<void>;
  onLaunchLevel4Drill: (chordA: string, chordB: string) => void;
}

const STROKE_ARROWS: Record<StrumStroke, string> = {
  D: '↓',
  U: '↑',
  X: '×',
  '-': '·',
};

export function ChordExercisePanel({
  voicing,
  difficultyTier,
  mic,
  masteryRecord,
  onPlayNote,
  onPlayChord,
  onCompleteLevel,
  onToggleLearned,
  onLaunchLevel4Drill,
}: ChordExercisePanelProps) {
  const [activeLevel, setActiveLevel] = useState<ChordExerciseLevelNumber>(1);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  // Level 1 state (discrete passed string indices)
  const [passedStrings, setPassedStrings] = useState<readonly number[]>([]);
  const pitchReadoutRef = useRef<HTMLSpanElement | null>(null);
  const level1PitchStreakRef = useRef<number>(0);

  // Level 2 state (discrete rep counter 0..3)
  const [level2Reps, setLevel2Reps] = useState<number>(0);
  const sustainBarRef = useRef<HTMLDivElement | null>(null);
  const sustainStatusRef = useRef<HTMLSpanElement | null>(null);
  const level2StreakRef = useRef<number>(0);
  const level2WaitingLiftRef = useRef<boolean>(false);

  // Level 3 Metronome state (Two Clocks Lookahead + rAF visual refs)
  const [level3Running, setLevel3Running] = useState<boolean>(false);
  const level3ClockRef = useRef<MasterAudioClock | null>(null);
  const level3MetronomeRef = useRef<LookaheadMetronome | null>(null);
  const level3StepsRef = useRef<HTMLDivElement | null>(null);
  const level3BarStatusRef = useRef<HTMLSpanElement | null>(null);

  const curriculum = useMemo(
    () => (voicing ? buildChordCurriculum(voicing, difficultyTier) : null),
    [voicing, difficultyTier],
  );

  const learningStatus = useMemo(
    () =>
      voicing ? evaluateChordLearningState(voicing.displayName, masteryRecord) : null,
    [voicing, masteryRecord],
  );

  const stopLevel3Audio = useCallback(() => {
    level3MetronomeRef.current?.stop();
    level3MetronomeRef.current?.dispose();
    level3MetronomeRef.current = null;
    void level3ClockRef.current?.dispose();
    level3ClockRef.current = null;
    setLevel3Running(false);
  }, []);

  // Reset exercise progress cleanly when switching chord or level, and dispose audio
  useEffect(() => {
    setPassedStrings([]);
    setLevel2Reps(0);
    setStatusFeedback(null);
    level1PitchStreakRef.current = 0;
    level2StreakRef.current = 0;
    level2WaitingLiftRef.current = false;
    stopLevel3Audio();
  }, [voicing?.displayName, stopLevel3Audio]);

  useEffect(() => {
    setStatusFeedback(null);
    level1PitchStreakRef.current = 0;
    level2StreakRef.current = 0;
    level2WaitingLiftRef.current = false;
    if (activeLevel !== 3) {
      stopLevel3Audio();
    }
  }, [activeLevel, stopLevel3Audio]);

  useEffect(() => {
    return () => {
      stopLevel3Audio();
    };
  }, [stopLevel3Audio]);

  const currentExercise = curriculum?.levels.find((lv) => lv.level === activeLevel) ?? null;
  const arpeggioTargets = currentExercise?.level === 1 ? (currentExercise.arpeggioTargets ?? []) : [];
  const nextTargetIndex = arpeggioTargets.findIndex(
    (t) => !passedStrings.includes(t.stringIndex),
  );
  const activeArpTarget =
    nextTargetIndex >= 0 ? (arpeggioTargets[nextTargetIndex] ?? null) : null;

  const markStringPassed = useCallback(
    (stringIndex: number) => {
      if (!voicing) return;
      setPassedStrings((prev) => {
        if (prev.includes(stringIndex)) return prev;
        const next = [...prev, stringIndex];
        if (next.length === arpeggioTargets.length && arpeggioTargets.length > 0) {
          void onCompleteLevel(voicing.displayName, 1, 100).then(() => {
            setStatusFeedback(
              `Hoàn thành Level 1 cho ${voicing.displayName}! Gợi ý chuyển sang Level 2.`,
            );
          });
        }
        return next;
      });
    },
    [voicing, arpeggioTargets.length, onCompleteLevel],
  );

  // Level 1 Mic Monophonic Arpeggio Checker
  useEffect(() => {
    level1PitchStreakRef.current = 0;
    if (activeLevel !== 1 || !mic.isRunning || !activeArpTarget || !voicing) {
      return;
    }

    const tolCents = SCORING_TOLERANCES[difficultyTier].pitchCents;
    return mic.subscribePitchFrames((frame) => {
      if (frame.isSilent || frame.freqHz <= 0 || frame.clarity < 0.72) {
        level1PitchStreakRef.current = 0;
        if (pitchReadoutRef.current) {
          pitchReadoutRef.current.textContent = `Đang chờ Dây ${activeArpTarget.stringNumber} (${activeArpTarget.noteName})...`;
        }
        return;
      }

      const diffCents = Math.abs((frame.midi - activeArpTarget.midi) * 100 + frame.cents);
      if (pitchReadoutRef.current) {
        pitchReadoutRef.current.textContent = `Nghe thấy ${frame.noteName} (${Math.round(diffCents)} cents lệch)`;
      }

      if (diffCents <= tolCents) {
        level1PitchStreakRef.current += 1;
        if (level1PitchStreakRef.current >= 2) {
          level1PitchStreakRef.current = 0;
          markStringPassed(activeArpTarget.stringIndex);
        }
      } else {
        level1PitchStreakRef.current = 0;
      }
    });
  }, [activeLevel, mic, activeArpTarget, voicing, difficultyTier, markStringPassed]);

  // Level 2 Mic Chromagram Sustain & Lift-Land Checker
  useEffect(() => {
    if (activeLevel !== 2 || !voicing || !currentExercise) {
      mic.setPolyphonicEnabled(false);
      return;
    }

    mic.setPolyphonicEnabled(true);
    const requiredReps = currentExercise.requiredReps ?? 3;
    const requiredFrames = currentExercise.requiredStableFrames ?? 4;

    if (!mic.isRunning) {
      return () => {
        mic.setPolyphonicEnabled(false);
      };
    }

    const unsubscribe = mic.subscribeChordFrames((frame) => {
      const targetName = voicing.displayName.toLowerCase();
      const detected = frame.chordName?.toLowerCase() ?? null;
      const matches = !frame.isSilent && detected === targetName;

      if (level2WaitingLiftRef.current) {
        if (frame.isSilent || detected !== targetName) {
          level2WaitingLiftRef.current = false;
          level2StreakRef.current = 0;
          if (sustainStatusRef.current) {
            sustainStatusRef.current.textContent = 'Đã nhấc tay! Đặt lại hợp âm và quạt lượt mới...';
          }
          if (sustainBarRef.current) {
            sustainBarRef.current.style.width = '0%';
          }
        }
        return;
      }

      if (matches) {
        level2StreakRef.current += 1;
        const pct = Math.min(100, Math.round((level2StreakRef.current / requiredFrames) * 100));
        if (sustainBarRef.current) {
          sustainBarRef.current.style.width = `${pct}%`;
        }
        if (sustainStatusRef.current) {
          sustainStatusRef.current.textContent = `Giữ vang ${voicing.displayName}... (${pct}%)`;
        }

        if (level2StreakRef.current >= requiredFrames) {
          level2StreakRef.current = 0;
          level2WaitingLiftRef.current = true;
          setLevel2Reps((prev) => {
            const next = Math.min(requiredReps, prev + 1);
            if (next >= requiredReps) {
              void onCompleteLevel(voicing.displayName, 2, 100).then(() => {
                setStatusFeedback(
                  `Tuyệt vời! Bạn đã đạt Level 2 cho ${voicing.displayName} (Đã biết).`,
                );
              });
            }
            return next;
          });
        }
      } else {
        level2StreakRef.current = Math.max(0, level2StreakRef.current - 1);
        const pct = Math.min(100, Math.round((level2StreakRef.current / requiredFrames) * 100));
        if (sustainBarRef.current) {
          sustainBarRef.current.style.width = `${pct}%`;
        }
        if (sustainStatusRef.current) {
          sustainStatusRef.current.textContent = frame.chordName
            ? `Đang nghe thấy ${frame.chordName} — hãy bấm rõ ${voicing.displayName}`
            : `Đang chờ quạt hợp âm ${voicing.displayName}...`;
        }
      }
    });

    return () => {
      unsubscribe();
      mic.setPolyphonicEnabled(false);
    };
  }, [activeLevel, voicing, currentExercise, mic, onCompleteLevel]);

  const level3Pattern = useMemo(() => {
    const pid = currentExercise?.patternId ?? 'ballad-4-4';
    return STRUMMING_PATTERNS.find((p) => p.id === pid) ?? STRUMMING_PATTERNS[0]!;
  }, [currentExercise?.patternId]);

  // Level 3 Two-Clocks rAF step highlight & 4-bar completion monitor
  useEffect(() => {
    if (!level3Running || activeLevel !== 3 || !voicing || !currentExercise) {
      return;
    }

    let rafId = 0;
    const totalBars = currentExercise.requiredReps ?? 4;
    const stepsPerBar = level3Pattern.steps.length;
    const totalSteps = totalBars * stepsPerBar;
    let completedTriggered = false;

    const tickVisual = () => {
      const clock = level3ClockRef.current;
      const met = level3MetronomeRef.current;
      if (clock && met) {
        const visual = met.getVisualStateAt(clock.getCurrentTimeSec());
        if (visual.currentBeat && !visual.currentBeat.isCountIn) {
          const beatIdx = visual.currentBeat.beatIndex;
          const stepIndex = beatIdx % stepsPerBar;
          const barNum = Math.min(totalBars, Math.floor(beatIdx / stepsPerBar) + 1);

          if (level3StepsRef.current) {
            level3StepsRef.current.querySelectorAll('.strum-step').forEach((el, idx) => {
              if (idx === stepIndex) el.setAttribute('data-active', 'true');
              else el.removeAttribute('data-active');
            });
          }

          if (level3BarStatusRef.current) {
            level3BarStatusRef.current.textContent = `Ô nhịp ${barNum} / ${totalBars}`;
          }

          if (!completedTriggered && beatIdx >= totalSteps - 1) {
            completedTriggered = true;
            window.setTimeout(() => {
              stopLevel3Audio();
              void onCompleteLevel(voicing.displayName, 3, 100).then(() => {
                setStatusFeedback(
                  `Hoàn thành Level 3 giữ nhịp cho ${voicing.displayName}!`,
                );
              });
            }, 250);
          }
        } else if (visual.currentBeat?.isCountIn && level3BarStatusRef.current) {
          level3BarStatusRef.current.textContent = 'Đếm nhịp chuẩn bị...';
        }
      }
      rafId = window.requestAnimationFrame(tickVisual);
    };

    rafId = window.requestAnimationFrame(tickVisual);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [
    level3Running,
    activeLevel,
    voicing,
    currentExercise,
    level3Pattern.steps.length,
    stopLevel3Audio,
    onCompleteLevel,
  ]);

  const toggleLevel3Metronome = async () => {
    if (level3Running) {
      stopLevel3Audio();
      return;
    }
    if (!currentExercise || !voicing) return;

    const targetBpm = currentExercise.targetBpm ?? 75;
    if (!level3ClockRef.current) {
      level3ClockRef.current = new MasterAudioClock();
    }
    const clock = level3ClockRef.current;
    await clock.resume();

    if (!level3MetronomeRef.current) {
      level3MetronomeRef.current = new LookaheadMetronome({
        clock,
        initialConfig: {
          bpm: targetBpm * level3Pattern.subdivisionsPerBeat,
          timeSignature: TIME_SIGNATURES['4/4'],
          countInBars: 1,
        },
      });
    }

    const met = level3MetronomeRef.current;
    met.setBpm(targetBpm * level3Pattern.subdivisionsPerBeat);
    met.setTimeSignature({
      beatsPerBar: level3Pattern.steps.length,
      beatUnit: 8,
    });
    met.setCountInBars(1);
    met.start(0.03);
    setLevel3Running(true);
  };

  if (!voicing || !curriculum || !learningStatus || !currentExercise) {
    return null;
  }

  return (
    <section
      className="panel chord-exercise-panel"
      aria-labelledby="chord-exercise-heading"
    >
      <div className="panel-header">
        <div>
          <h2 id="chord-exercise-heading">
            Bài tập theo Level: Hợp âm {voicing.displayName}
          </h2>
          <p className="muted-text" style={{ margin: '0.2rem 0 0' }}>
            Tập lần lượt Lv 1 &rarr; Lv 4 (tự do chọn cấp độ). Hoàn thành Lv 1 + Lv 2 để tự động mở khóa trạng thái Đã biết.
          </p>
        </div>

        <div className="action-buttons">
          <span
            className="status-pill"
            data-status={learningStatus.isLearned ? 'ready' : 'idle'}
          >
            {learningStatus.statusLabel} ({learningStatus.completedLevels.length}/4 Lv)
          </span>
          <button
            type="button"
            className={learningStatus.isLearned ? 'secondary-active-btn' : ''}
            onClick={() =>
              void onToggleLearned(voicing.displayName, !learningStatus.isLearned)
            }
          >
            {learningStatus.isLearned
              ? '✓ Đã biết hợp âm này'
              : '+ Đánh dấu đã biết'}
          </button>
        </div>
      </div>

      {/* 4-Level Stepper Tabs */}
      <div className="level-tabs" role="tablist" aria-label="Cấp độ bài tập hợp âm">
        {curriculum.levels.map((lv) => {
          const isCompleted = learningStatus.completedLevels.includes(lv.level);
          const isSelected = activeLevel === lv.level;
          return (
            <button
              key={lv.level}
              type="button"
              role="tab"
              aria-selected={isSelected}
              className={`level-tab-btn ${isSelected ? 'is-active' : ''} ${
                isCompleted ? 'is-completed' : ''
              }`}
              onClick={() => setActiveLevel(lv.level)}
            >
              <span className="level-tab-top">
                <strong>Level {lv.level}</strong>
                <span>{isCompleted ? '✓ Xong' : lv.badge}</span>
              </span>
              <span className="level-tab-title">{lv.title}</span>
            </button>
          );
        })}
      </div>

      {statusFeedback && (
        <p className="success-banner" role="status">
          {statusFeedback}
        </p>
      )}

      {/* Active Level Body */}
      <div className="level-exercise-body">
        <div className="exercise-objective">
          <strong>Mục tiêu Level {currentExercise.level}:</strong> {currentExercise.objective}
        </div>

        <ul className="exercise-instructions">
          {currentExercise.instructions.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>

        {/* LEVEL 1: String-by-string Clean Arpeggio */}
        {currentExercise.level === 1 && (
          <div className="level-runner-box">
            <div className="action-buttons" style={{ marginBottom: '0.8rem' }}>
              <button
                type="button"
                className={mic.isRunning ? 'danger-btn' : 'primary-btn'}
                onClick={() => {
                  if (mic.isRunning) mic.stopMic();
                  else void mic.startMic();
                }}
              >
                {mic.isRunning ? 'Tắt Micro' : 'Bật Micro chấm từng dây'}
              </button>
              <button
                type="button"
                onClick={() => onPlayChord(voicing.soundingMidi, 'down', true)}
              >
                ♪ Nghe rải cả hợp âm
              </button>
              <button
                type="button"
                onClick={() => setPassedStrings([])}
                disabled={passedStrings.length === 0}
              >
                Làm lại từ đầu
              </button>
              {mic.isRunning && (
                <span ref={pitchReadoutRef} className="status-pill" data-status="loading">
                  Đang lắng nghe từng dây...
                </span>
              )}
            </div>

            <div className="arpeggio-grid">
              {arpeggioTargets.map((target) => {
                const passed = passedStrings.includes(target.stringIndex);
                const isNext = activeArpTarget?.stringIndex === target.stringIndex;
                return (
                  <div
                    key={target.stringIndex}
                    className={`arpeggio-string-card ${passed ? 'is-passed' : ''} ${
                      isNext ? 'is-next' : ''
                    }`}
                  >
                    <div className="arpeggio-card-head">
                      <strong>Dây {target.stringNumber}</strong>
                      <span>{passed ? '✓ Sạch' : isNext ? 'Đang kiểm tra' : 'Chờ'}</span>
                    </div>
                    <div className="arpeggio-card-meta">
                      {target.fret === 0 ? 'Dây buông' : `Ngăn ${target.fret}`} &bull; Nốt{' '}
                      <strong>{target.noteName}</strong>
                    </div>
                    <div className="action-buttons" style={{ marginTop: '0.45rem' }}>
                      <button
                        type="button"
                        onClick={() => onPlayNote(target.midi)}
                      >
                        ♪ Nghe nốt
                      </button>
                      {!passed && (
                        <button
                          type="button"
                          className={isNext ? 'primary-btn' : ''}
                          onClick={() => markStringPassed(target.stringIndex)}
                        >
                          ✓ Sạch dây
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* LEVEL 2: Full Chord Sustain & Lift-Land x3 */}
        {currentExercise.level === 2 && (
          <div className="level-runner-box">
            <div className="action-buttons" style={{ marginBottom: '0.8rem' }}>
              <button
                type="button"
                className={mic.isRunning ? 'danger-btn' : 'primary-btn'}
                onClick={() => {
                  if (mic.isRunning) mic.stopMic();
                  else void mic.startMic();
                }}
              >
                {mic.isRunning ? 'Tắt Micro' : 'Bật Micro chấm hợp âm'}
              </button>
              <button
                type="button"
                onClick={() => onPlayChord(voicing.soundingMidi, 'down', false)}
              >
                ♪ Nghe mẫu hợp âm {voicing.displayName}
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetReps = currentExercise.requiredReps ?? 3;
                  const next = Math.min(targetReps, level2Reps + 1);
                  setLevel2Reps(next);
                  if (next >= targetReps) {
                    void onCompleteLevel(voicing.displayName, 2, 100).then(() => {
                      setStatusFeedback(
                        `Hoàn thành Level 2 cho ${voicing.displayName} (Đã biết)!`,
                      );
                    });
                  }
                }}
              >
                ✓ Xác nhận 1 lượt ({level2Reps}/{currentExercise.requiredReps ?? 3})
              </button>
            </div>

            <div className="sustain-box">
              <div className="sustain-header">
                <span ref={sustainStatusRef}>
                  {mic.isRunning
                    ? `Hãy quạt trọn hợp âm ${voicing.displayName} và giữ vang...`
                    : 'Bật Micro để máy đo giữ vang tự động hoặc bấm nút Xác nhận sau mỗi lần nhấc tay – đặt lại.'}
                </span>
                <strong>
                  Lượt đạt: {level2Reps} / {currentExercise.requiredReps ?? 3}
                </strong>
              </div>
              <div className="sustain-meter-track">
                <div ref={sustainBarRef} className="sustain-meter-fill" style={{ width: '0%' }} />
              </div>
            </div>
          </div>
        )}

        {/* LEVEL 3: Rhythm Strumming Hold */}
        {currentExercise.level === 3 && (
          <div className="level-runner-box">
            <div className="action-buttons" style={{ marginBottom: '0.8rem' }}>
              <button
                type="button"
                className={level3Running ? 'danger-btn' : 'primary-btn'}
                onClick={() => void toggleLevel3Metronome()}
              >
                {level3Running
                  ? 'Dừng Metronome'
                  : `Bắt đầu 4 ô nhịp (${currentExercise.targetBpm ?? 75} BPM)`}
              </button>
              <button
                type="button"
                onClick={() => {
                  stopLevel3Audio();
                  void onCompleteLevel(voicing.displayName, 3, 100).then(() => {
                    setStatusFeedback(
                      `Đã ghi nhận hoàn thành Level 3 cho ${voicing.displayName}!`,
                    );
                  });
                }}
              >
                ✓ Hoàn thành Level 3
              </button>
              <span ref={level3BarStatusRef} className="status-pill" data-status={level3Running ? 'ready' : 'idle'}>
                {level3Pattern.name} &bull; {currentExercise.targetBpm ?? 75} BPM
              </span>
            </div>

            <div ref={level3StepsRef} className="strum-steps-row">
              {level3Pattern.steps.map((stroke, idx) => (
                <div key={idx} className="strum-step">
                  <span className="strum-arrow">{STROKE_ARROWS[stroke]}</span>
                  <span className="strum-code">{stroke}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* LEVEL 4: Companion Chord Switching Drill */}
        {currentExercise.level === 4 && (
          <div className="level-runner-box">
            <p className="muted-text" style={{ marginTop: 0 }}>
              Chọn một hợp âm hay đi cùng với <strong>{voicing.displayName}</strong> để luyện chuyển tay nhanh trong 60 giây (Mục tiêu &ge; {currentExercise.targetSwitchesPerMin ?? 18} lần/phút):
            </p>
            <div className="companion-grid">
              {(currentExercise.companionChords ?? []).map((partner) => (
                <div key={partner} className="companion-card">
                  <div className="companion-pair-title">
                    {voicing.displayName} &harr; {partner}
                  </div>
                  <button
                    type="button"
                    className="primary-btn"
                    onClick={() => onLaunchLevel4Drill(voicing.displayName, partner)}
                  >
                    🥁 Thử thách 60s
                  </button>
                </div>
              ))}
            </div>
            <div className="action-buttons" style={{ marginTop: '0.85rem' }}>
              <button
                type="button"
                onClick={() => {
                  void onCompleteLevel(voicing.displayName, 4, 100).then(() => {
                    setStatusFeedback(
                      `Chúc mừng! Bạn đã đạt cấp độ Thành thạo (Lv 4) với ${voicing.displayName}!`,
                    );
                  });
                }}
              >
                ✓ Đánh dấu đã hoàn thành Level 4
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
