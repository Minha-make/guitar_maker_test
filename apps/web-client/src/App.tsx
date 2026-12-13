import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ALTERNATE_TUNINGS,
  CAGED_SHAPES,
  CHORD_KEYS,
  COMMON_SCALE_TYPES,
  getCagedShapes,
  getChordVoicings,
  parseChordDisplayNameToKeySuffix,
  type CagedShapeName,
  type ChordExerciseLevelNumber,
  type CommonScaleType,
  type RecommendedSongEntry,
  type TuningPresetKey,
} from '@guitar/music-core';
import {
  createLocalProgressRepository,
  type ChordMasteryRecord,
} from '@guitar/platform-adapter';
import { useAudioEngine } from './audio/useAudioEngine.js';
import { useMicEngine } from './audio/useMicEngine.js';
import { CalibrationWizard } from './components/CalibrationWizard.js';
import { ChordExercisePanel } from './components/ChordExercisePanel.js';
import { ChordLibrary } from './components/ChordLibrary.js';
import { ChromaticTuner } from './components/ChromaticTuner.js';
import { Fretboard } from './components/Fretboard.js';
import { MetronomePanel } from './components/MetronomePanel.js';
import { PracticeTipsBanner } from './components/PracticeTipsBanner.js';
import { ProgressDashboard } from './components/ProgressDashboard.js';
import { SongRecommendationsPanel } from './components/SongRecommendationsPanel.js';
import { StrummingAndDrills } from './components/StrummingAndDrills.js';
import { TabPracticeStudio } from './components/TabPracticeStudio.js';
import { getActiveTuning, usePracticeStore } from './store/usePracticeStore.js';

type ActiveView = 'studio' | 'strum' | 'tuner' | 'lab' | 'progress';
type ThemeMode = 'light' | 'dark';

const THEME_STORAGE_KEY = 'guitar-nopro:theme:v1';

function loadInitialTheme(): ThemeMode {
  if (typeof globalThis.localStorage === 'undefined') return 'light';
  try {
    const saved = globalThis.localStorage.getItem(THEME_STORAGE_KEY);
    return saved === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

const TUNING_LABELS: Record<TuningPresetKey, string> = {
  standard: 'Standard (E A D G B E)',
  dropD: 'Drop D (D A D G B E)',
  ebStandard: 'Eb Standard (Eb Ab Db Gb Bb Eb)',
  openG: 'Open G (D G D G B D)',
};

export function App() {
  const [activeView, setActiveView] = useState<ActiveView>('studio');
  const [theme, setTheme] = useState<ThemeMode>(loadInitialTheme);
  const [dashboardRefreshToken, setDashboardRefreshToken] = useState<number>(0);
  const [chordMasteryRecords, setChordMasteryRecords] = useState<readonly ChordMasteryRecord[]>([]);
  const progressRepo = useMemo(() => createLocalProgressRepository(), []);

  // Scale & CAGED Explorer state
  const [showCagedExplorer, setShowCagedExplorer] = useState<boolean>(false);
  const [cagedTonic, setCagedTonic] = useState<string>('C');
  const [cagedQuality, setCagedQuality] = useState<'major' | 'minor'>('major');
  const [selectedCagedShape, setSelectedCagedShape] = useState<CagedShapeName>('C');

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      globalThis.localStorage?.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const {
    tuningPreset,
    capo,
    leftHanded,
    guitarPreset,
    selectedChordKey,
    selectedChordSuffix,
    selectedVoicingIndex,
    showScaleOverlay,
    scaleTonic,
    scaleType,
    bpm,
    timeSignatureKey,
    countInBars,
    audioLatencyMs,
    noiseFloorDb,
    isBluetoothSuspected,
    difficultyTier,
    quickTunePassed,
    setTuningPreset,
    setCapo,
    setLeftHanded,
    setGuitarPreset,
    setSelectedChord,
    setSelectedVoicingIndex,
    setShowScaleOverlay,
    setScaleTonic,
    setScaleType,
    setBpm,
    setTimeSignatureKey,
    setCountInBars,
    setCalibrationProfile,
    setDifficultyTier,
    setQuickTunePassed,
    requestOpenTabSong,
    requestOpenStrumLaunch,
  } = usePracticeStore();

  const loadChordMastery = useCallback(async () => {
    const records = await progressRepo.listChordMastery();
    setChordMasteryRecords(records);
  }, [progressRepo]);

  useEffect(() => {
    void loadChordMastery();
  }, [loadChordMastery, dashboardRefreshToken]);

  const audio = useAudioEngine();
  const mic = useMicEngine();
  const tuning = useMemo(() => getActiveTuning(tuningPreset), [tuningPreset]);

  const voicings = useMemo(
    () =>
      getChordVoicings(selectedChordKey, selectedChordSuffix, {
        tuning,
        capo,
      }),
    [selectedChordKey, selectedChordSuffix, tuning, capo],
  );

  const activeVoicing = showCagedExplorer
    ? null
    : voicings[Math.min(selectedVoicingIndex, Math.max(0, voicings.length - 1))] ?? null;

  const cagedShapes = useMemo(() => {
    if (!showCagedExplorer) return [];
    return getCagedShapes(cagedTonic, cagedQuality, { tuning, capo });
  }, [showCagedExplorer, cagedTonic, cagedQuality, tuning, capo]);

  const activeCagedPositions = useMemo(() => {
    if (!showCagedExplorer) return undefined;
    return cagedShapes.find((s) => s.shape === selectedCagedShape)?.positions;
  }, [showCagedExplorer, cagedShapes, selectedCagedShape]);

  const bumpDashboard = () => setDashboardRefreshToken((n) => n + 1);

  const selectedChordMastery = useMemo(() => {
    if (!activeVoicing) return null;
    return chordMasteryRecords.find((r) => r.chordName === activeVoicing.displayName) ?? null;
  }, [activeVoicing, chordMasteryRecords]);

  const handleCompleteChordLevel = useCallback(
    async (chordName: string, level: ChordExerciseLevelNumber, accuracyPct: number) => {
      await progressRepo.recordChordLevelCompletion(chordName, level, accuracyPct);
      await loadChordMastery();
      bumpDashboard();
    },
    [progressRepo, loadChordMastery],
  );

  const handleToggleChordLearned = useCallback(
    async (chordName: string, learned: boolean) => {
      await progressRepo.setChordLearned(chordName, learned);
      await loadChordMastery();
      bumpDashboard();
    },
    [progressRepo, loadChordMastery],
  );

  const handleSelectChordToLearn = useCallback(
    (chordName: string) => {
      const { key, suffix } = parseChordDisplayNameToKeySuffix(chordName);
      setSelectedChord(key, suffix);
      setShowCagedExplorer(false);
      setActiveView('lab');
      window.setTimeout(() => {
        document.getElementById('chord-exercise-heading')?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    },
    [setSelectedChord],
  );

  const handleOpenSongInTabStudio = useCallback(
    (starterPackId: string) => {
      requestOpenTabSong(starterPackId);
      setActiveView('studio');
    },
    [requestOpenTabSong],
  );

  const handleOpenSongInStrumTrainer = useCallback(
    (song: RecommendedSongEntry) => {
      requestOpenStrumLaunch({
        title: song.title,
        chords: song.progressionChords,
        patternId: song.strummingPatternId,
        bpm: song.tempoBpm,
      });
      setActiveView('strum');
    },
    [requestOpenStrumLaunch],
  );

  const handleLaunchLevel4Drill = useCallback(
    (chordA: string, chordB: string) => {
      requestOpenStrumLaunch({
        title: `Chuyển ${chordA} ↔ ${chordB}`,
        chords: [chordA, chordB],
        patternId: 'ballad-4-4',
        bpm: 75,
        drillPair: [chordA, chordB],
      });
      setActiveView('strum');
    },
    [requestOpenStrumLaunch],
  );

  return (
    <div className="app-shell">
      <header className="hero">
        <div className="hero-top-row">
          <div>
            <span className="badge">
              Acoustic Guitar Studio &bull; 100% Offline &amp; Local-first
            </span>
            <h1>Học Guitar Acoustic Trực Quan</h1>
            <p className="subtitle">
              Cần đàn &amp; hướng dẫn bấm hợp âm &bull; Luyện Tab &bull; Chấm điểm qua Micro thời gian thực
            </p>
          </div>

          <button
            type="button"
            className="theme-toggle-btn"
            aria-pressed={theme === 'dark'}
            onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
          >
            <span aria-hidden="true">{theme === 'light' ? '🌙' : '☀️'}</span>
            <span>{theme === 'light' ? 'Chế độ tối' : 'Chế độ sáng'}</span>
          </button>
        </div>

        <nav className="view-nav" aria-label="Chế độ làm việc">
          <button
            type="button"
            className={`nav-tab ${activeView === 'studio' ? 'is-active' : ''}`}
            aria-pressed={activeView === 'studio'}
            onClick={() => setActiveView('studio')}
          >
            <span aria-hidden="true">🎼</span> Tab Studio
          </button>
          <button
            type="button"
            className={`nav-tab ${activeView === 'lab' ? 'is-active' : ''}`}
            aria-pressed={activeView === 'lab'}
            onClick={() => setActiveView('lab')}
          >
            <span aria-hidden="true">🎸</span> Cần đàn &amp; Hợp âm
          </button>
          <button
            type="button"
            className={`nav-tab ${activeView === 'strum' ? 'is-active' : ''}`}
            aria-pressed={activeView === 'strum'}
            onClick={() => setActiveView('strum')}
          >
            <span aria-hidden="true">🥁</span> Quạt chả &amp; Drills
          </button>
          <button
            type="button"
            className={`nav-tab ${activeView === 'tuner' ? 'is-active' : ''}`}
            aria-pressed={activeView === 'tuner'}
            onClick={() => setActiveView('tuner')}
          >
            <span aria-hidden="true">🎙️</span> Tuner &amp; Hiệu chuẩn
          </button>
          <button
            type="button"
            className={`nav-tab ${activeView === 'progress' ? 'is-active' : ''}`}
            aria-pressed={activeView === 'progress'}
            onClick={() => setActiveView('progress')}
          >
            <span aria-hidden="true">📊</span> Tiến độ &amp; Sao lưu
          </button>
        </nav>
      </header>

      <main className="main-content">
        <PracticeTipsBanner context={activeView} />

        {activeView === 'studio' && (
          <TabPracticeStudio
            leftHanded={leftHanded}
            mic={mic}
            difficultyTier={difficultyTier}
            quickTunePassed={quickTunePassed}
            audioLatencyMs={audioLatencyMs}
            isBluetoothSuspected={isBluetoothSuspected}
            onChangeDifficultyTier={setDifficultyTier}
            onOpenTunerView={() => setActiveView('tuner')}
            onPlayPreviewNote={(midi) => {
              void audio.playFretNote(midi);
            }}
            onSessionSaved={bumpDashboard}
          />
        )}

        {activeView === 'strum' && (
          <StrummingAndDrills
            mic={mic}
            difficultyTier={difficultyTier}
            onSessionSaved={bumpDashboard}
          />
        )}

        {activeView === 'tuner' && (
          <div className="workspace">
            <ChromaticTuner
              mic={mic}
              tuning={tuning}
              capo={capo}
              quickTunePassed={quickTunePassed}
              onQuickTuneComplete={setQuickTunePassed}
            />
            <CalibrationWizard
              mic={mic}
              audioLatencyMs={audioLatencyMs}
              noiseFloorDb={noiseFloorDb}
              isBluetoothSuspected={isBluetoothSuspected}
              onUpdateCalibration={setCalibrationProfile}
            />
          </div>
        )}

        {activeView === 'lab' && (
          <div className="workspace">
            <section className="panel toolbar-panel" aria-labelledby="guitar-config-heading">
              <h2 id="guitar-config-heading" className="visually-hidden">
                Cấu hình đàn guitar
              </h2>
              <div className="controls-row">
                <div className="field">
                  <label htmlFor="tuning-select">Lên dây (Tuning)</label>
                  <select
                    id="tuning-select"
                    value={tuningPreset}
                    onChange={(e) => setTuningPreset(e.target.value as TuningPresetKey)}
                  >
                    {(Object.keys(ALTERNATE_TUNINGS) as TuningPresetKey[]).map((key) => (
                      <option key={key} value={key}>
                        {TUNING_LABELS[key]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="capo-select">Capo (0–12)</label>
                  <select
                    id="capo-select"
                    value={capo}
                    onChange={(e) => setCapo(Number(e.target.value))}
                  >
                    {Array.from({ length: 13 }, (_, fret) => (
                      <option key={fret} value={fret}>
                        {fret === 0 ? 'Không dùng Capo (0)' : `Ngăn ${fret}`}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field field-toggle">
                  <label htmlFor="left-handed-toggle" className="checkbox-label">
                    <input
                      id="left-handed-toggle"
                      type="checkbox"
                      checked={leftHanded}
                      onChange={(e) => setLeftHanded(e.target.checked)}
                    />
                    <span>Thuận tay trái (Left-handed)</span>
                  </label>
                </div>

                <div className="field field-toggle">
                  <label htmlFor="scale-overlay-toggle" className="checkbox-label">
                    <input
                      id="scale-overlay-toggle"
                      type="checkbox"
                      checked={showScaleOverlay}
                      onChange={(e) => setShowScaleOverlay(e.target.checked)}
                    />
                    <span>Hiện Âm giai (Scale)</span>
                  </label>
                </div>

                <div className="field field-toggle">
                  <label htmlFor="caged-overlay-toggle" className="checkbox-label">
                    <input
                      id="caged-overlay-toggle"
                      type="checkbox"
                      checked={showCagedExplorer}
                      onChange={(e) => setShowCagedExplorer(e.target.checked)}
                    />
                    <span>CAGED Explorer</span>
                  </label>
                </div>
              </div>

              {(showScaleOverlay || showCagedExplorer) && (
                <div className="controls-row" style={{ marginTop: '0.8rem' }}>
                  {showScaleOverlay && (
                    <>
                      <div className="field">
                        <label htmlFor="scale-tonic-select">Âm chủ Scale</label>
                        <select
                          id="scale-tonic-select"
                          value={scaleTonic}
                          onChange={(e) => setScaleTonic(e.target.value)}
                        >
                          {CHORD_KEYS.map((k) => (
                            <option key={k} value={k}>
                              {k}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="field">
                        <label htmlFor="scale-type-select">Loại Scale</label>
                        <select
                          id="scale-type-select"
                          value={scaleType}
                          onChange={(e) => setScaleType(e.target.value as CommonScaleType)}
                        >
                          {COMMON_SCALE_TYPES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>
                    </>
                  )}

                  {showCagedExplorer && (
                    <>
                      <div className="field">
                        <label htmlFor="caged-tonic-select">Âm chủ CAGED</label>
                        <select
                          id="caged-tonic-select"
                          value={cagedTonic}
                          onChange={(e) => setCagedTonic(e.target.value)}
                        >
                          {CHORD_KEYS.map((k) => (
                            <option key={k} value={k}>
                              {k}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="field">
                        <label htmlFor="caged-quality-select">Tính chất</label>
                        <select
                          id="caged-quality-select"
                          value={cagedQuality}
                          onChange={(e) => setCagedQuality(e.target.value as 'major' | 'minor')}
                        >
                          <option value="major">Major</option>
                          <option value="minor">Minor</option>
                        </select>
                      </div>

                      <div className="field">
                        <label htmlFor="caged-shape-select">Thế CAGED</label>
                        <select
                          id="caged-shape-select"
                          value={selectedCagedShape}
                          onChange={(e) => setSelectedCagedShape(e.target.value as CagedShapeName)}
                        >
                          {CAGED_SHAPES.map((shape) => (
                            <option key={shape} value={shape}>
                              Thế {shape}
                            </option>
                          ))}
                        </select>
                      </div>
                    </>
                  )}
                </div>
              )}
            </section>

            <section className="panel" aria-labelledby="fretboard-heading">
              <div className="panel-header">
                <h2 id="fretboard-heading">Cần đàn tương tác (Interactive Fretboard)</h2>
                <span className="muted-text">
                  {leftHanded ? 'Left-handed' : 'Right-handed'} &bull; Capo {capo}
                </span>
              </div>
              <Fretboard
                tuning={tuning}
                capo={capo}
                leftHanded={leftHanded}
                activeVoicing={activeVoicing}
                cagedPositions={activeCagedPositions}
                showScaleOverlay={showScaleOverlay}
                scaleTonic={scaleTonic}
                scaleType={scaleType}
                onPlayNote={(midi) => {
                  void audio.playFretNote(midi);
                }}
              />
            </section>

            <ChordLibrary
              selectedKey={selectedChordKey}
              selectedSuffix={selectedChordSuffix}
              voicings={voicings}
              selectedVoicingIndex={selectedVoicingIndex}
              leftHanded={leftHanded}
              guitarPreset={guitarPreset}
              soundFontStatus={audio.soundFontStatus}
              soundFontError={audio.soundFontError}
              onSelectChord={setSelectedChord}
              onSelectVoicingIndex={setSelectedVoicingIndex}
              onSelectGuitarPreset={setGuitarPreset}
              onPlayChord={(notes, dir, arp) => {
                void audio.playChordVoicing(notes, dir, arp);
              }}
            />

            <ChordExercisePanel
              voicing={activeVoicing}
              difficultyTier={difficultyTier}
              mic={mic}
              masteryRecord={selectedChordMastery}
              onPlayNote={(midi) => {
                void audio.playFretNote(midi);
              }}
              onPlayChord={(notes, dir, arp) => {
                void audio.playChordVoicing(notes, dir, arp);
              }}
              onCompleteLevel={handleCompleteChordLevel}
              onToggleLearned={handleToggleChordLearned}
              onLaunchLevel4Drill={handleLaunchLevel4Drill}
            />

            <SongRecommendationsPanel
              masteryRecords={chordMasteryRecords}
              onToggleChordLearned={handleToggleChordLearned}
              onSelectChordToLearn={handleSelectChordToLearn}
              onOpenSongInTabStudio={handleOpenSongInTabStudio}
              onOpenSongInStrumTrainer={handleOpenSongInStrumTrainer}
            />

            <MetronomePanel
              bpm={bpm}
              timeSignatureKey={timeSignatureKey}
              countInBars={countInBars}
              isRunning={audio.metronomeRunning}
              onChangeBpm={setBpm}
              onChangeTimeSignature={setTimeSignatureKey}
              onChangeCountInBars={setCountInBars}
              onToggle={() => {
                void audio.toggleMetronome();
              }}
              getVisualState={audio.getMetronomeVisualState}
            />
          </div>
        )}

        {activeView === 'progress' && (
          <ProgressDashboard refreshToken={dashboardRefreshToken} />
        )}
      </main>
    </div>
  );
}
