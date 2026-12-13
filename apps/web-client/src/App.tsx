import { useMemo } from 'react';
import { detectPreferredTransportMode } from '@guitar/audio-dsp';
import {
  DEFAULT_GUITAR_CONFIG,
  SCORING_TOLERANCES,
  midiToFreq,
  midiToNoteName,
} from '@guitar/music-core';
import { createWebPlatformAdapter } from '@guitar/platform-adapter';
import { DEFAULT_SPEED_TRAINER_CONFIG, TAB_ENGINE_VERSION } from '@guitar/tab-engine';

export function App() {
  const diagnostics = useMemo(() => {
    const adapter = createWebPlatformAdapter();
    const transportMode = detectPreferredTransportMode();
    const tuningNames = DEFAULT_GUITAR_CONFIG.tuning.map((midi) => midiToNoteName(midi)).join(' - ');
    const lowE2Hz = midiToFreq(DEFAULT_GUITAR_CONFIG.tuning[0]).toFixed(2);
    const a4Hz = midiToFreq(69).toFixed(2);

    return {
      platform: adapter.platform,
      transportMode,
      tuningNames,
      lowE2Hz,
      a4Hz,
      standardTolerance: SCORING_TOLERANCES.standard,
      speedTrainerRange: `${DEFAULT_SPEED_TRAINER_CONFIG.startPct}% -> ${DEFAULT_SPEED_TRAINER_CONFIG.targetPct}%`,
      tabEngineVersion: TAB_ENGINE_VERSION,
    };
  }, []);

  return (
    <main className="app-shell">
      <header className="hero">
        <span className="badge">Phase 0 — Web-first Monorepo</span>
        <h1>Acoustic Guitar Learning App</h1>
        <p className="subtitle">
          100% Local-first Web Architecture &bull; Sẵn sàng cho Capacitor Mobile ở Phase 5
        </p>
      </header>

      <section className="grid" aria-label="Workspace integration diagnostics">
        <article className="card">
          <h2>@guitar/music-core</h2>
          <dl>
            <dt>Standard Tuning</dt>
            <dd>{diagnostics.tuningNames}</dd>
            <dt>E2 / A4 Reference</dt>
            <dd>
              {diagnostics.lowE2Hz} Hz / {diagnostics.a4Hz} Hz
            </dd>
            <dt>Standard Scoring Tier</dt>
            <dd>
              &plusmn;{diagnostics.standardTolerance.perfectTimingMs} ms / &plusmn;
              {diagnostics.standardTolerance.pitchCents} cents
            </dd>
          </dl>
        </article>

        <article className="card">
          <h2>@guitar/audio-dsp</h2>
          <dl>
            <dt>Preferred Ring Transport</dt>
            <dd>{diagnostics.transportMode}</dd>
            <dt>Dual-Window Strategy</dt>
            <dd>Onset 512 / Pitch 2048</dd>
          </dl>
        </article>

        <article className="card">
          <h2>@guitar/tab-engine</h2>
          <dl>
            <dt>Engine Skeleton</dt>
            <dd>v{diagnostics.tabEngineVersion}</dd>
            <dt>Speed Trainer Default</dt>
            <dd>{diagnostics.speedTrainerRange}</dd>
          </dl>
        </article>

        <article className="card">
          <h2>@guitar/platform-adapter</h2>
          <dl>
            <dt>Active Platform</dt>
            <dd>{diagnostics.platform}</dd>
            <dt>Offline Mode</dt>
            <dd>100% Local-first</dd>
          </dl>
        </article>
      </section>
    </main>
  );
}
