import { describe, expect, it } from 'vitest';
import {
  buildAcousticMicConstraints,
  createLocalProgressRepository,
  createWebPlatformAdapter,
} from './index.js';

describe('@guitar/platform-adapter WebPlatformAdapter', () => {
  it('identifies as web platform and disables browser voice DSP', () => {
    const adapter = createWebPlatformAdapter();
    expect(adapter.platform).toBe('web');

    const constraints = adapter.mic.getAcousticConstraints();
    expect(constraints.echoCancellation).toBe(false);
    expect(constraints.noiseSuppression).toBe(false);
    expect(constraints.autoGainControl).toBe(false);
    expect(constraints.channelCount).toBe(1);

    const specific = buildAcousticMicConstraints('mic-123');
    expect(specific.deviceId).toEqual({ exact: 'mic-123' });
  });

  it('serializes and validates schemaVersion 1 backup envelopes', () => {
    const adapter = createWebPlatformAdapter();
    const json = adapter.backup.serializeBackup({
      deviceProfiles: [
        {
          id: 'default',
          deviceLabel: 'Built-in Mic',
          sampleRate: 48000,
          audioLatencyMs: 18,
          noiseFloorDb: -54,
          defaultDifficulty: 'standard',
          isBluetoothSuspected: false,
          updatedAt: '2026-12-13T10:00:00.000Z',
        },
      ],
      practiceSessions: [],
      chordMastery: [],
    });

    const parsed = adapter.backup.parseBackup(json);
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.deviceProfiles).toHaveLength(1);
    expect(parsed.deviceProfiles[0]?.sampleRate).toBe(48000);

    expect(() =>
      adapter.backup.parseBackup(JSON.stringify({ schemaVersion: 99 })),
    ).toThrow(/Unsupported backup schemaVersion/);
  });

  it('validates schemaVersion 1 backup import/export on LocalProgressRepository', async () => {
    const repo = createLocalProgressRepository();
    const exported = await repo.exportBackupJson();
    const parsed = JSON.parse(exported) as { schemaVersion: number };
    expect(parsed.schemaVersion).toBe(1);

    const imported = await repo.importBackupJson(
      JSON.stringify({
        schemaVersion: 1,
        exportedAt: '2026-12-13T12:00:00.000Z',
        deviceProfiles: [],
        practiceSessions: [{ id: 's1', songId: '01', songTitle: 'Test', mode: 'play-along', difficultyTier: 'standard', speedPct: 100, accuracyPct: 92, perfectCount: 9, goodCount: 1, missCount: 0, problemMeasures: [], durationSec: 30, playedAt: '2026-12-13T12:00:00.000Z' }],
        chordMastery: [{ chordName: 'Am', correctCount: 10, attemptCount: 11, avgTransitionMs: 720, lastPracticedAt: '2026-12-13T12:00:00.000Z' }],
      }),
    );

    expect(imported.sessionsImported).toBe(1);
    expect(imported.chordsImported).toBe(1);
    await expect(repo.importBackupJson('{"schemaVersion": 2}')).rejects.toThrow(/schemaVersion/);
  });
});
