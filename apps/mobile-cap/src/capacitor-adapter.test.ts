import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createCapacitorPlatformAdapter } from './index.js';
import { getRuntimePlatformAdapter } from '../../web-client/src/platform/runtime-adapter.js';

const MOBILE_ROOT = resolve(__dirname, '..');

describe('@guitar/mobile-cap Phase 5 Capacitor packaging & native bridges', () => {
  it('constructs CapacitorPlatformAdapter with acoustic mic constraints and backup support', async () => {
    const adapter = createCapacitorPlatformAdapter();
    expect(adapter.platform).toBe('web');

    const constraints = adapter.mic.getAcousticConstraints();
    expect(constraints.echoCancellation).toBe(false);
    expect(constraints.noiseSuppression).toBe(false);
    expect(constraints.autoGainControl).toBe(false);

    const backupJson = adapter.backup.serializeBackup({
      deviceProfiles: [],
      practiceSessions: [],
      chordMastery: [],
    });
    expect(adapter.backup.parseBackup(backupJson).schemaVersion).toBe(1);
  });

  it('delegates audioSession hooks to native AcousticAudioSession when running in Capacitor WebView', async () => {
    const prepareMock = vi.fn().mockResolvedValue({ route: 'speaker' });
    const teardownMock = vi.fn().mockResolvedValue(undefined);

    (globalThis as Record<string, unknown>).Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => 'ios',
      Plugins: {
        AcousticAudioSession: {
          prepareAcousticPlayAlong: prepareMock,
          teardownAudioSession: teardownMock,
        },
      },
    };

    try {
      const runtime = getRuntimePlatformAdapter();
      expect(runtime.platform).toBe('capacitor-ios');
      await runtime.audioSession.prepareAcousticPlayAlong();
      await runtime.audioSession.teardownAudioSession();
      expect(prepareMock).toHaveBeenCalledTimes(1);
      expect(teardownMock).toHaveBeenCalledTimes(1);
    } finally {
      delete (globalThis as Record<string, unknown>).Capacitor;
    }
  });

  it('configures AndroidManifest.xml and Android AcousticAudioSessionPlugin', () => {
    const manifestPath = resolve(MOBILE_ROOT, 'android/app/src/main/AndroidManifest.xml');
    const manifest = readFileSync(manifestPath, 'utf8');
    expect(manifest).toContain('android.permission.RECORD_AUDIO');
    expect(manifest).toContain('android.permission.MODIFY_AUDIO_SETTINGS');

    const pluginPath = resolve(
      MOBILE_ROOT,
      'android/app/src/main/java/com/guitarnopro/acoustic/AcousticAudioSessionPlugin.java',
    );
    expect(existsSync(pluginPath)).toBe(true);
    expect(readFileSync(pluginPath, 'utf8')).toContain('prepareAcousticPlayAlong');
  });

  it('configures iOS Info.plist microphone usage and Swift AcousticAudioSessionPlugin', () => {
    const plistPath = resolve(MOBILE_ROOT, 'ios/App/App/Info.plist');
    const plist = readFileSync(plistPath, 'utf8');
    expect(plist).toContain('NSMicrophoneUsageDescription');

    const swiftPluginPath = resolve(MOBILE_ROOT, 'ios/App/App/AcousticAudioSessionPlugin.swift');
    expect(existsSync(swiftPluginPath)).toBe(true);
    const swiftSrc = readFileSync(swiftPluginPath, 'utf8');
    expect(swiftSrc).toContain('.defaultToSpeaker');
    expect(swiftSrc).toContain('.measurement');
  });

  it('syncs unified SoundFont and Worklet assets into Android native assets', () => {
    const sf2Path = resolve(
      MOBILE_ROOT,
      'android/app/src/main/assets/public/soundfont/guitar-unified.sf2',
    );
    const workletPath = resolve(
      MOBILE_ROOT,
      'android/app/src/main/assets/public/worklets/acoustic-capture-processor.js',
    );
    expect(existsSync(sf2Path)).toBe(true);
    expect(statSync(sf2Path).size).toBe(1351896);
    expect(existsSync(workletPath)).toBe(true);
  });
});
