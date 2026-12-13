import { CHORD_KEYS, type ChordVoicing } from './chords.js';
import { midiToNoteName } from './pitch.js';
import type { DifficultyTier } from './types.js';

export type ChordExerciseLevelNumber = 1 | 2 | 3 | 4;

export interface ChordArpeggioStringTarget {
  /** 0 = lowest pitched string (6th on standard), 5 = 1st string */
  stringIndex: number;
  /** Standard guitar string numbering: 6 (thickest) -> 1 (thinnest) */
  stringNumber: number;
  /** Fret relative to capo/nut for display; 0 = open */
  fret: number;
  midi: number;
  noteName: string;
}

export interface ChordLevelExercise {
  level: ChordExerciseLevelNumber;
  title: string;
  badge: string;
  objective: string;
  instructions: readonly string[];
  targetBpm?: number;
  patternId?: string;
  requiredReps?: number;
  requiredStableFrames?: number;
  arpeggioTargets?: readonly ChordArpeggioStringTarget[];
  companionChords?: readonly string[];
  targetSwitchesPerMin?: number;
}

export interface ChordCurriculum {
  chordName: string;
  levels: readonly ChordLevelExercise[];
}

export interface ChordLearningRecordLike {
  chordName: string;
  completedLevels?: readonly number[];
  isLearned?: boolean;
  correctCount?: number;
  attemptCount?: number;
}

export interface ChordLearningStatus {
  chordName: string;
  completedLevels: readonly ChordExerciseLevelNumber[];
  highestLevel: 0 | ChordExerciseLevelNumber;
  isLearned: boolean;
  statusLabel: 'Chưa học' | 'Đang luyện' | 'Đã biết' | 'Thành thạo';
}

export const CORE_LEARNABLE_CHORDS = [
  'Em',
  'G',
  'C',
  'D',
  'Am',
  'A',
  'E',
  'Dm',
  'F',
  'Bm',
] as const;

const CURATED_COMPANION_CHORDS: Record<string, readonly string[]> = {
  C: ['Am', 'G', 'F'],
  G: ['D', 'Em', 'C'],
  D: ['A', 'G', 'Em'],
  A: ['D', 'E', 'Am'],
  E: ['A', 'Em', 'D'],
  Am: ['C', 'Dm', 'G'],
  Em: ['G', 'C', 'D'],
  Dm: ['Am', 'C', 'G'],
  F: ['C', 'Am', 'G'],
  Bm: ['G', 'D', 'A'],
  G7: ['C', 'F', 'G'],
  D7: ['G', 'C', 'Em'],
  E7: ['Am', 'A', 'Dm'],
  A7: ['D', 'G', 'Dm'],
  Cadd9: ['G', 'Em', 'D'],
};

const FALLBACK_COMPANIONS = ['G', 'C', 'D', 'Em', 'Am'] as const;

/**
 * Parse a display chord name like 'Em', 'C', 'Dm', 'F#m', 'G7', 'Cadd9'
 * into key + suffix compatible with getChordVoicings().
 */
export function parseChordDisplayNameToKeySuffix(chordName: string): {
  key: string;
  suffix: string;
} {
  const trimmed = chordName.trim();
  const sortedKeys = [...CHORD_KEYS].sort((a, b) => b.length - a.length);
  for (const key of sortedKeys) {
    if (trimmed.startsWith(key)) {
      const rest = trimmed.slice(key.length);
      if (rest === '') return { key, suffix: 'major' };
      if (rest === 'm') return { key, suffix: 'minor' };
      return { key, suffix: rest };
    }
  }
  return { key: 'C', suffix: 'major' };
}

export function getCompanionChords(chordName: string): readonly string[] {
  const direct = CURATED_COMPANION_CHORDS[chordName];
  if (direct) return direct;

  const { suffix } = parseChordDisplayNameToKeySuffix(chordName);
  const pool =
    suffix === 'minor' || suffix === 'm7'
      ? ['Em', 'Am', 'C', 'G']
      : ['G', 'C', 'D', 'Am'];

  return pool.filter((c) => c.toLowerCase() !== chordName.toLowerCase()).slice(0, 3);
}

/**
 * Build 4 progressive difficulty exercises for any chord voicing.
 * Pure music-core logic parameterized on voicing and difficulty tier.
 */
export function buildChordCurriculum(
  voicing: ChordVoicing,
  difficulty: DifficultyTier = 'standard',
): ChordCurriculum {
  const stringCount = voicing.frets.length;
  const arpeggioTargets: ChordArpeggioStringTarget[] = [];

  let soundingIdx = 0;
  for (let stringIndex = 0; stringIndex < stringCount; stringIndex++) {
    const fret = voicing.frets[stringIndex] ?? -1;
    if (fret < 0) continue;

    const fallbackMidi = voicing.tuning[stringIndex] + Math.max(fret, voicing.capo);
    const midi = voicing.soundingMidi[soundingIdx] ?? fallbackMidi;
    soundingIdx += 1;

    arpeggioTargets.push({
      stringIndex,
      stringNumber: stringCount - stringIndex,
      fret,
      midi,
      noteName: midiToNoteName(midi),
    });
  }

  const isBarre = voicing.barres.length > 0;
  const requiredStableFrames = difficulty === 'easy' ? 3 : difficulty === 'strict' ? 6 : 4;
  const level3Bpm = isBarre
    ? difficulty === 'easy'
      ? 60
      : difficulty === 'strict'
        ? 76
        : 68
    : difficulty === 'easy'
      ? 72
      : difficulty === 'strict'
        ? 86
        : 78;
  const level3PatternId = isBarre ? 'pop-rock-4-4' : 'ballad-4-4';
  const targetSwitchesPerMin = difficulty === 'easy' ? 12 : difficulty === 'strict' ? 24 : 18;
  const companions = getCompanionChords(voicing.displayName);

  const levels: readonly ChordLevelExercise[] = [
    {
      level: 1,
      title: 'Rải sạch từng dây',
      badge: 'Cơ bản',
      objective: `Đánh lần lượt ${arpeggioTargets.length} dây vang của ${voicing.displayName} không rè, không tịt dây.`,
      instructions: [
        'Đặt ngón tay trái cong tròn gần sát thanh phím sắt.',
        'Gảy chậm từng dây từ dây bass xuống dây treble để kiểm tra từng nốt vang rõ.',
        'Nếu nghe tiếng tịt hoặc rè (fret buzz), chỉnh nhẹ góc cổ tay rồi gảy lại dây đó.',
      ],
      arpeggioTargets,
    },
    {
      level: 2,
      title: 'Bấm trọn & Nhấc tay đặt lại',
      badge: 'Ổn định tay',
      objective: `Quạt trọn hợp âm ${voicing.displayName} và giữ vang đều qua 3 lần nhấc tay – đặt lại.`,
      instructions: [
        `Quạt dứt khoát các dây vang của ${voicing.displayName} và giữ đều để máy chấm nhận diện rõ.`,
        'Sau khi đạt 1 lượt, thả lỏng hoàn toàn tay trái rồi đặt lại toàn bộ các ngón cùng lúc.',
        'Lặp lại 3 lần liên tiếp để hình thành trí nhớ cơ tay (tự động mở khóa trạng thái Đã biết).',
      ],
      requiredReps: 3,
      requiredStableFrames,
    },
    {
      level: 3,
      title: 'Quạt giữ nhịp đều',
      badge: 'Giữ nhịp',
      objective: `Giữ hợp âm ${voicing.displayName} liên tục qua 4 ô nhịp theo nhịp đếm ${level3Bpm} BPM.`,
      instructions: [
        `Bật nhịp đếm (${level3Bpm} BPM) và quạt đều cổ tay phải không gồng cứng.`,
        'Giữ lực bấm tay trái vừa đủ để hợp âm vẫn vang sạch ở cả các phách quạt lên.',
        'Hoàn thành đủ 4 ô nhịp liên tục không trễ phách.',
      ],
      targetBpm: level3Bpm,
      patternId: level3PatternId,
      requiredReps: 4,
    },
    {
      level: 4,
      title: 'Chuyển hợp âm thực chiến',
      badge: 'Thực chiến',
      objective: `Chuyển qua lại giữa ${voicing.displayName} và hợp âm hay đi cùng đạt tối thiểu ${targetSwitchesPerMin} lần/phút.`,
      instructions: [
        'Tập trung chuyển gọn các ngón tay theo cụm thay vì đặt từng ngón rời rạc.',
        'Giữ tay phải đung đưa đều nhịp kể cả khi tay trái đang di chuyển sang hợp âm mới.',
        `Chọn một cặp gợi ý bên dưới (${companions.join(', ')}) để vào bài tập chuyển hợp âm 60 giây.`,
      ],
      companionChords: companions.length > 0 ? companions : FALLBACK_COMPANIONS.slice(0, 3),
      targetSwitchesPerMin,
    },
  ];

  return {
    chordName: voicing.displayName,
    levels,
  };
}

export function evaluateChordLearningState(
  chordName: string,
  record?: ChordLearningRecordLike | null,
): ChordLearningStatus {
  const levelSet = new Set<ChordExerciseLevelNumber>();
  for (const raw of record?.completedLevels ?? []) {
    if (raw === 1 || raw === 2 || raw === 3 || raw === 4) {
      levelSet.add(raw);
    }
  }
  const completedLevels = [...levelSet].sort((a, b) => a - b) as ChordExerciseLevelNumber[];
  const highestLevel = (completedLevels[completedLevels.length - 1] ?? 0) as
    | 0
    | ChordExerciseLevelNumber;

  const autoLearned = levelSet.has(1) && levelSet.has(2);
  const isLearned = Boolean(record?.isLearned) || autoLearned;

  let statusLabel: ChordLearningStatus['statusLabel'] = 'Chưa học';
  if (completedLevels.length >= 4) {
    statusLabel = 'Thành thạo';
  } else if (isLearned) {
    statusLabel = 'Đã biết';
  } else if (completedLevels.length > 0 || (record?.attemptCount ?? 0) > 0) {
    statusLabel = 'Đang luyện';
  }

  return {
    chordName,
    completedLevels,
    highestLevel,
    isLearned,
    statusLabel,
  };
}
