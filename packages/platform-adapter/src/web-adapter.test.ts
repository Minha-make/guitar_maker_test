import { describe, expect, it } from 'vitest';
import { buildAcousticMicConstraints, createWebPlatformAdapter } from './index.js';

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
});
