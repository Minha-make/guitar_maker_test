import { describe, expect, it } from 'vitest';
import {
  ALTERNATE_TUNINGS,
  STANDARD_TUNING,
  buildChordCurriculum,
  evaluateChordLearningState,
  getChordVoicings,
  getCompanionChords,
  parseChordDisplayNameToKeySuffix,
} from './index.js';

describe('@guitar/music-core chord-curriculum', () => {
  it('builds 4 progressive exercise levels for open chord C', () => {
    const voicings = getChordVoicings('C', 'major', { tuning: STANDARD_TUNING, capo: 0 });
    expect(voicings.length).toBeGreaterThan(0);

    const curriculum = buildChordCurriculum(voicings[0]!, 'standard');
    expect(curriculum.chordName).toBe('C');
    expect(curriculum.levels).toHaveLength(4);

    const [lv1, lv2, lv3, lv4] = curriculum.levels;
    expect(lv1!.level).toBe(1);
    expect(lv1!.arpeggioTargets).toHaveLength(voicings[0]!.soundingMidi.length);
    expect(lv1!.arpeggioTargets![0]!.stringIndex).toBeLessThan(
      lv1!.arpeggioTargets![lv1!.arpeggioTargets!.length - 1]!.stringIndex,
    );

    expect(lv2!.level).toBe(2);
    expect(lv2!.requiredReps).toBe(3);
    expect(lv2!.requiredStableFrames).toBe(4);

    expect(lv3!.level).toBe(3);
    expect(lv3!.patternId).toBe('ballad-4-4');
    expect(lv3!.targetBpm).toBe(78);

    expect(lv4!.level).toBe(4);
    expect(lv4!.companionChords).toEqual(['Am', 'G', 'F']);
    expect(lv4!.targetSwitchesPerMin).toBe(18);
  });

  it('lowers level 3 target BPM for barre chord F and scales difficulty tiers', () => {
    const voicings = getChordVoicings('F', 'major', { tuning: STANDARD_TUNING, capo: 0 });
    const fBarre = voicings.find((v) => v.barres.length > 0) ?? voicings[0]!;

    const easy = buildChordCurriculum(fBarre, 'easy');
    const strict = buildChordCurriculum(fBarre, 'strict');

    expect(easy.levels[1]!.requiredStableFrames).toBe(3);
    expect(strict.levels[1]!.requiredStableFrames).toBe(6);
    if (fBarre.barres.length > 0) {
      expect(easy.levels[2]!.targetBpm).toBe(60);
      expect(strict.levels[2]!.targetBpm).toBe(76);
    }
    expect(easy.levels[3]!.targetSwitchesPerMin).toBe(12);
    expect(strict.levels[3]!.targetSwitchesPerMin).toBe(24);
  });

  it('builds valid curriculum under Drop D + Capo 2', () => {
    const voicings = getChordVoicings('D', 'major', {
      tuning: ALTERNATE_TUNINGS.dropD,
      capo: 2,
    });
    expect(voicings.length).toBeGreaterThan(0);

    const curriculum = buildChordCurriculum(voicings[0]!, 'standard');
    expect(curriculum.levels[0]!.arpeggioTargets!.length).toBeGreaterThanOrEqual(3);
  });

  it('evaluates learning status transitions cleanly', () => {
    expect(evaluateChordLearningState('Em', null)).toEqual({
      chordName: 'Em',
      completedLevels: [],
      highestLevel: 0,
      isLearned: false,
      statusLabel: 'Chưa học',
    });

    expect(
      evaluateChordLearningState('Em', { chordName: 'Em', completedLevels: [1] }),
    ).toEqual({
      chordName: 'Em',
      completedLevels: [1],
      highestLevel: 1,
      isLearned: false,
      statusLabel: 'Đang luyện',
    });

    expect(
      evaluateChordLearningState('Em', { chordName: 'Em', completedLevels: [2, 1] }),
    ).toEqual({
      chordName: 'Em',
      completedLevels: [1, 2],
      highestLevel: 2,
      isLearned: true,
      statusLabel: 'Đã biết',
    });

    expect(
      evaluateChordLearningState('Em', { chordName: 'Em', completedLevels: [1, 2, 3, 4] }),
    ).toEqual({
      chordName: 'Em',
      completedLevels: [1, 2, 3, 4],
      highestLevel: 4,
      isLearned: true,
      statusLabel: 'Thành thạo',
    });

    expect(
      evaluateChordLearningState('G', { chordName: 'G', isLearned: true }),
    ).toEqual({
      chordName: 'G',
      completedLevels: [],
      highestLevel: 0,
      isLearned: true,
      statusLabel: 'Đã biết',
    });
  });

  it('parses display chord names and provides companion pairs', () => {
    expect(parseChordDisplayNameToKeySuffix('C')).toEqual({ key: 'C', suffix: 'major' });
    expect(parseChordDisplayNameToKeySuffix('Em')).toEqual({ key: 'E', suffix: 'minor' });
    expect(parseChordDisplayNameToKeySuffix('F#m7')).toEqual({ key: 'F#', suffix: 'm7' });
    expect(parseChordDisplayNameToKeySuffix('G7')).toEqual({ key: 'G', suffix: '7' });
    expect(getCompanionChords('G')).toEqual(['D', 'Em', 'C']);
    expect(getCompanionChords('F#m')).not.toContain('F#m');
  });
});
