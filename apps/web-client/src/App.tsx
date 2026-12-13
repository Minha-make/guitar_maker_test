import { useMemo } from 'react';
import {
  ALTERNATE_TUNINGS,
  CHORD_KEYS,
  COMMON_SCALE_TYPES,
  getChordVoicings,
  type CommonScaleType,
  type TuningPresetKey,
} from '@guitar/music-core';
import { useAudioEngine } from './audio/useAudioEngine.js';
import { ChordLibrary } from './components/ChordLibrary.js';
import { Fretboard } from './components/Fretboard.js';
import { MetronomePanel } from './components/MetronomePanel.js';
import { getActiveTuning, usePracticeStore } from './store/usePracticeStore.js';

const TUNING_LABELS: Record<TuningPresetKey, string> = {
  standard: 'Standard (E A D G B E)',
  dropD: 'Drop D (D A D G B E)',
  ebStandard: 'Eb Standard (Eb Ab Db Gb Bb Eb)',
  openG: 'Open G (D G D G B D)',
};

export function App() {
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
  } = usePracticeStore();

  const audio = useAudioEngine();
  const tuning = useMemo(() => getActiveTuning(tuningPreset), [tuningPreset]);

  const voicings = useMemo(
    () =>
      getChordVoicings(selectedChordKey, selectedChordSuffix, {
        tuning,
        capo,
      }),
    [selectedChordKey, selectedChordSuffix, tuning, capo],
  );

  const activeVoicing =
    voicings[Math.min(selectedVoicingIndex, Math.max(0, voicings.length - 1))] ?? null;

  return (
    <div className="app-shell">
      <header className="hero">
        <span className="badge">Phase 1 — Fretboard, Unified SoundFont &amp; Lookahead Clock</span>
        <h1>Acoustic Guitar Learning App</h1>
        <p className="subtitle">
          Bấm vào từng dây/ngăn trên cần đàn hoặc chọn hợp âm để nghe trực tiếp qua Unified SoundFont
        </p>
      </header>

      <main className="workspace">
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
          </div>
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
      </main>
    </div>
  );
}
