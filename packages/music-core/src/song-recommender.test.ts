import { describe, expect, it } from 'vitest';
import {
  ACOUSTIC_SONG_CATALOG,
  CORE_LEARNABLE_CHORDS,
  recommendSongsByLearnedChords,
} from './index.js';

describe('@guitar/music-core song-recommender', () => {
  it('handles zero learned chords by suggesting starter chord without crashing', () => {
    const res = recommendSongsByLearnedChords([]);
    expect(res.learnedChords).toEqual([]);
    expect(res.readyNow).toHaveLength(0);
    expect(res.almostReady).toHaveLength(0);
    expect(res.upcoming).toHaveLength(ACOUSTIC_SONG_CATALOG.length);
    expect(res.nextRecommendedChord).not.toBeNull();
  });

  it('unlocks Em-G song immediately when user knows Em and G, and suggests 1 missing chord', () => {
    const res = recommendSongsByLearnedChords(['Em', 'G']);
    expect(res.readyNow.map((m) => m.song.id)).toEqual(['song-2chord-em-g']);
    expect(res.readyNow[0]!.matchPct).toBe(100);

    // G - D is only missing D; Em - C - D is missing C & D
    expect(res.almostReady.some((m) => m.song.id === 'song-2chord-g-d')).toBe(true);
    expect(res.almostReady.find((m) => m.song.id === 'song-2chord-g-d')!.missingChords).toEqual([
      'D',
    ]);
    expect(res.nextRecommendedChord).toEqual({
      chordName: 'D',
      unlocksCount: 1,
      unlockedSongTitles: ['Khúc Vui Lửa trại (G – D)'],
    });
  });

  it('unlocks 2-chord and 3-chord songs when user knows Em, G, C, D (case-insensitive)', () => {
    const res = recommendSongsByLearnedChords(['em', 'g', 'C', 'D']);
    const readyIds = res.readyNow.map((m) => m.song.id);

    expect(readyIds).toContain('song-2chord-em-g');
    expect(readyIds).toContain('song-2chord-g-d');
    expect(readyIds).toContain('song-3chord-g-c-d');
    expect(readyIds).toContain('song-3chord-em-c-d');
    expect(readyIds).toContain('acoustic-chords-g-d-em-c');
    expect(readyIds).toContain('arpeggio-ballad-em-c-g-d');

    // Am - C (only needs Am), D - A - G - Em (only needs A)
    expect(res.almostReady.map((m) => m.missingChords[0])).toEqual(
      expect.arrayContaining(['Am', 'A']),
    );
  });

  it('unlocks all 12 catalog songs when user knows the 10 core chords', () => {
    const res = recommendSongsByLearnedChords(CORE_LEARNABLE_CHORDS);
    expect(res.readyNow).toHaveLength(ACOUSTIC_SONG_CATALOG.length);
    expect(res.almostReady).toHaveLength(0);
    expect(res.upcoming).toHaveLength(0);
    expect(res.nextRecommendedChord).toBeNull();
  });
});
