import type {
  BackupEnvelope,
  PlatformAdapter,
  PickedScoreFile,
  ScoreFileFormat,
} from './types.js';

function inferScoreFormat(filename: string): ScoreFileFormat {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.musicxml') || lower.endsWith('.xml') || lower.endsWith('.mxl')) {
    return 'musicxml';
  }
  if (lower.endsWith('.mid') || lower.endsWith('.midi')) {
    return 'mid';
  }
  return 'gp';
}

export function buildAcousticMicConstraints(deviceId?: string): MediaTrackConstraints {
  const base: MediaTrackConstraints = {
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
    channelCount: 1,
  };
  if (deviceId) {
    base.deviceId = { exact: deviceId };
  }
  return base;
}

function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
}

export function createWebPlatformAdapter(): PlatformAdapter {
  let activeRecorder: MediaRecorder | null = null;
  let recordedChunks: Blob[] = [];

  return {
    platform: 'web',
    files: {
      async pickScoreFile(): Promise<PickedScoreFile | null> {
        if (typeof document === 'undefined') {
          return null;
        }
        return new Promise<PickedScoreFile | null>((resolve) => {
          const input = document.createElement('input');
          input.type = 'file';
          input.accept = '.gp,.gp3,.gp4,.gp5,.gpx,.musicxml,.xml,.mxl,.mid,.midi';

          input.onchange = async () => {
            const file = input.files?.[0];
            if (!file) {
              resolve(null);
              return;
            }
            const buffer = await file.arrayBuffer();
            resolve({
              name: file.name,
              format: inferScoreFormat(file.name),
              bytes: new Uint8Array(buffer),
            });
          };

          input.oncancel = () => resolve(null);
          input.click();
        });
      },

      async saveJsonFile(filename: string, jsonText: string): Promise<void> {
        if (typeof document === 'undefined' || typeof URL === 'undefined') {
          return;
        }
        const blob = new Blob([jsonText], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        try {
          const anchor = document.createElement('a');
          anchor.href = url;
          anchor.download = filename;
          anchor.click();
        } finally {
          URL.revokeObjectURL(url);
        }
      },
    },

    mic: {
      async getPermissionState() {
        if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
          return 'unavailable';
        }
        if (navigator.permissions?.query) {
          try {
            const status = await navigator.permissions.query({
              name: 'microphone' as PermissionName,
            });
            if (status.state === 'granted' || status.state === 'denied' || status.state === 'prompt') {
              return status.state;
            }
          } catch {
            // Some browsers reject querying 'microphone'; fall back to prompt.
          }
        }
        return 'prompt';
      },

      getAcousticConstraints(deviceId?: string): MediaTrackConstraints {
        return buildAcousticMicConstraints(deviceId);
      },
    },

    audioSession: {
      async prepareAcousticPlayAlong(): Promise<void> {
        // Web browser routing is managed by the OS/WebAudio AudioContext.
      },
      async teardownAudioSession(): Promise<void> {
        // No-op on web; Capacitor iOS implements speaker routing teardown in Phase 5.
      },
    },

    backup: {
      serializeBackup(payload): string {
        const envelope: BackupEnvelope = {
          schemaVersion: 1,
          exportedAt: new Date().toISOString(),
          deviceProfiles: payload.deviceProfiles,
          practiceSessions: payload.practiceSessions,
          chordMastery: payload.chordMastery,
        };
        return JSON.stringify(envelope, null, 2);
      },

      parseBackup(jsonText: string): BackupEnvelope {
        const parsed = JSON.parse(jsonText) as Partial<BackupEnvelope>;
        if (!parsed || parsed.schemaVersion !== 1) {
          throw new Error(`Unsupported backup schemaVersion: ${String(parsed?.schemaVersion)}`);
        }
        if (
          !Array.isArray(parsed.deviceProfiles) ||
          !Array.isArray(parsed.practiceSessions) ||
          !Array.isArray(parsed.chordMastery)
        ) {
          throw new Error('Invalid backup payload: expected array collections');
        }
        return {
          schemaVersion: 1,
          exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : '',
          deviceProfiles: parsed.deviceProfiles,
          practiceSessions: parsed.practiceSessions,
          chordMastery: parsed.chordMastery,
        };
      },
    },

    recording: {
      isSupported(): boolean {
        return typeof MediaRecorder !== 'undefined';
      },
      async startRecording(stream: MediaStream): Promise<void> {
        if (typeof MediaRecorder === 'undefined') {
          throw new Error('MediaRecorder is unavailable in this browser');
        }
        if (activeRecorder && activeRecorder.state === 'recording') {
          return;
        }
        recordedChunks = [];
        const mimeType = pickSupportedAudioMimeType();
        const recorder = mimeType
          ? new MediaRecorder(stream, { mimeType })
          : new MediaRecorder(stream);

        recorder.ondataavailable = (ev: BlobEvent) => {
          if (ev.data && ev.data.size > 0) {
            recordedChunks.push(ev.data);
          }
        };
        activeRecorder = recorder;
        recorder.start(250);
      },
      async stopRecording(): Promise<Blob | null> {
        const recorder = activeRecorder;
        if (!recorder) return null;
        if (recorder.state === 'inactive') {
          activeRecorder = null;
          return recordedChunks.length > 0
            ? new Blob(recordedChunks, { type: recorder.mimeType || 'audio/webm' })
            : null;
        }

        return new Promise<Blob | null>((resolve) => {
          recorder.onstop = () => {
            const blob =
              recordedChunks.length > 0
                ? new Blob(recordedChunks, { type: recorder.mimeType || 'audio/webm' })
                : null;
            recordedChunks = [];
            activeRecorder = null;
            resolve(blob);
          };
          recorder.stop();
        });
      },
    },
  };
}
