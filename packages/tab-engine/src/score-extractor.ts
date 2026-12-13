import * as alphaTab from '@coderline/alphatab';
import {
  STANDARD_TUNING,
  midiToNoteName,
  type FretHighlightPosition,
  type Tuning,
  type WaitTargetEvent,
} from '@guitar/music-core';
import { convertMidiToMusicXmlBytes, isStandardMidiBytes } from './midi-importer.js';
import type { LoopRange } from './types.js';

export interface MeasureTickRange {
  measureIndex: number;
  startTick: number;
  endTick: number;
  tempoBpm: number;
}

export interface ExtractedScoreTimeline {
  title: string;
  artist: string;
  tempoBpm: number;
  measureCount: number;
  tuning: Tuning;
  capo: number;
  measures: readonly MeasureTickRange[];
  events: readonly WaitTargetEvent[];
}

/**
 * Parse raw .gp / .musicxml / .mid bytes into an alphaTab Score model.
 * Standard MIDI (.mid) files are automatically translated to Guitar TAB MusicXML.
 */
export function normalizeScoreInputBytes(bytes: Uint8Array, title?: string): Uint8Array {
  return isStandardMidiBytes(bytes) ? convertMidiToMusicXmlBytes(bytes, title) : bytes;
}

export function parseScoreBytes(bytes: Uint8Array, title?: string): alphaTab.model.Score {
  const settings = new alphaTab.Settings();
  const normalized = normalizeScoreInputBytes(bytes, title);
  return alphaTab.importer.ScoreLoader.loadScoreFromBytes(normalized, settings);
}

/**
 * Convert an alphaTab Beat into normalized 0-based low-to-high FretHighlightPositions.
 */
export function extractBeatFretPositions(
  beat: alphaTab.model.Beat,
  tuning: Tuning,
  capo: number,
): FretHighlightPosition[] {
  const positions: FretHighlightPosition[] = [];
  if (beat.isRest) return positions;
  const stringCount = tuning.length;

  for (const note of beat.notes) {
    if (note.isTieDestination) {
      continue;
    }

    // alphaTab note.string is 1-based from lowest-pitched string (1) to highest (6)
    const stringIndex =
      note.string >= 1 && note.string <= stringCount ? note.string - 1 : -1;
    const fret = note.fret >= 0 ? note.fret : 0;

    let midi = note.realValue;
    if ((!Number.isFinite(midi) || midi <= 0) && stringIndex >= 0) {
      midi = tuning[stringIndex]! + Math.max(fret, capo);
    }

    if (stringIndex >= 0) {
      positions.push({
        stringIndex,
        fret,
        midi,
      });
    } else if (Number.isFinite(midi) && midi > 0) {
      // Fallback for MIDI files without explicit TAB string/fret assignments
      const mapped = mapMidiToNearestFret(midi, tuning, capo);
      positions.push(mapped);
    }
  }

  return positions;
}

function mapMidiToNearestFret(
  midi: number,
  tuning: Tuning,
  capo: number,
): FretHighlightPosition {
  let bestString = 0;
  let bestFret = 0;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (let s = 0; s < tuning.length; s++) {
    const fret = midi - tuning[s]!;
    if (fret >= capo && fret <= 15) {
      const score = fret;
      if (score < bestDistance) {
        bestDistance = score;
        bestString = s;
        bestFret = fret;
      }
    }
  }

  return {
    stringIndex: bestString,
    fret: bestFret,
    midi,
  };
}

/**
 * Extract normalized tuning (low-to-high), capo, measure tick ranges, and playable
 * target events for Wait Mode, Play-Along, A-B Loop, and Live Fretboard Sync.
 */
export function extractScoreTimeline(
  score: alphaTab.model.Score,
  trackIndex = 0,
): ExtractedScoreTimeline {
  const track = score.tracks[trackIndex] ?? score.tracks[0];
  const staff = track?.staves.find((s) => s.tuning.length > 0) ?? track?.staves[0];

  // alphaTab staff.tuning is stored high-to-low (e.g. [64, 59, 55, 50, 45, 40]);
  // music-core standardizes low-to-high (e.g. [40, 45, 50, 55, 59, 64]).
  const rawTuning = staff?.tuning ?? [];
  const tuning: Tuning =
    rawTuning.length > 0 ? [...rawTuning].reverse() : STANDARD_TUNING;
  const capo = staff?.capo ?? 0;

  let currentTempo = score.tempo > 0 ? score.tempo : 90;
  const measures: MeasureTickRange[] = [];

  for (let m = 0; m < score.masterBars.length; m++) {
    const masterBar = score.masterBars[m]!;
    if (masterBar.tempoAutomations.length > 0) {
      const tempoAuto = masterBar.tempoAutomations[0];
      if (tempoAuto && tempoAuto.value > 0) {
        currentTempo = tempoAuto.value;
      }
    }
    const startTick = masterBar.start;
    const duration = masterBar.calculateDuration();
    measures.push({
      measureIndex: m,
      startTick,
      endTick: startTick + duration,
      tempoBpm: currentTempo,
    });
  }

  const events: WaitTargetEvent[] = [];
  if (staff) {
    for (let barIdx = 0; barIdx < staff.bars.length; barIdx++) {
      const bar = staff.bars[barIdx]!;
      const voice = bar.voices[0];
      if (!voice) continue;

      for (let beatIdx = 0; beatIdx < voice.beats.length; beatIdx++) {
        const beat = voice.beats[beatIdx]!;
        if (beat.isRest || beat.notes.length === 0) continue;

        const positions = extractBeatFretPositions(beat, tuning, capo);
        if (positions.length === 0) continue;

        const expectedMidi = Array.from(new Set(positions.map((p) => p.midi)));
        const label = expectedMidi.map((m) => midiToNoteName(m)).join(' + ');

        events.push({
          id: `m${barIdx}-b${beatIdx}`,
          measureIndex: barIdx,
          beatIndex: beatIdx,
          tickStart: beat.absolutePlaybackStart,
          expectedMidi,
          positions,
          label,
        });
      }
    }
  }

  return {
    title: score.title || 'Untitled Score',
    artist: score.artist || 'Unknown',
    tempoBpm: score.tempo > 0 ? score.tempo : 90,
    measureCount: measures.length,
    tuning,
    capo,
    measures,
    events,
  };
}

/**
 * Compute start/end MIDI ticks for an inclusive 1-based or 0-based measure LoopRange.
 */
export function computeLoopTickRange(
  measures: readonly MeasureTickRange[],
  range: LoopRange,
): { startTick: number; endTick: number } | null {
  if (measures.length === 0) return null;
  const startIdx = Math.max(0, Math.min(measures.length - 1, range.startMeasure));
  const endIdx = Math.max(startIdx, Math.min(measures.length - 1, range.endMeasure));
  const startMeasure = measures[startIdx]!;
  const endMeasure = measures[endIdx]!;
  return {
    startTick: startMeasure.startTick,
    endTick: endMeasure.endTick,
  };
}
