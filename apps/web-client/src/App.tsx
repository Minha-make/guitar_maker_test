import { useMemo, useState } from 'react';
import {
  ALTERNATE_TUNINGS,
  CAGED_SHAPES,
  CHORD_KEYS,
  COMMON_SCALE_TYPES,
  getCagedShapes,
  getChordVoicings,
  type CagedShapeName,
  type CommonScaleType,
  type TuningPresetKey,
} from '@guitar/music-core';
import { useAudioEngine } from './audio/useAudioEngine.js';
import { useMicEngine } from './audio/useMicEngine.js';
import { CalibrationWizard } from './components/CalibrationWizard.js';
import { ChordLibrary } from './components/ChordLibrary.js';
import { ChromaticTuner } from './components/ChromaticTuner.js';
import { Fretboard } from './components/Fretboard.js';
import { MetronomePanel } from './components/MetronomePanel.js';
import { ProgressDashboard } from './components/ProgressDashboard.js';
import { StrummingAndDrills } from './components/StrummingAndDrills.js';
import { TabPracticeStudio } from './components/TabPracticeStudio.js';
import { getActiveTuning, usePracticeStore } from './store/usePracticeStore.js';

type ActiveView = 'studio' | 'strum' | 'tuner' | 'lab' | 'progress';

const TUNING_LABELS: Record<TuningPresetKey, string> = {
  standard: 'Standard (E A D G B E)',
  dropD: 'Drop D (D A D G B E)',
  ebStandard: 'Eb Standard (Eb Ab Db Gb Bb Eb)',
  openG: 'Open G (D G D G B D)',
};

export function App() {
  const [activeView, setActiveView] = useState<ActiveView>('studio');
  const [dashboardRefreshToken, setDashboardRefreshToken] = useState<number>(0);

  // Scale & CAGED Explorer state
  const [showCagedExplorer, setShowCagedExplorer] = useState<boolean>(false);
  const [cagedTonic, setCagedTonic] = useState<string>('C');
  const [cagedQuality, setCagedQuality] = useState<'major' | 'minor'>('major');
  const [selectedCagedShape, setSelectedCagedShape] = useState<CagedShapeName>('C');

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
  } = usePracticeStore();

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

  return (
    <div className="app-shell">
      <header className="hero hero-row">
        <div>
          <span className="badge">
            v1.1 &mdash; Polyphonic Chromagram, Strumming Drills, CAGED &amp; Local Dashboard
          </span>
          <h1>Acoustic Guitar Learning App</h1>
          <p className="subtitle">
            100% Offline Local-first &bull; Unified SoundFont (1.29 MB) &bull; Dual-Path Acoustic DSP
          </p>
        </div>

        <nav className="view-nav" aria-label="Chế độ làm việc">
          <button
            type="button"
            className={activeView === 'studio' ? 'primary-btn' : ''}
            aria-pressed={activeView === 'studio'}
            onClick={() => setActiveView('studio')}
          >
            Tab Studio
          </button>
          <button
            type="button"
            className={activeView === 'strum' ? 'primary-btn' : ''}
            aria-pressed={activeView === 'strum'}
            onClick={() => setActiveView('strum')}
          >
            Quạt chả &amp; Drills
          </button>
          <button
            type="button"
            className={activeView === 'tuner' ? 'primary-btn' : ''}
            aria-pressed={activeView === 'tuner'}
            onClick={() => setActiveView('tuner')}
          >
            Tuner &amp; Hiệu chuẩn
          </button>
          <button
            type="button"
            className={activeView === 'lab' ? 'primary-btn' : ''}
            aria-pressed={activeView === 'lab'}
            onClick={() => setActiveView('lab')}
          >
            Cần đàn &amp; CAGED
          </button>
          <button
            type="button"
            className={activeView === 'progress' ? 'primary-btn' : ''}
            aria-pressed={activeView === 'progress'}
            onClick={() => setActiveView('progress')}
          >
            Tiến độ &amp; Sao lưu
          </button>
        </nav>
      </header>

      <main>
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

            <div className="two-col-grid">
              <ChordLibrary
                selectedKey={selectedChordKey}
                selectedSuffix={selectedChordSuffix}
                voicings={voicings}
                selectedVoicingIndex={selectedVoicingIndex}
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
          </div>
        )}

        {activeView === 'progress' && (
          <ProgressDashboard refreshToken={dashboardRefreshToken} />
        )}
      </main>
    </div>
  );
}
