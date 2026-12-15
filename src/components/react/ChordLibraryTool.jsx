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

  const pill = (active) => `ui-no-press shrink-0 whitespace-nowrap rounded-full px-3.5 h-9 text-[15px] !font-semibold transition-colors ${active
    ? 'bg-action text-white'
    : 'bg-[#EEF1F6] text-content hover:bg-[#E3E7EE] dark:bg-white/[0.08] dark:hover:bg-white/[0.12]'}`;
  const groupLabel = 'mb-2 px-4 text-[13px] uppercase tracking-[0.02em] text-content-muted';

  return (
    <div>
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="grid h-9 grid-cols-2 gap-0.5 rounded-[10px] bg-[#E3E7EE] p-0.5 dark:bg-white/[0.08] md:w-64 md:shrink-0" role="radiogroup" aria-label="Instrumento">
          {[{ value: 'guitar', label: 'Guitarra' }, { value: 'piano', label: 'Piano' }].map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={instrument === option.value}
              onClick={() => setInstrument(option.value)}
              className={`ui-no-press rounded-lg text-[13px] transition-colors ${instrument === option.value ? '!font-bold bg-white text-content shadow-[0_1px_3px_rgba(0,0,0,0.12)] dark:bg-white/[0.16]' : '!font-semibold text-content-muted hover:text-content'}`}
            >
              {option.label}
            </button>
          ))}
        </div>
        <form
          className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl bg-white pl-4 pr-1.5 dark:bg-[#1C1C1E]"
          onSubmit={(event) => {
            event.preventDefault();
            if (typedChord && parseChord(typedChord)) { setChord(typedChord.replace(/\s+/g, '')); setTyped(''); }
          }}
        >
          <input
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder="Buscar acorde, ej. D/F#"
            aria-label="Buscar acorde"
            aria-invalid={!typedValid}
            className={`min-w-0 flex-1 bg-transparent text-[17px] text-content outline-none placeholder:text-content-muted ${typedValid ? '' : 'text-rose-500'}`}
          />
          <button type="submit" disabled={!typedChord || !typedValid} className="h-8 rounded-lg px-3 text-[15px] !font-semibold text-action disabled:opacity-35">
            Ver
          </button>
        </form>
      </div>
      {!typedValid && <p className="mt-2 px-4 text-[13px] text-rose-500">No reconozco «{typedChord}» como acorde.</p>}

      <section ref={pickerRef} className="mt-4 space-y-4 overflow-hidden rounded-2xl bg-white py-4 dark:bg-[#1C1C1E]">
        <div>
          <p className={groupLabel}>Nota</p>
          <div className="flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:flex-wrap sm:overflow-visible [&::-webkit-scrollbar]:hidden">
            {ROOTS.map((option) => (
              <button key={option.value} type="button" onClick={() => setPart({ root: option.value })} className={pill(NOTE_PC[root] === NOTE_PC[option.value])} aria-pressed={NOTE_PC[root] === NOTE_PC[option.value]}>
                {pretty(option.label)} <span className="!font-normal opacity-70">{option.name}</span>
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className={groupLabel}>Tipo</p>
          <div className="flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:flex-wrap sm:overflow-visible [&::-webkit-scrollbar]:hidden">
            {TYPES.map((option) => (
              <button key={option.label} type="button" onClick={() => setPart({ suffix: option.value })} className={pill(suffix === option.value)} aria-pressed={suffix === option.value}>
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className={groupLabel}>Bajo</p>
          <div className="flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:flex-wrap sm:overflow-visible [&::-webkit-scrollbar]:hidden">
            <button type="button" onClick={() => setPart({ bass: '' })} className={pill(!bass)} aria-pressed={!bass}>Sin bajo</button>
            {ROOTS.filter((option) => NOTE_PC[option.value] !== NOTE_PC[root]).map((option) => (
              <button key={option.value} type="button" onClick={() => setPart({ bass: option.value })} className={pill(bass && NOTE_PC[bass] === NOTE_PC[option.value])} aria-pressed={Boolean(bass) && NOTE_PC[bass] === NOTE_PC[option.value]}>
                /{pretty(option.label)}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="mt-6">
        <div className="mb-4 flex flex-col gap-3 px-1 md:flex-row md:items-end md:justify-between">
          <div>
            <h2 className="text-[56px] font-extrabold leading-none tracking-[-0.04em] text-content">{pretty(chord)}</h2>
            {parsed && (
              <p className="mt-1.5 text-[15px] text-content-muted">
                Notas: {notes.map(pretty).join(' · ')}{bass && !notes.some((note) => NOTE_PC[note] === NOTE_PC[bass]) ? ` · bajo ${pretty(bass)}` : ''}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5" aria-label={`Acordes del tono de ${pretty(root)}`}>
            <span className="mr-1 w-full text-[13px] uppercase tracking-[0.02em] text-content-muted md:w-auto">Tono de {pretty(root)}</span>
            {keyChords.map(({ degree, chord: keyChord }) => (
              <button key={degree} type="button" onClick={() => { setChord(keyChord); setTyped(''); }} className={pill(chord === keyChord)}>
                <span className="mr-1 text-[12px] !font-normal opacity-70">{degree}</span>{pretty(keyChord)}
              </button>
            ))}
          </div>
        </div>

        {shapes.length ? (
          <div className={`grid gap-3 ${instrument === 'piano' ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3' : 'grid-cols-2 sm:grid-cols-3'}`}>
            {shapes.map((shape, index) => (
              <article key={`${instrument}-${index}`} className="flex flex-col rounded-2xl bg-white p-3 dark:bg-[#1C1C1E]">
                <p className="mb-1 text-[13px] font-semibold text-content">
                  {index === 0 ? 'Recomendado · ' : ''}{shape.label}
                </p>
                <div className="flex min-h-[8rem] flex-1 items-center justify-center px-1 py-1 text-[#1C1C1E] dark:text-zinc-200">
                  {instrument === 'guitar'
                    ? <GuitarChordDiagram chord={chord} variation={shape} />
                    : <PianoChordDiagram chord={chord} variation={shape} flats={preferFlats} />}
                </div>
                {instrument === 'guitar' && (
                  <p className="mt-1 text-center font-mono text-[12px] tracking-widest text-content-muted">
                    {shape.frets.map((fret) => (fret === 'x' ? 'x' : fret)).join(' ')}
                  </p>
                )}
              </article>
            ))}
          </div>
        ) : (
          <p className="rounded-2xl bg-white p-6 text-center text-[15px] text-content-muted dark:bg-[#1C1C1E]">
            No hay una digitación cómoda para este acorde.
          </p>
        )}
      </section>
    </div>
  );
}
