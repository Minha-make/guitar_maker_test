import {
  buildChordFingeringGuide,
  midiToNoteName,
  type ChordVoicing,
} from '@guitar/music-core';

interface ChordDiagramProps {
  voicing: ChordVoicing;
  leftHanded?: boolean;
}

const FRET_ROWS = 5;
const STRING_COUNT = 6;
const LEFT_PAD = 36;
const TOP_PAD = 46;
const STRING_GAP = 28;
const FRET_GAP = 32;

/**
 * Classic vertical Guitar Chord Box Diagram with color-coded finger badges (1-4),
 * open (○) / muted (×) markers, barre bar, and strum-start indicator.
 */
export function ChordDiagram({ voicing, leftHanded = false }: ChordDiagramProps) {
  const guide = buildChordFingeringGuide(voicing);

  // Determine the lowest fretted relative fret to anchor the 5-fret box cleanly
  const frettedRel = voicing.relativeFrets.filter((f) => f > 0);
  const minRelFret = frettedRel.length > 0 ? Math.min(...frettedRel) : 1;
  const maxRelFret = frettedRel.length > 0 ? Math.max(...frettedRel) : 1;
  const windowStartRel = maxRelFret <= 4 ? 1 : minRelFret;
  const showNut = windowStartRel === 1;

  const gridWidth = (STRING_COUNT - 1) * STRING_GAP;
  const gridHeight = FRET_ROWS * FRET_GAP;
  const width = LEFT_PAD * 2 + gridWidth;
  const height = TOP_PAD + gridHeight + 48;

  const getStringX = (stringIndex: number) => {
    const col = leftHanded ? STRING_COUNT - 1 - stringIndex : stringIndex;
    return LEFT_PAD + col * STRING_GAP;
  };

  const getFretY = (relFret: number) => {
    const rowOffset = relFret - windowStartRel;
    return TOP_PAD + rowOffset * FRET_GAP + FRET_GAP / 2;
  };

  // Compute barre horizontal spans for any barred fret inside the window
  const barreSpans = voicing.barres
    .map((physicalBarreFret) => {
      const relBarre = physicalBarreFret - voicing.capo;
      if (relBarre < windowStartRel || relBarre >= windowStartRel + FRET_ROWS) {
        return null;
      }
      const indices: number[] = [];
      voicing.relativeFrets.forEach((rf, idx) => {
        if (rf === relBarre) indices.push(idx);
      });
      if (indices.length < 2) return null;
      const xs = indices.map(getStringX);
      return {
        relFret: relBarre,
        x1: Math.min(...xs),
        x2: Math.max(...xs),
        y: getFretY(relBarre),
      };
    })
    .filter((b): b is NonNullable<typeof b> => b !== null);

  return (
    <div className="chord-diagram-card">
      <svg
        className="chord-diagram-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Sơ đồ bấm hợp âm ${voicing.displayName}: ${guide.strumInstruction}`}
      >
        <text x={width / 2} y={20} textAnchor="middle" className="diagram-title">
          {voicing.displayName}
        </text>

        {/* Position marker (if not starting at nut) */}
        {!showNut && (
          <text
            x={leftHanded ? LEFT_PAD + gridWidth + 14 : LEFT_PAD - 14}
            y={TOP_PAD + FRET_GAP * 0.65}
            textAnchor="middle"
            className="diagram-pos-label"
          >
            {windowStartRel}fr
          </text>
        )}

        {/* Nut or top fret line */}
        <line
          x1={LEFT_PAD}
          y1={TOP_PAD}
          x2={LEFT_PAD + gridWidth}
          y2={TOP_PAD}
          className={showNut ? 'diagram-nut' : 'diagram-fret-line'}
        />

        {/* Horizontal fret lines */}
        {Array.from({ length: FRET_ROWS }, (_, r) => {
          const y = TOP_PAD + (r + 1) * FRET_GAP;
          return (
            <line
              key={`row-${r}`}
              x1={LEFT_PAD}
              y1={y}
              x2={LEFT_PAD + gridWidth}
              y2={y}
              className="diagram-fret-line"
            />
          );
        })}

        {/* Vertical string lines & open/muted top symbols */}
        {voicing.frets.map((physicalFret, stringIndex) => {
          const x = getStringX(stringIndex);
          const relFret = voicing.relativeFrets[stringIndex] ?? -1;
          const openPitch = (voicing.tuning[stringIndex] ?? 40) + voicing.capo;

          return (
            <g key={`diag-str-${stringIndex}`}>
              <line
                x1={x}
                y1={TOP_PAD}
                x2={x}
                y2={TOP_PAD + gridHeight}
                strokeWidth={2.2 - stringIndex * 0.24}
                className="diagram-string-line"
              />

              {physicalFret < 0 && (
                <text x={x} y={TOP_PAD - 10} textAnchor="middle" className="diagram-mute">
                  ×
                </text>
              )}

              {relFret === 0 && (
                <circle cx={x} cy={TOP_PAD - 14} r={5.5} className="diagram-open" />
              )}

              <text
                x={x}
                y={TOP_PAD + gridHeight + 17}
                textAnchor="middle"
                className="diagram-string-note"
              >
                {midiToNoteName(openPitch).replace(/\d+$/, '')}
              </text>
            </g>
          );
        })}

        {/* Barre bars */}
        {barreSpans.map((b) => (
          <rect
            key={`barre-${b.relFret}`}
            x={b.x1 - 10}
            y={b.y - 10}
            width={b.x2 - b.x1 + 20}
            height={20}
            rx={10}
            className="diagram-barre"
          />
        ))}

        {/* Color-coded finger dots */}
        {voicing.relativeFrets.map((relFret, stringIndex) => {
          if (relFret <= 0) return null;
          if (relFret < windowStartRel || relFret >= windowStartRel + FRET_ROWS) {
            return null;
          }
          const x = getStringX(stringIndex);
          const y = getFretY(relFret);
          const finger = voicing.fingers[stringIndex] ?? 0;

          return (
            <g key={`dot-${stringIndex}`}>
              <circle
                cx={x}
                cy={y}
                r={10.5}
                data-finger={finger > 0 ? finger : 1}
                className="diagram-finger-dot"
              />
              <text x={x} y={y + 3.5} textAnchor="middle" className="diagram-finger-text">
                {finger > 0 ? finger : '●'}
              </text>
            </g>
          );
        })}

        {/* Strum direction footer */}
        <text
          x={width / 2}
          y={height - 10}
          textAnchor="middle"
          className="diagram-strum-cue"
        >
          ↓ Quạt từ Dây {guide.strumStartStringNumber} xuống Dây 1
        </text>
      </svg>
    </div>
  );
}
