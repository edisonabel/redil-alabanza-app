import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { LiveDirectorSectionVisual } from '../utils/liveDirectorSongSession';
import type { GuideCuePlan } from '../utils/liveDirectorGuideCues';
type Prepared = { serial: number; completion: Promise<boolean> };
type Options = {
  onCompleted?: () => void;
  enabled: boolean; resetKey: string; sections: LiveDirectorSectionVisual[]; playing: boolean; ready: boolean; busy: boolean;
  cursor: MutableRefObject<number>; manualNavigation: MutableRefObject<boolean>;
  getTime: () => number; pause: () => void;
  prepare?: (target: number, boundary: number) => Promise<Prepared>; cancel?: (serial?: number) => void;
  scheduleEnd?: (boundary: number) => { completion: Promise<boolean>; cancel: () => void };
  /** Phones cannot decode a second destination while the song plays. They
   * jump with an ordinary seek at the section end instead of stopping. */
  jump?: (target: number) => Promise<boolean | void>;
  /** Start the fallback jump this early, so its short fade ends on the boundary. */
  jumpLeadSeconds?: number;
  /** Rehearsal lets the musician seek anywhere: follow the position instead of
   * pausing, and let a song whose arrangement keeps the ending play out. */
  followSeeks?: boolean;
};
export function useLiveDirectorArrangement(options: Options) {
  const latest = useRef(options); latest.current = options;
  const [index, setIndex] = useState(0), [notice, setNotice] = useState('');
  const cue = useRef<GuideCuePlan | null>(null);
  const generation = useRef(0);
  const jumping = useRef(false);
  // The section whose prepared jump failed: it jumps with a seek instead.
  const fallback = useRef<string | null>(null);
  const job = useRef<{ key: string; serial?: number; cancelEnd?: () => void } | null>(null);
  const moveTo = useCallback((index: number) => {
    latest.current.cursor.current = index; setIndex(index);
  }, []);
  const cancelOwn = useCallback(() => {
    generation.current++; cue.current = null;
    if (job.current?.serial !== undefined) latest.current.cancel?.(job.current.serial);
    job.current?.cancelEnd?.(); job.current = null;
  }, []);
  const focus = useCallback((id: string) => {
    const index = latest.current.sections.findIndex(section => section.id === id);
    if (index < 0) return;
    cancelOwn(); moveTo(index);
  }, [cancelOwn, moveTo]);
  useEffect(() => { cancelOwn(); fallback.current = null; moveTo(0); setNotice(''); }, [options.resetKey, cancelOwn, moveTo]);
  useEffect(() => {
    const tick = () => {
      if (jumping.current) return;
      const o = latest.current;
      if (!o.enabled || !o.playing || !o.ready || o.busy || o.manualNavigation.current) {
        if (job.current) cancelOwn(); return;
      }
      let currentIndex = o.cursor.current;
      let section = o.sections[currentIndex];
      if (!section) return;
      const time = o.getTime();
      if (o.followSeeks && (time > section.endTime + .5 || (time < section.startTime - .1 && !(currentIndex === 0 && time < section.startTime)))) {
        const inside = o.sections.findIndex(candidate => time >= candidate.startTime - .05 && time < candidate.endTime);
        // A seek into a removed part plays through it until the next kept section.
        const target = inside >= 0 ? inside : o.sections.findIndex(candidate => candidate.startTime > time);
        if (target >= 0 && target !== currentIndex) { cancelOwn(); moveTo(target); }
        return;
      }
      // Contiguous portions need no decoder change. Advance the occurrence,
      // not a search by source time, so two copies of a chorus stay distinct.
      while (time >= section.endTime && currentIndex < o.sections.length - 1 &&
             Math.abs(section.endTime - o.sections[currentIndex + 1].startTime) < .0001) {
        currentIndex++; section = o.sections[currentIndex]; moveTo(currentIndex);
      }
      if (time < section.startTime - .1 && !(currentIndex === 0 && time < section.startTime)) {
        if (o.followSeeks) return;
        cancelOwn(); o.pause(); setNotice('Elige una sección del arreglo para continuar.'); return;
      }
      const next = o.sections[currentIndex + 1];
      if (next && Math.abs(section.endTime - next.startTime) < .0001) return;
      const key = `${currentIndex}:${section.id}`;
      if (next && o.jump && (!o.prepare || fallback.current === key)) {
        if (time < section.endTime - (o.jumpLeadSeconds ?? 0)) {
          if (job.current?.key !== key) {
            cancelOwn(); job.current = { key };
            cue.current = { id: `arrangement:${next.id}`, boundary: section.endTime, name: next.name };
            setNotice('');
          }
          return;
        }
        cancelOwn();
        const token = generation.current;
        const stopped = () => {
          if (generation.current !== token || latest.current.manualNavigation.current) return;
          latest.current.pause();
          setNotice('Arreglo pausado: no se pudo saltar a la siguiente sección. Vuelve a intentarlo.');
        };
        // Move the cursor first: the seek reports the old time until it lands.
        fallback.current = null; jumping.current = true; moveTo(currentIndex + 1);
        void o.jump(next.startTime)
          .then(done => { if (done === false) stopped(); })
          .catch(stopped)
          .finally(() => { jumping.current = false; });
        return;
      }
      if (job.current?.key === key) return;
      cancelOwn();
      const token = generation.current;
      job.current = { key };
      const failed = () => {
        if (generation.current !== token) return;
        job.current = null; cue.current = null;
        // A manual jump/repeat cancels the automatic pool before the next
        // 25ms tick. Its rejected promise is an interruption, not a load fault.
        if (latest.current.manualNavigation.current || !latest.current.playing || latest.current.busy) {
          generation.current++; return;
        }
        if (next && latest.current.jump) { fallback.current = key; setNotice(''); return; }
        o.pause();
        setNotice('Arreglo pausado: no se pudieron preparar todos los stems. Vuelve a intentarlo.');
      };
      if (!next) {
        if (!o.scheduleEnd && o.followSeeks) { job.current = { key }; return; }
        try {
          if (!o.scheduleEnd) throw new Error('Final no disponible');
          const end = o.scheduleEnd(section.endTime);
          job.current.cancelEnd = end.cancel;
          void end.completion.then(done => { if (generation.current !== token) return; job.current = null; if (done) { setNotice('Arreglo terminado.'); latest.current.onCompleted?.(); } else failed(); });
        } catch { failed(); }
        return;
      }
      if (!o.prepare || section.endTime - time < .25) { failed(); return; }
      setNotice(`Preparando ${next.name}…`);
      void o.prepare(next.startTime, section.endTime).then(async prepared => {
        if (generation.current !== token) { o.cancel?.(prepared.serial); return; }
        job.current!.serial = prepared.serial;
        cue.current = { id: `arrangement:${next.id}`, boundary: section.endTime, name: next.name };
        setNotice(`${next.name} listo · al terminar la sección`);
        const done = await prepared.completion;
        if (generation.current !== token) return;
        cue.current = null; job.current = null;
        if (!done) { failed(); return; }
        moveTo(currentIndex + 1); setNotice('');
      }).catch(failed);
    };
    const timer = setInterval(tick, 25);
    return () => { clearInterval(timer); cancelOwn(); };
  }, [cancelOwn, moveTo]);
  return { index, notice, focus, getCuePlan: () => cue.current, cancel: cancelOwn };
}
