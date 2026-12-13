import Dexie, { type Table } from 'dexie';
import type { DifficultyTier, Tuning } from '@guitar/music-core';
import type { BackupEnvelope, DeviceProfileRecord } from './types.js';

export interface SongRecord {
  id: string;
  title: string;
  artist: string;
  tempoBpm: number;
  difficulty: DifficultyTier;
  format: 'gp' | 'musicxml' | 'mid';
  tuning: Tuning;
  capo: number;
  isBuiltIn: boolean;
  binaryBlob?: Blob;
  createdAt: string;
}

export interface PracticeSessionRecord {
  id: string;
  songId: string;
  songTitle: string;
  mode: 'wait' | 'play-along' | 'strum' | 'chord-drill';
  difficultyTier: DifficultyTier;
  speedPct: number;
  accuracyPct: number;
  perfectCount: number;
  goodCount: number;
  missCount: number;
  problemMeasures: number[];
  durationSec: number;
  playedAt: string;
}

export interface ChordMasteryRecord {
  chordName: string;
  correctCount: number;
  attemptCount: number;
  avgTransitionMs: number;
  lastPracticedAt: string;
  completedLevels?: number[];
  isLearned?: boolean;
  bestLevelAccuracy?: Record<number, number>;
}

export interface RecordingRecord {
  id: string;
  sessionId: string;
  songTitle: string;
  mimeType: string;
  audioBlob: Blob;
  durationSec: number;
  createdAt: string;
}

const MAX_RETAINED_RECORDINGS = 10;

export class GuitarLocalDatabase extends Dexie {
  public songs!: Table<SongRecord, string>;
  public practice_sessions!: Table<PracticeSessionRecord, string>;
  public chord_mastery!: Table<ChordMasteryRecord, string>;
  public device_profiles!: Table<DeviceProfileRecord, string>;
  public recordings!: Table<RecordingRecord, string>;

  public constructor(dbName = 'guitar-nopro-local-v1') {
    super(dbName);
    this.version(1).stores({
      songs: 'id, title, format, isBuiltIn, createdAt',
      practice_sessions: 'id, songId, mode, playedAt',
      chord_mastery: 'chordName, lastPracticedAt',
      device_profiles: 'id, updatedAt',
      recordings: 'id, sessionId, createdAt',
    });
  }
}

export interface LocalProgressRepository {
  isAvailable(): boolean;
  savePracticeSession(session: PracticeSessionRecord): Promise<void>;
  listPracticeSessions(limit?: number): Promise<PracticeSessionRecord[]>;
  recordChordPractice(
    chordName: string,
    correct: boolean,
    transitionMs?: number,
  ): Promise<ChordMasteryRecord>;
  recordChordLevelCompletion(
    chordName: string,
    level: 1 | 2 | 3 | 4,
    accuracyPct: number,
  ): Promise<ChordMasteryRecord>;
  setChordLearned(chordName: string, learned: boolean): Promise<ChordMasteryRecord>;
  listChordMastery(): Promise<ChordMasteryRecord[]>;
  saveDeviceProfile(profile: DeviceProfileRecord): Promise<void>;
  getLatestDeviceProfile(): Promise<DeviceProfileRecord | null>;
  saveRecording(recording: RecordingRecord): Promise<void>;
  listRecordings(): Promise<RecordingRecord[]>;
  deleteRecording(id: string): Promise<void>;
  exportBackupJson(): Promise<string>;
  importBackupJson(jsonText: string): Promise<{ sessionsImported: number; chordsImported: number }>;
}

export function createLocalProgressRepository(dbName?: string): LocalProgressRepository {
  const hasIndexedDb = typeof globalThis.indexedDB !== 'undefined';
  const db = hasIndexedDb ? new GuitarLocalDatabase(dbName) : null;
  const memoryChords = new Map<string, ChordMasteryRecord>();
  const memorySessions: PracticeSessionRecord[] = [];
  const memoryProfiles: DeviceProfileRecord[] = [];

  return {
    isAvailable(): boolean {
      return db !== null;
    },

    async savePracticeSession(session: PracticeSessionRecord): Promise<void> {
      if (!db) {
        const idx = memorySessions.findIndex((s) => s.id === session.id);
        if (idx >= 0) memorySessions[idx] = session;
        else memorySessions.push(session);
        return;
      }
      await db.practice_sessions.put(session);
    },

    async listPracticeSessions(limit = 50): Promise<PracticeSessionRecord[]> {
      if (!db) {
        return [...memorySessions]
          .sort((a, b) => b.playedAt.localeCompare(a.playedAt))
          .slice(0, limit);
      }
      const rows = await db.practice_sessions.orderBy('playedAt').reverse().limit(limit).toArray();
      return rows;
    },

    async recordChordPractice(
      chordName: string,
      correct: boolean,
      transitionMs?: number,
    ): Promise<ChordMasteryRecord> {
      const now = new Date().toISOString();
      const existing = db ? await db.chord_mastery.get(chordName) : memoryChords.get(chordName);
      const prevCorrect = existing?.correctCount ?? 0;
      const prevAttempts = existing?.attemptCount ?? 0;
      const prevAvg = existing?.avgTransitionMs ?? 0;

      const nextAttempts = prevAttempts + 1;
      const nextCorrect = prevCorrect + (correct ? 1 : 0);
      const nextAvg =
        transitionMs !== undefined && transitionMs > 0
          ? prevAvg > 0
            ? Math.round((prevAvg * prevAttempts + transitionMs) / nextAttempts)
            : Math.round(transitionMs)
          : prevAvg;

      const updated: ChordMasteryRecord = {
        ...existing,
        chordName,
        correctCount: nextCorrect,
        attemptCount: nextAttempts,
        avgTransitionMs: nextAvg,
        lastPracticedAt: now,
      };
      if (db) {
        await db.chord_mastery.put(updated);
      } else {
        memoryChords.set(chordName, updated);
      }
      return updated;
    },

    async recordChordLevelCompletion(
      chordName: string,
      level: 1 | 2 | 3 | 4,
      accuracyPct: number,
    ): Promise<ChordMasteryRecord> {
      const now = new Date().toISOString();
      const existing = db ? await db.chord_mastery.get(chordName) : memoryChords.get(chordName);

      const levelSet = new Set<number>(existing?.completedLevels ?? []);
      levelSet.add(level);
      const completedLevels = [...levelSet]
        .filter((lv) => lv === 1 || lv === 2 || lv === 3 || lv === 4)
        .sort((a, b) => a - b);

      const cleanAccuracy = Math.max(0, Math.min(100, Math.round(accuracyPct)));
      const prevBestMap = existing?.bestLevelAccuracy ?? {};
      const bestLevelAccuracy: Record<number, number> = {
        ...prevBestMap,
        [level]: Math.max(prevBestMap[level] ?? 0, cleanAccuracy),
      };

      const isLearned =
        Boolean(existing?.isLearned) || (levelSet.has(1) && levelSet.has(2));

      const updated: ChordMasteryRecord = {
        chordName,
        correctCount: (existing?.correctCount ?? 0) + 1,
        attemptCount: (existing?.attemptCount ?? 0) + 1,
        avgTransitionMs: existing?.avgTransitionMs ?? 0,
        lastPracticedAt: now,
        completedLevels,
        isLearned,
        bestLevelAccuracy,
      };

      if (db) {
        await db.chord_mastery.put(updated);
      } else {
        memoryChords.set(chordName, updated);
      }
      return updated;
    },

    async setChordLearned(chordName: string, learned: boolean): Promise<ChordMasteryRecord> {
      const now = new Date().toISOString();
      const existing = db ? await db.chord_mastery.get(chordName) : memoryChords.get(chordName);

      const updated: ChordMasteryRecord = {
        chordName,
        correctCount: existing?.correctCount ?? 0,
        attemptCount: existing?.attemptCount ?? 0,
        avgTransitionMs: existing?.avgTransitionMs ?? 0,
        lastPracticedAt: existing?.lastPracticedAt ?? now,
        completedLevels: existing?.completedLevels ?? [],
        bestLevelAccuracy: existing?.bestLevelAccuracy ?? {},
        isLearned: learned,
      };

      if (db) {
        await db.chord_mastery.put(updated);
      } else {
        memoryChords.set(chordName, updated);
      }
      return updated;
    },

    async listChordMastery(): Promise<ChordMasteryRecord[]> {
      if (!db) {
        return [...memoryChords.values()].sort((a, b) =>
          a.chordName.localeCompare(b.chordName),
        );
      }
      return db.chord_mastery.orderBy('chordName').toArray();
    },

    async saveDeviceProfile(profile: DeviceProfileRecord): Promise<void> {
      if (!db) {
        const idx = memoryProfiles.findIndex((p) => p.id === profile.id);
        if (idx >= 0) memoryProfiles[idx] = profile;
        else memoryProfiles.push(profile);
        return;
      }
      await db.device_profiles.put(profile);
    },

    async getLatestDeviceProfile(): Promise<DeviceProfileRecord | null> {
      if (!db) {
        const sorted = [...memoryProfiles].sort((a, b) =>
          b.updatedAt.localeCompare(a.updatedAt),
        );
        return sorted[0] ?? null;
      }
      const rows = await db.device_profiles.orderBy('updatedAt').reverse().limit(1).toArray();
      return rows[0] ?? null;
    },

    async saveRecording(recording: RecordingRecord): Promise<void> {
      if (!db) return;
      await db.recordings.put(recording);
      // Keep storage bounded to MAX_RETAINED_RECORDINGS most recent clips
      const all = await db.recordings.orderBy('createdAt').reverse().toArray();
      if (all.length > MAX_RETAINED_RECORDINGS) {
        const staleIds = all.slice(MAX_RETAINED_RECORDINGS).map((r) => r.id);
        await db.recordings.bulkDelete(staleIds);
      }
    },

    async listRecordings(): Promise<RecordingRecord[]> {
      if (!db) return [];
      return db.recordings.orderBy('createdAt').reverse().toArray();
    },

    async deleteRecording(id: string): Promise<void> {
      if (!db) return;
      await db.recordings.delete(id);
    },

    async exportBackupJson(): Promise<string> {
      const deviceProfiles = db ? await db.device_profiles.toArray() : [...memoryProfiles];
      const practiceSessions = db
        ? await db.practice_sessions.toArray()
        : [...memorySessions];
      const chordMastery = db ? await db.chord_mastery.toArray() : [...memoryChords.values()];

      const envelope: BackupEnvelope = {
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        deviceProfiles,
        practiceSessions: practiceSessions as unknown as Record<string, unknown>[],
        chordMastery: chordMastery as unknown as Record<string, unknown>[],
      };
      return JSON.stringify(envelope, null, 2);
    },

    async importBackupJson(
      jsonText: string,
    ): Promise<{ sessionsImported: number; chordsImported: number }> {
      const parsed = JSON.parse(jsonText) as Partial<BackupEnvelope>;
      if (!parsed || parsed.schemaVersion !== 1) {
        throw new Error(`Unsupported backup schemaVersion: ${String(parsed?.schemaVersion)}`);
      }
      if (
        !Array.isArray(parsed.deviceProfiles) ||
        !Array.isArray(parsed.practiceSessions) ||
        !Array.isArray(parsed.chordMastery)
      ) {
        throw new Error('Invalid backup payload: missing required arrays');
      }

      if (db) {
        await db.transaction(
          'rw',
          db.device_profiles,
          db.practice_sessions,
          db.chord_mastery,
          async () => {
            if (parsed.deviceProfiles!.length > 0) {
              await db.device_profiles.bulkPut(parsed.deviceProfiles!);
            }
            if (parsed.practiceSessions!.length > 0) {
              await db.practice_sessions.bulkPut(
                parsed.practiceSessions as unknown as PracticeSessionRecord[],
              );
            }
            if (parsed.chordMastery!.length > 0) {
              await db.chord_mastery.bulkPut(
                parsed.chordMastery as unknown as ChordMasteryRecord[],
              );
            }
          },
        );
      } else {
        for (const prof of parsed.deviceProfiles!) {
          const idx = memoryProfiles.findIndex((p) => p.id === prof.id);
          if (idx >= 0) memoryProfiles[idx] = prof;
          else memoryProfiles.push(prof);
        }
        for (const sess of parsed.practiceSessions as unknown as PracticeSessionRecord[]) {
          const idx = memorySessions.findIndex((s) => s.id === sess.id);
          if (idx >= 0) memorySessions[idx] = sess;
          else memorySessions.push(sess);
        }
        for (const chord of parsed.chordMastery as unknown as ChordMasteryRecord[]) {
          memoryChords.set(chord.chordName, chord);
        }
      }

      return {
        sessionsImported: parsed.practiceSessions.length,
        chordsImported: parsed.chordMastery.length,
      };
    },
  };
}
