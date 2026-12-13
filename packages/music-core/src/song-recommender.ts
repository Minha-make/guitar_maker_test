export interface RecommendedSongEntry {
  id: string;
  title: string;
  subtitle: string;
  style: string;
  levelTier: '2 hợp âm' | '3 hợp âm' | '4 hợp âm';
  requiredChords: readonly string[];
  progressionChords: readonly string[];
  tempoBpm: number;
  timeSig: string;
  strummingPatternId: string;
  starterPackId: string;
  capoHint?: string;
}

export interface SongRecommendationMatch {
  song: RecommendedSongEntry;
  matchedChords: readonly string[];
  missingChords: readonly string[];
  matchPct: number;
}

export interface NextChordSuggestion {
  chordName: string;
  unlocksCount: number;
  unlockedSongTitles: readonly string[];
}

export interface SongRecommendationResult {
  learnedChords: readonly string[];
  readyNow: readonly SongRecommendationMatch[];
  almostReady: readonly SongRecommendationMatch[];
  upcoming: readonly SongRecommendationMatch[];
  nextRecommendedChord: NextChordSuggestion | null;
}

export const ACOUSTIC_SONG_CATALOG: readonly RecommendedSongEntry[] = [
  {
    id: 'song-2chord-em-g',
    title: 'Điệu Ballad Khởi đầu (Em – G)',
    subtitle: 'Bài đệm 2 hợp âm dễ nhất để làm quen chuyển tay & giữ nhịp',
    style: 'Ballad Nhẹ',
    levelTier: '2 hợp âm',
    requiredChords: ['Em', 'G'],
    progressionChords: ['Em', 'G', 'Em', 'G'],
    tempoBpm: 72,
    timeSig: '4/4',
    strummingPatternId: 'ballad-4-4',
    starterPackId: '09-song-2chord-em-g',
  },
  {
    id: 'song-2chord-am-c',
    title: 'Giai điệu Nhẹ nhàng (Am – C)',
    subtitle: 'Chỉ cần nhấc 1 ngón áp út để đổi giữa Am và C mượt mà',
    style: 'Acoustic Pop',
    levelTier: '2 hợp âm',
    requiredChords: ['Am', 'C'],
    progressionChords: ['Am', 'C', 'Am', 'C'],
    tempoBpm: 76,
    timeSig: '4/4',
    strummingPatternId: 'ballad-4-4',
    starterPackId: '10-song-2chord-am-c',
  },
  {
    id: 'song-2chord-g-d',
    title: 'Khúc Vui Lửa trại (G – D)',
    subtitle: 'Tập quạt Campfire sôi động chỉ với 2 hợp âm G và D',
    style: 'Campfire Folk',
    levelTier: '2 hợp âm',
    requiredChords: ['G', 'D'],
    progressionChords: ['G', 'D', 'G', 'D'],
    tempoBpm: 80,
    timeSig: '4/4',
    strummingPatternId: 'campfire-4-4',
    starterPackId: '11-song-2chord-g-d',
  },
  {
    id: 'song-3chord-g-c-d',
    title: 'Acoustic 3 Hợp âm Kinh điển (G – C – D)',
    subtitle: 'Vòng hòa âm I–IV–V kinh điển đệm được hàng chục bài Acoustic',
    style: 'Pop / Folk',
    levelTier: '3 hợp âm',
    requiredChords: ['G', 'C', 'D'],
    progressionChords: ['G', 'C', 'D', 'G'],
    tempoBpm: 82,
    timeSig: '4/4',
    strummingPatternId: 'ballad-4-4',
    starterPackId: '12-song-3chord-g-c-d',
  },
  {
    id: 'song-3chord-a-d-e',
    title: 'Nhịp Folk / Blues Sôi động (A – D – E)',
    subtitle: 'Luyện quạt đều tay và giữ nhịp chắc với 3 hợp âm trưởng A, D, E',
    style: 'Folk Rock',
    levelTier: '3 hợp âm',
    requiredChords: ['A', 'D', 'E'],
    progressionChords: ['A', 'D', 'E', 'A'],
    tempoBpm: 88,
    timeSig: '4/4',
    strummingPatternId: 'pop-rock-4-4',
    starterPackId: '13-song-3chord-a-d-e',
  },
  {
    id: 'song-3chord-am-dm-e',
    title: 'Điệu Valse 3/4 Trữ tình (Am – Dm – E)',
    subtitle: 'Giai điệu thứ sâu lắng trên nhịp 3/4 truyền cảm',
    style: 'Waltz 3/4',
    levelTier: '3 hợp âm',
    requiredChords: ['Am', 'Dm', 'E'],
    progressionChords: ['Am', 'Dm', 'E', 'Am'],
    tempoBpm: 84,
    timeSig: '3/4',
    strummingPatternId: 'waltz-3-4',
    starterPackId: '14-song-3chord-am-dm-e-waltz',
  },
  {
    id: 'song-3chord-em-c-d',
    title: 'Slow Rock 6/8 Lắng đọng (Em – C – D)',
    subtitle: 'Điệu Slow Rock 6/8 nhấn phách 1 và 4 cực kỳ hợp hát Acoustic',
    style: 'Slow Rock 6/8',
    levelTier: '3 hợp âm',
    requiredChords: ['Em', 'C', 'D'],
    progressionChords: ['Em', 'C', 'D', 'Em'],
    tempoBpm: 72,
    timeSig: '6/8',
    strummingPatternId: 'slow-rock-6-8',
    starterPackId: '15-song-3chord-em-c-d-6-8',
  },
  {
    id: 'pop-chords-c-g-am-f',
    title: 'Pop Ballad 4 Hợp âm (C – G – Am – F)',
    subtitle: 'Vòng hòa âm I–V–vi–IV phổ biến nhất trong nhạc Pop/V-Pop',
    style: 'Pop Ballad',
    levelTier: '4 hợp âm',
    requiredChords: ['C', 'G', 'Am', 'F'],
    progressionChords: ['C', 'G', 'Am', 'F'],
    tempoBpm: 85,
    timeSig: '4/4',
    strummingPatternId: 'ballad-4-4',
    starterPackId: '05-pop-chords-c-g-am-f',
    capoHint: 'Có thể kẹp Capo 2 hoặc 4 để hợp giọng hát cao hơn',
  },
  {
    id: 'acoustic-chords-g-d-em-c',
    title: 'Đệm hát Campfire (G – D – Em – C)',
    subtitle: 'Vòng 4 hợp âm tông Sol trưởng không cần bấm Barre F',
    style: 'Campfire',
    levelTier: '4 hợp âm',
    requiredChords: ['G', 'D', 'Em', 'C'],
    progressionChords: ['G', 'D', 'Em', 'C'],
    tempoBpm: 88,
    timeSig: '4/4',
    strummingPatternId: 'campfire-4-4',
    starterPackId: '06-acoustic-chords-g-d-em-c',
  },
  {
    id: 'arpeggio-ballad-em-c-g-d',
    title: 'Ballad Rải dây Ngọt ngào (Em – C – G – D)',
    subtitle: 'Bản rải dây nhịp 3/4 ngọt ngào với 4 hợp âm mở quen thuộc',
    style: 'Arpeggio 3/4',
    levelTier: '4 hợp âm',
    requiredChords: ['Em', 'C', 'G', 'D'],
    progressionChords: ['Em', 'C', 'G', 'D'],
    tempoBpm: 76,
    timeSig: '3/4',
    strummingPatternId: 'waltz-3-4',
    starterPackId: '07-arpeggio-ballad-em-c-g-d',
  },
  {
    id: 'song-4chord-d-a-g-em',
    title: 'Vòng Canon Acoustic (D – A – G – Em)',
    subtitle: 'Hòa âm sáng đẹp trên tông Rê trưởng kết hợp quạt Ballad',
    style: 'Acoustic Canon',
    levelTier: '4 hợp âm',
    requiredChords: ['D', 'A', 'G', 'Em'],
    progressionChords: ['D', 'A', 'G', 'Em'],
    tempoBpm: 80,
    timeSig: '4/4',
    strummingPatternId: 'ballad-4-4',
    starterPackId: '16-song-4chord-d-a-g-em',
  },
  {
    id: 'song-4chord-am-g-c-dm',
    title: 'Folk Du ca (Am – G – C – Dm)',
    subtitle: 'Vòng đệm thứ êm dịu dành cho các bản nhạc du ca Acoustic',
    style: 'Du ca / Folk',
    levelTier: '4 hợp âm',
    requiredChords: ['Am', 'G', 'C', 'Dm'],
    progressionChords: ['Am', 'G', 'C', 'Dm'],
    tempoBpm: 86,
    timeSig: '4/4',
    strummingPatternId: 'campfire-4-4',
    starterPackId: '17-song-4chord-am-g-c-dm',
  },
] as const;

export function recommendSongsByLearnedChords(
  learnedChords: readonly string[],
  catalog: readonly RecommendedSongEntry[] = ACOUSTIC_SONG_CATALOG,
): SongRecommendationResult {
  const learnedMap = new Map<string, string>();
  for (const chord of learnedChords) {
    const clean = chord.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!learnedMap.has(key)) {
      learnedMap.set(key, clean);
    }
  }

  const readyNow: SongRecommendationMatch[] = [];
  const almostReady: SongRecommendationMatch[] = [];
  const upcoming: SongRecommendationMatch[] = [];

  for (const song of catalog) {
    const matchedChords: string[] = [];
    const missingChords: string[] = [];

    for (const req of song.requiredChords) {
      if (learnedMap.has(req.toLowerCase())) {
        matchedChords.push(req);
      } else {
        missingChords.push(req);
      }
    }

    const total = Math.max(1, song.requiredChords.length);
    const matchPct = Math.round((matchedChords.length / total) * 100);
    const match: SongRecommendationMatch = {
      song,
      matchedChords,
      missingChords,
      matchPct,
    };

    if (missingChords.length === 0) {
      readyNow.push(match);
    } else if (missingChords.length === 1) {
      almostReady.push(match);
    } else {
      upcoming.push(match);
    }
  }

  readyNow.sort(
    (a, b) =>
      b.song.requiredChords.length - a.song.requiredChords.length ||
      a.song.tempoBpm - b.song.tempoBpm,
  );
  almostReady.sort(
    (a, b) =>
      a.song.requiredChords.length - b.song.requiredChords.length ||
      a.song.tempoBpm - b.song.tempoBpm,
  );
  upcoming.sort(
    (a, b) =>
      a.missingChords.length - b.missingChords.length ||
      b.matchPct - a.matchPct ||
      a.song.requiredChords.length - b.song.requiredChords.length,
  );

  // Suggest the single unlearned chord that unlocks the highest number of songs right away
  let nextRecommendedChord: NextChordSuggestion | null = null;
  if (almostReady.length > 0) {
    const unlockMap = new Map<string, { chordName: string; titles: string[] }>();
    for (const item of almostReady) {
      const missing = item.missingChords[0]!;
      const norm = missing.toLowerCase();
      const bucket = unlockMap.get(norm) ?? { chordName: missing, titles: [] };
      bucket.titles.push(item.song.title);
      unlockMap.set(norm, bucket);
    }

    const sortedCandidates = [...unlockMap.values()].sort(
      (a, b) => b.titles.length - a.titles.length,
    );
    const best = sortedCandidates[0];
    if (best) {
      nextRecommendedChord = {
        chordName: best.chordName,
        unlocksCount: best.titles.length,
        unlockedSongTitles: best.titles,
      };
    }
  } else if (upcoming.length > 0) {
    // User has 0 or isolated chords: recommend the most helpful chord in 2-chord songs
    const freqMap = new Map<string, { chordName: string; count: number }>();
    for (const item of upcoming) {
      if (item.song.requiredChords.length > 3) continue;
      for (const missing of item.missingChords) {
        const norm = missing.toLowerCase();
        const entry = freqMap.get(norm) ?? { chordName: missing, count: 0 };
        entry.count += 1;
        freqMap.set(norm, entry);
      }
    }
    const sorted = [...freqMap.values()].sort((a, b) => b.count - a.count);
    const first = sorted[0];
    if (first) {
      nextRecommendedChord = {
        chordName: first.chordName,
        unlocksCount: 0,
        unlockedSongTitles: [],
      };
    }
  }

  return {
    learnedChords: [...learnedMap.values()],
    readyNow,
    almostReady,
    upcoming,
    nextRecommendedChord,
  };
}
