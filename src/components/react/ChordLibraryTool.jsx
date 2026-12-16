// Herramientas › Biblioteca de acordes: cualquier acorde en guitarra o piano, con las mismas digitaciones
// (revisadas nota por nota) que se ven en Ensayar. El acorde y el instrumento quedan en la dirección
// (?acorde=D/F%23&instrumento=piano) para poder compartirlos.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { buildGuitarShapes, buildPianoShapes, getChordNoteNames, parseChord } from '../../utils/chordShapes.js';
import { GuitarChordDiagram, PianoChordDiagram } from './ChordDiagrams.jsx';
import { GuitarNeck, PianoKeys, guitarShapeMidi } from './ChordStage.jsx';
import { playPianoChord, strumGuitar } from '../../utils/chordSound.js';

const GuitarIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m14 10 6.5-6.5M18.5 2.5l3 3" />
    <path d="M10.6 9.4a3.6 3.6 0 0 0-5.1.4C4 11.4 4.6 12.8 3.4 14c-1.6 1.6-1.4 4 .4 5.8s4.2 2 5.8.4c1.2-1.2 2.6-.6 4.2-2.1a3.6 3.6 0 0 0 .4-5.1" />
    <circle cx="9.5" cy="14.5" r="1.4" />
  </svg>
);
const PianoIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="18" height="16" rx="2.5" />
    <path d="M8.5 4v9M12 4v16M15.5 4v9M8.5 13v7M15.5 13v7" />
  </svg>
);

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
  const [selected, setSelected] = useState(0);
  const [strumSignal, setStrumSignal] = useState(0);
  const stageRef = useRef(null);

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

  useEffect(() => { setSelected(0); }, [chord, instrument]);
  const current = shapes[Math.min(selected, Math.max(shapes.length - 1, 0))];
  const rootPc = NOTE_PC[root];
  const listen = () => {
    if (!current) return;
    if (instrument === 'guitar') strumGuitar(guitarShapeMidi(current.frets));
    else playPianoChord(current.midiNotes);
    setStrumSignal((value) => value + 1);
  };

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
              className={`ui-no-press inline-flex items-center justify-center gap-1.5 rounded-lg text-[13px] transition-colors ${instrument === option.value ? '!font-bold bg-white text-content shadow-[0_1px_3px_rgba(0,0,0,0.12)] dark:bg-white/[0.16]' : '!font-semibold text-content-muted hover:text-content'}`}
            >
              {option.value === 'guitar' ? <GuitarIcon /> : <PianoIcon />}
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

      <style>{`
        @keyframes chord-stage-vibrate { 0%,100% { transform: translateY(0) } 20% { transform: translateY(-1.2px) } 40% { transform: translateY(1px) } 60% { transform: translateY(-.7px) } 80% { transform: translateY(.4px) } }
        .chord-stage-vibrate { animation: chord-stage-vibrate .42s ease-out; }
      `}</style>
      <section ref={stageRef} className="mt-4 overflow-hidden rounded-[22px] bg-white dark:bg-[#1C1C1E]">
        <div className="flex items-start justify-between gap-3 px-5 pt-5">
          <div className="min-w-0">
            <h2 className={`${chord.length <= 3 ? 'text-[52px]' : chord.length <= 6 ? 'text-[40px]' : 'text-[32px]'} break-words font-extrabold leading-none tracking-[-0.04em] text-content`}>{pretty(chord)}</h2>
            {parsed && (
              <p className="mt-2 text-[15px] text-content-muted">
                {notes.map(pretty).join(' · ')}{bass && !notes.some((note) => NOTE_PC[note] === NOTE_PC[bass]) ? ` · bajo ${pretty(bass)}` : ''}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={listen}
            disabled={!current}
            className="ui-no-press mt-1 inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-action pl-4 pr-5 text-[15px] !font-semibold text-white disabled:opacity-40"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" /></svg>
            Escuchar
          </button>
        </div>

        <div className={`px-3 pb-2 pt-4 sm:px-5 mx-auto max-w-xl`}>
          {current ? (
            instrument === 'guitar'
              ? <GuitarNeck frets={current.frets} fingers={current.fingers} rootPc={rootPc} flats={preferFlats} strumSignal={strumSignal} />
              : <PianoKeys midiNotes={current.midiNotes} rootPc={rootPc} flats={preferFlats} strumSignal={strumSignal} />
          ) : (
            <p className="py-10 text-center text-[15px] text-content-muted">No hay una digitación cómoda para este acorde.</p>
          )}
        </div>

        {shapes.length > 1 && (
          <div className="flex gap-1.5 overflow-x-auto px-5 pb-4 pt-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="radiogroup" aria-label="Formas del acorde">
            {shapes.map((shape, index) => (
              <button key={`chip-${instrument}-${index}`} type="button" role="radio" aria-checked={index === selected} onClick={() => setSelected(index)} className={pill(index === selected)}>
                {index === 0 ? 'Recomendado' : shape.label}
              </button>
            ))}
          </div>
        )}
        <p className="border-t border-[#E5E8EE] px-5 py-2.5 text-[13px] text-content-muted dark:border-white/10">
          {instrument === 'guitar' ? 'Toca una cuerda para oírla.' : 'Toca una tecla para oírla.'}
        </p>
      </section>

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
        <div className="mb-6 px-1">
          <div className="flex flex-wrap items-center gap-1.5" aria-label={`Acordes del tono de ${pretty(root)}`}>
            <span className="mr-1 w-full text-[13px] uppercase tracking-[0.02em] text-content-muted md:w-auto">Tono de {pretty(root)}</span>
            {keyChords.map(({ degree, chord: keyChord }) => (
              <button key={degree} type="button" onClick={() => { setChord(keyChord); setTyped(''); }} className={pill(chord === keyChord)}>
                <span className="mr-1 text-[12px] !font-normal opacity-70">{degree}</span>{pretty(keyChord)}
              </button>
            ))}
          </div>
        </div>

        <h3 className={groupLabel}>Todas las formas</h3>
        {shapes.length ? (
          <div className={`grid gap-3 ${instrument === 'piano' ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3' : 'grid-cols-2 sm:grid-cols-3'}`}>
            {shapes.map((shape, index) => (
              <button
                type="button"
                key={`${instrument}-${index}`}
                aria-pressed={index === selected}
                onClick={() => {
                  setSelected(index);
                  stageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className={`ui-no-press flex flex-col rounded-2xl bg-white p-3 text-left !font-normal ring-2 transition-shadow dark:bg-[#1C1C1E] ${index === selected ? 'ring-action' : 'ring-transparent'}`}
              >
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
              </button>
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
