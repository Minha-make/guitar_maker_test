import { useMemo, useState } from 'react';
import {
  CORE_LEARNABLE_CHORDS,
  evaluateChordLearningState,
  recommendSongsByLearnedChords,
  type RecommendedSongEntry,
} from '@guitar/music-core';
import type { ChordMasteryRecord } from '@guitar/platform-adapter';

interface SongRecommendationsPanelProps {
  masteryRecords: readonly ChordMasteryRecord[];
  onToggleChordLearned: (chordName: string, learned: boolean) => Promise<void>;
  onSelectChordToLearn: (chordName: string) => void;
  onOpenSongInTabStudio: (starterPackId: string) => void;
  onOpenSongInStrumTrainer: (song: RecommendedSongEntry) => void;
}

export function SongRecommendationsPanel({
  masteryRecords,
  onToggleChordLearned,
  onSelectChordToLearn,
  onOpenSongInTabStudio,
  onOpenSongInStrumTrainer,
}: SongRecommendationsPanelProps) {
  const [showUpcoming, setShowUpcoming] = useState<boolean>(false);

  const statusByChord = useMemo(() => {
    const map = new Map<string, ReturnType<typeof evaluateChordLearningState>>();
    for (const rec of masteryRecords) {
      map.set(rec.chordName, evaluateChordLearningState(rec.chordName, rec));
    }
    return map;
  }, [masteryRecords]);

  const learnedChords = useMemo(() => {
    const list: string[] = [];
    for (const status of statusByChord.values()) {
      if (status.isLearned) {
        list.push(status.chordName);
      }
    }
    return list;
  }, [statusByChord]);

  const recommendations = useMemo(
    () => recommendSongsByLearnedChords(learnedChords),
    [learnedChords],
  );

  return (
    <section className="panel" aria-labelledby="song-rec-heading">
      <div className="panel-header">
        <div>
          <h2 id="song-rec-heading">Gợi ý Bản nhạc theo Hợp âm bạn đã học</h2>
          <p className="muted-text" style={{ margin: '0.2rem 0 0' }}>
            Hoàn thành Level 1 + Level 2 hoặc bấm chọn nhanh các hợp âm bạn đã biết để xem ngay các bản nhạc chơi được.
          </p>
        </div>
        <span className="status-pill" data-status={learnedChords.length > 0 ? 'ready' : 'idle'}>
          Đã biết {learnedChords.length} hợp âm &bull; Mở khóa {recommendations.readyNow.length}/
          {recommendations.readyNow.length +
            recommendations.almostReady.length +
            recommendations.upcoming.length}{' '}
          bài
        </span>
      </div>

      {/* Quick Toggle Learned Chords Strip */}
      <div className="learned-chords-bar" role="group" aria-label="Hợp âm đã học">
        <span className="quick-bar-label">Hợp âm của bạn:</span>
        {CORE_LEARNABLE_CHORDS.map((chord) => {
          const st = statusByChord.get(chord);
          const isLearned = st?.isLearned ?? false;
          return (
            <button
              key={chord}
              type="button"
              className={`learned-chord-chip ${isLearned ? 'is-learned' : ''}`}
              aria-pressed={isLearned}
              onClick={() => void onToggleChordLearned(chord, !isLearned)}
              title={
                isLearned
                  ? `Bấm để bỏ đánh dấu đã biết ${chord}`
                  : `Bấm để đánh dấu bạn đã biết ${chord}`
              }
            >
              <span>{isLearned ? '✓' : '+'}</span>
              <strong>{chord}</strong>
              {st && st.completedLevels.length > 0 && (
                <small>Lv{st.highestLevel}</small>
              )}
            </button>
          );
        })}
      </div>

      {/* Smart Next Chord Callout */}
      {recommendations.nextRecommendedChord && (
        <div className="next-chord-callout">
          <div>
            <strong>Gợi ý bước tiếp theo:</strong>{' '}
            {recommendations.nextRecommendedChord.unlocksCount > 0 ? (
              <span>
                Học thêm hợp âm <strong>{recommendations.nextRecommendedChord.chordName}</strong> để
                mở khóa ngay{' '}
                <strong>{recommendations.nextRecommendedChord.unlocksCount} bản nhạc mới</strong> (
                {recommendations.nextRecommendedChord.unlockedSongTitles.slice(0, 2).join(', ')}
                {recommendations.nextRecommendedChord.unlockedSongTitles.length > 2 ? ', ...' : ''}
                ).
              </span>
            ) : (
              <span>
                Hãy bắt đầu với hợp âm <strong>{recommendations.nextRecommendedChord.chordName}</strong>{' '}
                (Level 1 &rarr; Level 2) để mở khóa bài đệm 2 hợp âm đầu tiên!
              </span>
            )}
          </div>
          <button
            type="button"
            className="primary-btn"
            onClick={() =>
              onSelectChordToLearn(recommendations.nextRecommendedChord!.chordName)
            }
          >
            Học {recommendations.nextRecommendedChord.chordName} ngay
          </button>
        </div>
      )}

      {/* Bucket 1: Playable Right Now (100% Chords Known) */}
      <div className="song-rec-section">
        <h3>
          🎵 Đánh được ngay ({recommendations.readyNow.length} bài khớp 100%)
        </h3>
        {recommendations.readyNow.length === 0 ? (
          <p className="muted-text">
            Chưa có bài nào khớp 100%. Hãy hoàn thành Level 1 + 2 của <strong>Em</strong> và{' '}
            <strong>G</strong> (hoặc bấm chọn nhanh ở thanh trên) để mở khóa bài đầu tiên!
          </p>
        ) : (
          <div className="song-rec-grid">
            {recommendations.readyNow.map(({ song }) => (
              <article key={song.id} className="song-rec-card is-ready">
                <div className="song-rec-card-head">
                  <span className="difficulty-chip">{song.levelTier}</span>
                  <span className="muted-text">
                    {song.style} &bull; {song.timeSig} &bull; {song.tempoBpm} BPM
                  </span>
                </div>
                <h4>{song.title}</h4>
                <p className="muted-text">{song.subtitle}</p>
                <div className="song-chord-pills">
                  {song.requiredChords.map((c) => (
                    <span key={c} className="song-chord-pill is-matched">
                      ✓ {c}
                    </span>
                  ))}
                </div>
                {song.capoHint && (
                  <p className="muted-text" style={{ fontSize: '0.8rem', margin: '0.35rem 0 0' }}>
                    💡 {song.capoHint}
                  </p>
                )}
                <div className="action-buttons" style={{ marginTop: '0.75rem' }}>
                  <button
                    type="button"
                    className="primary-btn"
                    onClick={() => onOpenSongInTabStudio(song.starterPackId)}
                  >
                    🎼 Mở Tab Studio
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenSongInStrumTrainer(song)}
                  >
                    🥁 Tập quạt chả
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Bucket 2: Almost Ready (Missing Only 1 Chord) */}
      {recommendations.almostReady.length > 0 && (
        <div className="song-rec-section">
          <h3>
            🔓 Sắp mở khóa ({recommendations.almostReady.length} bài chỉ thiếu 1 hợp âm)
          </h3>
          <div className="song-rec-grid">
            {recommendations.almostReady.map(({ song, matchedChords, missingChords, matchPct }) => {
              const missing = missingChords[0]!;
              return (
                <article key={song.id} className="song-rec-card is-almost">
                  <div className="song-rec-card-head">
                    <span className="difficulty-chip">{matchPct}% sẵn sàng</span>
                    <span className="muted-text">
                      {song.levelTier} &bull; {song.timeSig}
                    </span>
                  </div>
                  <h4>{song.title}</h4>
                  <div className="song-chord-pills">
                    {matchedChords.map((c) => (
                      <span key={c} className="song-chord-pill is-matched">
                        ✓ {c}
                      </span>
                    ))}
                    <span className="song-chord-pill is-missing">Thiếu: {missing}</span>
                  </div>
                  <div className="action-buttons" style={{ marginTop: '0.75rem' }}>
                    <button
                      type="button"
                      onClick={() => onSelectChordToLearn(missing)}
                    >
                      🎸 Học hợp âm {missing} để mở khóa
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* Bucket 3: Upcoming Roadmap */}
      {recommendations.upcoming.length > 0 && (
        <div className="song-rec-section">
          <button
            type="button"
            onClick={() => setShowUpcoming((s) => !s)}
          >
            {showUpcoming
              ? `Ẩn lộ trình tiếp theo (${recommendations.upcoming.length} bài)`
              : `Xem thêm lộ trình sắp tới (${recommendations.upcoming.length} bài)`}
          </button>
          {showUpcoming && (
            <div className="song-rec-grid" style={{ marginTop: '0.75rem' }}>
              {recommendations.upcoming.map(({ song, matchedChords, missingChords }) => (
                <article key={song.id} className="song-rec-card">
                  <div className="song-rec-card-head">
                    <span className="difficulty-chip">{song.levelTier}</span>
                    <span className="muted-text">Thiếu {missingChords.length} hợp âm</span>
                  </div>
                  <h4>{song.title}</h4>
                  <div className="song-chord-pills">
                    {matchedChords.map((c) => (
                      <span key={c} className="song-chord-pill is-matched">
                        ✓ {c}
                      </span>
                    ))}
                    {missingChords.map((c) => (
                      <span key={c} className="song-chord-pill is-missing">
                        + {c}
                      </span>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
