import { useEffect, useMemo, useRef, useState } from 'react';

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const SPANISH = ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'];
const FRIENDLY = new Set(['C', 'G', 'D', 'A', 'E']); // formas abiertas cómodas (CAGED)
const MAX_FRET = 7;
const FRETS_SHOWN = 9;
const INLAYS = new Set([3, 5, 7, 9]);
const pretty = (note) => note.replace('#', '♯');

// Acordes principales de una tonalidad mayor: I, IV, V y vi.
const keyChords = (rootIndex) => [
  NOTES[rootIndex],
  NOTES[(rootIndex + 5) % 12],
  NOTES[(rootIndex + 7) % 12],
  `${NOTES[(rootIndex + 9) % 12]}m`,
];

export default function CapoTool() {
  const [tone, setTone] = useState('G');
  const toneIndex = NOTES.indexOf(tone);

  const options = useMemo(() => Array.from({ length: MAX_FRET + 1 }, (_, fret) => {
    const shapeIndex = (toneIndex - fret + 12) % 12;
    return { fret, shapeIndex, shape: NOTES[shapeIndex], friendly: FRIENDLY.has(NOTES[shapeIndex]) };
  }), [toneIndex]);

  const firstFriendly = options.find((o) => o.friendly)?.fret ?? 0;
  const [fret, setFret] = useState(firstFriendly);

  // Al cambiar de tono, se propone la primera posición cómoda.
  useEffect(() => { setFret(firstFriendly); }, [tone]); // eslint-disable-line react-hooks/exhaustive-deps

  // En el teléfono los tonos se deslizan: dejar a la vista el elegido.
  const tonesRef = useRef(null);
  useEffect(() => {
    const row = tonesRef.current;
    const chip = row?.querySelector('[aria-checked="true"]');
    if (!row || !chip || row.scrollWidth <= row.clientWidth) return;
    row.scrollTo({ left: chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2, behavior: 'smooth' });
  }, [tone]);

  const current = options[fret];
  const plays = keyChords(current.shapeIndex);
  const sounds = keyChords(toneIndex);

  return (
    <div className="pb-32 md:pb-12">
      <p className="mb-2 mt-2 px-4 text-[13px] uppercase tracking-[0.02em] text-content-muted">Tono original de la canción</p>
      <div ref={tonesRef} className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0 [&::-webkit-scrollbar]:hidden" role="radiogroup" aria-label="Tono original">
        {NOTES.map((note, i) => (
          <button
            key={note}
            type="button"
            role="radio"
            aria-checked={note === tone}
            onClick={() => setTone(note)}
            className={`ui-no-press h-[38px] shrink-0 whitespace-nowrap rounded-full px-3.5 text-[14px] !font-bold transition-colors ${note === tone ? 'bg-action text-white' : 'bg-white text-content hover:bg-[#EEF1F6] dark:bg-[#1C1C1E] dark:hover:bg-white/[0.08]'}`}
          >
            {pretty(note)} <span className="!font-normal opacity-70">{SPANISH[i]}</span>
          </button>
        ))}
      </div>

      <div className="grid gap-x-8 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] md:items-start [&>*]:min-w-0">
        <section className="mt-4 rounded-3xl bg-white px-[18px] py-5 dark:bg-[#1C1C1E]">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-[34px] font-extrabold leading-tight tracking-[-0.03em] text-content">{fret === 0 ? 'Sin capo' : `Traste ${fret}`}</p>
              <p className="mt-0.5 text-[15px] text-content-muted">Tocas en forma de <b className="font-semibold text-content">{pretty(current.shape)}</b></p>
            </div>
            <div className="flex h-9 shrink-0 overflow-hidden rounded-[10px] bg-[#EEF1F6] dark:bg-white/[0.08]">
              <button type="button" aria-label="Bajar capo" disabled={fret === 0} onClick={() => setFret((f) => Math.max(0, f - 1))} className="ui-no-press flex w-12 items-center justify-center text-content disabled:opacity-30">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M5 12h14" /></svg>
              </button>
              <span className="my-2 w-px bg-[#D3D8E0] dark:bg-white/15" />
              <button type="button" aria-label="Subir capo" disabled={fret === MAX_FRET} onClick={() => setFret((f) => Math.min(MAX_FRET, f + 1))} className="ui-no-press flex w-12 items-center justify-center text-content disabled:opacity-30">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
              </button>
            </div>
          </div>

          <div className="capo-board relative mt-[18px] flex h-[72px] overflow-hidden rounded-xl md:h-[88px]" aria-hidden="true">
            <span className="capo-nut w-2.5" />
            {Array.from({ length: FRETS_SHOWN }, (_, i) => {
              const n = i + 1;
              return (
                <span key={n} className="capo-fret relative flex-1">
                  {INLAYS.has(n) && <span className="capo-inlay absolute left-1/2 top-1/2 -ml-1 -mt-1 h-2 w-2 rounded-full" />}
                  {n === fret && <span className="absolute bottom-1 right-1 top-1 z-10 w-3 rounded-md bg-action shadow-[0_2px_6px_rgba(23,95,230,0.45)] transition-all" />}
                  <span className="absolute bottom-0.5 left-0 right-0 text-center text-[9px] font-semibold text-[#9C907C]">{INLAYS.has(n) ? n : ''}</span>
                </span>
              );
            })}
            {[12, 22, 32, 42, 52, 62].map((top, i) => (
              <span key={top} className="capo-string absolute left-0 right-0" style={{ top: `${(top / 72) * 100}%`, borderTopWidth: i < 2 ? 1 : i < 4 ? 1.5 : 2 }} />
            ))}
          </div>

          <div className="mt-[18px] grid grid-cols-[64px_1fr] items-center gap-x-2 gap-y-2.5">
            <span className="text-[13px] font-semibold text-content-muted">Tocas</span>
            <span className="flex flex-wrap gap-1.5">
              {plays.map((c) => <span key={c} className="flex h-[30px] items-center rounded-full bg-[#EEF1F6] px-3 text-[14px] font-bold text-content dark:bg-white/[0.08]">{pretty(c)}</span>)}
            </span>
            <span className="text-[13px] font-semibold text-content-muted">Suena</span>
            <span className="flex flex-wrap gap-1.5">
              {sounds.map((c) => <span key={c} className="flex h-[30px] items-center rounded-full bg-[#EAF1FF] px-3 text-[14px] font-bold text-action dark:bg-action/20">{pretty(c)}</span>)}
            </span>
          </div>
        </section>

        <div>
          <p className="mb-2 mt-6 px-4 text-[13px] uppercase tracking-[0.02em] text-content-muted md:mt-4">Posiciones cómodas</p>
          <div className="divide-y divide-[#E5E8EE] overflow-hidden rounded-2xl bg-white dark:divide-white/10 dark:bg-[#1C1C1E]">
            {options.map((o) => (
              <button
                key={o.fret}
                type="button"
                onClick={() => setFret(o.fret)}
                aria-pressed={o.fret === fret}
                className="ui-no-press flex min-h-[56px] w-full items-center gap-3 px-4 text-left transition-colors hover:bg-[#F5F7FB] dark:hover:bg-white/[0.04]"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-[17px] !font-normal text-content">{o.fret === 0 ? 'Sin capo' : `Traste ${o.fret}`}</span>
                  <span className="block text-[13px] !font-normal text-content-muted">Forma de {pretty(o.shape)}</span>
                </span>
                {o.friendly && (
                  <span className="flex h-[22px] items-center rounded-md bg-[#E2F6EA] px-2 text-[10px] font-extrabold tracking-[0.06em] text-[#1F7A4D] dark:bg-[#1F7A4D]/25 dark:text-[#6FD39C]">RECOMENDADO</span>
                )}
                <span className="flex w-[22px] text-action">
                  {o.fret === fret && (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7" /></svg>
                  )}
                </span>
              </button>
            ))}
          </div>
          <p className="mt-2 px-4 text-[13px] leading-5 text-content-muted">Recomendadas: formas abiertas de guitarra acústica (C, A, G, E, D).</p>
        </div>
      </div>
    </div>
  );
}
