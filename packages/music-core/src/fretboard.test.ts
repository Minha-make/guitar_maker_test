import { describe, expect, it } from 'vitest';
import { Note } from 'tonal';
import {
  ALTERNATE_TUNINGS,
  STANDARD_TUNING,
  buildFretboardGrid,
  getChordVoicings,
  getFretMidi,
  getScaleFretboardNotes,
  getVisualColumnIndex,
} from './index.js';

describe('@guitar/music-core fretboard, scale, and chord solver', () => {
  it('builds 2D fretboard grid with tuning and capo support', () => {
    const grid = buildFretboardGrid({ tuning: STANDARD_TUNING, capo: 2 }, 15);
    expect(grid).toHaveLength(6);
    expect(grid[0]).toHaveLength(16);

    // String 0 at fret 2 (capo) sounds F#2 (42); frets behind capo clamp to capo pitch
    expect(grid[0][2]?.midi).toBe(42);
    expect(grid[0][2]?.isOpen).toBe(true);
    expect(grid[0][2]?.relativeFret).toBe(0);
    expect(grid[0][0]?.midi).toBe(42);
    expect(getFretMidi(5, 5, { tuning: STANDARD_TUNING, capo: 2 })).toBe(69); // A4
  });

  it('mirrors visual fret columns for left-handed mode', () => {
    expect(getVisualColumnIndex(0, 15, false)).toBe(0);
    expect(getVisualColumnIndex(3, 15, false)).toBe(3);
    expect(getVisualColumnIndex(0, 15, true)).toBe(15);
    expect(getVisualColumnIndex(3, 15, true)).toBe(12);
  });

  it('highlights scale notes and roots across tuning and capo', () => {
    const notes = getScaleFretboardNotes(
      'A',
      'minor pentatonic',
      { tuning: STANDARD_TUNING, capo: 0 },
      12,
    );
    expect(notes.length).toBeGreaterThan(20);
    const roots = notes.filter((n) => n.isRoot);
    expect(roots.length).toBeGreaterThan(0);
    for (const root of roots) {
      expect(root.pitchClass).toBe(9); // A
    }
  });

  it('resolves standard open C major and shifts cleanly with capo', () => {
    const cOpen = getChordVoicings('C', 'major', { tuning: STANDARD_TUNING, capo: 0 });
    expect(cOpen.length).toBeGreaterThan(0);
    const first = cOpen[0]!;
    expect(first.frets).toEqual([-1, 3, 2, 0, 1, 0]);
    expect(first.soundingMidi).toEqual([48, 52, 55, 60, 64]);

    const cCapo2 = getChordVoicings('C', 'major', { tuning: STANDARD_TUNING, capo: 2 });
    expect(cCapo2.length).toBeGreaterThan(0);
    expect(cCapo2[0]!.frets).toEqual([-1, 5, 4, 2, 3, 2]);
    expect(cCapo2[0]!.soundingMidi).toEqual([50, 54, 57, 62, 66]); // D major pitch
  });

  it('solves playable chord voicings for alternate tunings (Drop D, Open G)', () => {
    const dDropD = getChordVoicings('D', 'major', {
      tuning: ALTERNATE_TUNINGS.dropD,
      capo: 0,
    });
    expect(dDropD.length).toBeGreaterThan(0);
    expect(dDropD[0]!.source).toBe('solver');

    const dChromas = new Set([Note.chroma('D'), Note.chroma('F#'), Note.chroma('A')]);
    for (const midi of dDropD[0]!.soundingMidi) {
      expect(dChromas.has(((midi % 12) + 12) % 12)).toBe(true);
    }

    const gOpenG = getChordVoicings('G', 'major', {
      tuning: ALTERNATE_TUNINGS.openG,
      capo: 0,
    });
    expect(gOpenG.length).toBeGreaterThan(0);
  });
});
