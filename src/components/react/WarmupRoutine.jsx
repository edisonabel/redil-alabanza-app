import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildPlaybackSourceCandidates } from '../../lib/audio-playback.js';
import { REPERTORIO_QUEUE_CHANGE_EVENT, getRepertorioQueueSnapshot, startRepertorioQueue } from '../../utils/repertorioPlayQueue';

// Rango sugerido por voz, en notas MIDI (Do4 = 60).
const VOICES = [
  { id: 'soprano', label: 'Soprano', low: 60, high: 81 },
  { id: 'contralto', label: 'Contralto', low: 53, high: 74 },
  { id: 'tenor', label: 'Tenor', low: 48, high: 69 },
  { id: 'bajo', label: 'Bajo', low: 40, high: 60 },
];
const VOICE_KEY = 'redil:calentamiento-voz';
const NAMES = ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'];
const BLACK = new Set([1, 3, 6, 8, 10]);
const noteName = (midi) => `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
const isBlack = (midi) => BLACK.has(midi % 12);

const formatTime = (sec) => {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  if (sec >= 3600) return `${Math.floor(sec / 3600)}:${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
};

// Un tono suave con algo de cuerpo de piano: rápido al atacar y se apaga solo.
const totalLabel = (sec) => {
  const min = Math.max(1, Math.round(sec / 60));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
};

let audioCtx = null;
const playTone = (midi) => {
  try {
    // En iPhone el audio de la página se calla con el modo silencio; así suena como música.
    if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback';
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const now = audioCtx.currentTime;
    const freq = 440 * 2 ** ((midi - 69) / 12);
    const out = audioCtx.createGain();
    out.gain.setValueAtTime(0.0001, now);
    out.gain.exponentialRampToValueAtTime(0.32, now + 0.012);
    out.gain.exponentialRampToValueAtTime(0.0001, now + 1.8);
    out.connect(audioCtx.destination);
    [[1, 'triangle', 1], [2, 'sine', 0.35], [3, 'sine', 0.12]].forEach(([mult, type, level]) => {
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = type;
      osc.frequency.value = freq * mult;
      g.gain.value = level;
      osc.connect(g).connect(out);
      osc.start(now);
      osc.stop(now + 1.9);
    });
  } catch {
    // Sin audio del navegador: el teclado sigue sirviendo de guía visual.
  }
};

function Keyboard({ voice, onKey, lit, mark = null }) {
  // Ventana: dos teclas blancas antes y después del rango de la voz.
  const keys = useMemo(() => {
    let start = voice.low;
    for (let whites = 0; whites < 2;) { start -= 1; if (!isBlack(start)) whites += 1; }
    let end = voice.high;
    for (let whites = 0; whites < 2;) { end += 1; if (!isBlack(end)) whites += 1; }
    const list = [];
    for (let m = start; m <= end; m += 1) list.push(m);
    return list;
  }, [voice]);
  const whites = keys.filter((m) => !isBlack(m));
  const width = 100 / whites.length;
  const inRange = (m) => m >= voice.low && m <= voice.high;

  return (
    <div className="relative h-[104px] select-none md:h-[132px]" role="group" aria-label={`Teclado: rango ${noteName(voice.low)} a ${noteName(voice.high)}`}>
      {whites.map((m, i) => (
        <button
          key={m}
          type="button"
          onPointerDown={(event) => { event.preventDefault(); onKey(m); }}
          aria-label={`Tocar ${noteName(m)}`}
          className={`ui-no-press absolute bottom-0 top-0 rounded-b-[6px] border-r border-[#111318] transition-colors duration-150 ${
            lit === m ? '!bg-action' : mark === m ? 'bg-[#FFC65C]' : inRange(m) ? 'bg-[#DCE7FF]' : 'bg-white/90'
          }`}
          style={{ left: `${i * width}%`, width: `${width}%` }}
        >
          {(m % 12 === 0 || mark === m) && (
            <span className={`absolute inset-x-0 bottom-1.5 text-center text-[9px] !font-semibold md:text-[10px] ${lit === m ? 'text-white' : mark === m ? 'text-[#5B3A00]' : 'text-[#6E6E73]'}`}>
              {noteName(m)}
            </span>
          )}
        </button>
      ))}
      {keys.filter(isBlack).map((m) => {
        const whiteIndex = whites.findIndex((w) => w > m);
        return (
          <button
            key={m}
            type="button"
            onPointerDown={(event) => { event.preventDefault(); onKey(m); }}
            aria-label={`Tocar ${noteName(m)}`}
            className={`ui-no-press absolute top-0 z-10 h-[60%] rounded-b-[5px] transition-colors duration-150 ${
              lit === m ? '!bg-action' : mark === m ? 'bg-[#E89B12]' : inRange(m) ? 'bg-[#2F4E8F]' : 'bg-[#0B0C0F]'
            }`}
            style={{ left: `${whiteIndex * width - width * 0.31}%`, width: `${width * 0.62}%` }}
          />
        );
      })}
    </div>
  );
}

const CATEGORIES = [
  'Calentamiento vocal',
  'Técnica y extensión',
  'Piano para practicar',
  'Agilidad y estilo',
  'Aplicación e improvisación',
  'Cierre y relajación',
];

// Rutinas: de suave a exigente y siempre terminan relajando. Segundos de presupuesto por categoría.
const ROUTINES = [
  { id: 'r5', minutes: 5, label: 'Rápida', plan: [['Calentamiento vocal', 220], ['Cierre y relajación', 90]] },
  { id: 'r10', minutes: 10, label: 'Antes del ensayo', plan: [['Calentamiento vocal', 300], ['Técnica y extensión', 240], ['Cierre y relajación', 90]] },
  { id: 'r15', minutes: 15, label: 'Completa', plan: [['Calentamiento vocal', 330], ['Técnica y extensión', 270], ['Agilidad y estilo', 210], ['Cierre y relajación', 90]] },
];

const buildRoutine = (routine, exercises) => {
  const target = routine.minutes * 60;
  const picked = [];
  let total = 0;
  routine.plan.forEach(([category, budget]) => {
    const pool = exercises.filter((item) => item.categoria === category);
    let used = 0;
    pool.forEach((item) => {
      if (used + item.segundos <= budget + 45 && total + item.segundos <= target + 60) {
        picked.push(item);
        used += item.segundos;
        total += item.segundos;
      }
    });
    if (used === 0 && pool.length) {
      const shortest = [...pool].sort((a, b) => a.segundos - b.segundos)[0];
      if (total + shortest.segundos <= target + 90) {
        picked.push(shortest);
        total += shortest.segundos;
      }
    }
  });
  // El cierre va al final aunque algún otro haya entrado después.
  const closing = picked.filter((item) => item.categoria === 'Cierre y relajación');
  const body = picked.filter((item) => item.categoria !== 'Cierre y relajación');
  const list = [...body, ...closing];
  return { ...routine, items: list, total: list.reduce((sum, item) => sum + item.segundos, 0) };
};

// "Si♭2" → MIDI. "Libre" o vacío → null.
const NOTE_BASE = { Do: 0, Re: 2, Mi: 4, Fa: 5, Sol: 7, La: 9, Si: 11 };
const parseNote = (text) => {
  const match = /^(Do|Re|Mi|Fa|Sol|La|Si)([#♯b♭]?)(-?\d)$/.exec(String(text || '').trim());
  if (!match) return null;
  const accidental = match[2] === '#' || match[2] === '♯' ? 1 : match[2] ? -1 : 0;
  return (Number(match[3]) + 1) * 12 + NOTE_BASE[match[1]] + accidental;
};
// Misma nota, en la octava que le queda cómoda a la voz elegida.
const noteForVoice = (midi, voice) => {
  if (midi == null) return null;
  let best = null;
  for (let k = -4; k <= 4; k += 1) {
    const candidate = midi + 12 * k;
    if (candidate >= voice.low && candidate <= voice.high && (best == null || Math.abs(candidate - midi) < Math.abs(best - midi))) best = candidate;
  }
  return best ?? Math.min(voice.high, Math.max(voice.low, midi));
};

// Lista de filas: una columna y, en pantallas anchas, dos con línea entre filas y al centro.
const LIST_CLASS = 'overflow-hidden rounded-2xl bg-white dark:bg-[#1C1C1E] max-xl:divide-y max-xl:divide-[#E5E8EE] max-xl:dark:divide-white/10 xl:grid xl:grid-cols-2 xl:[&>*]:border-t xl:[&>*]:border-[#E5E8EE] xl:dark:[&>*]:border-white/10 xl:[&>*:nth-child(-n+2)]:border-t-0 xl:[&>*:nth-child(even)]:border-l xl:[&>*:last-child:nth-child(odd)]:col-span-2';

const normalize = (value) => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function EqBars() {
  return (
    <span className="flex h-4 w-6 shrink-0 items-end justify-center gap-[3px]" aria-hidden="true">
      {[0, 1, 2].map((bar) => (
        <span key={bar} className="warmup-eq w-[3px] rounded-full bg-action" style={{ animationDelay: `${bar * 0.15}s` }} />
      ))}
    </span>
  );
}

const Icon = {
  play: (size = 22) => <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" fill="currentColor" /></svg>,
  pause: (size = 22) => <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4.5" width="4" height="15" rx="1" fill="currentColor" /><rect x="14" y="4.5" width="4" height="15" rx="1" fill="currentColor" /></svg>,
  prev: <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h2v14H6zM20 5v14L9 12z" fill="currentColor" /></svg>,
  next: <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M16 5h2v14h-2zM4 5v14l11-7z" fill="currentColor" /></svg>,
  search: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>,
  note: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></svg>,
};

/**
 * @param {{
 *   exercises?: Array<{ id: string; titulo: string; link: string; orden: number; activo: boolean; categoria: string; objetivo: string; nota: string; segundos: number }>,
 *   lessons?: Array<{ id: string; titulo: string; link: string; orden: number; activo: boolean; categoria: string; objetivo: string; resumen: string; nota: string; segundos: number }>,
 *   classes?: Array<{ id: string; titulo: string; link: string }>,
 *   inactiveCount?: number,
 *   inactiveLessonCount?: number,
 * }} props
 */
export default function WarmupRoutine({ exercises = [], lessons = [], classes = [], inactiveCount = 0, inactiveLessonCount = 0 }) {
  const [voiceId, setVoiceId] = useState('tenor');
  const [lit, setLit] = useState(null);
  const [category, setCategory] = useState('Todos');
  const [query, setQuery] = useState('');
  const [routineId, setRoutineId] = useState('r10');
  const [currentId, setCurrentId] = useState('');
  const [focusId, setFocusId] = useState('');
  const [playing, setPlaying] = useState(false);
  const [classDurations, setClassDurations] = useState({});
  const litTimer = useRef(0);

  const voice = VOICES.find((v) => v.id === voiceId) || VOICES[2];
  const routines = useMemo(() => ROUTINES.map((routine) => buildRoutine(routine, exercises)).filter((routine) => routine.items.length), [exercises]);
  const routine = routines.find((item) => item.id === routineId) || routines[0];
  const byId = useMemo(() => new Map([...exercises, ...lessons, ...classes].map((item) => [item.id, item])), [exercises, lessons, classes]);
  const [openSummary, setOpenSummary] = useState('');

  const focus = byId.get(currentId) || byId.get(focusId) || null;
  const focusNote = focus && 'nota' in focus ? noteForVoice(parseNote(focus.nota), voice) : null;

  useEffect(() => {
    const saved = localStorage.getItem(VOICE_KEY);
    if (VOICES.some((v) => v.id === saved)) setVoiceId(saved);
  }, []);

  // Qué suena: lo dice la cola del reproductor global; si suena o está en pausa, su <audio>.
  useEffect(() => {
    const sync = () => {
      const snapshot = getRepertorioQueueSnapshot();
      setCurrentId(snapshot.active && byId.has(snapshot.currentId) ? snapshot.currentId : '');
    };
    const audio = document.getElementById('mp3Audio');
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    sync();
    setPlaying(Boolean(audio && !audio.paused));
    window.addEventListener(REPERTORIO_QUEUE_CHANGE_EVENT, sync);
    audio?.addEventListener('play', onPlay);
    audio?.addEventListener('pause', onPause);
    audio?.addEventListener('ended', onPause);
    return () => {
      window.removeEventListener(REPERTORIO_QUEUE_CHANGE_EVENT, sync);
      audio?.removeEventListener('play', onPlay);
      audio?.removeEventListener('pause', onPause);
      audio?.removeEventListener('ended', onPause);
    };
  }, [byId]);

  // Las clases completas no traen duración: se lee del audio, una a la vez.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (const item of classes) {
        if (cancelled) break;
        const [url] = buildPlaybackSourceCandidates(item.link, { origin: window.location.origin });
        if (!url) continue;
        const sec = await new Promise((resolve) => {
          const probe = new Audio();
          probe.preload = 'metadata';
          const done = (value) => { probe.removeAttribute('src'); probe.load(); resolve(value); };
          probe.onloadedmetadata = () => done(Number.isFinite(probe.duration) ? probe.duration : 0);
          probe.onerror = () => done(0);
          setTimeout(() => done(0), 8000);
          probe.src = url;
        });
        if (!cancelled && sec > 0) setClassDurations((prev) => ({ ...prev, [item.id]: sec }));
      }
    })();
    return () => { cancelled = true; };
  }, [classes]);

  const pickVoice = (id) => {
    setVoiceId(id);
    localStorage.setItem(VOICE_KEY, id);
  };

  const pressKey = useCallback((midi) => {
    playTone(midi);
    setLit(midi);
    clearTimeout(litTimer.current);
    litTimer.current = setTimeout(() => setLit(null), 260);
  }, []);

  const playList = useCallback((list, startId = '') => {
    const items = list.filter((item) => item?.link);
    if (!items.length) return;
    // Sin await: en iPhone, esperar antes de play() hace que Safari ya no lo cuente como un toque y no suene.
    Promise.resolve(window.__REDIL_AUTH_MANAGER__?.ensureServerSession?.()).catch(() => {});
    setFocusId(startId || items[0].id);
    startRepertorioQueue(items.map((item) => ({
      id: item.id,
      url: item.link,
      title: item.titulo,
      artist: item.categoria || 'Clase completa',
    })), { startId, trackPlays: false });
  }, []);

  const playOne = (item) => playList([item], item.id);

  const togglePlayback = () => {
    const audio = document.getElementById('mp3Audio');
    if (currentId && audio) {
      if (audio.paused) audio.play().catch(() => {});
      else audio.pause();
      return;
    }
    if (focus) playOne(focus);
    else if (routine) playList(routine.items);
  };

  const step = (direction) => window.dispatchEvent(new CustomEvent('redil:pro-player-queue-command', { detail: { direction } }));

  const filtered = useMemo(() => {
    const q = normalize(query.trim());
    return exercises.filter((item) => (category === 'Todos' || item.categoria === category)
      && (!q || normalize(`${item.titulo} ${item.objetivo} ${item.categoria}`).includes(q)));
  }, [exercises, category, query]);

  const sections = useMemo(() => {
    if (query.trim() || category !== 'Todos') return [{ title: category === 'Todos' ? 'Resultados' : category, items: filtered }];
    return CATEGORIES.map((title) => ({ title, items: filtered.filter((item) => item.categoria === title) })).filter((section) => section.items.length);
  }, [filtered, category, query]);

  const isCurrent = (id) => id === currentId;

  const row = (item, number) => {
    const note = noteForVoice(parseNote(item.nota), voice);
    const current = isCurrent(item.id);
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => (current ? togglePlayback() : playOne(item))}
        className="ui-no-press flex min-h-[64px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-[#F5F7FB] dark:hover:bg-white/[0.04]"
      >
        <span className="flex w-6 shrink-0 justify-center">
          {current && playing ? <EqBars /> : <span className={`text-[15px] !font-semibold tabular-nums ${current ? 'text-action' : 'text-content-muted'}`}>{number}</span>}
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block text-[17px] !font-semibold leading-[22px] ${current ? 'text-action' : 'text-content'}`}>{item.titulo}</span>
          {item.objetivo ? <span className="line-clamp-2 text-[13px] !font-normal leading-[18px] text-content-muted">{item.objetivo}</span> : null}
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <span className="text-[13px] !font-normal tabular-nums text-content-muted">{formatTime(item.segundos)}</span>
          {note != null ? (
            <span className="rounded-md bg-[#FFF1D6] px-1.5 py-0.5 text-[11px] !font-bold text-[#8A5A00] dark:bg-[#FFC65C]/15 dark:text-[#FFC65C]">{noteName(note)}</span>
          ) : item.nota === 'Libre' ? (
            <span className="rounded-md bg-[#EEF1F6] px-1.5 py-0.5 text-[11px] !font-bold text-content-muted dark:bg-white/[0.08]">Libre</span>
          ) : null}
        </span>
      </button>
    );
  };

  return (
    <div className="grid grid-cols-1 gap-x-8 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] [&>*]:min-w-0">
      {(inactiveCount > 0 || inactiveLessonCount > 0) && (
        <p className="mb-3 rounded-2xl bg-[#FFF3E0] px-4 py-3 text-[13px] leading-5 text-[#8A4B00] dark:bg-amber-500/15 dark:text-amber-200 lg:col-span-2 lg:mb-5">
          <strong>Vista previa:</strong> {[inactiveCount > 0 && `${inactiveCount} ejercicios`, inactiveLessonCount > 0 && `${inactiveLessonCount} lecciones de Aprende`].filter(Boolean).join(' y ')} aún no se publican y solo los administradores pueden verlos.
        </p>
      )}

      <div className={routines.length ? '' : 'lg:col-span-2'}>
        <section className="overflow-hidden rounded-3xl bg-[#111318] text-white dark:bg-[#1C1C1E]">
          <div className="flex items-center justify-between gap-3 px-5 pt-4">
            <span className="shrink-0 rounded-full bg-white/10 px-2.5 py-1 text-[12px] font-semibold">
              {focus ? (focus.categoria || 'Clase completa') : `Piano · ${voice.label}`}
            </span>
            <span className="truncate text-[12px] text-white/50">
              {focusNote != null ? 'En dorado, la nota para empezar' : 'Toca una tecla para oír la nota'}
            </span>
          </div>
          <div className="px-3 pt-3">
            <Keyboard voice={voice} onKey={pressKey} lit={lit} mark={focusNote} />
          </div>
          <div className="px-5 pb-5 pt-4">
            <p className="line-clamp-2 text-[22px] font-extrabold leading-[27px] tracking-[-0.02em]">{focus ? focus.titulo : `Rutina de ${routine?.minutes || 10} minutos`}</p>
            <p className="mt-0.5 line-clamp-2 min-h-[40px] text-[15px] leading-5 text-white/60">
              {focus?.objetivo || (focus ? 'Clase completa del profesor.' : `Toca ▶ para empezar. Rango de ${voice.label.toLowerCase()}: ${noteName(voice.low)} – ${noteName(voice.high)}.`)}
            </p>
            <div className="mt-4 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => pressKey(focusNote ?? voice.low)}
                className="ui-no-press mr-auto flex h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-white/10 px-3.5 text-[15px] !font-semibold text-white transition-colors hover:bg-white/15 disabled:opacity-40"
              >
                {Icon.note}
                <span>Oír {noteName(focusNote ?? voice.low)}</span>
              </button>
              <button type="button" onClick={() => step('previous')} disabled={!currentId} aria-label="Ejercicio anterior" className="ui-no-press flex h-11 w-10 shrink-0 items-center justify-center rounded-full text-white disabled:opacity-30">{Icon.prev}</button>
              <button type="button" onClick={togglePlayback} aria-label={currentId && playing ? 'Pausar' : 'Reproducir'} className="ui-no-press flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full bg-white text-[#111318]">
                {currentId && playing ? Icon.pause(24) : Icon.play(24)}
              </button>
              <button type="button" onClick={() => step('next')} disabled={!currentId} aria-label="Ejercicio siguiente" className="ui-no-press flex h-11 w-10 shrink-0 items-center justify-center rounded-full text-white disabled:opacity-30">{Icon.next}</button>
            </div>
          </div>
        </section>

        <p className="mb-2 mt-6 px-4 text-[13px] uppercase tracking-[0.02em] text-content-muted">Tu voz</p>
        <div className="grid h-9 grid-cols-4 gap-0.5 rounded-[10px] bg-[#E3E7EE] p-0.5 dark:bg-white/[0.08]" role="tablist" aria-label="Tu voz">
          {VOICES.map((v) => (
            <button
              key={v.id}
              type="button"
              role="tab"
              aria-selected={v.id === voiceId}
              onClick={() => pickVoice(v.id)}
              className={`ui-no-press rounded-lg text-[13px] transition-colors ${v.id === voiceId ? '!font-bold bg-white text-content shadow-[0_1px_3px_rgba(0,0,0,0.12)] dark:bg-white/[0.16]' : '!font-semibold text-content-muted'}`}
            >
              {v.label}
            </button>
          ))}
        </div>
        <p className="mt-2 px-4 text-[13px] leading-5 text-content-muted">La nota inicial de cada ejercicio se pasa a la octava de tu voz.</p>
      </div>

      {/* En computador, la rutina va a la derecha del piano y todos los ejercicios abajo, a lo ancho. */}
      {routines.length > 0 && routine && (
        <div>
          <p className="mb-2 mt-6 px-4 text-[13px] uppercase tracking-[0.02em] text-content-muted lg:mt-0">Rutinas</p>
          <div className="grid grid-cols-3 gap-2">
            {routines.map((item) => {
              const active = item.id === routine.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setRoutineId(item.id)}
                  aria-pressed={active}
                  className={`ui-no-press rounded-2xl p-3 text-left transition-colors ${active ? 'bg-action text-white' : 'bg-white text-content dark:bg-[#1C1C1E]'}`}
                >
                  <span className="block text-[26px] !font-extrabold leading-none tracking-[-0.02em]">{item.minutes}<span className="ml-0.5 text-[15px] !font-bold">min</span></span>
                  <span className={`mt-1.5 block truncate text-[13px] !font-semibold ${active ? 'text-white/85' : 'text-content-muted'}`}>{item.label}</span>
                </button>
              );
            })}
          </div>
          <div className="mt-2 divide-y divide-[#E5E8EE] overflow-hidden rounded-2xl bg-white dark:divide-white/10 dark:bg-[#1C1C1E]">
            <button
              type="button"
              onClick={() => playList(routine.items)}
              className="ui-no-press flex min-h-[56px] w-full items-center gap-3 px-4 text-left text-action transition-colors hover:bg-[#F5F7FB] dark:hover:bg-white/[0.04]"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-action text-white">{Icon.play(16)}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[17px] !font-semibold">Empezar rutina</span>
                <span className="block text-[13px] !font-normal text-content-muted">{routine.items.length} ejercicios · {formatTime(routine.total)} reales</span>
              </span>
            </button>
            {routine.items.map((item, i) => row(item, i + 1))}
          </div>
        </div>
      )}

      <div className="lg:col-span-2">
        <p className="mb-2 mt-6 px-4 text-[13px] uppercase tracking-[0.02em] text-content-muted lg:mt-10">Ejercicios · {exercises.length}</p>
        <div className="xl:flex xl:items-start xl:gap-3">
          <label className="flex h-9 items-center gap-2 rounded-[10px] bg-[#E3E7EE] px-3 text-content-muted dark:bg-white/[0.08] xl:w-80 xl:shrink-0">
            {Icon.search}
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar ejercicio"
              aria-label="Buscar ejercicio"
              className="min-w-0 flex-1 bg-transparent text-[17px] text-content outline-none placeholder:text-content-muted"
            />
          </label>
          <div className="-mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0 xl:mt-0 xl:min-w-0 xl:flex-1 xl:flex-wrap [&::-webkit-scrollbar]:hidden">
            {['Todos', ...CATEGORIES].filter((name) => name === 'Todos' || exercises.some((item) => item.categoria === name)).map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={category === name}
                onClick={() => setCategory(name)}
                className={`ui-no-press h-9 shrink-0 rounded-full px-4 text-[15px] !font-semibold transition-colors ${category === name ? 'bg-action text-white' : 'bg-white text-content dark:bg-[#1C1C1E]'}`}
              >
                {name}
              </button>
            ))}
          </div>
        </div>

        {sections.length === 0 || filtered.length === 0 ? (
          <div className="mt-4 rounded-2xl bg-white px-4 py-7 text-center dark:bg-[#1C1C1E]">
            <p className="text-[17px] font-semibold text-content">Sin resultados</p>
            <p className="mt-1 text-[15px] text-content-muted">{exercises.length ? 'Prueba con otra palabra o categoría.' : 'Aún no hay ejercicios cortos publicados.'}</p>
          </div>
        ) : sections.map((section) => (
          <div key={section.title}>
            <p className="mb-2 mt-6 flex justify-between gap-3 px-4 text-[13px] uppercase tracking-[0.02em] text-content-muted">
              <span className="truncate">{section.title}</span>
              <span className="shrink-0 normal-case">{section.items.length} · {totalLabel(section.items.reduce((sum, item) => sum + item.segundos, 0))}</span>
            </p>
            <div className={LIST_CLASS}>
              {section.items.map((item, i) => row(item, i + 1))}
            </div>
          </div>
        ))}

        {lessons.length > 0 && (
          <>
            <p className="mb-2 mt-8 flex justify-between gap-3 px-4 text-[13px] uppercase tracking-[0.02em] text-content-muted">
              <span>Aprende</span>
              <span className="shrink-0 normal-case">{lessons.length} · {totalLabel(lessons.reduce((sum, item) => sum + item.segundos, 0))}</span>
            </p>
            <div className={LIST_CLASS}>
              {lessons.map((item) => {
                const current = isCurrent(item.id);
                const open = openSummary === item.id;
                const title = item.titulo.replace(/^Aprende:\s*/i, '');
                return (
                  <div key={item.id}>
                    <div className="flex min-h-[64px] items-start gap-3 px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => (current ? togglePlayback() : playList(lessons, item.id))}
                        aria-label={current && playing ? `Pausar ${title}` : `Escuchar ${title}`}
                        className="ui-no-press mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EEF3FF] text-action dark:bg-white/[0.08]"
                      >
                        {current && playing ? Icon.pause(16) : Icon.play(16)}
                      </button>
                      <button
                        type="button"
                        onClick={() => setOpenSummary(open ? '' : item.id)}
                        aria-expanded={open}
                        className="ui-no-press min-w-0 flex-1 text-left"
                      >
                        <span className={`block text-[17px] !font-semibold leading-[22px] first-letter:uppercase ${current ? 'text-action' : 'text-content'}`}>{title}</span>
                        <span className="mt-0.5 block text-[13px] !font-normal leading-[18px] text-content-muted">{item.objetivo}</span>
                        <span className="mt-1 flex items-center gap-2">
                          <span className="flex items-center gap-1 text-[13px] !font-semibold text-action">
                            {open ? 'Ocultar resumen' : 'Ver resumen'}
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className={`transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                          </span>
                          {!item.activo && <span className="rounded-md bg-[#FFF3E0] px-1.5 py-0.5 text-[11px] !font-bold text-[#B4610E] dark:bg-amber-500/15 dark:text-amber-200">Inactiva</span>}
                        </span>
                      </button>
                      <span className="mt-0.5 shrink-0 text-[13px] tabular-nums text-content-muted">{formatTime(item.segundos)}</span>
                    </div>
                    {open && item.resumen && (
                      <p className="px-4 pb-3 pl-[60px] text-[15px] leading-[21px] text-content">{item.resumen}</p>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="mt-2 px-4 text-[13px] leading-5 text-content-muted">Explicaciones cortas del profesor. Al terminar una, sigue la siguiente.</p>
          </>
        )}

        {classes.length > 0 && (
          <>
            <p className="mb-2 mt-8 px-4 text-[13px] uppercase tracking-[0.02em] text-content-muted">Clases completas</p>
            <div className={LIST_CLASS}>
              {classes.map((item) => {
                const current = isCurrent(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => (current ? togglePlayback() : playOne(item))}
                    className="ui-no-press flex min-h-[52px] w-full items-center gap-3 px-4 text-left transition-colors hover:bg-[#F5F7FB] dark:hover:bg-white/[0.04]"
                  >
                    <span className="flex w-6 shrink-0 justify-center text-action">{current && playing ? <EqBars /> : Icon.play(16)}</span>
                    <span className={`min-w-0 flex-1 truncate text-[17px] !font-normal ${current ? 'text-action' : 'text-content'}`}>{item.titulo}</span>
                    <span className="shrink-0 text-[15px] !font-normal tabular-nums text-content-muted">{classDurations[item.id] ? formatTime(classDurations[item.id]) : ''}</span>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 px-4 text-[13px] leading-5 text-content-muted">Las lecciones originales, completas, por si quieres seguirlas de principio a fin.</p>
          </>
        )}
      </div>
    </div>
  );
}
