import { Chord, Note } from 'tonal';
import { buildFretboardGrid, type FretPosition } from './fretboard.js';
import type { GuitarConfig } from './types.js';

export const CAGED_SHAPES = ['C', 'A', 'G', 'E', 'D'] as const;
export type CagedShapeName = (typeof CAGED_SHAPES)[number];

export interface CagedFretPosition extends FretPosition {
  isChordTone: boolean;
  isRoot: boolean;
}

export interface CagedShapeView {
  shape: CagedShapeName;
  tonic: string;
  quality: 'major' | 'minor';
  startFret: number;
  endFret: number;
  positions: readonly CagedFretPosition[];
}

// Relative root-offset anchor spacing along the neck for C -> A -> G -> E -> D shapes
const SHAPE_OFFSETS_FROM_C: Record<CagedShapeName, number> = {
  C: 0,
  A: 2,
  G: 4,
  E: 7,
  D: 9,
};

/**
 * Compute CAGED chord/arpeggio fret zones dynamically for any tuning and capo (0..12).
 */
export function getCagedShapes(
  tonic: string,
  quality: 'major' | 'minor',
  config: Pick<GuitarConfig, 'tuning' | 'capo'>,
  maxFret = 15,
): CagedShapeView[] {
  const rootChroma = Note.chroma(tonic);
  if (rootChroma === undefined || Number.isNaN(rootChroma)) {
    return [];
  }

  const chord = Chord.get(`${tonic}${quality === 'minor' ? 'm' : ''}`);
  const chordChromas = new Set<number>();
  for (const note of chord.notes) {
    const ch = Note.chroma(note);
    if (ch !== undefined && !Number.isNaN(ch)) {
      chordChromas.add(ch);
    }
  }

  const grid = buildFretboardGrid(config, maxFret);

  // Anchor relative to the lowest root position on the 5th or 6th string above capo
  const fifthStringOpenChroma = ((config.tuning[1]! + config.capo) % 12 + 12) % 12;
  const cShapeBaseRel = ((rootChroma - fifthStringOpenChroma) % 12 + 12) % 12;
  const cShapeAnchor = Math.max(config.capo, config.capo + Math.max(0, cShapeBaseRel - 3));

  return CAGED_SHAPES.map((shape) => {
    const rawStart = (cShapeAnchor + SHAPE_OFFSETS_FROM_C[shape] - config.capo) % 12;
    const startFret = Math.min(maxFret - 3, config.capo + rawStart);
    const endFret = Math.min(maxFret, startFret + 4);

    const positions: CagedFretPosition[] = [];
    for (const row of grid) {
      for (const pos of row) {
        if (pos.fret < startFret || pos.fret > endFret) continue;
        const isChordTone = chordChromas.has(pos.pitchClass);
        if (isChordTone) {
          positions.push({
            ...pos,
            isChordTone: true,
            isRoot: pos.pitchClass === rootChroma,
          });
        }
      }
    }

    return {
      shape,
      tonic,
      quality,
      startFret,
      endFret,
      positions,
    };
  });
}
