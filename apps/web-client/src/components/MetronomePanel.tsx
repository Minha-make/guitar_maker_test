import { useEffect, useRef } from 'react';
import {
  TIME_SIGNATURES,
  type MetronomeVisualState,
  type TimeSignatureKey,
} from '@guitar/audio-dsp';

interface MetronomePanelProps {
  bpm: number;
  timeSignatureKey: TimeSignatureKey;
  countInBars: number;
  isRunning: boolean;
  onChangeBpm: (bpm: number) => void;
  onChangeTimeSignature: (key: TimeSignatureKey) => void;
  onChangeCountInBars: (bars: number) => void;
  onToggle: () => void;
  getVisualState: () => MetronomeVisualState;
}

export function MetronomePanel({
  bpm,
  timeSignatureKey,
  countInBars,
  isRunning,
  onChangeBpm,
  onChangeTimeSignature,
  onChangeCountInBars,
  onToggle,
  getVisualState,
}: MetronomePanelProps) {
  const dotsContainerRef = useRef<HTMLDivElement | null>(null);
  const statusBadgeRef = useRef<HTMLSpanElement | null>(null);

  const beatsPerBar = TIME_SIGNATURES[timeSignatureKey].beatsPerBar;

  // 60 fps requestAnimationFrame polling via refs — zero React state updates per beat
  useEffect(() => {
    if (!isRunning) {
      const container = dotsContainerRef.current;
      if (container) {
        container.querySelectorAll('.beat-dot').forEach((el) => {
          el.removeAttribute('data-active');
          el.removeAttribute('data-countin');
        });
      }
      if (statusBadgeRef.current) {
        statusBadgeRef.current.textContent = 'Stopped';
      }
      return;
    }

    let rafId = 0;
    const frame = () => {
      const state = getVisualState();
      const container = dotsContainerRef.current;
      const badge = statusBadgeRef.current;

      if (container) {
        const dots = container.querySelectorAll('.beat-dot');
        dots.forEach((el, idx) => {
          const active =
            state.currentBeat !== null &&
            state.currentBeat.beatInBar === idx &&
            state.beatPulse > 0.1;

          if (active) {
            el.setAttribute('data-active', 'true');
            el.setAttribute('data-countin', state.currentBeat!.isCountIn ? 'true' : 'false');
          } else {
            el.removeAttribute('data-active');
            el.removeAttribute('data-countin');
          }
        });
      }

      if (badge) {
        if (!state.currentBeat) {
          badge.textContent = 'Ready...';
        } else if (state.currentBeat.isCountIn) {
          badge.textContent = `Count-in (${state.currentBeat.countInBeatsRemaining})`;
        } else {
          badge.textContent = `Bar ${state.currentBeat.barIndex + 1} · Beat ${state.currentBeat.beatInBar + 1}`;
        }
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [isRunning, beatsPerBar, getVisualState]);

  return (
    <section className="panel" aria-labelledby="metronome-heading">
      <div className="panel-header">
        <h2 id="metronome-heading">Lookahead Metronome &amp; Count-in</h2>
        <span ref={statusBadgeRef} className="status-pill">
          Stopped
        </span>
      </div>

      <div className="controls-row">
        <div className="field field-wide">
          <label htmlFor="bpm-range">Tempo: {bpm} BPM</label>
          <div className="bpm-inputs">
            <input
              id="bpm-range"
              type="range"
              min={30}
              max={240}
              value={bpm}
              onChange={(e) => onChangeBpm(Number(e.target.value))}
            />
            <input
              id="bpm-number"
              type="number"
              min={30}
              max={240}
              value={bpm}
              aria-label="BPM numeric input"
              onChange={(e) => onChangeBpm(Number(e.target.value))}
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="time-sig-select">Nhịp (Time Sig)</label>
          <select
            id="time-sig-select"
            value={timeSignatureKey}
            onChange={(e) => onChangeTimeSignature(e.target.value as TimeSignatureKey)}
          >
            {(Object.keys(TIME_SIGNATURES) as TimeSignatureKey[]).map((key) => (
              <option key={key} value={key}>
                {key}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="count-in-select">Count-in</label>
          <select
            id="count-in-select"
            value={countInBars}
            onChange={(e) => onChangeCountInBars(Number(e.target.value))}
          >
            <option value={0}>0 ô nhịp</option>
            <option value={1}>1 ô nhịp</option>
            <option value={2}>2 ô nhịp</option>
          </select>
        </div>
      </div>

      <div className="metronome-footer">
        <div
          ref={dotsContainerRef}
          className="beat-dots"
          role="status"
          aria-label="Visual metronome beats"
        >
          {Array.from({ length: beatsPerBar }, (_, idx) => (
            <span
              key={idx}
              className={`beat-dot ${idx === 0 ? 'is-accent' : ''}`}
              aria-hidden="true"
            >
              {idx + 1}
            </span>
          ))}
        </div>

        <button
          type="button"
          className={isRunning ? 'danger-btn' : 'primary-btn'}
          aria-pressed={isRunning}
          onClick={onToggle}
        >
          {isRunning ? 'Dừng Metronome' : 'Chạy Metronome'}
        </button>
      </div>
    </section>
  );
}
