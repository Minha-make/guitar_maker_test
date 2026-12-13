import {
  extractZoneFloat32,
  parseSoundFont2,
  resolveNoteZone,
  type ParsedSoundFont,
} from './soundfont-parser.js';

export const GUITAR_PRESETS = {
  steel: { program: 25, label: 'Acoustic Steel' },
  nylon: { program: 24, label: 'Acoustic Nylon' },
  clean: { program: 27, label: 'Clean Electric' },
} as const;

export type GuitarPresetKey = keyof typeof GUITAR_PRESETS;

export interface PlayNoteOptions {
  timeSec?: number;
  durationSec?: number;
  velocity?: number;
  program?: number;
}

export interface PlayChordOptions {
  direction?: 'down' | 'up';
  strumDelaySec?: number;
  durationSec?: number;
  velocity?: number;
  program?: number;
}

interface ActiveVoice {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

const MAX_ACTIVE_VOICES = 32;

/**
 * Unified SoundFont2 synthesizer attached to the Single Master AudioContext.
 */
export class SoundFontPlayer {
  private readonly context: AudioContext;
  private parsedSf2: ParsedSoundFont | null = null;
  private readonly bufferCache = new Map<number, AudioBuffer>();
  private readonly activeVoices = new Set<ActiveVoice>();
  private masterGain: GainNode | null = null;
  private disposed = false;

  public constructor(audioContext: AudioContext) {
    this.context = audioContext;
    this.masterGain = audioContext.createGain();
    this.masterGain.gain.value = 0.85;
    this.masterGain.connect(audioContext.destination);
  }

  public isLoaded(): boolean {
    return this.parsedSf2 !== null;
  }

  public async load(url = '/soundfont/guitar-unified.sf2'): Promise<void> {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Failed to fetch SoundFont at ${url}: HTTP ${response.status}`);
    }
    const buffer = await response.arrayBuffer();
    this.loadFromBuffer(buffer);
  }

  public loadFromBuffer(bytes: ArrayBuffer | Uint8Array): void {
    if (this.disposed) return;
    this.parsedSf2 = parseSoundFont2(bytes);
    this.bufferCache.clear();
  }

  public playNote(midiNote: number, options: PlayNoteOptions = {}): void {
    if (this.disposed || !this.parsedSf2 || !this.masterGain) return;

    const program = options.program ?? GUITAR_PRESETS.steel.program;
    const velocity = Math.max(1, Math.min(127, Math.round(options.velocity ?? 100)));
    const zone = resolveNoteZone(this.parsedSf2, program, midiNote, 0, velocity);
    if (!zone) return;

    let audioBuffer = this.bufferCache.get(zone.sampleId);
    if (!audioBuffer) {
      const pcm = extractZoneFloat32(this.parsedSf2, zone);
      audioBuffer = this.context.createBuffer(1, pcm.length, zone.sampleRate);
      audioBuffer.copyToChannel(pcm as Float32Array<ArrayBuffer>, 0);
      this.bufferCache.set(zone.sampleId, audioBuffer);
    }

    if (this.activeVoices.size >= MAX_ACTIVE_VOICES) {
      const oldest = this.activeVoices.values().next().value;
      if (oldest) {
        this.releaseVoice(oldest);
      }
    }

    const startTime = Math.max(this.context.currentTime, options.timeSec ?? this.context.currentTime);
    const durationSec = Math.max(0.15, options.durationSec ?? 1.8);
    const releaseSec = 0.14;

    const source = this.context.createBufferSource();
    source.buffer = audioBuffer;

    const semitoneDiff = midiNote - zone.rootKey + zone.coarseTuneSemitones + zone.fineTuneCents / 100;
    source.playbackRate.setValueAtTime(Math.pow(2, semitoneDiff / 12), startTime);

    const hasLoop =
      (zone.sampleModes === 1 || zone.sampleModes === 3) && zone.endLoop > zone.startLoop;
    if (hasLoop) {
      source.loop = true;
      source.loopStart = (zone.startLoop - zone.start) / zone.sampleRate;
      source.loopEnd = (zone.endLoop - zone.start) / zone.sampleRate;
    }

    const gain = this.context.createGain();
    const peakGain = (velocity / 127) * 0.75;
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(Math.max(0.0001, peakGain), startTime + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + releaseSec);

    source.connect(gain);
    gain.connect(this.masterGain);

    const voice: ActiveVoice = { source, gain };
    this.activeVoices.add(voice);

    source.onended = () => {
      this.activeVoices.delete(voice);
      source.disconnect();
      gain.disconnect();
    };

    source.start(startTime);
    source.stop(startTime + durationSec + releaseSec + 0.02);
  }

  public playChord(midiNotes: readonly number[], options: PlayChordOptions = {}): void {
    if (this.disposed || midiNotes.length === 0) return;

    const direction = options.direction ?? 'down';
    const strumDelaySec = Math.max(0, options.strumDelaySec ?? 0.024);
    const ordered = direction === 'up' ? [...midiNotes].reverse() : midiNotes;
    const baseTime = this.context.currentTime + 0.01;

    for (let i = 0; i < ordered.length; i++) {
      this.playNote(ordered[i]!, {
        timeSec: baseTime + i * strumDelaySec,
        durationSec: options.durationSec ?? 2.2,
        velocity: options.velocity ?? 98,
        program: options.program,
      });
    }
  }

  public stopAll(): void {
    for (const voice of [...this.activeVoices]) {
      this.releaseVoice(voice);
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopAll();
    this.masterGain?.disconnect();
    this.masterGain = null;
    this.bufferCache.clear();
    this.parsedSf2 = null;
  }

  private releaseVoice(voice: ActiveVoice): void {
    this.activeVoices.delete(voice);
    try {
      voice.source.stop();
    } catch {
      // Source may already be stopped
    }
    voice.source.disconnect();
    voice.gain.disconnect();
  }
}
