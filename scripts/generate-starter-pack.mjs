import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT_DIR = resolve(import.meta.dirname, '..');
const STARTER_DIR = resolve(ROOT_DIR, 'apps/web-client/public/starter-pack');
const SCORES_DIR = resolve(ROOT_DIR, 'test-fixtures/scores');

const STANDARD_TUNING = [40, 45, 50, 55, 59, 64];
const DROP_D_TUNING = [38, 45, 50, 55, 59, 64];

const PITCH_NAMES = [
  ['C', 0],
  ['C', 1],
  ['D', 0],
  ['E', -1],
  ['E', 0],
  ['F', 0],
  ['F', 1],
  ['G', 0],
  ['A', -1],
  ['A', 0],
  ['B', -1],
  ['B', 0],
];

function midiToMusicXmlPitch(midi) {
  const pc = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  const [step, alter] = PITCH_NAMES[pc];
  return { step, alter, octave };
}

/**
 * Build valid MusicXML 3.1 Guitar TAB score.
 * Note: stringIndex is 0-based low-to-high (0=6th string, 5=1st string).
 * MusicXML <technical><string> uses 6 for lowest string, 1 for highest.
 */
function buildMusicXml({
  title,
  composer = 'Acoustic Guitar App',
  tempoBpm,
  beatsPerBar = 4,
  beatUnit = 4,
  tuning = STANDARD_TUNING,
  capo = 0,
  measures,
}) {
  const divisions = 2; // 8th-note grid (quarter = 2, eighth = 1)
  const durationToType = (dur) => {
    if (dur >= 8) return 'whole';
    if (dur >= 4) return 'half';
    if (dur >= 2) return 'quarter';
    return 'eighth';
  };

  const tuningXml = tuning
    .map((midi, idx) => {
      const p = midiToMusicXmlPitch(midi);
      const alterXml = p.alter !== 0 ? `<tuning-alter>${p.alter}</tuning-alter>` : '';
      return `          <staff-tuning line="${idx + 1}"><tuning-step>${p.step}</tuning-step>${alterXml}<tuning-octave>${p.octave}</tuning-octave></staff-tuning>`;
    })
    .join('\n');

  const capoXml = capo > 0 ? `\n          <capo>${capo}</capo>` : '';

  const measuresXml = measures
    .map((beats, mIdx) => {
      const attrs =
        mIdx === 0
          ? `      <attributes>
        <divisions>${divisions}</divisions>
        <time><beats>${beatsPerBar}</beats><beat-type>${beatUnit}</beat-type></time>
        <clef><sign>TAB</sign><line>5</line></clef>
        <staff-details>
          <staff-lines>6</staff-lines>
${tuningXml}${capoXml}
        </staff-details>
      </attributes>
      <direction placement="above">
        <direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${tempoBpm}</per-minute></metronome></direction-type>
        <sound tempo="${tempoBpm}"/>
      </direction>\n`
          : '';

      const notesXml = beats
        .map((beat) => {
          const dur = beat.duration ?? 2;
          const noteType = durationToType(dur);
          return beat.notes
            .map(([stringIndex, fret], nIdx) => {
              const soundingMidi = tuning[stringIndex] + Math.max(fret, capo);
              const p = midiToMusicXmlPitch(soundingMidi);
              const alterTag = p.alter !== 0 ? `<alter>${p.alter}</alter>` : '';
              const chordTag = nIdx > 0 ? '<chord/>' : '';
              const xmlString = 6 - stringIndex;
              return `      <note>${chordTag}<pitch><step>${p.step}</step>${alterTag}<octave>${p.octave}</octave></pitch><duration>${dur}</duration><type>${noteType}</type><notations><technical><string>${xmlString}</string><fret>${fret}</fret></technical></notations></note>`;
            })
            .join('\n');
        })
        .join('\n');

      return `    <measure number="${mIdx + 1}">\n${attrs}${notesXml}\n    </measure>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <work><work-title>${title}</work-title></work>
  <identification><creator type="composer">${composer}</creator></identification>
  <part-list>
    <score-part id="P1"><part-name>Acoustic Guitar</part-name></score-part>
  </part-list>
  <part id="P1">
${measuresXml}
  </part>
</score-partwise>
`;
}

function encodeVarLen(value) {
  const bytes = [value & 0x7f];
  let v = value >> 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

function buildMidiFile({ tempoBpm, beatsPerBar = 4, beatUnit = 4, events }) {
  const tpqn = 480;
  const track = [];

  // Tempo meta event FF 51 03 <usPerQuarter>
  const usPerQuarter = Math.round(60_000_000 / tempoBpm);
  track.push(
    0x00,
    0xff,
    0x51,
    0x03,
    (usPerQuarter >> 16) & 0xff,
    (usPerQuarter >> 8) & 0xff,
    usPerQuarter & 0xff,
  );

  // Time signature FF 58 04 nn dd cc bb
  const dd = Math.round(Math.log2(beatUnit));
  track.push(0x00, 0xff, 0x58, 0x04, beatsPerBar, dd, 24, 8);

  // Program change: GM 25 Acoustic Guitar (Steel)
  track.push(0x00, 0xc0, 25);

  for (const ev of events) {
    const durTicks = Math.round((ev.durationBeats ?? 1) * tpqn);
    const notes = Array.isArray(ev.midi) ? ev.midi : [ev.midi];

    notes.forEach((m, idx) => {
      track.push(...encodeVarLen(idx === 0 ? ev.deltaBefore ?? 0 : 0), 0x90, m, 96);
    });
    notes.forEach((m, idx) => {
      track.push(...encodeVarLen(idx === 0 ? durTicks : 0), 0x80, m, 0);
    });
  }

  // End of track
  track.push(0x00, 0xff, 0x2f, 0x00);

  const header = [
    0x4d, 0x54, 0x68, 0x64, // MThd
    0x00, 0x00, 0x00, 0x06, // header length 6
    0x00, 0x00, // format 0
    0x00, 0x01, // 1 track
    (tpqn >> 8) & 0xff, tpqn & 0xff,
  ];

  const trackLen = track.length;
  const trackHeader = [
    0x4d, 0x54, 0x72, 0x6b, // MTrk
    (trackLen >> 24) & 0xff,
    (trackLen >> 16) & 0xff,
    (trackLen >> 8) & 0xff,
    trackLen & 0xff,
  ];

  return new Uint8Array([...header, ...trackHeader, ...track]);
}

const b = (notes, duration = 2) => ({ notes, duration });

mkdirSync(STARTER_DIR, { recursive: true });
mkdirSync(SCORES_DIR, { recursive: true });

const CHORD_VOICING_TAB = {
  Em: [[0, 0], [1, 2], [2, 2], [3, 0], [4, 0], [5, 0]],
  G: [[0, 3], [1, 2], [2, 0], [3, 0], [4, 0], [5, 3]],
  C: [[1, 3], [2, 2], [3, 0], [4, 1], [5, 0]],
  D: [[2, 0], [3, 2], [4, 3], [5, 2]],
  Am: [[1, 0], [2, 2], [3, 2], [4, 1], [5, 0]],
  A: [[1, 0], [2, 2], [3, 2], [4, 2], [5, 0]],
  E: [[0, 0], [1, 2], [2, 2], [3, 1], [4, 0], [5, 0]],
  Dm: [[2, 0], [3, 2], [4, 3], [5, 1]],
};

function make44ChordMeasure(chordName) {
  const notes = CHORD_VOICING_TAB[chordName];
  return [b(notes, 4), b(notes, 2), b(notes, 2)];
}

function make34WaltzMeasure(chordName) {
  const notes = CHORD_VOICING_TAB[chordName];
  const bass = [notes[0]];
  const treble = notes.slice(1);
  return [b(bass, 2), b(treble, 2), b(treble, 2)];
}

function make68SlowRockMeasure(chordName) {
  const notes = CHORD_VOICING_TAB[chordName];
  const hi = notes.length - 1;
  const mid1 = Math.max(1, hi - 2);
  const mid2 = Math.max(1, hi - 1);
  return [
    b([notes[0]], 1),
    b([notes[mid1]], 1),
    b([notes[mid2]], 1),
    b([notes[hi]], 1),
    b([notes[mid2]], 1),
    b([notes[mid1]], 1),
  ];
}

const starterFiles = [
  {
    file: '01-spider-walk-1234.musicxml',
    content: buildMusicXml({
      title: '01. Spider Walk 1-2-3-4',
      tempoBpm: 70,
      measures: [
        [b([[0, 1]]), b([[0, 2]]), b([[0, 3]]), b([[0, 4]])],
        [b([[1, 1]]), b([[1, 2]]), b([[1, 3]]), b([[1, 4]])],
        [b([[2, 1]]), b([[2, 2]]), b([[2, 3]]), b([[2, 4]])],
        [b([[3, 1]]), b([[3, 2]]), b([[3, 3]]), b([[3, 4]])],
      ],
    }),
  },
  {
    file: '02-open-strings-picking.musicxml',
    content: buildMusicXml({
      title: '02. Open Strings Picking',
      tempoBpm: 75,
      measures: [
        [b([[0, 0]]), b([[1, 0]]), b([[2, 0]]), b([[3, 0]])],
        [b([[4, 0]]), b([[5, 0]]), b([[4, 0]]), b([[3, 0]])],
        [b([[2, 0]]), b([[1, 0]]), b([[0, 0]]), b([[2, 0]])],
      ],
    }),
  },
  {
    file: '03-a-minor-pentatonic.musicxml',
    content: buildMusicXml({
      title: '03. A Minor Pentatonic Box 1',
      tempoBpm: 80,
      measures: [
        [b([[0, 5]]), b([[0, 8]]), b([[1, 5]]), b([[1, 7]])],
        [b([[2, 5]]), b([[2, 7]]), b([[3, 5]]), b([[3, 7]])],
        [b([[4, 5]]), b([[4, 8]]), b([[5, 5]]), b([[5, 8]])],
        [b([[5, 5]]), b([[4, 8]]), b([[4, 5]]), b([[2, 7]])],
      ],
    }),
  },
  {
    file: '04-c-major-scale-open.musicxml',
    content: buildMusicXml({
      title: '04. C Major Open Position Scale',
      tempoBpm: 80,
      measures: [
        [b([[1, 3]]), b([[2, 0]]), b([[2, 2]]), b([[2, 3]])],
        [b([[3, 0]]), b([[3, 2]]), b([[4, 0]]), b([[4, 1]])],
        [b([[4, 1]]), b([[4, 0]]), b([[3, 2]]), b([[3, 0]])],
        [b([[2, 3]]), b([[2, 2]]), b([[2, 0]]), b([[1, 3]])],
      ],
    }),
  },
  {
    file: '05-pop-chords-c-g-am-f.musicxml',
    content: buildMusicXml({
      title: '05. Classic Pop Chords (C - G - Am - F)',
      tempoBpm: 85,
      measures: [
        [b([[1, 3], [2, 2], [3, 0], [4, 1], [5, 0]], 4), b([[1, 3], [2, 2], [3, 0], [4, 1], [5, 0]], 4)],
        [b([[0, 3], [1, 2], [2, 0], [3, 0], [4, 0], [5, 3]], 4), b([[0, 3], [1, 2], [2, 0], [3, 0], [4, 0], [5, 3]], 4)],
        [b([[1, 0], [2, 2], [3, 2], [4, 1], [5, 0]], 4), b([[1, 0], [2, 2], [3, 2], [4, 1], [5, 0]], 4)],
        [b([[2, 3], [3, 2], [4, 1], [5, 1]], 4), b([[2, 3], [3, 2], [4, 1], [5, 1]], 4)],
      ],
    }),
  },
  {
    file: '06-acoustic-chords-g-d-em-c.musicxml',
    content: buildMusicXml({
      title: '06. Acoustic Campfire (G - D - Em - C)',
      tempoBpm: 88,
      measures: [
        [b([[0, 3], [1, 2], [2, 0], [3, 0], [4, 0], [5, 3]], 4), b([[0, 3], [1, 2], [2, 0], [3, 0], [4, 0], [5, 3]], 4)],
        [b([[2, 0], [3, 2], [4, 3], [5, 2]], 4), b([[2, 0], [3, 2], [4, 3], [5, 2]], 4)],
        [b([[0, 0], [1, 2], [2, 2], [3, 0], [4, 0], [5, 0]], 4), b([[0, 0], [1, 2], [2, 2], [3, 0], [4, 0], [5, 0]], 4)],
        [b([[1, 3], [2, 2], [3, 0], [4, 1], [5, 0]], 4), b([[1, 3], [2, 2], [3, 0], [4, 1], [5, 0]], 4)],
      ],
    }),
  },
  {
    file: '07-arpeggio-ballad-em-c-g-d.musicxml',
    content: buildMusicXml({
      title: '07. Waltz Arpeggio 3/4 (Em - C - G - D)',
      tempoBpm: 76,
      beatsPerBar: 3,
      beatUnit: 4,
      measures: [
        [b([[0, 0]]), b([[3, 0]]), b([[4, 0]])],
        [b([[1, 3]]), b([[3, 0]]), b([[4, 1]])],
        [b([[0, 3]]), b([[3, 0]]), b([[4, 0]])],
        [b([[2, 0]]), b([[3, 2]]), b([[4, 3]])],
      ],
    }),
  },
  {
    file: '08-drop-d-acoustic-riff.musicxml',
    content: buildMusicXml({
      title: '08. Drop D Acoustic Riff',
      tempoBpm: 92,
      tuning: DROP_D_TUNING,
      measures: [
        [b([[0, 0]]), b([[0, 0]]), b([[0, 3]]), b([[0, 5]])],
        [b([[0, 0]]), b([[2, 0]]), b([[3, 2]]), b([[4, 3]])],
        [b([[0, 5]]), b([[0, 3]]), b([[0, 2]]), b([[0, 0]])],
      ],
    }),
  },
  {
    file: '09-song-2chord-em-g.musicxml',
    content: buildMusicXml({
      title: '09. Điệu Ballad Khởi đầu (Em - G)',
      tempoBpm: 72,
      measures: ['Em', 'Em', 'G', 'G', 'Em', 'G', 'Em', 'G'].map(make44ChordMeasure),
    }),
  },
  {
    file: '10-song-2chord-am-c.musicxml',
    content: buildMusicXml({
      title: '10. Giai điệu Nhẹ nhàng (Am - C)',
      tempoBpm: 76,
      measures: ['Am', 'Am', 'C', 'C', 'Am', 'C', 'Am', 'C'].map(make44ChordMeasure),
    }),
  },
  {
    file: '11-song-2chord-g-d.musicxml',
    content: buildMusicXml({
      title: '11. Khúc Vui Lửa trại (G - D)',
      tempoBpm: 80,
      measures: ['G', 'G', 'D', 'D', 'G', 'D', 'G', 'D'].map(make44ChordMeasure),
    }),
  },
  {
    file: '12-song-3chord-g-c-d.musicxml',
    content: buildMusicXml({
      title: '12. Acoustic 3 Hợp âm Kinh điển (G - C - D)',
      tempoBpm: 82,
      measures: ['G', 'C', 'D', 'G'].map(make44ChordMeasure),
    }),
  },
  {
    file: '13-song-3chord-a-d-e.musicxml',
    content: buildMusicXml({
      title: '13. Nhịp Folk / Blues Sôi động (A - D - E)',
      tempoBpm: 88,
      measures: ['A', 'D', 'E', 'A'].map(make44ChordMeasure),
    }),
  },
  {
    file: '14-song-3chord-am-dm-e-waltz.musicxml',
    content: buildMusicXml({
      title: '14. Điệu Valse 3/4 Trữ tình (Am - Dm - E)',
      tempoBpm: 84,
      beatsPerBar: 3,
      beatUnit: 4,
      measures: ['Am', 'Dm', 'E', 'Am'].map(make34WaltzMeasure),
    }),
  },
  {
    file: '15-song-3chord-em-c-d-6-8.musicxml',
    content: buildMusicXml({
      title: '15. Slow Rock 6/8 Lắng đọng (Em - C - D)',
      tempoBpm: 72,
      beatsPerBar: 6,
      beatUnit: 8,
      measures: ['Em', 'C', 'D', 'Em'].map(make68SlowRockMeasure),
    }),
  },
  {
    file: '16-song-4chord-d-a-g-em.musicxml',
    content: buildMusicXml({
      title: '16. Vòng Canon Acoustic (D - A - G - Em)',
      tempoBpm: 80,
      measures: ['D', 'A', 'G', 'Em'].map(make44ChordMeasure),
    }),
  },
  {
    file: '17-song-4chord-am-g-c-dm.musicxml',
    content: buildMusicXml({
      title: '17. Folk Du ca (Am - G - C - Dm)',
      tempoBpm: 86,
      measures: ['Am', 'G', 'C', 'Dm'].map(make44ChordMeasure),
    }),
  },
];

for (const item of starterFiles) {
  writeFileSync(resolve(STARTER_DIR, item.file), item.content, 'utf8');
}

const scoreFixtures = [
  {
    file: 'sample-melody-4-4.mid',
    content: buildMidiFile({
      tempoBpm: 90,
      beatsPerBar: 4,
      beatUnit: 4,
      events: [
        { midi: 48, durationBeats: 1 },
        { midi: 50, durationBeats: 1 },
        { midi: 52, durationBeats: 1 },
        { midi: 53, durationBeats: 1 },
        { midi: 55, durationBeats: 1 },
        { midi: 57, durationBeats: 1 },
        { midi: 59, durationBeats: 1 },
        { midi: 60, durationBeats: 1 },
      ],
    }),
  },
  {
    file: 'sample-arpeggio-3-4.mid',
    content: buildMidiFile({
      tempoBpm: 80,
      beatsPerBar: 3,
      beatUnit: 4,
      events: [
        { midi: 45, durationBeats: 1 },
        { midi: 52, durationBeats: 1 },
        { midi: 60, durationBeats: 1 },
        { midi: 48, durationBeats: 1 },
        { midi: 55, durationBeats: 1 },
        { midi: 64, durationBeats: 1 },
      ],
    }),
  },
  {
    file: 'sample-capo2-folk.musicxml',
    content: buildMusicXml({
      title: 'Capo 2 Folk Picking',
      tempoBpm: 84,
      capo: 2,
      measures: [
        [b([[0, 2]]), b([[2, 2]]), b([[3, 2]]), b([[4, 2]])],
        [b([[1, 2]]), b([[2, 4]]), b([[3, 4]]), b([[4, 3]])],
      ],
    }),
  },
  {
    file: 'sample-drop-d-blues.musicxml',
    content: buildMusicXml({
      title: 'Drop D Blues Turnaround',
      tempoBpm: 86,
      tuning: DROP_D_TUNING,
      measures: [
        [b([[0, 0]]), b([[0, 3]]), b([[0, 5]]), b([[1, 3]])],
        [b([[0, 0]]), b([[1, 5]]), b([[2, 0]]), b([[0, 0]])],
      ],
    }),
  },
  {
    file: 'sample-waltz-6-8.musicxml',
    content: buildMusicXml({
      title: '6/8 Acoustic Etude',
      tempoBpm: 72,
      beatsPerBar: 6,
      beatUnit: 8,
      measures: [
        [b([[0, 0]], 1), b([[2, 2]], 1), b([[3, 0]], 1), b([[4, 0]], 1), b([[3, 0]], 1), b([[2, 2]], 1)],
        [b([[1, 0]], 1), b([[2, 2]], 1), b([[3, 2]], 1), b([[4, 1]], 1), b([[3, 2]], 1), b([[2, 2]], 1)],
      ],
    }),
  },
];

for (const item of scoreFixtures) {
  writeFileSync(resolve(SCORES_DIR, item.file), item.content);
}

console.log(`Generated ${starterFiles.length} Starter Pack MusicXML files and ${scoreFixtures.length} multi-format score fixtures.`);
