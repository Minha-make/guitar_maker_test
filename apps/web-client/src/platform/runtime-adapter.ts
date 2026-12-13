import {
  createWebPlatformAdapter,
  type PlatformAdapter,
  type PlatformKind,
} from '@guitar/platform-adapter';

interface GlobalCapacitorLike {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: {
    AcousticAudioSession?: {
      prepareAcousticPlayAlong?: () => Promise<unknown>;
      teardownAudioSession?: () => Promise<void>;
    };
  };
}

/**
 * Resolve the active PlatformAdapter without coupling web-client to @capacitor/* packages.
 * When running inside a Capacitor Android/iOS WebView, delegates audioSession lifecycle
 * to the native AcousticAudioSession bridge automatically.
 */
export function getRuntimePlatformAdapter(): PlatformAdapter {
  const base = createWebPlatformAdapter();
  const cap = (globalThis as { Capacitor?: GlobalCapacitorLike }).Capacitor;
  if (!cap || !cap.isNativePlatform?.()) {
    return base;
  }

  const rawPlatform = cap.getPlatform?.() ?? 'web';
  const platform: PlatformKind =
    rawPlatform === 'android'
      ? 'capacitor-android'
      : rawPlatform === 'ios'
        ? 'capacitor-ios'
        : 'web';

  const nativeSession = cap.Plugins?.AcousticAudioSession;

  return {
    ...base,
    platform,
    audioSession: {
      async prepareAcousticPlayAlong(): Promise<void> {
        try {
          await nativeSession?.prepareAcousticPlayAlong?.();
        } catch {
          // Keep web audio capture functional even if native session call throws
        }
      },
      async teardownAudioSession(): Promise<void> {
        try {
          await nativeSession?.teardownAudioSession?.();
        } catch {
          // Ignore teardown errors
        }
      },
    },
  };
}
