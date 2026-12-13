import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createLocalProgressRepository,
  createWebPlatformAdapter,
  type ChordMasteryRecord,
  type PracticeSessionRecord,
  type RecordingRecord,
} from '@guitar/platform-adapter';

interface RecordingItemWithUrl {
  record: RecordingRecord;
  objectUrl: string;
}

interface ProgressDashboardProps {
  refreshToken: number;
}

export function ProgressDashboard({ refreshToken }: ProgressDashboardProps) {
  const repo = useMemo(() => createLocalProgressRepository(), []);
  const adapter = useMemo(() => createWebPlatformAdapter(), []);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const [sessions, setSessions] = useState<PracticeSessionRecord[]>([]);
  const [chords, setChords] = useState<ChordMasteryRecord[]>([]);
  const [recordings, setRecordings] = useState<RecordingItemWithUrl[]>([]);
  const [statusMsg, setStatusMsg] = useState<string>('');

  const revokeUrls = useCallback((items: RecordingItemWithUrl[]) => {
    for (const item of items) {
      URL.revokeObjectURL(item.objectUrl);
    }
  }, []);

  const loadData = useCallback(async () => {
    const [sessRows, chordRows, recRows] = await Promise.all([
      repo.listPracticeSessions(30),
      repo.listChordMastery(),
      repo.listRecordings(),
    ]);

    setSessions(sessRows);
    setChords(chordRows);
    setRecordings((prev) => {
      revokeUrls(prev);
      return recRows.map((record) => ({
        record,
        objectUrl: URL.createObjectURL(record.audioBlob),
      }));
    });
  }, [repo, revokeUrls]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshToken]);

  // Strictly revoke all created Blob ObjectURLs on unmount
  useEffect(() => {
    return () => {
      setRecordings((prev) => {
        revokeUrls(prev);
        return [];
      });
    };
  }, [revokeUrls]);

  const avgAccuracy = useMemo(() => {
    if (sessions.length === 0) return 0;
    const sum = sessions.reduce((acc, s) => acc + s.accuracyPct, 0);
    return Math.round((sum / sessions.length) * 10) / 10;
  }, [sessions]);

  const handleExportBackup = async () => {
    const json = await repo.exportBackupJson();
    await adapter.files.saveJsonFile(
      `guitar-nopro-backup-${new Date().toISOString().slice(0, 10)}.json`,
      json,
    );
    setStatusMsg('Đã xuất file JSON Backup (schemaVersion: 1).');
  };

  const handleImportBackup = async (file: File) => {
    const text = await file.text();
    const res = await repo.importBackupJson(text);
    setStatusMsg(
      `Đã khôi phục ${res.sessionsImported} phiên tập và ${res.chordsImported} bản ghi hợp âm.`,
    );
    await loadData();
  };

  const chartSessions = [...sessions].slice(0, 12).reverse();

  return (
    <div className="workspace">
      <section className="panel" aria-labelledby="dashboard-heading">
        <div className="panel-header">
          <h2 id="dashboard-heading">Tiến độ Luyện tập Cục bộ (IndexedDB / Dexie) &amp; Backup</h2>
          <div className="action-buttons">
            <button type="button" className="primary-btn" onClick={() => void handleExportBackup()}>
              Xuất JSON Backup
            </button>
            <button type="button" onClick={() => importInputRef.current?.click()}>
              Nhập JSON Backup
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept=".json,application/json"
              className="visually-hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void handleImportBackup(file);
                }
                e.target.value = '';
              }}
            />
          </div>
        </div>

        {statusMsg && <p className="muted-text">{statusMsg}</p>}

        <div className="stats-grid">
          <div className="stat-card">
            <span className="muted-text">Tổng phiên tập</span>
            <strong>{sessions.length}</strong>
          </div>
          <div className="stat-card">
            <span className="muted-text">Độ chính xác TB</span>
            <strong>{avgAccuracy}%</strong>
          </div>
          <div className="stat-card">
            <span className="muted-text">Hợp âm đã luyện</span>
            <strong>{chords.length}</strong>
          </div>
          <div className="stat-card">
            <span className="muted-text">Bản thu Self-Review</span>
            <strong>{recordings.length}</strong>
          </div>
        </div>

        {chartSessions.length > 0 && (
          <figure className="chart-box">
            <svg viewBox="0 0 600 130" className="accuracy-chart" role="img" aria-label="Biểu đồ độ chính xác các phiên tập gần đây">
              {chartSessions.map((s, idx) => {
                const barWidth = Math.max(18, Math.floor(540 / chartSessions.length) - 8);
                const x = 30 + idx * (barWidth + 8);
                const h = Math.max(4, Math.round((s.accuracyPct / 100) * 90));
                const y = 105 - h;
                return (
                  <g key={s.id}>
                    <rect x={x} y={y} width={barWidth} height={h} rx={4} className="chart-bar" />
                    <text x={x + barWidth / 2} y={y - 4} textAnchor="middle" className="chart-label">
                      {Math.round(s.accuracyPct)}%
                    </text>
                  </g>
                );
              })}
            </svg>
            <figcaption className="muted-text">
              Độ chính xác (%) qua {chartSessions.length} phiên tập gần nhất
            </figcaption>
          </figure>
        )}
      </section>

      <div className="two-col-grid">
        <section className="panel" aria-labelledby="chord-mastery-heading">
          <h2 id="chord-mastery-heading">Độ thuần thục Hợp âm (Chord Mastery)</h2>
          {chords.length === 0 ? (
            <p className="muted-text">Chưa có dữ liệu. Hãy chạy bài tập 60s Chord Transition Drill!</p>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Hợp âm</th>
                  <th scope="col">Đúng / Tổng</th>
                  <th scope="col">Phản xạ TB</th>
                </tr>
              </thead>
              <tbody>
                {chords.map((c) => (
                  <tr key={c.chordName}>
                    <td><strong>{c.chordName}</strong></td>
                    <td>{c.correctCount} / {c.attemptCount}</td>
                    <td>{c.avgTransitionMs > 0 ? `${c.avgTransitionMs} ms` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="panel" aria-labelledby="self-review-heading">
          <h2 id="self-review-heading">Self-Review Recordings (Nghe lại)</h2>
          {recordings.length === 0 ? (
            <p className="muted-text">
              Chưa có bản thu nào. Bật Micro và dùng nút &ldquo;Ghi âm Self-Review&rdquo; trong Tab Studio.
            </p>
          ) : (
            <ul className="recording-list">
              {recordings.map(({ record, objectUrl }) => (
                <li key={record.id} className="recording-item">
                  <div>
                    <strong>{record.songTitle}</strong>
                    <div className="muted-text">
                      {new Date(record.createdAt).toLocaleString()} &bull; {record.durationSec}s
                    </div>
                  </div>
                  <div className="action-buttons">
                    <audio controls src={objectUrl} />
                    <button
                      type="button"
                      onClick={() => {
                        void repo.deleteRecording(record.id).then(() => loadData());
                      }}
                    >
                      Xóa
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
