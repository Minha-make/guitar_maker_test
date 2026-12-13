export type {
  AudioSessionAdapter,
  BackupAdapter,
  BackupEnvelope,
  DeviceProfileRecord,
  FileAdapter,
  MicPermissionAdapter,
  MicPermissionState,
  PickedScoreFile,
  PlatformAdapter,
  PlatformKind,
  RecordingAdapter,
  ScoreFileFormat,
} from './types.js';

export { buildAcousticMicConstraints, createWebPlatformAdapter } from './web-adapter.js';
