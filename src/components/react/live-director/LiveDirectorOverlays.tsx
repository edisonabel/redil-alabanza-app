// Letreros grandes que tapan la pantalla del Live Director: conteo de entrada, cuenta regresiva a la
// siguiente canción del evento y preparación de la sesión. Solo dibujan y avisan; la vista decide cuándo
// se muestran. El dibujo se movió tal cual desde LiveDirectorView.tsx.
import { clamp } from '../../../utils/liveDirectorTimeFormat';

export function LiveDirectorEntryCountOverlay({ songTitle, entryCount }: {
  songTitle: string;
  entryCount: { beat: number | 'ENTRA' | null; pending: boolean; notice: string; target?: string | null; cancel: () => void };
}) {
  return (
    <div className="pointer-events-none absolute inset-0 z-[79] flex flex-col items-center justify-center bg-black/45 px-5 text-center" data-live-entry-count={entryCount.beat}>
      <p className="text-sm font-bold uppercase tracking-[0.18em] text-amber-100">Entrada · {entryCount.target ?? songTitle}</p>
      <div aria-hidden="true" className="text-[clamp(5rem,min(24vw,42vh),20rem)] font-bold leading-none tabular-nums text-amber-100">{entryCount.beat}</div>
      <p className="sr-only" role="status">Entrada: {entryCount.beat}</p>
      {entryCount.notice && <p className="mt-2 text-sm text-white/75">{entryCount.notice}</p>}
      {entryCount.pending && <button type="button" onClick={() => entryCount.cancel()} className="pointer-events-auto mt-4 min-h-11 rounded-xl border border-white/25 bg-[#202223] px-5 py-2 text-white">Cancelar entrada · Esc</button>}
    </div>
  );
}

export function LiveDirectorEventAdvanceOverlay({ nextEventSong, eventAdvance }: {
  nextEventSong?: { title?: string };
  eventAdvance: { countdown: number | null; cancel: () => void };
}) {
  return (
    <div className="pointer-events-none absolute inset-0 z-[80] flex flex-col items-center justify-center bg-black/65 px-6 text-center" data-live-event-advance-overlay>
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-cyan-100/80">Siguiente canción</p>
      <p className="mt-3 max-w-3xl text-[clamp(1.25rem,3vw,2.5rem)] font-semibold leading-tight text-white">{nextEventSong?.title}</p>
      <div aria-hidden="true" className="text-[clamp(8rem,min(30vw,42vh),22rem)] font-bold leading-none tabular-nums text-cyan-100" data-live-event-countdown-large>{eventAdvance.countdown}</div>
      <p className="sr-only" role="status" aria-live="polite">{nextEventSong?.title} en {eventAdvance.countdown} segundos.</p>
      <button type="button" onClick={() => eventAdvance.cancel()} className="pointer-events-auto mt-4 min-h-12 rounded-2xl border border-white/30 bg-[#202223] px-7 py-3 text-lg font-semibold text-white hover:bg-[#303436] focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-200">Cancelar · Cualquier botón o tecla</button>
    </div>
  );
}

export function LiveDirectorPreparationOverlay({
  sessionPreparationPending,
  busyMessage,
  songTitle,
  isIOSNativeEngineSurface,
  useStreamingEngine,
  isInitializingSession,
  loadProgress,
}: {
  sessionPreparationPending: boolean;
  busyMessage: string | null;
  songTitle: string;
  isIOSNativeEngineSurface: boolean;
  useStreamingEngine: boolean;
  isInitializingSession: boolean;
  loadProgress: { loaded: number; total: number } | null;
}) {
  const loadLabel = isIOSNativeEngineSurface ? 'Preparando motor Apple' : useStreamingEngine ? 'Preparando motor' : 'Cargando audio';
  const displayBusyMessage = sessionPreparationPending ? `Preparando ${songTitle || 'canción'}…`
    : isInitializingSession && loadProgress && loadProgress.total > 0 ? `${loadLabel} ${loadProgress.loaded}/${loadProgress.total}...` : busyMessage;
  // When we have real load progress, compute fill + counts so the
  // overlay becomes a live progress indicator instead of an opaque
  // "please wait" spinner. Fall back to indeterminate style when we
  // don't know the denominator yet.
  const hasDeterminateProgress =
    !sessionPreparationPending && !!loadProgress && loadProgress.total > 0 && loadProgress.loaded >= 0;
  const progressPct = hasDeterminateProgress
    ? clamp(loadProgress!.loaded / loadProgress!.total, 0, 1) * 100
    : 0;
  return (
    <div className="absolute inset-0 z-[60] flex items-center justify-center bg-black/26 backdrop-blur-[8px]">
      <div className="w-[min(26rem,88vw)] rounded-[1.6rem] border border-white/10 bg-[linear-gradient(180deg,rgba(16,18,19,0.92),rgba(13,15,16,0.92))] px-6 py-5 shadow-[0_28px_48px_rgba(0,0,0,0.28)]">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-[1rem] border border-cyan-300/15 bg-cyan-300/8">
            <div className="flex gap-1">
              <span className="h-6 w-1.5 animate-pulse rounded-full bg-cyan-300/70 [animation-delay:-240ms]" />
              <span className="h-8 w-1.5 animate-pulse rounded-full bg-cyan-300/90 [animation-delay:-120ms]" />
              <span className="h-5 w-1.5 animate-pulse rounded-full bg-cyan-300/60" />
            </div>
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[0.78rem] font-black uppercase tracking-[0.25em] text-cyan-100/72">En espera</p>
            <p className="mt-1 truncate text-[1.18rem] font-semibold text-white">{displayBusyMessage}</p>
          </div>
          {hasDeterminateProgress && (
            <div className="shrink-0 rounded-full border border-cyan-300/22 bg-cyan-400/10 px-2.5 py-1 text-[0.62rem] font-black uppercase tracking-[0.2em] tabular-nums text-cyan-100/86">
              {loadProgress!.loaded}/{loadProgress!.total}
            </div>
          )}
        </div>
        {hasDeterminateProgress && (
          <div className="mt-4">
            <div
              className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/8"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={loadProgress!.total}
              aria-valuenow={loadProgress!.loaded}
              aria-label="Progreso de carga de stems"
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-300 via-cyan-200 to-teal-200 shadow-[0_0_14px_rgba(103,232,249,0.45)]"
                style={{
                  width: `${Math.max(progressPct, 4)}%`,
                  transition: 'width 200ms ease',
                  willChange: 'width',
                }}
              />
            </div>
            <p className="mt-2 text-[0.66rem] font-semibold uppercase tracking-[0.18em] text-white/46">
              {Math.round(progressPct)}% — {loadProgress!.total - loadProgress!.loaded} stem{loadProgress!.total - loadProgress!.loaded === 1 ? '' : 's'} restante{loadProgress!.total - loadProgress!.loaded === 1 ? '' : 's'}
            </p>
          </div>
        )}
        {!hasDeterminateProgress && (
          <div className="mt-4">
            <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/8">
              <div className="live-director-indeterminate absolute inset-y-0 w-1/3 rounded-full bg-gradient-to-r from-cyan-300/70 via-cyan-200/90 to-cyan-300/70 shadow-[0_0_12px_rgba(103,232,249,0.4)]" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
