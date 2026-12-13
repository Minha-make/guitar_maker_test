import { describe, expect, it } from 'vitest';
import {
  STANDARD_TUNING,
  buildChordFingeringGuide,
  getChordVoicings,
} from './index.js';

describe('@guitar/music-core buildChordFingeringGuide', () => {
  it('builds clear beginner steps and strum guidance for open C major', () => {
    const cVoicing = getChordVoicings('C', 'major', { tuning: STANDARD_TUNING, capo: 0 })[0]!;
    const guide = buildChordFingeringGuide(cVoicing);

    expect(guide.difficultyHint).toBe('Dễ (Hợp âm mở)');
    expect(guide.mutedStrings).toEqual([6]);
    expect(guide.strumStartStringNumber).toBe(5);
    expect(guide.openStrings.map((s) => s.stringNumber)).toEqual([3, 1]);
    expect(guide.steps.map((s) => s.finger)).toEqual([1, 2, 3]);
    expect(guide.hasBarre).toBe(false);
  });

  it('identifies muted bass strings for D minor (start strumming at string 4)', () => {
    const dmVoicing = getChordVoicings('D', 'minor', { tuning: STANDARD_TUNING, capo: 0 })[0]!;
    const guide = buildChordFingeringGuide(dmVoicing);

    expect(guide.mutedStrings).toEqual([6, 5]);
    expect(guide.strumStartStringNumber).toBe(4);
    expect(guide.strumInstruction).toContain('Dây 4');
  });

  it('flags barre chords and includes barre + capo guidance when applicable', () => {
    const fVoicing = getChordVoicings('F', 'major', { tuning: STANDARD_TUNING, capo: 0 })[0]!;
    const fGuide = buildChordFingeringGuide(fVoicing);
    expect(fGuide.hasBarre).toBe(true);
    expect(fGuide.difficultyHint).toBe('Nâng cao (Hợp âm chặn Barre)');
    expect(fGuide.tips.some((t) => t.includes('Barre'))).toBe(true);

    const cCapo2 = getChordVoicings('C', 'major', { tuning: STANDARD_TUNING, capo: 2 })[0]!;
    const capoGuide = buildChordFingeringGuide(cCapo2);
    expect(capoGuide.tips.some((t) => t.includes('Capo'))).toBe(true);
  });
});
