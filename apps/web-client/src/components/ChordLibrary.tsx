import {
  CHORD_KEYS,
  COMMON_CHORD_SUFFIXES,
  midiToNoteName,
  type ChordVoicing,
} from '@guitar/music-core';
import { GUITAR_PRESETS, type GuitarPresetKey } from '@guitar/tab-engine';
import type { SoundFontStatus } from '../audio/useAudioEngine.js';

interface ChordLibraryProps {
  selectedKey: string;
  selectedSuffix: string;
  voicings: readonly ChordVoicing[];
  selectedVoicingIndex: number;
  guitarPreset: GuitarPresetKey;
  soundFontStatus: SoundFontStatus;
  soundFontError: string | null;
  onSelectChord: (key: string, suffix: string) => void;
  onSelectVoicingIndex: (index: number) => void;
  onSelectGuitarPreset: (preset: GuitarPresetKey) => void;
  onPlayChord: (midiNotes: readonly number[], direction: 'down' | 'up', arpeggio?: boolean) => void;
}

export function ChordLibrary({
  selectedKey,
  selectedSuffix,
  voicings,
  selectedVoicingIndex,
  guitarPreset,
  soundFontStatus,
  soundFontError,
  onSelectChord,
  onSelectVoicingIndex,
  onSelectGuitarPreset,
  onPlayChord,
}: ChordLibraryProps) {
  const safeIndex = Math.min(selectedVoicingIndex, Math.max(0, voicings.length - 1));
  const activeVoicing = voicings[safeIndex] ?? null;

  return (
    <section className="panel" aria-labelledby="chord-library-heading">
      <div className="panel-header">
        <h2 id="chord-library-heading">Thư viện Hợp âm &amp; SoundFont</h2>
        <span className="status-pill" data-status={soundFontStatus}>
          {soundFontStatus === 'ready'
            ? 'SF2 Ready (1.29 MB)'
            : soundFontStatus === 'loading'
              ? 'Loading SF2...'
              : soundFontStatus === 'error'
                ? 'SF2 Error'
                : 'Click để kích hoạt Audio'}
        </span>
      </div>

      {soundFontError && (
        <p role="alert" className="error-banner">
          {soundFontError}
        </p>
      )}

      <div className="controls-row">
        <div className="field">
          <label htmlFor="chord-root-select">Âm chủ (Root)</label>
          <select
            id="chord-root-select"
            value={selectedKey}
            onChange={(e) => onSelectChord(e.target.value, selectedSuffix)}
          >
            {CHORD_KEYS.map((key) => (
              <option key={key} value={key}>
                {key}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="chord-suffix-select">Loại hợp âm</label>
          <select
            id="chord-suffix-select"
            value={selectedSuffix}
            onChange={(e) => onSelectChord(selectedKey, e.target.value)}
          >
            {COMMON_CHORD_SUFFIXES.map((suffix) => (
              <option key={suffix} value={suffix}>
                {suffix}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="guitar-tone-select">Tiếng đàn (Unified SF2)</label>
          <select
            id="guitar-tone-select"
            value={guitarPreset}
            onChange={(e) => onSelectGuitarPreset(e.target.value as GuitarPresetKey)}
          >
            {(Object.keys(GUITAR_PRESETS) as GuitarPresetKey[]).map((key) => (
              <option key={key} value={key}>
                {GUITAR_PRESETS[key].label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {activeVoicing ? (
        <div className="voicing-box">
          <div className="voicing-meta">
            <div>
              <strong className="chord-title">{activeVoicing.displayName}</strong>
              <span className="voicing-source">
                ({activeVoicing.source === 'chords-db' ? 'Standard DB' : 'Tuning Solver'})
              </span>
            </div>
            <div className="voicing-nav">
              <button
                type="button"
                onClick={() => onSelectVoicingIndex(Math.max(0, safeIndex - 1))}
                disabled={safeIndex <= 0}
                aria-label="Thế bấm trước"
              >
                &larr;
              </button>
              <span>
                Thế {safeIndex + 1} / {voicings.length}
              </span>
              <button
                type="button"
                onClick={() =>
                  onSelectVoicingIndex(Math.min(voicings.length - 1, safeIndex + 1))
                }
                disabled={safeIndex >= voicings.length - 1}
                aria-label="Thế bấm tiếp theo"
              >
                &rarr;
              </button>
            </div>
          </div>

          <p className="voicing-notes">
            <strong>Frets:</strong>{' '}
            {activeVoicing.frets.map((f) => (f < 0 ? 'X' : f)).join(' · ')} &nbsp;|&nbsp;{' '}
            <strong>Notes:</strong>{' '}
            {activeVoicing.soundingMidi.map((m) => midiToNoteName(m)).join(' - ')}
          </p>

          <div className="action-buttons">
            <button
              type="button"
              className="primary-btn"
              onClick={() => onPlayChord(activeVoicing.soundingMidi, 'down', false)}
            >
              Quạt xuống (Down)
            </button>
            <button
              type="button"
              onClick={() => onPlayChord(activeVoicing.soundingMidi, 'up', false)}
            >
              Quạt lên (Up)
            </button>
            <button
              type="button"
              onClick={() => onPlayChord(activeVoicing.soundingMidi, 'down', true)}
            >
              Rải dây (Arpeggio)
            </button>
          </div>
        </div>
      ) : (
        <p className="muted-text">Không tìm thấy thế bấm phù hợp trong khoảng ngăn 0–15.</p>
      )}
    </section>
  );
}
