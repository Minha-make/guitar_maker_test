import { useEffect, useMemo, useRef, useState } from 'react';
import {
  effectiveOpenMidi,
  midiToNoteName,
  type Tuning,
} from '@guitar/music-core';
import type { MicEngineHandle } from '../audio/useMicEngine.js';

interface ChromaticTunerProps {
  mic: MicEngineHandle;
  tuning: Tuning;
  capo: number;
  quickTunePassed: boolean;
  onQuickTuneComplete: (passed: boolean) => void;
}

export function ChromaticTuner({
  mic,
  tuning,
  capo,
  quickTunePassed,
  onQuickTuneComplete,
}: ChromaticTunerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const noteReadoutRef = useRef<HTMLDivElement | null>(null);
  const hzReadoutRef = useRef<HTMLDivElement | null>(null);
  const centsReadoutRef = useRef<HTMLDivElement | null>(null);
  const smoothedCentsRef = useRef<number>(0);

  const [tunedStrings, setTunedStrings] = useState<boolean[]>(() =>
    tuning.map(() => false),
  );
  const stringHoldCountRef = useRef<number[]>(tuning.map(() => 0));

  const targetStrings = useMemo(
    () =>
      tuning.map((_, idx) => {
        const midi = effectiveOpenMidi(idx, { tuning, capo });
        return {
          stringNumber: tuning.length - idx,
          midi,
          label: midiToNoteName(midi),
        };
      }),
    [tuning, capo],
  );

  // Reset Quick Tune Check when tuning or capo changes
  useEffect(() => {
    setTunedStrings(tuning.map(() => false));
    stringHoldCountRef.current = tuning.map(() => 0);
    onQuickTuneComplete(false);
  }, [tuning, capo, onQuickTuneComplete]);

  // Quick Pre-Play Tune Check listener (updates discrete React state only when a string locks)
  useEffect(() => {
    if (!mic.isRunning) return;

    return mic.subscribePitchFrames((frame) => {
      if (frame.isSilent || frame.clarity < 0.72 || frame.midi <= 0) return;

      for (let idx = 0; idx < targetStrings.length; idx++) {
        const target = targetStrings[idx]!;
        if (frame.midi === target.midi && Math.abs(frame.cents) <= 8) {
          stringHoldCountRef.current[idx] = (stringHoldCountRef.current[idx] ?? 0) + 1;
          if (stringHoldCountRef.current[idx]! >= 5) {
            setTunedStrings((prev) => {
              if (prev[idx]) return prev;
              const next = [...prev];
              next[idx] = true;
              if (next.every(Boolean)) {
                onQuickTuneComplete(true);
              }
              return next;
            });
          }
        } else {
          stringHoldCountRef.current[idx] = Math.max(
            0,
            (stringHoldCountRef.current[idx] ?? 0) - 1,
          );
        }
      }
    });
  }, [mic, targetStrings, onQuickTuneComplete]);

  // 60 fps Canvas needle & DOM ref readout loop — zero 60 Hz React re-renders
  useEffect(() => {
    let rafId = 0;

    const draw = () => {
      const canvas = canvasRef.current;
      const frame = mic.pitchFrameRef.current;

      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);

          // Scale ticks (-50 .. +50 cents)
          const centerX = w / 2;
          const gaugeY = h - 18;
          const radius = Math.min(w * 0.42, h - 30);

          ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(centerX, gaugeY, radius, Math.PI * 1.15, Math.PI * 1.85);
          ctx.stroke();

          // In-tune center zone (±5 cents)
          ctx.strokeStyle = 'rgba(22, 163, 74, 0.85)';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.arc(centerX, gaugeY, radius, Math.PI * 1.465, Math.PI * 1.535);
          ctx.stroke();

          const active =
            mic.isRunning && frame !== null && !frame.isSilent && frame.midi > 0;
          const rawCents = active ? Math.max(-50, Math.min(50, frame!.cents)) : 0;
          smoothedCentsRef.current =
            smoothedCentsRef.current * 0.78 + rawCents * 0.22;

          const angle =
            Math.PI * 1.5 + (smoothedCentsRef.current / 50) * (Math.PI * 0.35);
          const inTune = active && Math.abs(frame!.cents) <= 5;

          ctx.strokeStyle = !active
            ? '#64748b'
            : inTune
              ? '#22c55e'
              : '#f59e0b';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.moveTo(centerX, gaugeY);
          ctx.lineTo(
            centerX + Math.cos(angle) * (radius - 6),
            gaugeY + Math.sin(angle) * (radius - 6),
          );
          ctx.stroke();

          ctx.fillStyle = '#e2e8f0';
          ctx.beginPath();
          ctx.arc(centerX, gaugeY, 6, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (noteReadoutRef.current && hzReadoutRef.current && centsReadoutRef.current) {
        if (!mic.isRunning) {
          noteReadoutRef.current.textContent = '—';
          hzReadoutRef.current.textContent = 'Chưa bật micro';
          centsReadoutRef.current.textContent = '0 cents';
        } else if (!frame || frame.isSilent || frame.midi <= 0) {
          noteReadoutRef.current.textContent = '…';
          hzReadoutRef.current.textContent = `Nền: ${frame ? frame.rmsDb.toFixed(1) : '-∞'} dBFS`;
          centsReadoutRef.current.textContent = 'Gảy một dây đàn';
        } else {
          noteReadoutRef.current.textContent = frame.noteName;
          hzReadoutRef.current.textContent = `${frame.freqHz.toFixed(2)} Hz · Clarity ${(frame.clarity * 100).toFixed(0)}%`;
          const sign = frame.cents >= 0 ? '+' : '';
          centsReadoutRef.current.textContent = `${sign}${frame.cents.toFixed(1)} cents`;
        }
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [mic]);

  return (
    <section className="panel" aria-labelledby="tuner-heading">
      <div className="panel-header">
        <h2 id="tuner-heading">Chromatic Tuner &amp; Quick Pre-Play Tune Check</h2>
        <span className="status-pill" data-status={mic.isRunning ? 'ready' : 'idle'}>
          {mic.isRunning
            ? `${mic.sampleRate ?? 48000} Hz · ${mic.transportMode ?? ''}`
            : 'Mic tắt'}
        </span>
      </div>

      {mic.micError && (
        <p role="alert" className="error-banner">
          {mic.micError}
        </p>
      )}

      <div className="tuner-layout">
        <div className="tuner-gauge-box">
          <canvas
            ref={canvasRef}
            width={340}
            height={160}
            className="tuner-canvas"
            aria-label="Chromatic tuner needle gauge"
          />
          <div ref={noteReadoutRef} className="tuner-note" aria-live="off">
            —
          </div>
          <div ref={centsReadoutRef} className="tuner-cents">
            0 cents
          </div>
          <div ref={hzReadoutRef} className="muted-text">
            Chưa bật micro
          </div>

          <div className="action-buttons" style={{ marginTop: '0.75rem' }}>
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
              {mic.isRunning ? 'Tắt Micro' : 'Bật Micro Tuner'}
            </button>
          </div>
        </div>

        <div className="quick-tune-box">
          <div className="panel-header">
            <h3>Quick Pre-Play Tune Check (Capo {capo})</h3>
            <span className="status-pill" data-status={quickTunePassed ? 'ready' : 'idle'}>
              {quickTunePassed ? '6/6 Dây chuẩn' : 'Chưa xong'}
            </span>
          </div>
          <p className="muted-text">
            Gảy lần lượt 6 dây mở trong vòng &plusmn;8 cents để xác nhận đàn đã chuẩn trước khi vào Play-Along:
          </p>

          <ul className="string-check-grid">
            {targetStrings.map((str, idx) => (
              <li
                key={str.stringNumber}
                className={`string-check-pill ${tunedStrings[idx] ? 'is-tuned' : ''}`}
              >
                <span className="string-num">Dây {str.stringNumber}</span>
                <strong>{str.label}</strong>
                <span>{tunedStrings[idx] ? '✓ Chuẩn' : 'Chờ...'}</span>
              </li>
            ))}
          </ul>

          <div className="action-buttons" style={{ marginTop: '0.75rem' }}>
            <button
              type="button"
              onClick={() => {
                setTunedStrings(tuning.map(() => false));
                stringHoldCountRef.current = tuning.map(() => 0);
                onQuickTuneComplete(false);
              }}
            >
              Kiểm tra lại 6 dây
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
