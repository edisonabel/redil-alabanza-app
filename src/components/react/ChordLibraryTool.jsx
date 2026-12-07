// Herramientas › Biblioteca de acordes: cualquier acorde en guitarra o piano, con las mismas digitaciones
// (revisadas nota por nota) que se ven en Ensayar. El acorde y el instrumento quedan en la dirección
// (?acorde=D/F%23&instrumento=piano) para poder compartirlos.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { buildGuitarShapes, buildPianoShapes, getChordNoteNames, parseChord } from '../../utils/chordShapes.js';
import { GuitarChordDiagram, PianoChordDiagram } from './ChordDiagrams.jsx';

const ROOTS = [
  { value: 'C', label: 'C', name: 'Do' },
  { value: 'C#', label: 'C#', name: 'Do#' },
  { value: 'D', label: 'D', name: 'Re' },
  { value: 'Eb', label: 'Eb', name: 'Mib' },
  { value: 'E', label: 'E', name: 'Mi' },
  { value: 'F', label: 'F', name: 'Fa' },
  { value: 'F#', label: 'F#', name: 'Fa#' },
  { value: 'G', label: 'G', name: 'Sol' },
  { value: 'Ab', label: 'Ab', name: 'Lab' },
  { value: 'A', label: 'A', name: 'La' },
  { value: 'Bb', label: 'Bb', name: 'Sib' },
  { value: 'B', label: 'B', name: 'Si' },
];

const TYPES = [
  { value: '', label: 'Mayor' },
  { value: 'm', label: 'Menor' },
  { value: '7', label: '7' },
  { value: 'maj7', label: 'maj7' },
  { value: 'm7', label: 'm7' },
  { value: '2', label: '2' },
  { value: 'sus', label: 'sus' },
  { value: '7sus4', label: '7sus4' },
  { value: 'add9', label: 'add9' },
  { value: '6', label: '6' },
  { value: 'm6', label: 'm6' },
  { value: '9', label: '9' },
  { value: 'maj9', label: 'maj9' },
  { value: 'm9', label: 'm9' },
  { value: 'm7b5', label: 'm7♭5' },
  { value: 'dim', label: 'dim' },
  { value: 'dim7', label: 'dim7' },
  { value: 'aug', label: 'aug' },
  { value: '5', label: '5' },
];

// Grados del tono mayor (I ii iii IV V vi) y los que más se usan en alabanza.
const KEY_DEGREES = [
  { offset: 0, suffix: '', degree: 'I' },
  { offset: 2, suffix: 'm', degree: 'ii' },
  { offset: 4, suffix: 'm', degree: 'iii' },
  { offset: 5, suffix: '', degree: 'IV' },
  { offset: 7, suffix: '', degree: 'V' },
  { offset: 9, suffix: 'm', degree: 'vi' },
];
const KEY_SPELLING = {
  // Nombres como se escriben en cada tono (Bb, no A#, en tonos con bemoles).
  sharps: ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'],
  flats: ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'],
};
const FLAT_KEYS = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb']);
const NOTE_PC = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };

const pretty = (value = '') => String(value || '').replace(/#/g, '♯').replace(/([A-G])b/g, '$1♭');

const readInitialState = () => {
  if (typeof window === 'undefined') return { chord: 'G', instrument: 'guitar' };
  const params = new URLSearchParams(window.location.search);
  let instrument = params.get('instrumento') === 'piano' ? 'piano' : 'guitar';
  if (!params.get('instrumento')) {
    try { if (window.localStorage.getItem('redil:chord-library:instrument') === 'piano') instrument = 'piano'; } catch { /* sin almacenamiento */ }
  }
  const chord = params.get('acorde');
  return { chord: chord && parseChord(chord) ? chord : 'G', instrument };
};

const splitChord = (symbol = '') => {
  const match = String(symbol).match(/^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/);
  return match ? { root: match[1], suffix: match[2] || '', bass: match[3] || '' } : { root: 'G', suffix: '', bass: '' };
};

export default function ChordLibraryTool() {
  const [instrument, setInstrument] = useState('guitar');
  const [chord, setChord] = useState('G');
  const [typed, setTyped] = useState('');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const initial = readInitialState();
    setInstrument(initial.instrument);
    setChord(initial.chord);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready || typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.searchParams.set('acorde', chord);
    url.searchParams.set('instrumento', instrument);
    window.history.replaceState(null, '', url);
    try { window.localStorage.setItem('redil:chord-library:instrument', instrument); } catch { /* sin almacenamiento */ }
  }, [chord, instrument, ready]);

  // En el teléfono las filas se deslizan de lado: llevar a la vista lo que está elegido.
  const pickerRef = useRef(null);
  useEffect(() => {
    pickerRef.current?.querySelectorAll('[aria-pressed="true"]').forEach((button) => {
      const row = button.parentElement;
      if (!row || row.scrollWidth <= row.clientWidth) return;
      row.scrollTo({ left: button.offsetLeft - (row.clientWidth - button.offsetWidth) / 2, behavior: 'smooth' });
    });
  }, [chord, ready]);

  const { root, suffix, bass } = splitChord(chord);
  const parsed = parseChord(chord);
  const preferFlats = /^[A-G]b/.test(chord) || FLAT_KEYS.has(root);
  const notes = getChordNoteNames(chord).map((note) => (preferFlats ? KEY_SPELLING.flats[NOTE_PC[note]] : note));
  const shapes = useMemo(
    () => (instrument === 'guitar' ? buildGuitarShapes(chord, 6) : buildPianoShapes(chord)),
    [chord, instrument],
  );

  const keyName = Object.keys(NOTE_PC).find((name) => name === root) || root;
  const spelling = FLAT_KEYS.has(keyName) ? KEY_SPELLING.flats : KEY_SPELLING.sharps;
  const keyChords = KEY_DEGREES.map(({ offset, suffix: degreeSuffix, degree }) => ({
    degree,
    chord: `${spelling[(NOTE_PC[root] + offset) % 12]}${degreeSuffix}`,
  }));

  const typedChord = typed.trim();
  const typedValid = !typedChord || Boolean(parseChord(typedChord));

  const setPart = (part) => {
    const next = { root, suffix, bass, ...part };
    setChord(`${next.root}${next.suffix}${next.bass ? `/${next.bass}` : ''}`);
    setTyped('');
  };

  const pill = (active) => `shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-sm font-black transition-colors ${active
    ? 'border-brand bg-brand text-white'
    : 'border-border bg-surface text-content hover:border-brand hover:text-brand'}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-full border border-border bg-surface p-1" role="radiogroup" aria-label="Instrumento">
          {[{ value: 'guitar', label: 'Guitarra' }, { value: 'piano', label: 'Piano' }].map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={instrument === option.value}
              onClick={() => setInstrument(option.value)}
              className={`rounded-full px-5 py-2 text-sm font-black transition-colors ${instrument === option.value ? 'bg-brand text-white' : 'text-content-muted hover:text-content'}`}
            >
              {option.label}
            </button>
          ))}
        </div>
        <form
          className="flex min-w-[15rem] flex-1 items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (typedChord && parseChord(typedChord)) { setChord(typedChord.replace(/\s+/g, '')); setTyped(''); }
          }}
        >
          <input
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder="Escribe un acorde: D/F#, Gmaj9, A2…"
            aria-label="Buscar acorde"
            aria-invalid={!typedValid}
            className={`w-full rounded-full border bg-surface px-4 py-2 text-base font-bold text-content outline-none focus:ring-2 focus:ring-brand ${typedValid ? 'border-border' : 'border-red-400'}`}
          />
          <button type="submit" disabled={!typedChord || !typedValid} className="rounded-full bg-brand px-4 py-2 text-sm font-black text-white disabled:opacity-40">
            Ver
          </button>
        </form>
      </div>
      {!typedValid && <p className="-mt-4 text-sm font-bold text-red-500">No reconozco «{typedChord}» como acorde.</p>}

      <section ref={pickerRef} className="space-y-3 overflow-hidden rounded-2xl border border-border bg-surface p-4">
        <div>
          <p className="mb-2 text-xs font-black uppercase tracking-[0.2em] text-content-muted">Nota</p>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
            {ROOTS.map((option) => (
              <button key={option.value} type="button" onClick={() => setPart({ root: option.value })} className={pill(NOTE_PC[root] === NOTE_PC[option.value])} aria-pressed={NOTE_PC[root] === NOTE_PC[option.value]}>
                {pretty(option.label)} <span className="font-bold opacity-70">{option.name}</span>
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 text-xs font-black uppercase tracking-[0.2em] text-content-muted">Tipo</p>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
            {TYPES.map((option) => (
              <button key={option.label} type="button" onClick={() => setPart({ suffix: option.value })} className={pill(suffix === option.value)} aria-pressed={suffix === option.value}>
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 text-xs font-black uppercase tracking-[0.2em] text-content-muted">Bajo</p>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
            <button type="button" onClick={() => setPart({ bass: '' })} className={pill(!bass)} aria-pressed={!bass}>Sin bajo</button>
            {ROOTS.filter((option) => NOTE_PC[option.value] !== NOTE_PC[root]).map((option) => (
              <button key={option.value} type="button" onClick={() => setPart({ bass: option.value })} className={pill(bass && NOTE_PC[bass] === NOTE_PC[option.value])} aria-pressed={Boolean(bass) && NOTE_PC[bass] === NOTE_PC[option.value]}>
                /{pretty(option.label)}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-5xl font-black tracking-tight text-content">{pretty(chord)}</h2>
            {parsed && (
              <p className="mt-1 text-sm font-bold text-content-muted">
                Notas: {notes.map(pretty).join(' · ')}{bass && !notes.some((note) => NOTE_PC[note] === NOTE_PC[bass]) ? ` · bajo ${pretty(bass)}` : ''}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2" aria-label={`Acordes del tono de ${pretty(root)}`}>
            <span className="text-xs font-black uppercase tracking-[0.2em] text-content-muted">Tono de {pretty(root)}</span>
            {keyChords.map(({ degree, chord: keyChord }) => (
              <button key={degree} type="button" onClick={() => { setChord(keyChord); setTyped(''); }} className={pill(chord === keyChord)}>
                <span className="mr-1 text-[0.7rem] opacity-70">{degree}</span>{pretty(keyChord)}
              </button>
            ))}
          </div>
        </div>

        {shapes.length ? (
          <div className={`grid gap-3 ${instrument === 'piano' ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3' : 'grid-cols-2 sm:grid-cols-3'}`}>
            {shapes.map((shape, index) => (
              <article key={`${instrument}-${index}`} className="flex flex-col rounded-[1.15rem] border border-zinc-200 bg-white p-3 shadow-sm dark:border-white/10 dark:bg-zinc-900/90">
                <p className="mb-2 text-sm font-black text-zinc-700 dark:text-zinc-200">
                  {index === 0 ? 'Recomendado · ' : ''}{shape.label}
                </p>
                <div className="flex min-h-[8rem] flex-1 items-center justify-center rounded-[0.9rem] bg-zinc-50 px-2 py-2 text-zinc-800 dark:bg-zinc-950/70 dark:text-zinc-200">
                  {instrument === 'guitar'
                    ? <GuitarChordDiagram chord={chord} variation={shape} />
                    : <PianoChordDiagram chord={chord} variation={shape} flats={preferFlats} />}
                </div>
                {instrument === 'guitar' && (
                  <p className="mt-2 text-center font-mono text-xs font-bold tracking-widest text-zinc-500 dark:text-zinc-400">
                    {shape.frets.map((fret) => (fret === 'x' ? 'x' : fret)).join(' ')}
                  </p>
                )}
              </article>
            ))}
          </div>
        ) : (
          <p className="rounded-2xl border border-dashed border-border p-6 text-center font-bold text-content-muted">
            No hay una digitación cómoda para este acorde.
          </p>
        )}
      </section>
    </div>
  );
}
