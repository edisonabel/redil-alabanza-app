// Biblioteca de acordes: el acorde elegido en un mástil de guitarra y un teclado de piano dibujados
// como los reales. Cada cuerda y cada tecla suenan al tocarlas.
import React, { useEffect, useRef, useState } from 'react';
import { pluckString, playPianoKey } from '../../utils/chordSound.js';

const SHARP_NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NOTES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
export const GUITAR_OPEN_MIDI = [40, 45, 50, 55, 59, 64]; // E2 A2 D3 G3 B3 E4
const pc = (midi) => ((midi % 12) + 12) % 12;
const spell = (midi, flats) => (flats ? FLAT_NOTES : SHARP_NOTES)[pc(midi)].replace('#', '♯').replace(/([A-G])b/, '$1♭');
const ACTION = 'rgb(var(--color-action))';

/** Notas MIDI que suenan en una digitación de guitarra, de la cuerda grave a la aguda. */
export const guitarShapeMidi = (frets = []) => frets
  .map((fret, string) => (fret === 'x' || !Number.isFinite(Number(fret)) ? null : GUITAR_OPEN_MIDI[string] + Number(fret)))
  .filter((midi) => midi !== null);

// Brillo breve de lo que acaba de sonar.
const useFlash = () => {
  const [lit, setLit] = useState(() => new Set());
  const timers = useRef([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const flash = (id, delay = 0) => {
    timers.current.push(setTimeout(() => {
      setLit((current) => new Set(current).add(id));
      timers.current.push(setTimeout(() => setLit((current) => { const next = new Set(current); next.delete(id); return next; }), 420));
    }, delay));
  };
  return [lit, flash];
};

export function GuitarNeck({ frets = [], fingers = [], rootPc, flats, strumSignal = 0 }) {
  const [lit, flash] = useFlash();
  const numeric = frets.map((fret) => (fret === 'x' ? null : Number(fret)));
  const fretted = numeric.filter((fret) => fret > 0);
  const maxFret = fretted.length ? Math.max(...fretted) : 0;
  const minFret = fretted.length ? Math.min(...fretted) : 0;
  const start = maxFret <= 5 ? 1 : Math.max(1, minFret - 1);
  const count = Math.max(5, maxFret - start + 1);
  const end = start + count - 1;

  useEffect(() => {
    if (!strumSignal) return;
    numeric.forEach((fret, string) => { if (fret !== null) flash(string, string * 32); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strumSignal]);

  const W = 360;
  const H = 168;
  const nutX = 40;
  const right = W - 8;
  const top = 20;
  const bottom = 132;
  const gap = (bottom - top) / 5;
  const fretW = (right - nutX) / count;
  const yOf = (string) => top + (5 - string) * gap; // la 1.ª (aguda) arriba, como al mirar la guitarra
  const xOfFret = (fret) => nutX + (fret - start + 0.5) * fretW;
  const inlayFrets = [3, 5, 7, 9, 15, 17].filter((fret) => fret >= start && fret <= end);

  const play = (string) => {
    const fret = numeric[string];
    if (fret === null) return;
    pluckString(GUITAR_OPEN_MIDI[string] + fret);
    flash(string);
  };

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full select-none" role="group" aria-label="Mástil de guitarra">
      <defs>
        <linearGradient id="neck-wood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4A2E1F" />
          <stop offset="0.5" stopColor="#3A2317" />
          <stop offset="1" stopColor="#2B1910" />
        </linearGradient>
        <linearGradient id="neck-fret" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#8E8E93" />
          <stop offset="0.5" stopColor="#F2F2F7" />
          <stop offset="1" stopColor="#8E8E93" />
        </linearGradient>
        <linearGradient id="neck-wound" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F3D9A4" />
          <stop offset="1" stopColor="#A9824A" />
        </linearGradient>
        <linearGradient id="neck-plain" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#A1A1AA" />
        </linearGradient>
      </defs>

      {/* Diapasón */}
      <rect x={nutX} y={top - 10} width={right - nutX} height={bottom - top + 20} rx="4" fill="url(#neck-wood)" />
      {start === 1
        ? <rect x={nutX - 6} y={top - 10} width="7" height={bottom - top + 20} rx="2" fill="#F5F1E6" />
        : <text x={nutX - 4} y={bottom + 30} textAnchor="end" className="fill-content-muted text-[11px] font-semibold">{start}ª</text>}

      {/* Marcadores de nácar */}
      {inlayFrets.map((fret) => (
        <circle key={`inlay-${fret}`} cx={xOfFret(fret)} cy={(top + bottom) / 2} r="5" fill="#E9E4D8" opacity="0.85" />
      ))}
      {start <= 12 && end >= 12 && [top + gap * 1.5, top + gap * 3.5].map((cy) => (
        <circle key={`inlay-12-${cy}`} cx={xOfFret(12)} cy={cy} r="5" fill="#E9E4D8" opacity="0.85" />
      ))}

      {/* Trastes */}
      {Array.from({ length: count }, (_, index) => nutX + (index + 1) * fretW).map((x, index) => (
        <rect key={`fret-${index}`} x={x - 1.6} y={top - 10} width="3.2" height={bottom - top + 20} fill="url(#neck-fret)" />
      ))}
      {Array.from({ length: count }, (_, index) => start + index).map((fret) => (
        <text key={`num-${fret}`} x={xOfFret(fret)} y={bottom + 30} textAnchor="middle" className="fill-content-muted text-[10px]">{fret}</text>
      ))}

      {/* Cuerdas: más gruesas las graves; vibran al sonar */}
      {[0, 1, 2, 3, 4, 5].map((string) => {
        const thickness = [2.8, 2.3, 1.9, 1.5, 1.15, 0.9][string];
        const y = yOf(string);
        const muted = numeric[string] === null;
        return (
          <g key={`string-${string}`} className={lit.has(string) ? 'chord-stage-vibrate' : ''} style={{ transformOrigin: `0 ${y}px` }}>
            <rect x={nutX - 6} y={y - thickness / 2} width={right - nutX + 6} height={thickness} fill={string < 3 ? 'url(#neck-wound)' : 'url(#neck-plain)'} opacity={muted ? 0.45 : 1} />
          </g>
        );
      })}

      {/* Cejilla: un mismo dedo sobre varias cuerdas en el mismo traste */}
      {(() => {
        const groups = {};
        numeric.forEach((fret, string) => {
          const finger = fingers?.[string];
          if (!finger || !(fret > 0)) return;
          const key = `${finger}-${fret}`;
          (groups[key] = groups[key] || { fret, strings: [] }).strings.push(string);
        });
        return Object.entries(groups).filter(([, group]) => group.strings.length > 1).map(([key, group]) => {
          const ys = group.strings.map(yOf);
          const y1 = Math.min(...ys);
          const y2 = Math.max(...ys);
          return <rect key={`barre-${key}`} x={xOfFret(group.fret) - 8} y={y1 - 8} width="16" height={y2 - y1 + 16} rx="8" fill={ACTION} opacity="0.55" />;
        });
      })()}

      {/* Al aire, apagadas y dedos */}
      {numeric.map((fret, string) => {
        const y = yOf(string);
        if (fret === null) {
          return <text key={`mute-${string}`} x="18" y={y + 4.5} textAnchor="middle" className="fill-content-muted text-[14px] font-bold">×</text>;
        }
        const midi = GUITAR_OPEN_MIDI[string] + fret;
        const isRoot = pc(midi) === rootPc;
        const glow = lit.has(string);
        if (fret === 0) {
          return (
            <g key={`open-${string}`}>
              <circle cx="18" cy={y} r="9" fill={glow ? ACTION : 'none'} stroke={ACTION} strokeWidth="2" />
              <text x="18" y={y + 3.5} textAnchor="middle" fontSize="9" fontWeight="700" fill={glow ? '#fff' : ACTION}>{spell(midi, flats)}</text>
            </g>
          );
        }
        return (
          <g key={`dot-${string}`} style={{ transition: 'transform .15s', transformOrigin: `${xOfFret(fret)}px ${y}px`, transform: glow ? 'scale(1.18)' : 'none' }}>
            <circle cx={xOfFret(fret)} cy={y} r="10.5" fill={ACTION} stroke={isRoot ? '#fff' : 'none'} strokeWidth={isRoot ? 2 : 0} />
            <text x={xOfFret(fret)} y={y + 3.5} textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#fff">{spell(midi, flats)}</text>
          </g>
        );
      })}

      {/* Zonas táctiles: cada cuerda suena al tocarla */}
      {[0, 1, 2, 3, 4, 5].map((string) => (
        <rect
          key={`hit-${string}`}
          x="0"
          y={yOf(string) - gap / 2}
          width={W}
          height={gap}
          fill="transparent"
          className={numeric[string] === null ? '' : 'cursor-pointer'}
          onPointerDown={() => play(string)}
          role="button"
          aria-label={numeric[string] === null ? `Cuerda ${6 - string} apagada` : `Tocar cuerda ${6 - string}`}
        />
      ))}
    </svg>
  );
}

const WHITE_PCS = new Set([0, 2, 4, 5, 7, 9, 11]);

export function PianoKeys({ midiNotes = [], rootPc, flats, strumSignal = 0 }) {
  const [lit, flash] = useFlash();
  const active = new Set(midiNotes);
  const min = midiNotes.length ? Math.min(...midiNotes) : 60;
  const max = midiNotes.length ? Math.max(...midiNotes) : 72;
  let startMidi = Math.floor(min / 12) * 12;
  if (min - startMidi < 2 && startMidi > 24) startMidi -= 12;
  let endMidi = startMidi + 23;
  while (endMidi < max + 2) endMidi += 12;

  useEffect(() => {
    if (!strumSignal) return;
    midiNotes.forEach((midi, index) => flash(midi, index * 18));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strumSignal]);

  const whites = [];
  const blacks = [];
  for (let midi = startMidi; midi <= endMidi; midi += 1) {
    if (WHITE_PCS.has(pc(midi))) whites.push({ midi, x: whites.length });
    else blacks.push({ midi, after: whites.length });
  }
  const keyW = 26;
  const W = whites.length * keyW;
  const H = 150;
  const whiteH = 138;
  const blackW = 16;
  const blackH = 86;

  const press = (midi) => { playPianoKey(midi); flash(midi); };

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full select-none" role="group" aria-label="Teclado de piano">
      <defs>
        <linearGradient id="key-white" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#ECECEF" />
        </linearGradient>
        <linearGradient id="key-black" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3A3A3C" />
          <stop offset="1" stopColor="#0B0B0C" />
        </linearGradient>
        <linearGradient id="key-shine" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.28" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width={W} height="6" fill="#1C1C1E" />
      {whites.map(({ midi, x }) => {
        const on = active.has(midi);
        const glow = lit.has(midi);
        return (
          <g key={`w-${midi}`} onPointerDown={() => press(midi)} className="cursor-pointer" role="button" aria-label={`Tecla ${spell(midi, flats)}`}>
            <rect x={x * keyW + 0.75} y="4" width={keyW - 1.5} height={whiteH} rx="4" fill={on ? ACTION : 'url(#key-white)'} stroke="#C7C7CC" strokeWidth="0.75" opacity={glow && !on ? 0.75 : 1} style={{ transition: 'opacity .15s' }} />
            <rect x={x * keyW + 0.75} y={whiteH - 2} width={keyW - 1.5} height="6" rx="3" fill={on ? 'rgba(0,0,0,0.18)' : '#D1D1D6'} />
            {on && (
              <text x={x * keyW + keyW / 2} y={whiteH - 14} textAnchor="middle" fontSize="10" fontWeight="700" fill="#fff">
                {spell(midi, flats)}
              </text>
            )}
            {on && pc(midi) === rootPc && <circle cx={x * keyW + keyW / 2} cy={whiteH - 34} r="3" fill="#fff" />}
            {!on && pc(midi) === 0 && (
              <text x={x * keyW + keyW / 2} y={whiteH - 12} textAnchor="middle" fontSize="8" fill="#8E8E93">C{Math.floor(midi / 12) - 1}</text>
            )}
            {glow && <rect x={x * keyW + 0.75} y="4" width={keyW - 1.5} height={whiteH} rx="4" fill="#fff" opacity="0.25" pointerEvents="none" />}
          </g>
        );
      })}
      {blacks.map(({ midi, after }) => {
        const on = active.has(midi);
        const glow = lit.has(midi);
        const x = after * keyW - blackW / 2;
        return (
          <g key={`b-${midi}`} onPointerDown={() => press(midi)} className="cursor-pointer" role="button" aria-label={`Tecla ${spell(midi, flats)}`}>
            <rect x={x} y="4" width={blackW} height={blackH} rx="3" fill={on ? ACTION : 'url(#key-black)'} />
            <rect x={x + 2.5} y="6" width={blackW - 5} height={blackH * 0.55} rx="2" fill="url(#key-shine)" pointerEvents="none" />
            {on && (
              <text x={x + blackW / 2} y={blackH - 10} textAnchor="middle" fontSize="8" fontWeight="700" fill="#fff">
                {spell(midi, flats)}
              </text>
            )}
            {glow && <rect x={x} y="4" width={blackW} height={blackH} rx="3" fill="#fff" opacity="0.3" pointerEvents="none" />}
          </g>
        );
      })}
    </svg>
  );
}
