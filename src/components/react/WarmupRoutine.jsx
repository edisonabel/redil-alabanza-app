import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildPlaybackSourceCandidates, getAudioCrossOrigin } from '../../lib/audio-playback.js';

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

function Keyboard({ voice, onKey, lit }) {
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
            lit === m ? '!bg-action' : inRange(m) ? 'bg-[#DCE7FF]' : 'bg-white/90'
          }`}
          style={{ left: `${i * width}%`, width: `${width}%` }}
        >
          {m % 12 === 0 && (
            <span className={`absolute inset-x-0 bottom-1.5 text-center text-[9px] !font-semibold md:text-[10px] ${lit === m ? 'text-white' : 'text-[#6E6E73]'}`}>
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
              lit === m ? '!bg-action' : inRange(m) ? 'bg-[#2F4E8F]' : 'bg-[#0B0C0F]'
            }`}
            style={{ left: `${whiteIndex * width - width * 0.31}%`, width: `${width * 0.62}%` }}
          />
        );
      })}
    </div>
  );
}

/** @param {{ items?: Array<{ id: string; titulo: string; link: string }> }} props */
export default function WarmupRoutine({ items = [] }) {
  const [voiceId, setVoiceId] = useState('tenor');
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [durations, setDurations] = useState({});
  const [lit, setLit] = useState(null);
  const audioRef = useRef(null);
  const candidatesRef = useRef({ list: [], at: 0 });
  const autoPlayRef = useRef(false);
  const litTimer = useRef(0);

  const voice = VOICES.find((v) => v.id === voiceId) || VOICES[2];
  const current = items[index];
  const duration = durations[index] || 0;

  useEffect(() => {
    const saved = localStorage.getItem(VOICE_KEY);
    if (VOICES.some((v) => v.id === saved)) setVoiceId(saved);
  }, []);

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

  // Duraciones: se leen del propio audio, uno a la vez, sin descargar el archivo completo.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (let i = 0; i < items.length && !cancelled; i += 1) {
        const [url] = buildPlaybackSourceCandidates(items[i].link, { origin: window.location.origin });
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
        if (!cancelled && sec > 0) setDurations((prev) => ({ ...prev, [i]: sec }));
      }
    })();
    return () => { cancelled = true; };
  }, [items]);

  const loadIndex = useCallback((next, autoPlay) => {
    const audio = audioRef.current;
    const item = items[next];
    if (!audio || !item) return;
    const list = buildPlaybackSourceCandidates(item.link, { origin: window.location.origin });
    candidatesRef.current = { list, at: 0 };
    autoPlayRef.current = autoPlay;
    setIndex(next);
    setTime(0);
    const url = list[0];
    if (!url) return;
    const cross = getAudioCrossOrigin(url);
    if (cross) audio.crossOrigin = cross; else audio.removeAttribute('crossorigin');
    audio.src = url;
    audio.load();
  }, [items]);

  const start = useCallback(async (next = index) => {
    // Este reproductor manda en esta página: se cierra el reproductor general.
    window.__REDIL_PRO_PLAYER__?.close?.();
    try { await window.__REDIL_AUTH_MANAGER__?.ensureServerSession?.(); } catch { /* sigue */ }
    const audio = audioRef.current;
    if (!audio) return;
    if (next !== index || !audio.src) loadIndex(next, true);
    else audio.play().catch(() => setPlaying(false));
  }, [index, loadIndex]);

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) audio.pause();
    else start(index);
  };

  const go = (delta) => {
    const next = Math.min(items.length - 1, Math.max(0, index + delta));
    if (next === index) return;
    if (playing) start(next); else loadIndex(next, false);
  };

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return undefined;
    const onCanPlay = () => {
      if (autoPlayRef.current) {
        autoPlayRef.current = false;
        audio.play().catch(() => setPlaying(false));
      }
    };
    const onError = () => {
      const ref = candidatesRef.current;
      if (ref.at + 1 < ref.list.length) {
        ref.at += 1;
        audio.src = ref.list[ref.at];
        audio.load();
      } else {
        setPlaying(false);
      }
    };
    const onEnded = () => {
      setPlaying(false);
      if (index + 1 < items.length) loadIndex(index + 1, true);
    };
    const onTime = () => setTime(audio.currentTime || 0);
    const onMeta = () => {
      const sec = audio.duration;
      if (Number.isFinite(sec) && sec > 0) setDurations((prev) => ({ ...prev, [index]: sec }));
    };
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    audio.addEventListener('canplay', onCanPlay);
    audio.addEventListener('error', onError);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('loadedmetadata', onMeta);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    return () => {
      audio.removeEventListener('canplay', onCanPlay);
      audio.removeEventListener('error', onError);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('loadedmetadata', onMeta);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
    };
  }, [index, items.length, loadIndex]);

  // Si se abre el reproductor general (otra canción), este se pausa.
  useEffect(() => {
    const onOther = () => audioRef.current?.pause();
    window.addEventListener('redil:pro-player-opened', onOther);
    return () => window.removeEventListener('redil:pro-player-opened', onOther);
  }, []);

  const seek = (event) => {
    const audio = audioRef.current;
    if (!audio || !duration) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * duration;
    setTime(audio.currentTime);
  };

  const totalSec = Object.values(durations).reduce((sum, sec) => sum + sec, 0);
  const allKnown = Object.keys(durations).length === items.length;
  const progress = duration ? Math.min(100, (time / duration) * 100) : 0;

  return (
    <div className="grid grid-cols-1 gap-x-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-start [&>*]:min-w-0">
      <audio ref={audioRef} preload="none" className="hidden" />

      <div className="md:sticky md:top-6">
        <section className="overflow-hidden rounded-3xl bg-[#111318] text-white dark:bg-[#1C1C1E]">
          <div className="flex items-center justify-between gap-3 px-[18px] pt-4">
            <span className="flex h-[26px] shrink-0 items-center rounded-full border border-white/25 bg-white/15 px-2.5 text-[12px] font-bold">
              Ejercicio {index + 1} de {items.length}
            </span>
            <span className="truncate text-[12px] text-white/60">Toca una tecla para oír la nota</span>
          </div>

          <div className="px-3 pt-4">
            <Keyboard voice={voice} onKey={pressKey} lit={lit} />
          </div>

          <div className="px-[18px] pb-4 pt-4">
            <div className="flex items-end gap-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[22px] font-extrabold tracking-[-0.02em]">{current?.titulo}</p>
                <p className="text-[14px] text-white/70">Rango de {voice.label.toLowerCase()}: {noteName(voice.low)} – {noteName(voice.high)}</p>
              </div>
              {playing && (
                <span className="mb-1.5 flex h-4 items-end gap-[3px]" aria-hidden="true">
                  {[0, 1, 2, 3].map((bar) => (
                    <span key={bar} className="warmup-eq w-[3px] rounded-full bg-action" style={{ animationDelay: `${bar * 0.15}s` }} />
                  ))}
                </span>
              )}
            </div>

            <div
              className="mt-3 h-4 cursor-pointer py-1.5"
              onClick={seek}
              role="slider"
              aria-label="Avance del ejercicio"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration)}
              aria-valuenow={Math.round(time)}
              tabIndex={0}
            >
              <div className="h-1 overflow-hidden rounded-full bg-white/25">
                <div className="h-full rounded-full bg-white transition-[width] duration-200" style={{ width: `${progress}%` }} />
              </div>
            </div>

            <div className="mt-1 flex items-center justify-between">
              <span className="w-[84px] whitespace-nowrap text-[12px] tabular-nums text-white/70">{formatTime(time)} / {formatTime(duration)}</span>
              <span className="flex items-center gap-5">
                <button type="button" onClick={() => go(-1)} disabled={index === 0} aria-label="Ejercicio anterior" className="ui-no-press flex h-9 w-9 items-center justify-center rounded-full text-white disabled:opacity-35">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M19 5v14L8 12z" fill="currentColor" stroke="none" /><path d="M6 5v14" /></svg>
                </button>
                <button type="button" onClick={toggle} aria-label={playing ? 'Pausar' : 'Reproducir'} className="ui-no-press flex h-[52px] w-[52px] items-center justify-center rounded-full bg-white text-[#1C1C1E]">
                  {playing ? (
                    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4.5" width="4" height="15" rx="1" fill="currentColor" /><rect x="14" y="4.5" width="4" height="15" rx="1" fill="currentColor" /></svg>
                  ) : (
                    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" fill="currentColor" /></svg>
                  )}
                </button>
                <button type="button" onClick={() => go(1)} disabled={index >= items.length - 1} aria-label="Siguiente ejercicio" className="ui-no-press flex h-9 w-9 items-center justify-center rounded-full text-white disabled:opacity-35">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M5 5v14l11-7z" fill="currentColor" stroke="none" /><path d="M18 5v14" /></svg>
                </button>
              </span>
              <span className="w-[84px]" />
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
              className={`ui-no-press rounded-lg text-[13px] transition-colors ${v.id === voiceId ? '!font-bold bg-white text-content shadow-[0_1px_3px_rgba(0,0,0,0.12)] dark:bg-white/[0.16]' : '!font-semibold text-content-muted hover:text-content'}`}
            >
              {v.label}
            </button>
          ))}
        </div>
        <p className="mt-2 px-4 text-[13px] text-content-muted">Rango sugerido: {noteName(voice.low)} – {noteName(voice.high)}. Las teclas azules son las de tu voz.</p>
      </div>

      <div>
        <p className="mb-2 mt-6 px-4 text-[13px] uppercase tracking-[0.02em] text-content-muted md:mt-0">
          Rutina · {items.length} {items.length === 1 ? 'ejercicio' : 'ejercicios'}{allKnown && totalSec ? ` · ${totalLabel(totalSec)}` : ''}
        </p>
        <div className="divide-y divide-[#E5E8EE] overflow-hidden rounded-2xl bg-white dark:divide-white/10 dark:bg-[#1C1C1E]">
          {items.map((item, i) => {
            const active = i === index;
            return (
              <button
                key={item.id || i}
                type="button"
                onClick={() => (active ? toggle() : start(i))}
                aria-current={active ? 'true' : undefined}
                aria-label={`${active && playing ? 'Pausar' : 'Reproducir'} ${item.titulo}`}
                className="ui-no-press flex min-h-[62px] w-full items-center gap-3 px-4 text-left transition-colors hover:bg-[#F5F7FB] active:bg-[#EEF1F6] dark:hover:bg-white/[0.04] dark:active:bg-white/[0.08]"
              >
                <span className={`flex w-6 shrink-0 justify-center text-[15px] font-bold tabular-nums ${active ? 'text-action' : 'text-content-muted'}`}>
                  {active && playing ? (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M5 20v-6M10 20V8M15 20v-9M20 20V4" /></svg>
                  ) : i + 1}
                </span>
                <span className={`min-w-0 flex-1 truncate text-[17px] ${active ? '!font-semibold text-action' : '!font-normal text-content'}`}>{item.titulo}</span>
                <span className="text-[14px] !font-normal tabular-nums text-content-muted">{durations[i] ? formatTime(durations[i]) : ''}</span>
              </button>
            );
          })}
        </div>
        <p className="mt-2 px-4 text-[13px] leading-5 text-content-muted">Al terminar un ejercicio sigue el próximo solo. Hazlos en orden antes del ensayo o del servicio.</p>
      </div>
    </div>
  );
}
