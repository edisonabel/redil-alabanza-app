// Diagramas de acordes (guitarra y teclado) que comparten Ensayar y Herramientas › Biblioteca de acordes.
// Las digitaciones y voces salen de src/utils/chordShapes.js.
import React from 'react';
import { buildGuitarShapes, buildPianoVoicing } from '../../utils/chordShapes.js';

const SHARP_NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const GUITAR_TUNING = ['E', 'A', 'D', 'G', 'B', 'E'];
const PIANO_WHITE_NOTES = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const FLAT_NOTES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const midiToNoteName = (midi = 60) => SHARP_NOTES[((Number(midi) % 12) + 12) % 12];
// En acordes con bemol (Bb, Eb…) las teclas se nombran con bemoles: Bbmaj9 = Bb D F A C, no A# D F A C.
const spellMidi = (midi, flats) => (flats ? FLAT_NOTES : SHARP_NOTES)[((Number(midi) % 12) + 12) % 12];
const formatChordAccidentals = (value = '') => String(value || '').replace(/#/g, '\u266F').replace(/b/g, '\u266D');

const normalizeFrets = (frets = []) => {
  const numericFrets = frets.filter((fret) => Number.isFinite(Number(fret))).map(Number);
  const fretted = numericFrets.filter((fret) => fret > 0);
  if (fretted.length === 0) {
    return {
      baseFret: 0,
      maxVisibleFret: 4,
      relativeFrets: frets,
    };
  }
  const minFret = Math.min(...fretted);
  const maxFret = Math.max(...fretted);
  const baseFret = maxFret <= 4 ? 0 : minFret;
  return {
    baseFret,
    maxVisibleFret: Math.max(4, maxFret - baseFret + 1),
    relativeFrets: frets.map((fret) => (
      Number.isFinite(Number(fret)) && Number(fret) > 0 && baseFret > 0
        ? Number(fret) - baseFret + 1
        : fret
    )),
  };
};

export function GuitarChordDiagram({ chord, variation }) {
  const shape = variation || buildGuitarShapes(chord)[0];
  if (!shape) return null;
  const { baseFret, maxVisibleFret, relativeFrets } = normalizeFrets(shape.frets);
  const width = 164;
  const height = 150;
  const left = 24;
  const right = 140;
  const top = 30;
  const fretGap = 20;
  const stringGap = (right - left) / 5;
  const fretCount = Math.min(5, Math.max(4, maxVisibleFret));
  const bottom = top + (fretGap * fretCount);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label={`Diagrama de guitarra ${chord}`}>
      {baseFret > 0 && (
        <text x="8" y={top + 14} className="fill-zinc-500 text-[10px] font-black dark:fill-zinc-400">
          {baseFret}
        </text>
      )}
      {Array.from({ length: 6 }).map((_, stringIndex) => {
        const x = left + (stringGap * stringIndex);
        return (
          <line
            key={`string-${stringIndex}`}
            x1={x}
            y1={top}
            x2={x}
            y2={bottom}
            stroke="currentColor"
            strokeWidth={stringIndex === 0 || stringIndex === 5 ? 1.35 : 1}
            className="text-zinc-400 dark:text-zinc-500"
          />
        );
      })}
      {Array.from({ length: fretCount + 1 }).map((_, fretIndex) => {
        const y = top + (fretGap * fretIndex);
        return (
          <line
            key={`fret-${fretIndex}`}
            x1={left}
            y1={y}
            x2={right}
            y2={y}
            stroke="currentColor"
            strokeWidth={fretIndex === 0 && baseFret === 0 ? 4 : 1}
            className="text-zinc-500 dark:text-zinc-400"
          />
        );
      })}
      {relativeFrets.map((fret, stringIndex) => {
        const x = left + (stringGap * stringIndex);
        if (String(fret).toLowerCase() === 'x') {
          return (
            <text key={`muted-${stringIndex}`} x={x} y={18} textAnchor="middle" className="fill-zinc-400 text-[13px] font-black dark:fill-zinc-500">
              x
            </text>
          );
        }
        if (Number(fret) === 0) {
          return (
            <circle
              key={`open-${stringIndex}`}
              cx={x}
              cy={14}
              r="4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              className="text-zinc-500 dark:text-zinc-400"
            />
          );
        }
        const fretNumber = Number(fret);
        if (!Number.isFinite(fretNumber)) return null;
        const y = top + ((fretNumber - 0.5) * fretGap);
        return (
          <g key={`dot-${stringIndex}-${fretNumber}`}>
            <circle cx={x} cy={y} r="8.5" className="fill-brand" />
            {shape.fingers?.[stringIndex] && (
              <text x={x} y={y + 3.5} textAnchor="middle" className="fill-white text-[9px] font-black">
                {shape.fingers[stringIndex]}
              </text>
            )}
          </g>
        );
      })}
      {GUITAR_TUNING.map((label, stringIndex) => (
        <text
          key={`tuning-${stringIndex}`}
          x={left + (stringGap * stringIndex)}
          y={bottom + 18}
          textAnchor="middle"
          className="fill-zinc-400 text-[9px] font-bold dark:fill-zinc-500"
        >
          {label}
        </text>
      ))}
    </svg>
  );
}

export function PianoChordDiagram({ chord, variation, flats = /^[A-G]b/.test(String(chord || '')) }) {
  const voicing = variation?.midiNotes?.length ? variation : buildPianoVoicing(chord, 0);
  const activeMidiNotes = Array.isArray(voicing?.midiNotes) ? voicing.midiNotes : [];
  const activeMidiSet = new Set(activeMidiNotes);
  const whiteKeyWidth = 22;
  const whiteKeyHeight = 86;
  const minMidi = activeMidiNotes.length ? Math.min(...activeMidiNotes) : 60;
  const maxMidi = activeMidiNotes.length ? Math.max(...activeMidiNotes) : 72;
  let startMidi = Math.floor((minMidi - 2) / 12) * 12;
  while (maxMidi > startMidi + 24) {
    startMidi += 12;
  }
  const endMidi = startMidi + 24;
  const whiteKeys = [];
  const blackKeys = [];

  for (let midi = startMidi; midi <= endMidi; midi += 1) {
    const note = midiToNoteName(midi);
    if (PIANO_WHITE_NOTES.includes(note)) {
      whiteKeys.push({
        midi,
        note,
        x: whiteKeys.length * whiteKeyWidth,
      });
    } else {
      blackKeys.push({
        midi,
        note,
        x: (Math.max(whiteKeys.length, 1) * whiteKeyWidth) - 7,
      });
    }
  }

  const width = whiteKeys.length * whiteKeyWidth;

  return (
    <svg viewBox={`0 0 ${width} 112`} className="h-auto w-full" role="img" aria-label={`Teclado de piano ${chord}`}>
      <rect x="0" y="0" width={width} height={whiteKeyHeight} rx="9" className="fill-zinc-100 dark:fill-zinc-800" />
      {whiteKeys.map((key) => {
        const active = activeMidiSet.has(key.midi);
        return (
          <g key={`white-${key.midi}`}>
            <rect
              x={key.x + 1}
              y="1"
              width={whiteKeyWidth - 2}
              height={whiteKeyHeight}
              rx="7"
              className={active ? 'fill-brand' : 'fill-white dark:fill-zinc-900'}
              stroke="currentColor"
              strokeWidth="1"
            />
            {active && (
              <text x={key.x + (whiteKeyWidth / 2)} y="74" textAnchor="middle" className="fill-white text-[9px] font-black">
                {formatChordAccidentals(spellMidi(key.midi, flats))}
              </text>
            )}
          </g>
        );
      })}
      {blackKeys.map((key) => {
        const active = activeMidiSet.has(key.midi);
        return (
          <g key={`black-${key.midi}`}>
            <rect
              x={key.x}
              y="0"
              width="14"
              height="54"
              rx="5"
              className={active ? 'fill-brand' : 'fill-zinc-950 dark:fill-zinc-200'}
            />
            {active && (
              <text x={key.x + 7} y="44" textAnchor="middle" className="fill-white text-[7px] font-black">
                {formatChordAccidentals(spellMidi(key.midi, flats))}
              </text>
            )}
          </g>
        );
      })}
      <text x={width / 2} y="105" textAnchor="middle" className="fill-zinc-500 text-[10px] font-black dark:fill-zinc-400">
        {activeMidiNotes.map((midi) => formatChordAccidentals(spellMidi(midi, flats))).join(' · ')}
      </text>
    </svg>
  );
}
