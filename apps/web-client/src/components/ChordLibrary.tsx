import {
  CHORD_KEYS,
  COMMON_CHORD_SUFFIXES,
  buildChordFingeringGuide,
  midiToNoteName,
  type ChordVoicing,
} from '@guitar/music-core';
import { GUITAR_PRESETS, type GuitarPresetKey } from '@guitar/tab-engine';
import type { SoundFontStatus } from '../audio/useAudioEngine.js';
import { ChordDiagram } from './ChordDiagram.js';

interface ChordLibraryProps {
  selectedKey: string;
  selectedSuffix: string;
  voicings: readonly ChordVoicing[];
  selectedVoicingIndex: number;
  leftHanded: boolean;
  guitarPreset: GuitarPresetKey;
  soundFontStatus: SoundFontStatus;
  soundFontError: string | null;
  onSelectChord: (key: string, suffix: string) => void;
  onSelectVoicingIndex: (index: number) => void;
  onSelectGuitarPreset: (preset: GuitarPresetKey) => void;
  onPlayChord: (midiNotes: readonly number[], direction: 'down' | 'up', arpeggio?: boolean) => void;
}

const BEGINNER_OPEN_CHORDS: ReadonlyArray<{ label: string; key: string; suffix: string }> = [
  { label: 'C', key: 'C', suffix: 'major' },
  { label: 'G', key: 'G', suffix: 'major' },
  { label: 'D', key: 'D', suffix: 'major' },
  { label: 'A', key: 'A', suffix: 'major' },
  { label: 'E', key: 'E', suffix: 'major' },
  { label: 'Am', key: 'A', suffix: 'minor' },
  { label: 'Em', key: 'E', suffix: 'minor' },
  { label: 'Dm', key: 'D', suffix: 'minor' },
];

export function ChordLibrary({
  selectedKey,
  selectedSuffix,
  voicings,
  selectedVoicingIndex,
  leftHanded,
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
  const guide = activeVoicing ? buildChordFingeringGuide(activeVoicing) : null;

  return (
    <section className="panel" aria-labelledby="chord-library-heading">
      <div className="panel-header">
        <h2 id="chord-library-heading">Thư viện &amp; Hướng dẫn bấm Hợp âm trực quan</h2>
        <span className="status-pill" data-status={soundFontStatus}>
          {soundFontStatus === 'ready'
            ? '✓ SoundFont Sẵn sàng'
            : soundFontStatus === 'loading'
              ? 'Đang tải SoundFont...'
              : soundFontStatus === 'error'
                ? 'Lỗi SoundFont'
                : 'Bấm nghe để bật Audio'}
        </span>
      </div>

      {soundFontError && (
        <p role="alert" className="error-banner">
          {soundFontError}
        </p>
      )}

      {/* Quick-pick 8 foundational open chords */}
      <div className="quick-chord-bar" role="group" aria-label="8 hợp âm mở cơ bản">
        <span className="quick-bar-label">Hợp âm cơ bản:</span>
        {BEGINNER_OPEN_CHORDS.map((item) => {
          const active = selectedKey === item.key && selectedSuffix === item.suffix;
          return (
            <button
              key={item.label}
              type="button"
              className={`quick-chord-pill ${active ? 'is-active' : ''}`}
              aria-pressed={active}
              onClick={() => onSelectChord(item.key, item.suffix)}
            >
              {item.label}
            </button>
          );
        })}
      </div>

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

      {activeVoicing && guide ? (
        <div className="voicing-box">
          <div className="voicing-meta">
            <div className="chord-heading-group">
              <strong className="chord-title">{activeVoicing.displayName}</strong>
              <span className="difficulty-chip">{guide.difficultyHint}</span>
              <span className="voicing-source">
                ({activeVoicing.source === 'chords-db' ? 'Thế chuẩn' : 'Giải theo Tuning'})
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

          <div className="chord-coach-grid">
            <div className="chord-coach-diagram-col">
              <ChordDiagram voicing={activeVoicing} leftHanded={leftHanded} />

              <div className="action-buttons" style={{ justifyContent: 'center' }}>
                <button
                  type="button"
                  className="primary-btn"
                  onClick={() => onPlayChord(activeVoicing.soundingMidi, 'down', false)}
                >
                  ↓ Quạt xuống
                </button>
                <button
                  type="button"
                  onClick={() => onPlayChord(activeVoicing.soundingMidi, 'up', false)}
                >
                  ↑ Quạt lên
                </button>
                <button
                  type="button"
                  onClick={() => onPlayChord(activeVoicing.soundingMidi, 'down', true)}
                >
                  ♪ Rải kiểm tra dây
                </button>
              </div>
            </div>

            <div className="chord-coach-guide-col">
              <div className="strum-instruction-box">
                <strong>Cách quạt tay phải:</strong> {guide.strumInstruction}
              </div>

              <h3>Các bước đặt ngón tay trái</h3>
              {guide.steps.length > 0 ? (
                <ol className="finger-steps-list">
                  {guide.steps.map((step) => (
                    <li key={`${step.stringIndex}-${step.fret}`} className="finger-step-item">
                      <span
                        className="finger-badge"
                        data-finger={step.finger}
                        aria-hidden="true"
                      >
                        {step.finger}
                      </span>
                      <div>
                        <strong>{step.fingerLabel}</strong> bấm vào{' '}
                        <strong>Dây {step.stringNumber}</strong> &ndash;{' '}
                        <strong>Ngăn {step.fret}</strong>{' '}
                        <span className="muted-text">(nốt {step.noteName})</span>
                        {step.isBarre && <span className="barre-tag">Chặn Barre</span>}
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="muted-text">Tất cả dây đều đánh buông (Open).</p>
              )}

              <p className="voicing-notes">
                <strong>Dây buông (○):</strong>{' '}
                {guide.openStrings.length > 0
                  ? guide.openStrings.map((s) => `Dây ${s.stringNumber} (${s.noteName})`).join(', ')
                  : 'Không có'}
                <br />
                <strong>Các nốt vang lên:</strong>{' '}
                {activeVoicing.soundingMidi.map((m) => midiToNoteName(m)).join(' · ')}
              </p>

              <div className="chord-tips-box">
                <strong>Lưu ý khi bấm {activeVoicing.displayName}:</strong>
                <ul>
                  {guide.tips.map((tip, idx) => (
                    <li key={idx}>{tip}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <p className="muted-text">Không tìm thấy thế bấm phù hợp trong khoảng ngăn 0–15.</p>
      )}
    </section>
  );
}
