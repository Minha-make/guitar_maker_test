import type { ChordVoicing } from './chords.js';
import { midiToNoteName } from './pitch.js';

export type FingerNumber = 1 | 2 | 3 | 4;

export const FINGER_NAMES_VI: Record<FingerNumber, string> = {
  1: 'Ngón trỏ',
  2: 'Ngón giữa',
  3: 'Ngón áp út',
  4: 'Ngón út',
};

export interface ChordFingerStep {
  finger: number;
  fingerLabel: string;
  stringNumber: number;
  stringIndex: number;
  fret: number;
  relativeFret: number;
  noteName: string;
  isBarre: boolean;
}

export interface OpenStringInfo {
  stringNumber: number;
  noteName: string;
}

export type ChordDifficultyHint =
  | 'Dễ (Hợp âm mở)'
  | 'Trung bình'
  | 'Nâng cao (Hợp âm chặn Barre)';

export interface ChordFingeringGuide {
  displayName: string;
  steps: readonly ChordFingerStep[];
  openStrings: readonly OpenStringInfo[];
  mutedStrings: readonly number[];
  strumStartStringNumber: number;
  strumInstruction: string;
  hasBarre: boolean;
  barreFrets: readonly number[];
  tips: readonly string[];
  difficultyHint: ChordDifficultyHint;
}

function getFingerLabel(finger: number): string {
  if (finger === 1 || finger === 2 || finger === 3 || finger === 4) {
    return `${finger} · ${FINGER_NAMES_VI[finger]}`;
  }
  return 'Bấm phím';
}

/**
 * Translate a ChordVoicing into beginner-friendly step-by-step finger placements,
 * strum starting string, and actionable acoustic tips.
 */
export function buildChordFingeringGuide(voicing: ChordVoicing): ChordFingeringGuide {
  const stringCount = voicing.frets.length;
  const barreSet = new Set(voicing.barres);

  const steps: ChordFingerStep[] = [];
  const openStrings: OpenStringInfo[] = [];
  const mutedStrings: number[] = [];

  let lowestActiveStringIndex = -1;

  for (let stringIndex = 0; stringIndex < stringCount; stringIndex++) {
    const fret = voicing.frets[stringIndex] ?? -1;
    const relFret = voicing.relativeFrets[stringIndex] ?? -1;
    const finger = voicing.fingers[stringIndex] ?? 0;
    const stringNumber = stringCount - stringIndex; // 6 (low E) -> 1 (high E)

    if (fret < 0) {
      mutedStrings.push(stringNumber);
      continue;
    }

    if (lowestActiveStringIndex < 0) {
      lowestActiveStringIndex = stringIndex;
    }

    const openMidi = voicing.tuning[stringIndex] ?? 40;
    const noteName = midiToNoteName(openMidi + fret);

    if (relFret === 0) {
      openStrings.push({ stringNumber, noteName });
    } else {
      steps.push({
        finger: finger > 0 ? finger : 1,
        fingerLabel: getFingerLabel(finger),
        stringNumber,
        stringIndex,
        fret,
        relativeFret: relFret,
        noteName,
        isBarre: barreSet.has(fret),
      });
    }
  }

  // Order step-by-step from index finger (1) to pinky (4), then low-to-high string
  steps.sort((a, b) => a.finger - b.finger || a.stringIndex - b.stringIndex);

  const strumStartStringNumber =
    lowestActiveStringIndex >= 0 ? stringCount - lowestActiveStringIndex : 6;

  const strumInstruction =
    strumStartStringNumber === stringCount
      ? `Quạt đủ cả ${stringCount} dây (từ Dây ${stringCount} xuống Dây 1)`
      : `Quạt từ Dây ${strumStartStringNumber} xuống Dây 1 (tránh gảy Dây ${mutedStrings.join(', ')})`;

  const hasBarre = voicing.barres.length > 0;
  const maxRelFret = steps.reduce((max, s) => Math.max(max, s.relativeFret), 0);

  let difficultyHint: ChordDifficultyHint;
  if (hasBarre) {
    difficultyHint = 'Nâng cao (Hợp âm chặn Barre)';
  } else if (steps.length <= 3 && maxRelFret <= 3) {
    difficultyHint = 'Dễ (Hợp âm mở)';
  } else {
    difficultyHint = 'Trung bình';
  }

  const tips: string[] = [
    'Cong tròn các đốt ngón tay và bấm bằng đầu ngón tay, đặt sát thanh sắt (fret wire) phía bên phải để tránh rè dây.',
  ];

  if (mutedStrings.length > 0) {
    tips.push(
      `Dây ${mutedStrings.join(', ')} đánh dấu × là dây tắt: không quạt vào hoặc chạm nhẹ ngón tay lân cận để hãm tiếng.`,
    );
  }

  if (openStrings.length > 0) {
    tips.push(
      `Giữ khoảng thoáng dưới lòng bàn tay để các dây buông (${openStrings.map((s) => `Dây ${s.stringNumber}`).join(', ')}) rung vang tự nhiên, không bị tịt.`,
    );
  }

  if (hasBarre) {
    tips.push(
      'Với thế chặn (Barre): xoay nhẹ cạnh ngoài cứng của ngón trỏ áp vào dây, giữ ngón cái đối diện sau cần đàn làm điểm tựa đòn bẩy.',
    );
  }

  if (voicing.capo > 0) {
    tips.push(
      `Đang kẹp Capo tại ngăn ${voicing.capo}: hãy xem thanh Capo như lược đàn (ngăn 0) khi đếm ngăn bấm.`,
    );
  }

  return {
    displayName: voicing.displayName,
    steps,
    openStrings,
    mutedStrings,
    strumStartStringNumber,
    strumInstruction,
    hasBarre,
    barreFrets: [...voicing.barres],
    tips,
    difficultyHint,
  };
}
