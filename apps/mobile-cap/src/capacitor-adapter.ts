import { Capacitor, registerPlugin } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import {
  buildAcousticMicConstraints,
  createWebPlatformAdapter,
  type PlatformAdapter,
  type PlatformKind,
} from '@guitar/platform-adapter';

export interface AcousticAudioSessionPlugin {
  prepareAcousticPlayAlong(): Promise<{ route?: string; sampleRate?: number }>;
  teardownAudioSession(): Promise<void>;
}

const AcousticAudioSession = registerPlugin<AcousticAudioSessionPlugin>(
  'AcousticAudioSession',
);

export function isCapacitorNativeRuntime(): boolean {
  return Capacitor.isNativePlatform();
}

function resolvePlatformKind(): PlatformKind {
  const name = Capacitor.getPlatform();
  if (name === 'android') return 'capacitor-android';
  if (name === 'ios') return 'capacitor-ios';
  return 'web';
}

/**
 * Capacitor PlatformAdapter wrapping native Filesystem, AcousticAudioSession
 * (speaker routing on iOS/Android), and raw acoustic mic constraints.
 */
export function createCapacitorPlatformAdapter(): PlatformAdapter {
  const webFallback = createWebPlatformAdapter();

  return {
    platform: resolvePlatformKind(),
    files: {
      pickScoreFile: () => webFallback.files.pickScoreFile(),
      async saveJsonFile(filename: string, jsonText: string): Promise<void> {
        if (!isCapacitorNativeRuntime()) {
          await webFallback.files.saveJsonFile(filename, jsonText);
          return;
        }
        await Filesystem.writeFile({
          path: filename,
          data: jsonText,
          directory: Directory.Documents,
          encoding: Encoding.UTF8,
          recursive: true,
        });
      },
    },

    mic: {
      getPermissionState: () => webFallback.mic.getPermissionState(),
      getAcousticConstraints: (deviceId?: string) => buildAcousticMicConstraints(deviceId),
    },

    audioSession: {
      async prepareAcousticPlayAlong(): Promise<void> {
        if (!isCapacitorNativeRuntime()) return;
        try {
          await AcousticAudioSession.prepareAcousticPlayAlong();
        } catch {
          // Graceful fallback if native plugin is unavailable during browser preview
        }
      },
      async teardownAudioSession(): Promise<void> {
        if (!isCapacitorNativeRuntime()) return;
        try {
          await AcousticAudioSession.teardownAudioSession();
        } catch {
          // Ignore teardown errors
        }
      },
    },

    backup: webFallback.backup,
    recording: webFallback.recording,
  };
}
