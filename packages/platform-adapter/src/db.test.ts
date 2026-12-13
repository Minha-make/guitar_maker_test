import { describe, expect, it } from 'vitest';
import { createLocalProgressRepository } from './index.js';

describe('@guitar/platform-adapter chord mastery & level persistence', () => {
  it('tracks completedLevels and auto-marks chord learned after levels 1 and 2', async () => {
    const repo = createLocalProgressRepository();

    const afterLv1 = await repo.recordChordLevelCompletion('Em', 1, 95);
    expect(afterLv1.completedLevels).toEqual([1]);
    expect(afterLv1.isLearned).toBe(false);
    expect(afterLv1.bestLevelAccuracy?.[1]).toBe(95);

    const afterLv2 = await repo.recordChordLevelCompletion('Em', 2, 88);
    expect(afterLv2.completedLevels).toEqual([1, 2]);
    expect(afterLv2.isLearned).toBe(true);
    expect(afterLv2.bestLevelAccuracy?.[2]).toBe(88);

    // Repeating level 1 with lower score preserves higher accuracy and existing levels
    const repeatLv1 = await repo.recordChordLevelCompletion('Em', 1, 70);
    expect(repeatLv1.completedLevels).toEqual([1, 2]);
    expect(repeatLv1.bestLevelAccuracy?.[1]).toBe(95);
    expect(repeatLv1.isLearned).toBe(true);
  });

  it('preserves completedLevels and isLearned when recording standard chord practice', async () => {
    const repo = createLocalProgressRepository();
    await repo.recordChordLevelCompletion('C', 1, 90);
    await repo.recordChordLevelCompletion('C', 2, 92);

    const practiced = await repo.recordChordPractice('C', true, 650);
    expect(practiced.completedLevels).toEqual([1, 2]);
    expect(practiced.isLearned).toBe(true);
    expect(practiced.avgTransitionMs).toBe(650);
    expect(practiced.correctCount).toBe(3);
  });

  it('supports manual setChordLearned toggle and schemaVersion 1 backup round-trip', async () => {
    const repo = createLocalProgressRepository();
    await repo.setChordLearned('G', true);
    await repo.recordChordLevelCompletion('G', 3, 85);

    const list = await repo.listChordMastery();
    expect(list).toHaveLength(1);
    expect(list[0]?.isLearned).toBe(true);
    expect(list[0]?.completedLevels).toEqual([3]);

    const backupJson = await repo.exportBackupJson();
    const repo2 = createLocalProgressRepository();
    const res = await repo2.importBackupJson(backupJson);
    expect(res.chordsImported).toBe(1);

    const restored = await repo2.listChordMastery();
    expect(restored[0]?.chordName).toBe('G');
    expect(restored[0]?.isLearned).toBe(true);
    expect(restored[0]?.completedLevels).toEqual([3]);
  });
});
