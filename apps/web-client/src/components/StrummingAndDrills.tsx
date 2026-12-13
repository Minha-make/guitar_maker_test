import { useEffect, useMemo, useRef, useState } from 'react';
import {
  LookaheadMetronome,
  MasterAudioClock,
  TIME_SIGNATURES,
} from '@guitar/audio-dsp';
import {
  ChordTransitionDrillFsm,
  STRUMMING_PATTERNS,
  evaluateStrumHit,
  type DifficultyTier,
  type StrumStroke,
} from '@guitar/music-core';
import { createLocalProgressRepository } from '@guitar/platform-adapter';
import type { MicEngineHandle } from '../audio/useMicEngine.js';
import { usePracticeStore } from '../store/usePracticeStore.js';

interface StrummingAndDrillsProps {
  mic: MicEngineHandle;
  difficultyTier: DifficultyTier;
  onSessionSaved?: () => void;
}

const CHORD_PROGRESSIONS: ReadonlyArray<{ id: string; label: string; chords: readonly string[] }> = [
  { id: 'pop', label: 'C - G - Am - F', chords: ['C', 'G', 'Am', 'F'] },
  { id: 'campfire', label: 'G - D - Em - C', chords: ['G', 'D', 'Em', 'C'] },
  { id: 'minor', label: 'Am - F - C - G', chords: ['Am', 'F', 'C', 'G'] },
];

const OPEN_CHORD_CHOICES = ['C', 'G', 'D', 'A', 'E', 'Am', 'Em', 'Dm', 'F', 'Bm'] as const;

const STROKE_ARROWS: Record<StrumStroke, string> = {
  D: '↓',
  U: '↑',
  X: '×',
  '-': '·',
};

export function StrummingAndDrills({
  mic,
  difficultyTier,
  onSessionSaved,
}: StrummingAndDrillsProps) {
  const repo = useMemo(() => createLocalProgressRepository(), []);

  // Strumming Pattern Trainer state
  const [patternId, setPatternId] = useState<string>(STRUMMING_PATTERNS[0]!.id);
  const [progressionId, setProgressionId] = useState<string>(CHORD_PROGRESSIONS[0]!.id);
  const [customProgression, setCustomProgression] = useState<{
    id: string;
    label: string;
    chords: readonly string[];
  } | null>(null);
  const [strumBpm, setStrumBpm] = useState<number>(80);
  const [strumRunning, setStrumRunning] = useState<boolean>(false);
  const [strumStats, setStrumStats] = useState<{ hits: number; points: number; lastLabel: string }>({
    hits: 0,
    points: 0,
    lastLabel: '—',
  });

  const stepsRef = useRef<HTMLDivElement | null>(null);
  const activeChordBannerRef = useRef<HTMLDivElement | null>(null);
  const detectedChordBadgeRef = useRef<HTMLSpanElement | null>(null);
  const strumClockRef = useRef<MasterAudioClock | null>(null);
  const strumMetronomeRef = useRef<LookaheadMetronome | null>(null);

  // 60s Chord Transition Drill state
  const [chordA, setChordA] = useState<string>('G');
  const [chordB, setChordB] = useState<string>('C');
  const drillFsmRef = useRef<ChordTransitionDrillFsm>(
    new ChordTransitionDrillFsm({ chordA: 'G', chordB: 'C', durationSec: 60 }),
  );
  const [drillSnapshot, setDrillSnapshot] = useState(() => drillFsmRef.current.getSnapshot(0));
  const drillStartWallMsRef = useRef<number>(0);

  const pendingStrumLaunch = usePracticeStore((s) => s.pendingStrumLaunch);
  const clearPendingStrumLaunch = usePracticeStore((s) => s.clearPendingStrumLaunch);

  useEffect(() => {
    if (!pendingStrumLaunch) return;
    if (STRUMMING_PATTERNS.some((p) => p.id === pendingStrumLaunch.patternId)) {
      setPatternId(pendingStrumLaunch.patternId);
    }
    setStrumBpm(pendingStrumLaunch.bpm);
    if (pendingStrumLaunch.chords.length > 0) {
      setCustomProgression({
        id: 'custom-song',
        label: `${pendingStrumLaunch.title} (${pendingStrumLaunch.chords.join(' - ')})`,
        chords: pendingStrumLaunch.chords,
      });
      setProgressionId('custom-song');
    }
    if (pendingStrumLaunch.drillPair) {
      setChordA(pendingStrumLaunch.drillPair[0]);
      setChordB(pendingStrumLaunch.drillPair[1]);
    }
    clearPendingStrumLaunch();
  }, [pendingStrumLaunch, clearPendingStrumLaunch]);

  const allProgressions = useMemo(
    () => (customProgression ? [customProgression, ...CHORD_PROGRESSIONS] : CHORD_PROGRESSIONS),
    [customProgression],
  );

  const drillChordChoices = useMemo(() => {
    const set = new Set<string>([...OPEN_CHORD_CHOICES, chordA, chordB]);
    return [...set];
  }, [chordA, chordB]);

  const selectedPattern = useMemo(
    () => STRUMMING_PATTERNS.find((p) => p.id === patternId) ?? STRUMMING_PATTERNS[0]!,
    [patternId],
  );
  const selectedProgression = useMemo(
    () => allProgressions.find((p) => p.id === progressionId) ?? allProgressions[0]!,
    [allProgressions, progressionId],
  );

  // Enable real-time Chromagram chord analysis while on this screen
  useEffect(() => {
    mic.setPolyphonicEnabled(true);
    return () => {
      mic.setPolyphonicEnabled(false);
    };
  }, [mic]);

  // Live Chromagram badge readout via DOM ref (zero 60 Hz React re-renders)
  useEffect(() => {
    if (!mic.isRunning) {
      if (detectedChordBadgeRef.current) {
        detectedChordBadgeRef.current.textContent = 'Micro tắt';
      }
      return;
    }

    return mic.subscribeChordFrames((frame) => {
      if (detectedChordBadgeRef.current) {
        detectedChordBadgeRef.current.textContent = frame.isSilent
          ? 'Im lặng...'
          : frame.chordName
            ? `${frame.chordName} (${Math.round(frame.confidence * 100)}%)`
            : `Đang phân tích (${Math.round(frame.confidence * 100)}%)`;
      }

      // Feed active 60s Chord Transition Drill
      const fsm = drillFsmRef.current;
      const snap = fsm.getSnapshot(performance.now() - drillStartWallMsRef.current);
      if (snap.isRunning) {
        const res = fsm.processDetectedChord(
          frame.chordName,
          frame.confidence,
          performance.now() - drillStartWallMsRef.current,
        );
        if (res.switched) {
          setDrillSnapshot(res.snapshot);
          void repo.recordChordPractice(
            snap.currentTargetChord,
            true,
            res.snapshot.avgTransitionMs,
          );
        }
      }
    });
  }, [mic, repo]);

  // Cleanup strumming LookaheadMetronome on unmount
  useEffect(() => {
    return () => {
      strumMetronomeRef.current?.dispose();
      strumMetronomeRef.current = null;
      void strumClockRef.current?.dispose();
      strumClockRef.current = null;
    };
  }, []);

  // 60 fps strumming arrow & chord progression animation via rAF + DOM refs
  useEffect(() => {
    if (!strumRunning) {
      stepsRef.current?.querySelectorAll('.strum-step').forEach((el) => {
        el.removeAttribute('data-active');
      });
      return;
    }

    let rafId = 0;
    const subdivisions = selectedPattern.subdivisionsPerBeat;
    const effectiveBpm = strumBpm * subdivisions;

    const frame = () => {
      const clock = strumClockRef.current;
      const met = strumMetronomeRef.current;
      if (clock && met) {
        const visual = met.getVisualStateAt(clock.getCurrentTimeSec());
        if (visual.currentBeat && !visual.currentBeat.isCountIn) {
          const stepIndex = visual.currentBeat.beatIndex % selectedPattern.steps.length;
          const barIdx =
            Math.floor(visual.currentBeat.beatIndex / selectedPattern.steps.length) %
            selectedProgression.chords.length;

          if (stepsRef.current) {
            const nodes = stepsRef.current.querySelectorAll('.strum-step');
            nodes.forEach((el, idx) => {
              if (idx === stepIndex) {
                el.setAttribute('data-active', 'true');
              } else {
                el.removeAttribute('data-active');
              }
            });
          }

          if (activeChordBannerRef.current) {
            activeChordBannerRef.current.textContent =
              selectedProgression.chords[barIdx] ?? 'C';
          }
        }
      }
      rafId = window.requestAnimationFrame(frame);
    };

    void effectiveBpm;
    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [strumRunning, selectedPattern, selectedProgression, strumBpm]);

  // Timer tick for 60s Chord Transition Drill
  useEffect(() => {
    if (!drillSnapshot.isRunning) return;

    const id = window.setInterval(() => {
      const elapsedMs = performance.now() - drillStartWallMsRef.current;
      const next = drillFsmRef.current.getSnapshot(elapsedMs);
      setDrillSnapshot(next);

      if (next.completed) {
        window.clearInterval(id);
        const accuracyPct = Math.min(100, Math.round((next.completedTransitions / 20) * 100));
        void (async () => {
          await repo.savePracticeSession({
            id: `drill-${Date.now()}`,
            songId: `drill-${chordA}-${chordB}`,
            songTitle: `Chord Drill: ${chordA} ↔ ${chordB}`,
            mode: 'chord-drill',
            difficultyTier,
            speedPct: 100,
            accuracyPct,
            perfectCount: next.completedTransitions,
            goodCount: 0,
            missCount: Math.max(0, next.attempts - next.completedTransitions),
            problemMeasures: [],
            durationSec: 60,
            playedAt: new Date().toISOString(),
          });
          if (next.completedTransitions >= 12) {
            await repo.recordChordLevelCompletion(chordA, 4, accuracyPct);
          }
          onSessionSaved?.();
        })();
      }
    }, 250);

    return () => {
      window.clearInterval(id);
    };
  }, [drillSnapshot.isRunning, chordA, chordB, difficultyTier, repo, onSessionSaved]);

  const toggleStrumming = async () => {
    if (strumRunning) {
      strumMetronomeRef.current?.stop();
      setStrumRunning(false);
      return;
    }

    if (!strumClockRef.current) {
      strumClockRef.current = new MasterAudioClock();
    }
    const clock = strumClockRef.current;
    await clock.resume();

    if (!strumMetronomeRef.current) {
      strumMetronomeRef.current = new LookaheadMetronome({
        clock,
        initialConfig: {
          bpm: strumBpm * selectedPattern.subdivisionsPerBeat,
          timeSignature: TIME_SIGNATURES['4/4'],
          countInBars: 0,
        },
      });
    }

    const met = strumMetronomeRef.current;
    met.setBpm(strumBpm * selectedPattern.subdivisionsPerBeat);
    met.setTimeSignature({
      beatsPerBar: selectedPattern.steps.length,
      beatUnit: 8,
    });
    met.start(0.03);
    setStrumRunning(true);
  };

  const evaluateCurrentStrumStep = (simulatedChord?: string) => {
    const activeChord = activeChordBannerRef.current?.textContent || selectedProgression.chords[0]!;
    const detected = simulatedChord ?? mic.chordFrameRef.current?.chordName ?? null;
    const res = evaluateStrumHit({
      expectedStroke: 'D',
      expectedChord: activeChord,
      detectedChord: detected,
      timingDeltaMs: 20,
      difficulty: difficultyTier,
    });

    setStrumStats((prev) => ({
      hits: prev.hits + 1,
      points: prev.points + res.scorePoints,
      lastLabel: `${activeChord} vs ${detected ?? 'none'} -> ${res.timingLabel.toUpperCase()} (${res.chordMatched ? 'Đúng hợp âm' : 'Sai hợp âm'})`,
    }));
  };

  return (
    <div className="workspace">
      <section className="panel" aria-labelledby="strum-trainer-heading">
        <div className="panel-header">
          <h2 id="strum-trainer-heading">Strumming Pattern Trainer (Quạt chả &amp; Chromagram)</h2>
          <div className="action-buttons">
            <span ref={detectedChordBadgeRef} className="status-pill">
              {mic.isRunning ? 'Đang nghe hợp âm...' : 'Micro tắt'}
            </span>
            <button
              type="button"
              className={mic.isRunning ? 'danger-btn' : 'primary-btn'}
              onClick={() => {
                if (mic.isRunning) mic.stopMic();
                else void mic.startMic();
              }}
            >
              {mic.isRunning ? 'Tắt Micro' : 'Bật Micro Đa âm'}
            </button>
          </div>
        </div>

        <div className="controls-row">
          <div className="field field-wide">
            <label htmlFor="strum-pattern-select">Điệu quạt chả</label>
            <select
              id="strum-pattern-select"
              value={patternId}
              onChange={(e) => setPatternId(e.target.value)}
            >
              {STRUMMING_PATTERNS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="strum-prog-select">Vòng hợp âm</label>
            <select
              id="strum-prog-select"
              value={progressionId}
              onChange={(e) => setProgressionId(e.target.value)}
            >
              {allProgressions.map((prog) => (
                <option key={prog.id} value={prog.id}>
                  {prog.label}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="strum-bpm-input">BPM: {strumBpm}</label>
            <input
              id="strum-bpm-input"
              type="range"
              min={50}
              max={140}
              value={strumBpm}
              onChange={(e) => setStrumBpm(Number(e.target.value))}
            />
          </div>
        </div>

        <p className="muted-text" style={{ marginTop: '0.6rem' }}>
          {selectedPattern.description}
        </p>

        <div className="strum-stage">
          <div className="strum-chord-current">
            <span className="muted-text">Hợp âm hiện tại</span>
            <div ref={activeChordBannerRef} className="chord-big">
              {selectedProgression.chords[0]}
            </div>
          </div>

          <div ref={stepsRef} className="strum-steps-row" aria-label="Strumming pattern arrows">
            {selectedPattern.steps.map((stroke, idx) => (
              <div key={idx} className="strum-step">
                <span className="strum-arrow">{STROKE_ARROWS[stroke]}</span>
                <span className="strum-code">{stroke}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="action-buttons" style={{ marginTop: '1rem' }}>
          <button
            type="button"
            className={strumRunning ? 'danger-btn' : 'primary-btn'}
            onClick={() => void toggleStrumming()}
          >
            {strumRunning ? 'Dừng Quạt chả' : 'Bắt đầu Quạt chả'}
          </button>
          <button type="button" onClick={() => evaluateCurrentStrumStep()}>
            Kiểm tra nhịp hiện tại
          </button>
          <button
            type="button"
            onClick={() =>
              evaluateCurrentStrumStep(
                activeChordBannerRef.current?.textContent ?? selectedProgression.chords[0],
              )
            }
          >
            Virtual Strum Match
          </button>
        </div>

        <p className="muted-text" style={{ marginTop: '0.6rem' }}>
          Điểm quạt chả: {strumStats.hits > 0 ? Math.round((strumStats.points / strumStats.hits) * 100) : 0}% ({strumStats.hits} lượt) &bull; {strumStats.lastLabel}
        </p>
      </section>

      <section className="panel" aria-labelledby="chord-drill-heading">
        <div className="panel-header">
          <h2 id="chord-drill-heading">60-Second Chord Transition Drill</h2>
          <span className="status-pill" data-status={drillSnapshot.isRunning ? 'ready' : 'idle'}>
            Còn {drillSnapshot.remainingSec}s &bull; {drillSnapshot.completedTransitions} lần chuyển
          </span>
        </div>

        <div className="controls-row">
          <div className="field">
            <label htmlFor="drill-chord-a">Hợp âm A</label>
            <select
              id="drill-chord-a"
              value={chordA}
              disabled={drillSnapshot.isRunning}
              onChange={(e) => setChordA(e.target.value)}
            >
              {drillChordChoices.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="drill-chord-b">Hợp âm B</label>
            <select
              id="drill-chord-b"
              value={chordB}
              disabled={drillSnapshot.isRunning}
              onChange={(e) => setChordB(e.target.value)}
            >
              {drillChordChoices.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            className={drillSnapshot.isRunning ? 'danger-btn' : 'primary-btn'}
            onClick={() => {
              if (drillSnapshot.isRunning) {
                drillFsmRef.current.stop();
                setDrillSnapshot(
                  drillFsmRef.current.getSnapshot(
                    performance.now() - drillStartWallMsRef.current,
                  ),
                );
              } else {
                drillStartWallMsRef.current = performance.now();
                drillFsmRef.current.start(chordA, chordB);
                setDrillSnapshot(drillFsmRef.current.getSnapshot(0));
              }
            }}
          >
            {drillSnapshot.isRunning ? 'Dừng Drill' : 'Bắt đầu 60s Drill'}
          </button>

          {drillSnapshot.isRunning && (
            <button
              type="button"
              onClick={() => {
                const res = drillFsmRef.current.processDetectedChord(
                  drillSnapshot.currentTargetChord,
                  0.85,
                  performance.now() - drillStartWallMsRef.current,
                );
                if (!res.switched) {
                  const res2 = drillFsmRef.current.processDetectedChord(
                    drillSnapshot.currentTargetChord,
                    0.85,
                    performance.now() - drillStartWallMsRef.current,
                  );
                  setDrillSnapshot(res2.snapshot);
                } else {
                  setDrillSnapshot(res.snapshot);
                }
              }}
            >
              Virtual Switch ({drillSnapshot.currentTargetChord})
            </button>
          )}
        </div>

        <div className="scoring-hud">
          <div>
            Mục tiêu tiếp theo: <strong className="chord-big-inline">{drillSnapshot.currentTargetChord}</strong>
          </div>
          <div>
            Tốc độ phản xạ TB: <strong>{drillSnapshot.avgTransitionMs} ms</strong> &bull; Nhịp:{' '}
            <strong>{drillSnapshot.transitionsPerMinute} lần/phút</strong>
          </div>
        </div>
      </section>
    </div>
  );
}
