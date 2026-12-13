import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALTERNATE_TUNINGS, STANDARD_TUNING } from '@guitar/music-core';
import { computeLoopTickRange, extractScoreTimeline, parseScoreBytes } from './index.js';

const ROOT_DIR = resolve(__dirname, '../../..');
const STARTER_DIR = resolve(ROOT_DIR, 'apps/web-client/public/starter-pack');
const SCORES_DIR = resolve(ROOT_DIR, 'test-fixtures/scores');

describe('@guitar/tab-engine Phase 2 score parsing & timeline extraction', () => {
  it('parses all 17 Built-in Starter Pack MusicXML scores without errors', () => {
    const files = readdirSync(STARTER_DIR).filter((f) => f.endsWith('.musicxml')).sort();
    expect(files.length).toBe(17);

    for (const file of files) {
      const bytes = new Uint8Array(readFileSync(resolve(STARTER_DIR, file)));
      const score = parseScoreBytes(bytes);
      const timeline = extractScoreTimeline(score);

      expect(timeline.measureCount).toBeGreaterThanOrEqual(3);
      expect(timeline.events.length).toBeGreaterThanOrEqual(6);
      expect(timeline.tuning).toHaveLength(6);

      if (file.includes('drop-d')) {
        expect(timeline.tuning).toEqual(ALTERNATE_TUNINGS.dropD);
      } else {
        expect(timeline.tuning).toEqual(STANDARD_TUNING);
      }

      const loop = computeLoopTickRange(timeline.measures, {
        startMeasure: 0,
        endMeasure: 1,
      });
      expect(loop).not.toBeNull();
      expect(loop!.endTick).toBeGreaterThan(loop!.startTick);

      for (const ev of timeline.events) {
        expect(ev.expectedMidi.length).toBeGreaterThan(0);
        for (const pos of ev.positions) {
          expect(pos.stringIndex).toBeGreaterThanOrEqual(0);
          expect(pos.stringIndex).toBeLessThan(6);
          expect(pos.fret).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });

  it('parses 5 varied .mid and .musicxml fixtures including capo=2 and Drop D', () => {
    const files = readdirSync(SCORES_DIR)
      .filter((f) => f.endsWith('.musicxml') || f.endsWith('.mid'))
      .sort();
    expect(files.length).toBe(5);

    for (const file of files) {
      const bytes = new Uint8Array(readFileSync(resolve(SCORES_DIR, file)));
      const score = parseScoreBytes(bytes);
      const timeline = extractScoreTimeline(score);

      expect(timeline.measureCount).toBeGreaterThanOrEqual(2);
      expect(timeline.events.length).toBeGreaterThan(0);

      if (file === 'sample-capo2-folk.musicxml') {
        expect(timeline.capo).toBe(2);
      }
      if (file === 'sample-drop-d-blues.musicxml') {
        expect(timeline.tuning).toEqual(ALTERNATE_TUNINGS.dropD);
      }
    }
  });
});
