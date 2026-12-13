const RIFF_MAGIC = 0x52494646; // "RIFF"
const SFBK_MAGIC = 0x7366626b; // "sfbk"
const LIST_MAGIC = 0x4c495354; // "LIST"

const GEN_START_ADDRS_OFFSET = 0;
const GEN_END_ADDRS_OFFSET = 1;
const GEN_STARTLOOP_ADDRS_OFFSET = 2;
const GEN_ENDLOOP_ADDRS_OFFSET = 3;
const GEN_START_ADDRS_COARSE_OFFSET = 4;
const GEN_END_ADDRS_COARSE_OFFSET = 12;
const GEN_INSTRUMENT = 41;
const GEN_KEY_RANGE = 43;
const GEN_VEL_RANGE = 44;
const GEN_COARSE_TUNE = 51;
const GEN_FINE_TUNE = 52;
const GEN_SAMPLE_ID = 53;
const GEN_SAMPLE_MODES = 54;
const GEN_OVERRIDING_ROOT_KEY = 58;

export interface Sf2PresetHeader {
  name: string;
  preset: number;
  bank: number;
  bagIndex: number;
}

export interface Sf2Bag {
  genIndex: number;
  modIndex: number;
}

export interface Sf2Generator {
  oper: number;
  rawUint16: number;
  rawInt16: number;
  lo: number;
  hi: number;
}

export interface Sf2InstrumentHeader {
  name: string;
  bagIndex: number;
}

export interface Sf2SampleHeader {
  name: string;
  start: number;
  end: number;
  startLoop: number;
  endLoop: number;
  sampleRate: number;
  originalPitch: number;
  pitchCorrectionCents: number;
  sampleType: number;
}

export interface ParsedSoundFont {
  sampleDataInt16: Int16Array;
  presets: readonly Sf2PresetHeader[];
  presetBags: readonly Sf2Bag[];
  presetGenerators: readonly Sf2Generator[];
  instruments: readonly Sf2InstrumentHeader[];
  instrumentBags: readonly Sf2Bag[];
  instrumentGenerators: readonly Sf2Generator[];
  samples: readonly Sf2SampleHeader[];
}

export interface ResolvedSampleZone {
  sampleId: number;
  sampleName: string;
  start: number;
  end: number;
  startLoop: number;
  endLoop: number;
  sampleRate: number;
  rootKey: number;
  coarseTuneSemitones: number;
  fineTuneCents: number;
  sampleModes: number;
}

function readAscii(view: DataView, offset: number, length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    const code = view.getUint8(offset + i);
    if (code === 0) break;
    out += String.fromCharCode(code);
  }
  return out;
}

function readChunkId(view: DataView, offset: number): string {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3),
  );
}

function parseGenerators(view: DataView, offset: number, size: number): Sf2Generator[] {
  const count = Math.floor(size / 4);
  const gens: Sf2Generator[] = [];
  for (let i = 0; i < count; i++) {
    const pos = offset + i * 4;
    const oper = view.getUint16(pos, true);
    const rawUint16 = view.getUint16(pos + 2, true);
    const rawInt16 = view.getInt16(pos + 2, true);
    const lo = view.getUint8(pos + 2);
    const hi = view.getUint8(pos + 3);
    gens.push({ oper, rawUint16, rawInt16, lo, hi });
  }
  return gens;
}

function parseBags(view: DataView, offset: number, size: number): Sf2Bag[] {
  const count = Math.floor(size / 4);
  const bags: Sf2Bag[] = [];
  for (let i = 0; i < count; i++) {
    const pos = offset + i * 4;
    bags.push({
      genIndex: view.getUint16(pos, true),
      modIndex: view.getUint16(pos + 2, true),
    });
  }
  return bags;
}

/**
 * Parse a SoundFont 2 (.sf2) binary buffer into preset/instrument/sample tables.
 */
export function parseSoundFont2(input: ArrayBuffer | Uint8Array): ParsedSoundFont {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  if (view.byteLength < 12) {
    throw new Error('Invalid SF2 file: buffer too small');
  }
  if (view.getUint32(0, false) !== RIFF_MAGIC || view.getUint32(8, false) !== SFBK_MAGIC) {
    throw new Error('Invalid SF2 file: missing RIFF/sfbk signature');
  }

  let sampleDataInt16: Int16Array | null = null;
  let presets: Sf2PresetHeader[] = [];
  let presetBags: Sf2Bag[] = [];
  let presetGenerators: Sf2Generator[] = [];
  let instruments: Sf2InstrumentHeader[] = [];
  let instrumentBags: Sf2Bag[] = [];
  let instrumentGenerators: Sf2Generator[] = [];
  let samples: Sf2SampleHeader[] = [];

  let offset = 12;
  while (offset + 8 <= view.byteLength) {
    const chunkMagic = view.getUint32(offset, false);
    const chunkSize = view.getUint32(offset + 4, true);
    const payloadOffset = offset + 8;

    if (chunkMagic === LIST_MAGIC && payloadOffset + 4 <= view.byteLength) {
      const listType = readChunkId(view, payloadOffset);
      const listEnd = Math.min(view.byteLength, payloadOffset + chunkSize);
      let subOffset = payloadOffset + 4;

      while (subOffset + 8 <= listEnd) {
        const subId = readChunkId(view, subOffset);
        const subSize = view.getUint32(subOffset + 4, true);
        const subPayload = subOffset + 8;

        if (listType === 'sdta' && subId === 'smpl') {
          const sampleCount = Math.floor(subSize / 2);
          sampleDataInt16 = new Int16Array(sampleCount);
          for (let i = 0; i < sampleCount; i++) {
            sampleDataInt16[i] = view.getInt16(subPayload + i * 2, true);
          }
        } else if (listType === 'pdta') {
          if (subId === 'phdr') {
            const count = Math.floor(subSize / 38);
            presets = [];
            for (let i = 0; i < count; i++) {
              const p = subPayload + i * 38;
              presets.push({
                name: readAscii(view, p, 20),
                preset: view.getUint16(p + 20, true),
                bank: view.getUint16(p + 22, true),
                bagIndex: view.getUint16(p + 24, true),
              });
            }
          } else if (subId === 'pbag') {
            presetBags = parseBags(view, subPayload, subSize);
          } else if (subId === 'pgen') {
            presetGenerators = parseGenerators(view, subPayload, subSize);
          } else if (subId === 'inst') {
            const count = Math.floor(subSize / 22);
            instruments = [];
            for (let i = 0; i < count; i++) {
              const p = subPayload + i * 22;
              instruments.push({
                name: readAscii(view, p, 20),
                bagIndex: view.getUint16(p + 20, true),
              });
            }
          } else if (subId === 'ibag') {
            instrumentBags = parseBags(view, subPayload, subSize);
          } else if (subId === 'igen') {
            instrumentGenerators = parseGenerators(view, subPayload, subSize);
          } else if (subId === 'shdr') {
            const count = Math.floor(subSize / 46);
            samples = [];
            for (let i = 0; i < count; i++) {
              const p = subPayload + i * 46;
              samples.push({
                name: readAscii(view, p, 20),
                start: view.getUint32(p + 20, true),
                end: view.getUint32(p + 24, true),
                startLoop: view.getUint32(p + 28, true),
                endLoop: view.getUint32(p + 32, true),
                sampleRate: view.getUint32(p + 36, true),
                originalPitch: view.getUint8(p + 40),
                pitchCorrectionCents: view.getInt8(p + 41),
                sampleType: view.getUint16(p + 44, true),
              });
            }
          }
        }

        subOffset = subPayload + subSize + (subSize % 2);
      }
    }

    offset = payloadOffset + chunkSize + (chunkSize % 2);
  }

  if (!sampleDataInt16 || presets.length === 0 || instruments.length === 0 || samples.length === 0) {
    throw new Error('Invalid SF2 file: missing required sdta/pdta sections');
  }

  return {
    sampleDataInt16,
    presets,
    presetBags,
    presetGenerators,
    instruments,
    instrumentBags,
    instrumentGenerators,
    samples,
  };
}

function getZoneGenerators(
  bags: readonly Sf2Bag[],
  gens: readonly Sf2Generator[],
  bagIdx: number,
): readonly Sf2Generator[] {
  const start = bags[bagIdx]?.genIndex ?? 0;
  const end = bags[bagIdx + 1]?.genIndex ?? gens.length;
  return gens.slice(start, end);
}

function matchesRanges(
  gens: readonly Sf2Generator[],
  midiNote: number,
  velocity: number,
): boolean {
  for (const gen of gens) {
    if (gen.oper === GEN_KEY_RANGE && (midiNote < gen.lo || midiNote > gen.hi)) {
      return false;
    }
    if (gen.oper === GEN_VEL_RANGE && (velocity < gen.lo || velocity > gen.hi)) {
      return false;
    }
  }
  return true;
}

/**
 * Resolve the sample zone for a given GM program, MIDI note, and velocity.
 */
export function resolveNoteZone(
  sf: ParsedSoundFont,
  program: number,
  midiNote: number,
  bank = 0,
  velocity = 100,
): ResolvedSampleZone | null {
  let presetIndex = sf.presets.findIndex(
    (p, idx) => idx < sf.presets.length - 1 && p.preset === program && p.bank === bank,
  );
  if (presetIndex < 0) {
    presetIndex = sf.presets.findIndex(
      (p, idx) => idx < sf.presets.length - 1 && p.preset === program,
    );
  }
  if (presetIndex < 0) return null;

  const pBagStart = sf.presets[presetIndex]!.bagIndex;
  const pBagEnd = sf.presets[presetIndex + 1]?.bagIndex ?? sf.presetBags.length - 1;
  if (pBagEnd <= pBagStart) return null;

  const firstPBags = getZoneGenerators(sf.presetBags, sf.presetGenerators, pBagStart);
  const pHasGlobal = !firstPBags.some((g) => g.oper === GEN_INSTRUMENT);
  const pGlobalGens = pHasGlobal ? firstPBags : [];

  for (let pb = pHasGlobal ? pBagStart + 1 : pBagStart; pb < pBagEnd; pb++) {
    const pGens = getZoneGenerators(sf.presetBags, sf.presetGenerators, pb);
    const instGen = pGens.find((g) => g.oper === GEN_INSTRUMENT);
    if (!instGen) continue;

    if (!matchesRanges(pGens, midiNote, velocity)) continue;

    const instIndex = instGen.rawUint16;
    if (instIndex >= sf.instruments.length - 1) continue;

    const iBagStart = sf.instruments[instIndex]!.bagIndex;
    const iBagEnd = sf.instruments[instIndex + 1]?.bagIndex ?? sf.instrumentBags.length - 1;
    if (iBagEnd <= iBagStart) continue;

    const firstIBags = getZoneGenerators(sf.instrumentBags, sf.instrumentGenerators, iBagStart);
    const iHasGlobal = !firstIBags.some((g) => g.oper === GEN_SAMPLE_ID);
    const iGlobalGens = iHasGlobal ? firstIBags : [];

    for (let ib = iHasGlobal ? iBagStart + 1 : iBagStart; ib < iBagEnd; ib++) {
      const iGens = getZoneGenerators(sf.instrumentBags, sf.instrumentGenerators, ib);
      const sampleGen = iGens.find((g) => g.oper === GEN_SAMPLE_ID);
      if (!sampleGen) continue;

      const combinedInstGens = [...iGlobalGens, ...iGens];
      // Local zone overrides global range if present; check combined safely:
      const localHasKeyRange = iGens.some((g) => g.oper === GEN_KEY_RANGE);
      const effectiveKeyGens = localHasKeyRange ? iGens : combinedInstGens;
      if (!matchesRanges(effectiveKeyGens, midiNote, velocity)) continue;

      const sampleId = sampleGen.rawUint16;
      const sample = sf.samples[sampleId];
      if (!sample) continue;

      let startOffset = 0;
      let endOffset = 0;
      let startLoopOffset = 0;
      let endLoopOffset = 0;
      let coarseTune = 0;
      let fineTune = sample.pitchCorrectionCents;
      let rootKey = sample.originalPitch === 255 ? 60 : sample.originalPitch;
      let sampleModes = 0;

      for (const g of [...iGlobalGens, ...iGens]) {
        switch (g.oper) {
          case GEN_START_ADDRS_OFFSET:
            startOffset += g.rawInt16;
            break;
          case GEN_START_ADDRS_COARSE_OFFSET:
            startOffset += g.rawInt16 * 32768;
            break;
          case GEN_END_ADDRS_OFFSET:
            endOffset += g.rawInt16;
            break;
          case GEN_END_ADDRS_COARSE_OFFSET:
            endOffset += g.rawInt16 * 32768;
            break;
          case GEN_STARTLOOP_ADDRS_OFFSET:
            startLoopOffset += g.rawInt16;
            break;
          case GEN_ENDLOOP_ADDRS_OFFSET:
            endLoopOffset += g.rawInt16;
            break;
          case GEN_COARSE_TUNE:
            coarseTune = g.rawInt16;
            break;
          case GEN_FINE_TUNE:
            fineTune = sample.pitchCorrectionCents + g.rawInt16;
            break;
          case GEN_SAMPLE_MODES:
            sampleModes = g.rawUint16 & 0x03;
            break;
          case GEN_OVERRIDING_ROOT_KEY:
            if (g.rawInt16 >= 0 && g.rawInt16 <= 127) {
              rootKey = g.rawInt16;
            }
            break;
        }
      }

      // Preset generators are relative/additive offsets on top of instrument settings
      for (const g of [...pGlobalGens, ...pGens]) {
        if (g.oper === GEN_COARSE_TUNE) coarseTune += g.rawInt16;
        if (g.oper === GEN_FINE_TUNE) fineTune += g.rawInt16;
      }

      const start = Math.max(0, sample.start + startOffset);
      const end = Math.min(sf.sampleDataInt16.length, sample.end + endOffset);
      if (end <= start) continue;

      return {
        sampleId,
        sampleName: sample.name,
        start,
        end,
        startLoop: Math.max(start, sample.startLoop + startLoopOffset),
        endLoop: Math.min(end, sample.endLoop + endLoopOffset),
        sampleRate: sample.sampleRate || 44100,
        rootKey,
        coarseTuneSemitones: coarseTune,
        fineTuneCents: fineTune,
        sampleModes,
      };
    }
  }

  return null;
}

/**
 * Extract normalized [-1, 1] Float32Array PCM samples for a resolved SF2 zone.
 */
export function extractZoneFloat32(
  sf: ParsedSoundFont,
  zone: ResolvedSampleZone,
): Float32Array {
  const length = Math.max(0, zone.end - zone.start);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    out[i] = sf.sampleDataInt16[zone.start + i]! / 32768;
  }
  return out;
}
