import { STANDARD_TUNING, midiToNoteName, type Tuning } from '@guitar/music-core';

const MTHD_MAGIC = 0x4d546864; // "MThd"
const MTRK_MAGIC = 0x4d54726b; // "MTrk"

const PITCH_NAMES: ReadonlyArray<readonly [string, number]> = [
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

interface MidiNoteEvent {
  tick: number;
  midi: number;
  durationTicks: number;
}

export function isStandardMidiBytes(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 14) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return view.getUint32(0, false) === MTHD_MAGIC;
}

function readVarLen(view: DataView, pos: { offset: number }, end: number): number {
  let value = 0;
  while (pos.offset < end) {
    const byte = view.getUint8(pos.offset++);
    value = (value << 7) | (byte & 0x7f);
    if ((byte & 0x80) === 0) break;
  }
  return value;
}

function mapMidiPitchToFret(
  midi: number,
  tuning: Tuning = STANDARD_TUNING,
): { stringIndex: number; fret: number } {
  let bestString = 0;
  let bestFret = 0;
  let bestFretPenalty = Number.POSITIVE_INFINITY;

  for (let s = 0; s < tuning.length; s++) {
    const fret = midi - tuning[s]!;
    if (fret >= 0 && fret <= 20) {
      if (fret < bestFretPenalty) {
        bestFretPenalty = fret;
        bestString = s;
        bestFret = fret;
      }
    }
  }

  return { stringIndex: bestString, fret: bestFret };
}

function midiToPitchParts(midi: number): { step: string; alter: number; octave: number } {
  const pc = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  const [step, alter] = PITCH_NAMES[pc]!;
  return { step, alter, octave };
}

function quantizeDurationUnits(ticks: number, tpqn: number): { units: number; type: string } {
  // divisions = 4 (16th-note resolution: quarter = 4)
  const rawUnits = Math.max(1, Math.round((ticks / tpqn) * 4));
  if (rawUnits >= 16) return { units: 16, type: 'whole' };
  if (rawUnits >= 8) return { units: 8, type: 'half' };
  if (rawUnits >= 4) return { units: 4, type: 'quarter' };
  if (rawUnits >= 2) return { units: 2, type: 'eighth' };
  return { units: 1, type: '16th' };
}

/**
 * Convert a Standard MIDI File (.mid) into lightweight Guitar TAB MusicXML bytes
 * so alphaTab can render TAB/Notation and play it cleanly.
 */
export function convertMidiToMusicXmlBytes(
  midiBytes: Uint8Array,
  title = 'Imported MIDI Track',
): Uint8Array {
  const view = new DataView(midiBytes.buffer, midiBytes.byteOffset, midiBytes.byteLength);
  if (view.byteLength < 14 || view.getUint32(0, false) !== MTHD_MAGIC) {
    throw new Error('Invalid Standard MIDI file: missing MThd header');
  }

  const headerLen = view.getUint32(4, false);
  const trackCount = view.getUint16(10, false);
  const division = view.getUint16(12, false);
  const tpqn = (division & 0x8000) === 0 && division > 0 ? division : 480;

  let tempoBpm = 90;
  let beatsPerBar = 4;
  let beatUnit = 4;
  const notes: MidiNoteEvent[] = [];

  let offset = 8 + headerLen;
  for (let t = 0; t < trackCount && offset + 8 <= view.byteLength; t++) {
    const magic = view.getUint32(offset, false);
    const chunkLen = view.getUint32(offset + 4, false);
    const chunkStart = offset + 8;
    const chunkEnd = Math.min(view.byteLength, chunkStart + chunkLen);
    offset = chunkEnd;

    if (magic !== MTRK_MAGIC) continue;

    const pos = { offset: chunkStart };
    let absTick = 0;
    let runningStatus = 0;
    const activeNotes = new Map<string, number>();

    while (pos.offset < chunkEnd) {
      const delta = readVarLen(view, pos, chunkEnd);
      absTick += delta;
      if (pos.offset >= chunkEnd) break;

      let status = view.getUint8(pos.offset);
      if (status < 0x80) {
        status = runningStatus;
      } else {
        pos.offset++;
        if (status < 0xf0) {
          runningStatus = status;
        }
      }

      if (status === 0xff) {
        if (pos.offset >= chunkEnd) break;
        const metaType = view.getUint8(pos.offset++);
        const metaLen = readVarLen(view, pos, chunkEnd);
        if (metaType === 0x51 && metaLen >= 3 && pos.offset + 3 <= chunkEnd) {
          const us =
            (view.getUint8(pos.offset) << 16) |
            (view.getUint8(pos.offset + 1) << 8) |
            view.getUint8(pos.offset + 2);
          if (us > 0) {
            tempoBpm = Math.max(30, Math.min(260, Math.round(60_000_000 / us)));
          }
        } else if (metaType === 0x58 && metaLen >= 2 && pos.offset + 2 <= chunkEnd) {
          beatsPerBar = Math.max(1, view.getUint8(pos.offset));
          beatUnit = Math.pow(2, view.getUint8(pos.offset + 1));
        }
        pos.offset = Math.min(chunkEnd, pos.offset + metaLen);
      } else if (status === 0xf0 || status === 0xf7) {
        const sysExLen = readVarLen(view, pos, chunkEnd);
        pos.offset = Math.min(chunkEnd, pos.offset + sysExLen);
      } else {
        const msgType = status & 0xf0;
        const channel = status & 0x0f;
        const data1 = pos.offset < chunkEnd ? view.getUint8(pos.offset++) : 0;
        const needsTwoBytes = msgType !== 0xc0 && msgType !== 0xd0;
        const data2 =
          needsTwoBytes && pos.offset < chunkEnd ? view.getUint8(pos.offset++) : 0;

        // Skip percussion channel 9 (0-based)
        if (channel === 9) continue;

        const key = `${channel}:${data1}`;
        if (msgType === 0x90 && data2 > 0) {
          activeNotes.set(key, absTick);
        } else if (msgType === 0x80 || (msgType === 0x90 && data2 === 0)) {
          const startTick = activeNotes.get(key);
          if (startTick !== undefined) {
            activeNotes.delete(key);
            notes.push({
              tick: startTick,
              midi: data1,
              durationTicks: Math.max(Math.round(tpqn / 4), absTick - startTick),
            });
          }
        }
      }
    }
  }

  if (notes.length === 0) {
    notes.push({ tick: 0, midi: 40, durationTicks: tpqn });
  }

  notes.sort((a, b) => a.tick - b.tick || a.midi - b.midi);

  // Group simultaneous notes into chords within a tiny 15-tick window
  const chords: Array<{ tick: number; durationTicks: number; midis: number[] }> = [];
  for (const n of notes) {
    const last = chords[chords.length - 1];
    if (last && Math.abs(n.tick - last.tick) <= 15) {
      if (!last.midis.includes(n.midi)) {
        last.midis.push(n.midi);
      }
    } else {
      chords.push({ tick: n.tick, durationTicks: n.durationTicks, midis: [n.midi] });
    }
  }

  const measureTicks = Math.max(1, Math.round(beatsPerBar * (4 / beatUnit) * tpqn));
  const lastChord = chords[chords.length - 1]!;
  const totalMeasures = Math.max(
    1,
    Math.ceil((lastChord.tick + lastChord.durationTicks) / measureTicks),
  );

  const tuningXml = STANDARD_TUNING.map((midi, idx) => {
    const p = midiToPitchParts(midi);
    return `          <staff-tuning line="${idx + 1}"><tuning-step>${p.step}</tuning-step><tuning-octave>${p.octave}</tuning-octave></staff-tuning>`;
  }).join('\n');

  const measuresXml: string[] = [];
  for (let m = 0; m < totalMeasures; m++) {
    const mStart = m * measureTicks;
    const mEnd = (m + 1) * measureTicks;
    const measureChords = chords.filter((c) => c.tick >= mStart && c.tick < mEnd);

    const attrs =
      m === 0
        ? `      <attributes>
        <divisions>4</divisions>
        <time><beats>${beatsPerBar}</beats><beat-type>${beatUnit}</beat-type></time>
        <clef><sign>TAB</sign><line>5</line></clef>
        <staff-details>
          <staff-lines>6</staff-lines>
${tuningXml}
        </staff-details>
      </attributes>
      <direction placement="above">
        <direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${tempoBpm}</per-minute></metronome></direction-type>
        <sound tempo="${tempoBpm}"/>
      </direction>\n`
        : '';

    const notesXml =
      measureChords.length === 0
        ? `      <note><rest/><duration>${beatsPerBar * (16 / beatUnit)}</duration><type>whole</type></note>`
        : measureChords
            .map((c) => {
              const { units, type } = quantizeDurationUnits(c.durationTicks, tpqn);
              return c.midis
                .map((midi, idx) => {
                  const p = midiToPitchParts(midi);
                  const alterTag = p.alter !== 0 ? `<alter>${p.alter}</alter>` : '';
                  const chordTag = idx > 0 ? '<chord/>' : '';
                  const mapped = mapMidiPitchToFret(midi, STANDARD_TUNING);
                  const xmlString = 6 - mapped.stringIndex;
                  return `      <note>${chordTag}<pitch><step>${p.step}</step>${alterTag}<octave>${p.octave}</octave></pitch><duration>${units}</duration><type>${type}</type><notations><technical><string>${xmlString}</string><fret>${mapped.fret}</fret></technical></notations></note>`;
                })
                .join('\n');
            })
            .join('\n');

    measuresXml.push(`    <measure number="${m + 1}">\n${attrs}${notesXml}\n    </measure>`);
  }

  const safeTitle = title.replace(/[<>&"]/g, '');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <work><work-title>${safeTitle} (${midiToNoteName(chords[0]!.midis[0]!)})</work-title></work>
  <part-list>
    <score-part id="P1"><part-name>Acoustic Guitar</part-name></score-part>
  </part-list>
  <part id="P1">
${measuresXml.join('\n')}
  </part>
</score-partwise>
`;

  return new TextEncoder().encode(xml);
}
