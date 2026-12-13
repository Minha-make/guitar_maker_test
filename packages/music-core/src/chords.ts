import guitarDbJson from '@tombatossals/chords-db/lib/guitar.json' with { type: 'json' };
import { Chord, Note } from 'tonal';
import { STANDARD_TUNING, type GuitarConfig, type MidiNote, type Tuning } from './types.js';

interface RawChordPosition {
  frets: number[];
  fingers: number[];
  baseFret: number;
  barres?: number[];
  capo?: boolean;
  midi?: number[];
}

interface RawChordEntry {
  key: string;
  suffix: string;
  positions: RawChordPosition[];
}

interface RawChordsDb {
  keys: string[];
  suffixes: string[];
  chords: Record<string, RawChordEntry[]>;
}

const chordsDb = guitarDbJson as RawChordsDb;

export const CHORD_KEYS = [
  'C',
  'C#',
  'D',
  'Eb',
  'E',
  'F',
  'F#',
  'G',
  'Ab',
  'A',
  'Bb',
  'B',
] as const;

export const COMMON_CHORD_SUFFIXES = [
  'major',
  'minor',
  '7',
  'maj7',
  'm7',
  'sus2',
  'sus4',
  'add9',
  'dim',
  'aug',
] as const;

export interface ChordVoicing {
  key: string;
  suffix: string;
  displayName: string;
  baseFret: number;
  /** Physical frets per string (low to high). -1 indicates muted string. */
  frets: readonly number[];
  /** Frets relative to active capo (0 = open at capo). -1 indicates muted string. */
  relativeFrets: readonly number[];
  fingers: readonly number[];
  barres: readonly number[];
  soundingMidi: readonly MidiNote[];
  capo: number;
  tuning: Tuning;
  source: 'chords-db' | 'solver';
}

const DB_KEY_MAP: Record<string, string> = {
  'C#': 'Csharp',
  Db: 'Csharp',
  'D#': 'Eb',
  'F#': 'Fsharp',
  Gb: 'Fsharp',
  'G#': 'Ab',
  'A#': 'Bb',
};

const SUFFIX_TO_TONAL: Record<string, string> = {
  major: '',
  minor: 'm',
  dim: 'dim',
  dim7: 'dim7',
  sus2: 'sus2',
  sus4: 'sus4',
  '7sus4': '7sus4',
  aug: 'aug',
  '6': '6',
  '69': '69',
  '7': '7',
  '7b5': '7b5',
  aug7: 'aug7',
  '9': '9',
  maj7: 'maj7',
  m6: 'm6',
  m7: 'm7',
  m7b5: 'm7b5',
  m9: 'm9',
  mmaj7: 'mMaj7',
  add9: 'add9',
  madd9: 'madd9',
};

function normalizeDbKey(key: string): string {
  return DB_KEY_MAP[key] ?? key;
}

function tuningsEqual(a: Tuning, b: Tuning): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function formatChordName(key: string, suffix: string): string {
  if (suffix === 'major') return key;
  if (suffix === 'minor') return `${key}m`;
  return `${key}${suffix}`;
}

export function listChordKeys(): readonly string[] {
  return CHORD_KEYS;
}

export function listChordSuffixes(): readonly string[] {
  return chordsDb.suffixes;
}

function resolveTonalChordChromas(
  key: string,
  suffix: string,
): { rootChroma: number; chromas: number[] } | null {
  const tonalSuffix = SUFFIX_TO_TONAL[suffix] ?? suffix;
  const chord = Chord.get(`${key}${tonalSuffix}`);
  if (chord.empty || chord.notes.length === 0) {
    return null;
  }
  const chromas: number[] = [];
  for (const n of chord.notes) {
    const chroma = Note.chroma(n);
    if (chroma !== undefined && !Number.isNaN(chroma) && !chromas.includes(chroma)) {
      chromas.push(chroma);
    }
  }
  const rootChroma = Note.chroma(key);
  if (rootChroma === undefined || Number.isNaN(rootChroma) || chromas.length === 0) {
    return null;
  }
  return { rootChroma, chromas };
}

/**
 * Pure algorithmic voicing solver for arbitrary guitar tunings and capo positions.
 * Searches ergonomic 4-fret windows and prioritizes bass-root voicings covering all chord tones.
 */
export function solveChordVoicingsForTuning(
  key: string,
  suffix: string,
  config: Pick<GuitarConfig, 'tuning' | 'capo'>,
  maxFret = 15,
): ChordVoicing[] {
  const resolved = resolveTonalChordChromas(key, suffix);
  if (!resolved) return [];

  const { rootChroma, chromas } = resolved;
  const allowedSet = new Set(chromas);
  const stringCount = config.tuning.length;

  const candidates: Array<{ score: number; voicing: ChordVoicing }> = [];
  const seenSignatures = new Set<string>();

  const maxWindowStart = Math.max(0, maxFret - 3 - config.capo);
  for (let windowStart = 0; windowStart <= maxWindowStart; windowStart++) {
    const windowEnd = windowStart + 3;

    // Pick lowest playable relative fret on each string that belongs to chord tones
    const perStringOptions: Array<Array<{ relFret: number; chroma: number }>> = [];
    for (let s = 0; s < stringCount; s++) {
      const opts: Array<{ relFret: number; chroma: number }> = [];
      const openMidi = config.tuning[s] + config.capo;
      const openChroma = ((openMidi % 12) + 12) % 12;

      if (allowedSet.has(openChroma)) {
        opts.push({ relFret: 0, chroma: openChroma });
      }
      for (let rel = Math.max(1, windowStart); rel <= windowEnd; rel++) {
        if (rel + config.capo > maxFret) continue;
        const chroma = ((openMidi + rel) % 12 + 12) % 12;
        if (allowedSet.has(chroma)) {
          opts.push({ relFret: rel, chroma });
        }
      }
      perStringOptions.push(opts);
    }

    // Try bass anchor on string 0, 1, or 2
    for (let bassString = 0; bassString <= Math.min(2, stringCount - 3); bassString++) {
      const bassOpt =
        perStringOptions[bassString].find((o) => o.chroma === rootChroma) ??
        perStringOptions[bassString][0];
      if (!bassOpt) continue;

      const relFrets = new Array<number>(stringCount).fill(-1);
      const coveredChromas = new Set<number>();
      relFrets[bassString] = bassOpt.relFret;
      coveredChromas.add(bassOpt.chroma);

      for (let s = bassString + 1; s < stringCount; s++) {
        const opts = perStringOptions[s];
        if (opts.length === 0) continue;

        // Prefer missing chord tone first, then open/lowest fret
        const missing = opts.find((o) => !coveredChromas.has(o.chroma));
        const chosen = missing ?? opts[0];
        relFrets[s] = chosen.relFret;
        coveredChromas.add(chosen.chroma);
      }

      if (coveredChromas.size < Math.min(3, chromas.length)) {
        continue;
      }

      const signature = relFrets.join(',');
      if (seenSignatures.has(signature)) continue;
      seenSignatures.add(signature);

      const physicalFrets = relFrets.map((rf) => (rf < 0 ? -1 : rf + config.capo));
      const soundingMidi: MidiNote[] = [];
      let frettedCount = 0;
      let openCount = 0;
      for (let s = 0; s < stringCount; s++) {
        if (physicalFrets[s] >= 0) {
          soundingMidi.push(config.tuning[s] + physicalFrets[s]);
          if (relFrets[s] === 0) openCount++;
          else frettedCount++;
        }
      }

      const hasRootBass = bassOpt.chroma === rootChroma ? 20 : 0;
      const completeness = coveredChromas.size * 10;
      const ergonomics = openCount * 3 - windowStart * 1.5 - frettedCount;
      const score = hasRootBass + completeness + ergonomics;

      candidates.push({
        score,
        voicing: {
          key,
          suffix,
          displayName: formatChordName(key, suffix),
          baseFret: Math.max(1, windowStart + config.capo),
          frets: physicalFrets,
          relativeFrets: relFrets,
          fingers: relFrets.map((rf) => (rf > 0 ? 1 : 0)),
          barres: [],
          soundingMidi,
          capo: config.capo,
          tuning: config.tuning,
          source: 'solver',
        },
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, 6).map((c) => c.voicing);
}

/**
 * Return chord voicings for any tuning and capo (0..12).
 * Uses curated shapes from chords-db for Standard tuning (shifted by capo),
 * and falls back to the pure algorithmic voicing solver for alternate tunings.
 */
export function getChordVoicings(
  key: string,
  suffix: string,
  config: Pick<GuitarConfig, 'tuning' | 'capo'>,
  maxFret = 15,
): ChordVoicing[] {
  if (!Number.isInteger(config.capo) || config.capo < 0 || config.capo > 12) {
    throw new RangeError(`Capo must be an integer between 0 and 12, got ${config.capo}`);
  }

  if (tuningsEqual(config.tuning, STANDARD_TUNING)) {
    const dbKey = normalizeDbKey(key);
    const entries = chordsDb.chords[dbKey];
    const match = entries?.find((entry) => entry.suffix === suffix);
    if (match) {
      const voicings: ChordVoicing[] = [];
      for (const pos of match.positions) {
        const relativeFrets = pos.frets.map((rawFret) => {
          if (rawFret < 0) return -1;
          if (rawFret === 0) return 0;
          return pos.baseFret > 1 ? pos.baseFret + rawFret - 1 : rawFret;
        });

        const physicalFrets = relativeFrets.map((rf) => (rf < 0 ? -1 : rf + config.capo));
        if (physicalFrets.some((f) => f > maxFret)) {
          continue;
        }

        const soundingMidi: MidiNote[] = [];
        for (let s = 0; s < config.tuning.length; s++) {
          const f = physicalFrets[s];
          if (f !== undefined && f >= 0) {
            soundingMidi.push(config.tuning[s] + f);
          }
        }

        const barres = (pos.barres ?? []).map((b) => {
          const relBarre = pos.baseFret > 1 ? pos.baseFret + b - 1 : b;
          return relBarre + config.capo;
        });

        voicings.push({
          key,
          suffix,
          displayName: formatChordName(key, suffix),
          baseFret: pos.baseFret + config.capo,
          frets: physicalFrets,
          relativeFrets,
          fingers: [...pos.fingers],
          barres,
          soundingMidi,
          capo: config.capo,
          tuning: config.tuning,
          source: 'chords-db',
        });
      }

      if (voicings.length > 0) {
        return voicings;
      }
    }
  }

  return solveChordVoicingsForTuning(key, suffix, config, maxFret);
}
