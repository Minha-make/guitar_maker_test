import { SCORING_TOLERANCES, type DifficultyTier } from './types.js';
import type { NoteJudgmentLabel } from './scoring.js';

export type StrumStroke = 'D' | 'U' | 'X' | '-';

export interface StrummingPattern {
  id: string;
  name: string;
  timeSig: string;
  subdivisionsPerBeat: number;
  steps: readonly StrumStroke[];
  description: string;
}

export const STRUMMING_PATTERNS: readonly StrummingPattern[] = [
  {
    id: 'ballad-4-4',
    name: 'Ballad 4/4 (Phổ biến)',
    timeSig: '4/4',
    subdivisionsPerBeat: 2,
    steps: ['D', '-', 'D', 'U', '-', 'U', 'D', 'U'],
    description: 'Xuống - Xuống Lên - Lên Xuống Lên (nhịp 4/4 móc đơn)',
  },
  {
    id: 'campfire-4-4',
    name: 'Campfire Chuck 4/4',
    timeSig: '4/4',
    subdivisionsPerBeat: 2,
    steps: ['D', '-', 'D', 'U', 'X', 'U', 'D', 'U'],
    description: 'Có phách chặt dây (X) ở phách 3',
  },
  {
    id: 'pop-rock-4-4',
    name: 'Pop/Rock Đều tay 4/4',
    timeSig: '4/4',
    subdivisionsPerBeat: 2,
    steps: ['D', 'U', 'D', 'U', 'D', 'U', 'D', 'U'],
    description: 'Quạt đều 8 phách xuống/lên liên tục',
  },
  {
    id: 'waltz-3-4',
    name: 'Waltz / Slow 3/4',
    timeSig: '3/4',
    subdivisionsPerBeat: 2,
    steps: ['D', '-', 'D', 'U', 'D', 'U'],
    description: 'Bass xuống - Xuống Lên - Xuống Lên (nhịp 3/4)',
  },
  {
    id: 'slow-rock-6-8',
    name: 'Slow Rock 6/8',
    timeSig: '6/8',
    subdivisionsPerBeat: 1,
    steps: ['D', '-', 'D', '-', 'D', 'U'],
    description: 'Nhịp 6/8 nhấn phách 1 và phách 4',
  },
] as const;

export interface StrumEvaluationInput {
  expectedStroke: StrumStroke;
  expectedChord: string;
  detectedChord: string | null;
  timingDeltaMs: number | null;
  difficulty: DifficultyTier;
}

export interface StrumEvaluationResult {
  timingLabel: NoteJudgmentLabel;
  chordMatched: boolean;
  scorePoints: number;
}

export function evaluateStrumHit(input: StrumEvaluationInput): StrumEvaluationResult {
  if (input.expectedStroke === '-') {
    return {
      timingLabel: 'perfect',
      chordMatched: true,
      scorePoints: 1,
    };
  }

  const tol = SCORING_TOLERANCES[input.difficulty];
  const chordMatched =
    input.expectedStroke === 'X' ||
    (input.detectedChord !== null &&
      input.detectedChord.toLowerCase() === input.expectedChord.toLowerCase());

  if (input.timingDeltaMs === null) {
    return {
      timingLabel: 'miss',
      chordMatched: false,
      scorePoints: 0,
    };
  }

  const absTiming = Math.abs(input.timingDeltaMs);
  let timingLabel: NoteJudgmentLabel;
  if (absTiming <= tol.perfectTimingMs) {
    timingLabel = 'perfect';
  } else if (absTiming <= tol.goodTimingMs) {
    timingLabel = 'good';
  } else {
    timingLabel = input.timingDeltaMs < 0 ? 'early' : 'late';
  }

  const timingWeight =
    timingLabel === 'perfect' ? 0.6 : timingLabel === 'good' ? 0.45 : 0.2;
  const chordWeight = chordMatched ? 0.4 : 0;

  return {
    timingLabel,
    chordMatched,
    scorePoints: Math.round((timingWeight + chordWeight) * 100) / 100,
  };
}
