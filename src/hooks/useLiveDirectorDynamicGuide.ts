import { useEffect, useRef, useState } from 'react';
import { DynamicGuidePlayer, type GuideAudioGraph } from '../services/DynamicGuidePlayer';
import { loadGuideCounts, type GuideCountSeries } from '../utils/liveDirectorGuideCounts';
import { nextGuideInstruction, type GuideCuePlan, type GuideInstructionCue } from '../utils/liveDirectorGuideCues';
type Options = {
  wanted: boolean; ready: boolean; playing: boolean; busy: boolean; resetKey: string; bpm: number; meter?:{numerator:number;denominator:number}|null;
  getGraph: () => GuideAudioGraph | null;
  getTime: () => number; getPlan: (time: number) => GuideCuePlan | null;
  /** RPP instructions in song time; spoken apart from section cues. */
  getInstructions?: () => ReadonlyArray<GuideInstructionCue>;
  /** Guía dinámica: la guía grabada queda en silencio mientras la voz automática está lista. */
  muteRecorded?: boolean;
  /** Pista Guide grabada: de ahí salen los tiempos en que cuenta antes de cada sección. */
  guideUrl?: string | null;
  /** Mapa de tempo del REAPER (medley): el conteo va al tempo y compás de la sección que entra. */
  getTempoAt?: (time: number) => { bpm: number; meter: { numerator: number; denominator: number }; start: number; end: number } | null;
};
export function useLiveDirectorDynamicGuide(options: Options) {
  const latest = useRef(options); latest.current = options;
  const [status, setStatus] = useState<'off' | 'loading' | 'ready' | 'error'>('off');
  const [error, setError] = useState('');
  const playerRef = useRef<DynamicGuidePlayer | null>(null);
  const graphRef = useRef<GuideAudioGraph | null>(null);
  // Only re-render when the upcoming instruction changes, not on every 25 ms tick.
  const [nextInstruction, setNextInstruction] = useState<GuideInstructionCue | null>(null);
  const [counts, setCounts] = useState<{ url: string; series: GuideCountSeries[] } | null>(null);
  // Se analiza solo con la voz automática pedida; sin conteos detectados se cuenta al tempo.
  useEffect(() => {
    const url = options.guideUrl;
    if (!options.wanted || !options.muteRecorded || !url) return;
    if (counts?.url === url) return;
    const controller = new AbortController();
    void loadGuideCounts(url, controller.signal).then(series => setCounts({ url, series }), () => {});
    return () => controller.abort();
  }, [options.wanted, options.muteRecorded, options.guideUrl]);
  const series = counts && counts.url === options.guideUrl ? counts.series : null;
  useEffect(() => { if (status === 'ready') playerRef.current?.setGuideCounts(series ?? []); }, [status, series]);
  useEffect(() => {
    if (!options.wanted || !options.ready) { setStatus('off'); setError(''); return; }
    const graph = latest.current.getGraph();
    if (!graph) { setError('Esta sesión necesita una pista Guide separada y el motor streaming.'); setStatus('error'); return; }
    const controller = new AbortController();
    const player = new DynamicGuidePlayer(graph); playerRef.current = player; graphRef.current = graph;
    let cancelled = false, timer: ReturnType<typeof setInterval> | undefined;
    setStatus('loading'); setError('');
    void player.load(controller.signal).then(() => {
      if (cancelled) return;
      setStatus('ready');
      // Al arrancar o saltar, el reloj puede dar un instante un tiempo viejo: la voz espera una lectura que
      // avance al paso del reloj real, o cuenta antes de una sección en el lugar equivocado.
      let previousTick: { time: number; wall: number } | null = null;
      timer = setInterval(() => {
        const current = latest.current;
        const time = current.getTime(), cues = current.getInstructions?.() ?? [];
        const upcoming = nextGuideInstruction(cues, time);
        setNextInstruction(previous => previous?.id === upcoming?.id ? previous : upcoming);
        if (!current.playing || current.busy) { previousTick = null; player.pause(); return; }
        const wall = performance.now() / 1000, last = previousTick;
        previousTick = { time, wall };
        if (!last || Math.abs((time - last.time) - (wall - last.wall)) > .15) return;
        const plan = current.getPlan(time), tempo = plan ? current.getTempoAt?.(plan.boundary) ?? null : null;
        player.update(plan, time, tempo?.bpm ?? current.bpm, tempo?.meter ?? current.meter, tempo ? { start: tempo.start, end: tempo.end } : null);
        player.updateInstructions(cues, time, current.bpm);
      }, 25);
    }).catch(reason => {
      if (cancelled) return;
      player.dispose(); setStatus('error'); setError(reason instanceof Error ? reason.message : 'No se pudo preparar la guía.');
    });
    return () => {
      cancelled = true; controller.abort(); clearInterval(timer); player.dispose();
      if (playerRef.current === player) { playerRef.current = null; graphRef.current = null; }
    };
  }, [options.wanted, options.ready, options.resetKey]);
  // Al cerrarse, el reproductor devuelve la guía grabada; aquí se vuelve a aplicar el modo elegido.
  useEffect(() => {
    if (status === 'ready') graphRef.current?.setOverride(Boolean(options.muteRecorded));
  }, [status, options.muteRecorded]);
  return {
    status, error, nextInstruction, getDiagnostics: () => playerRef.current?.events || [],
    speak: (name: string) => playerRef.current?.speakNow(name) ?? false,
    cueBuffer: (name: string) => playerRef.current?.cueBuffer(name) ?? null,
    guideCounts: series,
  };
}
