import { SCORING_TOLERANCES, type DifficultyTier, type MidiNote } from './types.js';

export type NoteJudgmentLabel = 'perfect' | 'good' | 'early' | 'late' | 'miss';

export interface NoteEvaluationInput {
  eventId: string;
  measureIndex: number;
  expectedMidi: MidiNote;
  expectedTimeMs: number;
  detectedMidi: MidiNote | null;
  detectedTimeMs: number | null;
  pitchErrorCents?: number;
  difficulty: DifficultyTier;
}

export interface NoteJudgment {
  eventId: string;
  measureIndex: number;
  label: NoteJudgmentLabel;
  timingDeltaMs: number;
  pitchErrorCents: number;
}

export interface SessionScoreSummary {
  totalEvents: number;
  accuracyPct: number;
  perfectCount: number;
  goodCount: number;
  earlyCount: number;
  lateCount: number;
  missCount: number;
  problemMeasures: readonly number[];
}

/**
 * Evaluate a single monophonic note hit against the selected difficulty tier tolerances.
 */
export function evaluateNoteHit(input: NoteEvaluationInput): NoteJudgment {
  const tolerance = SCORING_TOLERANCES[input.difficulty];
  const pitchErrorCents = input.pitchErrorCents ?? 0;

  if (
    input.detectedMidi === null ||
    input.detectedTimeMs === null ||
    input.detectedMidi !== input.expectedMidi ||
    Math.abs(pitchErrorCents) > tolerance.pitchCents
  ) {
    return {
      eventId: input.eventId,
      measureIndex: input.measureIndex,
      label: 'miss',
      timingDeltaMs:
        input.detectedTimeMs !== null ? input.detectedTimeMs - input.expectedTimeMs : 0,
      pitchErrorCents,
    };
  }

  const timingDeltaMs = input.detectedTimeMs - input.expectedTimeMs;
  const absTiming = Math.abs(timingDeltaMs);

  let label: NoteJudgmentLabel;
  if (absTiming <= tolerance.perfectTimingMs) {
    label = 'perfect';
  } else if (absTiming <= tolerance.goodTimingMs) {
    label = 'good';
  } else {
    label = timingDeltaMs < 0 ? 'early' : 'late';
  }

  return {
    eventId: input.eventId,
    measureIndex: input.measureIndex,
    label,
    timingDeltaMs,
    pitchErrorCents,
  };
}

/**
 * Aggregate per-note judgments into session accuracy and sorted problem measures.
 */
export function summarizeSession(judgments: readonly NoteJudgment[]): SessionScoreSummary {
  let perfectCount = 0;
  let goodCount = 0;
  let earlyCount = 0;
  let lateCount = 0;
  let missCount = 0;
  let weightedPoints = 0;

  const measureErrors = new Map<number, number>();

  for (const j of judgments) {
    switch (j.label) {
      case 'perfect':
        perfectCount++;
        weightedPoints += 1;
        break;
      case 'good':
        goodCount++;
        weightedPoints += 0.8;
        break;
      case 'early':
        earlyCount++;
        weightedPoints += 0.35;
        measureErrors.set(j.measureIndex, (measureErrors.get(j.measureIndex) ?? 0) + 1);
        break;
      case 'late':
        lateCount++;
        weightedPoints += 0.35;
        measureErrors.set(j.measureIndex, (measureErrors.get(j.measureIndex) ?? 0) + 1);
        break;
      case 'miss':
        missCount++;
        measureErrors.set(j.measureIndex, (measureErrors.get(j.measureIndex) ?? 0) + 2);
        break;
    }
  }

  const totalEvents = judgments.length;
  const accuracyPct =
    totalEvents > 0 ? Math.round((weightedPoints / totalEvents) * 1000) / 10 : 100;

  const problemMeasures = [...measureErrors.entries()]
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .map(([measureIndex]) => measureIndex);

  return {
    totalEvents,
    accuracyPct,
    perfectCount,
    goodCount,
    earlyCount,
    lateCount,
    missCount,
    problemMeasures,
  };
}
