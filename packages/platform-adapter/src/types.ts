import type { DifficultyTier } from '@guitar/music-core';

export type PlatformKind = 'web' | 'capacitor-android' | 'capacitor-ios' | 'desktop';

export type ScoreFileFormat = 'gp' | 'musicxml' | 'mid';

export interface PickedScoreFile {
  name: string;
  format: ScoreFileFormat;
  bytes: Uint8Array;
}

export type MicPermissionState = 'granted' | 'denied' | 'prompt' | 'unavailable';

export interface DeviceProfileRecord {
  id: string;
  deviceLabel: string;
  sampleRate: number;
  audioLatencyMs: number;
  noiseFloorDb: number;
  defaultDifficulty: DifficultyTier;
  isBluetoothSuspected: boolean;
  updatedAt: string;
}

export interface BackupEnvelope {
  schemaVersion: 1;
  exportedAt: string;
  deviceProfiles: readonly DeviceProfileRecord[];
  practiceSessions: readonly Record<string, unknown>[];
  chordMastery: readonly Record<string, unknown>[];
}

export interface FileAdapter {
  pickScoreFile(): Promise<PickedScoreFile | null>;
  saveJsonFile(filename: string, jsonText: string): Promise<void>;
}

export interface MicPermissionAdapter {
  getPermissionState(): Promise<MicPermissionState>;
  getAcousticConstraints(deviceId?: string): MediaTrackConstraints;
}

export interface AudioSessionAdapter {
  prepareAcousticPlayAlong(): Promise<void>;
  teardownAudioSession(): Promise<void>;
}

export interface BackupAdapter {
  serializeBackup(payload: Omit<BackupEnvelope, 'schemaVersion' | 'exportedAt'>): string;
  parseBackup(jsonText: string): BackupEnvelope;
}

export interface RecordingAdapter {
  isSupported(): boolean;
  startRecording(stream: MediaStream): Promise<void>;
  stopRecording(): Promise<Blob | null>;
}

export interface PlatformAdapter {
  readonly platform: PlatformKind;
  readonly files: FileAdapter;
  readonly mic: MicPermissionAdapter;
  readonly audioSession: AudioSessionAdapter;
  readonly backup: BackupAdapter;
  readonly recording: RecordingAdapter;
}
