import { useEffect, useMemo, useRef } from 'react';
import {
  buildFretboardGrid,
  getScaleFretboardNotes,
  getVisualColumnIndex,
  midiToNoteName,
  type CagedFretPosition,
  type ChordVoicing,
  type CommonScaleType,
  type FretHighlightPosition,
  type Tuning,
} from '@guitar/music-core';

interface FretboardProps {
  tuning: Tuning;
  capo: number;
  leftHanded: boolean;
  activeVoicing: ChordVoicing | null;
  liveHighlights?: readonly FretHighlightPosition[];
  cagedPositions?: readonly CagedFretPosition[];
  showScaleOverlay: boolean;
  scaleTonic: string;
  scaleType: CommonScaleType;
  onPlayNote: (midiNote: number) => void;
}

const MAX_FRET = 15;
const STRING_COUNT = 6;
const CELL_W = 54;
const CELL_H = 32;
const PAD_LEFT = 46;
const PAD_RIGHT = 24;
const PAD_TOP = 34;
const PAD_BOTTOM = 26;
const INLAY_FRETS = new Set([3, 5, 7, 9, 12, 15]);

export function Fretboard({
  tuning,
  capo,
  leftHanded,
  activeVoicing,
  liveHighlights,
  cagedPositions,
  showScaleOverlay,
  scaleTonic,
  scaleType,
  onPlayNote,
}: FretboardProps) {
  const pulseTimerRef = useRef<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const cagedLookup = useMemo(() => {
    const map = new Map<string, boolean>();
    if (cagedPositions) {
      for (const pos of cagedPositions) {
        map.set(`${pos.stringIndex}:${pos.fret}`, pos.isRoot);
      }
    }
    return map;
  }, [cagedPositions]);

  useEffect(() => {
    return () => {
      if (pulseTimerRef.current !== null) {
        window.clearTimeout(pulseTimerRef.current);
      }
    };
  }, []);

  const liveLookup = useMemo(() => {
    const set = new Set<string>();
    if (liveHighlights) {
      for (const pos of liveHighlights) {
        set.add(`${pos.stringIndex}:${pos.fret}`);
      }
    }
    return set;
  }, [liveHighlights]);

  const grid = useMemo(
    () => buildFretboardGrid({ tuning, capo }, MAX_FRET),
    [tuning, capo],
  );

  const scaleLookup = useMemo(() => {
    if (!showScaleOverlay) return new Map<string, boolean>();
    const map = new Map<string, boolean>();
    const notes = getScaleFretboardNotes(scaleTonic, scaleType, { tuning, capo }, MAX_FRET);
    for (const pos of notes) {
      map.set(`${pos.stringIndex}:${pos.fret}`, Boolean(pos.isRoot));
    }
    return map;
  }, [showScaleOverlay, scaleTonic, scaleType, tuning, capo]);

  const width = PAD_LEFT + (MAX_FRET + 1) * CELL_W + PAD_RIGHT;
  const height = PAD_TOP + (STRING_COUNT - 1) * CELL_H + PAD_BOTTOM;

  // Top visual row is highest-pitched string (stringIndex = 5), bottom is lowest (stringIndex = 0)
  const getStringY = (stringIndex: number) =>
    PAD_TOP + (STRING_COUNT - 1 - stringIndex) * CELL_H;

  const getColumnX = (fret: number) => {
    const col = getVisualColumnIndex(fret, MAX_FRET, leftHanded);
    return PAD_LEFT + col * CELL_W + CELL_W / 2;
  };

  const getFretLineX = (fretBoundaryIndex: number) => {
    const col = leftHanded ? MAX_FRET + 1 - fretBoundaryIndex : fretBoundaryIndex;
    return PAD_LEFT + col * CELL_W;
  };

  const triggerTransientHighlight = (key: string) => {
    const svg = svgRef.current;
    if (!svg) return;
    const prev = svg.querySelector('[data-just-played="true"]');
    prev?.removeAttribute('data-just-played');
    const target = svg.querySelector(`[data-cell-key="${key}"]`);
    target?.setAttribute('data-just-played', 'true');
    if (pulseTimerRef.current !== null) {
      window.clearTimeout(pulseTimerRef.current);
    }
    pulseTimerRef.current = window.setTimeout(() => {
      target?.removeAttribute('data-just-played');
    }, 240);
  };

  const nutBoundaryX = getFretLineX(1);

  return (
    <div className="fretboard-scroll">
      <svg
        ref={svgRef}
        className="fretboard-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="group"
        aria-label={`Interactive guitar fretboard (${leftHanded ? 'left-handed' : 'right-handed'}, capo ${capo})`}
      >
        {/* Neck wood background */}
        <rect
          x={PAD_LEFT + (leftHanded ? 0 : CELL_W)}
          y={PAD_TOP - 10}
          width={MAX_FRET * CELL_W}
          height={(STRING_COUNT - 1) * CELL_H + 20}
          rx={6}
          className="fretboard-wood"
        />

        {/* Inlay dots */}
        {Array.from(INLAY_FRETS).map((fret) => {
          const cx = getColumnX(fret);
          const midY = PAD_TOP + ((STRING_COUNT - 1) * CELL_H) / 2;
          if (fret === 12) {
            return (
              <g key={`inlay-${fret}`} aria-hidden="true">
                <circle cx={cx} cy={midY - CELL_H} r={5} className="fretboard-inlay" />
                <circle cx={cx} cy={midY + CELL_H} r={5} className="fretboard-inlay" />
              </g>
            );
          }
          return (
            <circle key={`inlay-${fret}`} cx={cx} cy={midY} r={5} className="fretboard-inlay" />
          );
        })}

        {/* Fret wires & fret numbers */}
        {Array.from({ length: MAX_FRET + 1 }, (_, fret) => {
          const cx = getColumnX(fret);
          const wireX = fret > 0 ? getFretLineX(fret + 1) : nutBoundaryX;
          return (
            <g key={`fret-${fret}`}>
              {fret > 0 && (
                <line
                  x1={wireX}
                  y1={PAD_TOP - 10}
                  x2={wireX}
                  y2={PAD_TOP + (STRING_COUNT - 1) * CELL_H + 10}
                  className="fret-wire"
                />
              )}
              <text x={cx} y={18} textAnchor="middle" className="fret-number">
                {fret === 0 ? 'Open' : fret}
              </text>
            </g>
          );
        })}

        {/* Nut */}
        <line
          x1={nutBoundaryX}
          y1={PAD_TOP - 11}
          x2={nutBoundaryX}
          y2={PAD_TOP + (STRING_COUNT - 1) * CELL_H + 11}
          className="fretboard-nut"
        />

        {/* Visual Capo Clamp */}
        {capo > 0 && (
          <rect
            x={getColumnX(capo) - 7}
            y={PAD_TOP - 14}
            width={14}
            height={(STRING_COUNT - 1) * CELL_H + 28}
            rx={6}
            className="capo-bar"
            aria-label={`Capo at fret ${capo}`}
          />
        )}

        {/* Strings and open labels */}
        {tuning.map((openMidi, stringIndex) => {
          const y = getStringY(stringIndex);
          const strokeWidth = 2.6 - stringIndex * 0.3;
          const chordFret = activeVoicing?.frets[stringIndex];
          const isMuted = chordFret === -1;

          return (
            <g key={`str-${stringIndex}`}>
              <text x={18} y={y + 4} textAnchor="middle" className="string-label">
                {midiToNoteName(openMidi)}
              </text>
              {isMuted && (
                <text x={35} y={y + 4} textAnchor="middle" className="mute-marker">
                  ×
                </text>
              )}
              <line
                x1={PAD_LEFT + (leftHanded ? 0 : CELL_W)}
                y1={y}
                x2={PAD_LEFT + (leftHanded ? MAX_FRET * CELL_W : (MAX_FRET + 1) * CELL_W)}
                y2={y}
                strokeWidth={strokeWidth}
                className="guitar-string"
              />
            </g>
          );
        })}

        {/* Interactive fret positions */}
        {grid.map((row) =>
          row.map((pos) => {
            const cx = getColumnX(pos.fret);
            const cy = getStringY(pos.stringIndex);
            const chordFret = activeVoicing?.frets[pos.stringIndex];
            const isChordNote = chordFret !== undefined && chordFret === pos.fret;
            const finger = isChordNote ? activeVoicing?.fingers[pos.stringIndex] : undefined;
            const scaleKey = `${pos.stringIndex}:${pos.fret}`;
            const isLiveNote = liveLookup.has(scaleKey);
            const isCagedNote = cagedLookup.has(scaleKey);
            const isCagedRoot = cagedLookup.get(scaleKey) === true;
            const isScaleNote = scaleLookup.has(scaleKey);
            const isScaleRoot = scaleLookup.get(scaleKey) === true;
            const disabledBehindCapo = pos.fret < capo;

            const cellKey = `${pos.stringIndex}-${pos.fret}`;

            return (
              <g
                key={cellKey}
                data-cell-key={cellKey}
                className={`fret-cell ${disabledBehindCapo ? 'is-behind-capo' : ''}`}
                role="button"
                tabIndex={disabledBehindCapo ? -1 : 0}
                aria-label={`String ${pos.stringIndex + 1}, fret ${pos.fret}, note ${pos.noteName}`}
                onClick={() => {
                  if (disabledBehindCapo) return;
                  triggerTransientHighlight(cellKey);
                  onPlayNote(pos.midi);
                }}
                onKeyDown={(e) => {
                  if (disabledBehindCapo) return;
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    triggerTransientHighlight(cellKey);
                    onPlayNote(pos.midi);
                  }
                }}
              >
                <rect
                  x={cx - CELL_W / 2 + 2}
                  y={cy - CELL_H / 2 + 2}
                  width={CELL_W - 4}
                  height={CELL_H - 4}
                  rx={6}
                  className="fret-hit-area"
                />

                {isScaleNote && !isChordNote && !isCagedNote && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={10}
                    className={isScaleRoot ? 'scale-dot is-root' : 'scale-dot'}
                  />
                )}

                {isCagedNote && !isChordNote && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={11}
                    className={isCagedRoot ? 'caged-dot is-root' : 'caged-dot'}
                  />
                )}

                {isChordNote && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={12}
                    data-finger={finger && finger > 0 ? finger : undefined}
                    className={pos.fret === capo ? 'chord-dot is-open' : 'chord-dot'}
                  />
                )}

                {isLiveNote && (
                  <circle cx={cx} cy={cy} r={13} className="live-sync-dot" />
                )}

                {(isChordNote || isScaleNote || isCagedNote || isLiveNote) && (
                  <text
                    x={cx}
                    y={cy + 4}
                    textAnchor="middle"
                    className={isChordNote || isLiveNote ? 'dot-label is-chord' : 'dot-label'}
                  >
                    {isChordNote && finger && finger > 0 ? finger : pos.noteName}
                  </text>
                )}
              </g>
            );
          }),
        )}
      </svg>

      <div className="fretboard-legend" aria-label="Chú thích ký hiệu trên cần đàn">
        <span className="legend-item">
          <span className="finger-badge legend-dot" data-finger="1" aria-hidden="true">1</span>
          Ngón trỏ
        </span>
        <span className="legend-item">
          <span className="finger-badge legend-dot" data-finger="2" aria-hidden="true">2</span>
          Ngón giữa
        </span>
        <span className="legend-item">
          <span className="finger-badge legend-dot" data-finger="3" aria-hidden="true">3</span>
          Ngón áp út
        </span>
        <span className="legend-item">
          <span className="finger-badge legend-dot" data-finger="4" aria-hidden="true">4</span>
          Ngón út
        </span>
        <span className="legend-item">
          <span className="legend-swatch is-open" aria-hidden="true" />
          Dây buông / Open
        </span>
        <span className="legend-item">
          <span className="legend-swatch is-mute" aria-hidden="true">×</span>
          Dây tắt (không gảy)
        </span>
        <span className="legend-item">
          <span className="legend-swatch is-live" aria-hidden="true" />
          Nốt đang phát / Root
        </span>
      </div>
    </div>
  );
}
