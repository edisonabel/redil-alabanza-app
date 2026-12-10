// Lo que flota sobre el panel de secciones del Live Director: los avisos «Próxima» y «Scroll libre», y la ventana de
// desfase. Solo dibujan y avisan; la vista decide cuándo aparecen.
// El dibujo se movió tal cual desde LiveDirectorView.tsx.
import { X } from 'lucide-react';

/** Aviso «Próxima»: qué sección viene y en cuántos segundos. */
export function LiveDirectorNextSectionNotice({
  name,
  seconds,
}: {
  name: string;
  seconds: number;
}) {
  return (
    <div
      className="pointer-events-none anim-fade-in absolute left-1/2 top-4 z-40 flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-cyan-300/34 bg-[linear-gradient(180deg,rgba(16,30,40,0.92),rgba(10,20,28,0.92))] px-3.5 py-2 shadow-[0_14px_32px_rgba(0,0,0,0.32)]"
      aria-live="polite"
    >
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-cyan-300" aria-hidden="true" />
      <span className="text-[0.6rem] font-black uppercase tracking-[0.22em] text-cyan-100/66">
        Proxima
      </span>
      <span className="text-[0.88rem] font-semibold text-white">
        {name}
      </span>
      <span className="rounded-full border border-cyan-300/28 bg-cyan-300/10 px-2 py-0.5 text-[0.7rem] font-black tracking-[0.12em] text-cyan-100">
        {seconds}s
      </span>
    </div>
  );
}

/** Aviso mientras el carril no sigue a la canción: desplazado a mano o eligiendo sección con el teclado. */
export function LiveDirectorAutoFollowNotice({
  status,
  choosingWithKeyboard,
  armsOnEnter,
}: {
  status: 'held' | 'resuming';
  choosingWithKeyboard: boolean;
  armsOnEnter: boolean;
}) {
  return (
    <div
      className="pointer-events-none absolute left-4 top-[3.4rem] z-40 flex items-center gap-2 rounded-full border border-amber-300/28 bg-black/62 px-2.5 py-1 shadow-[0_6px_18px_rgba(0,0,0,0.28)]"
      aria-live={choosingWithKeyboard ? 'polite' : undefined}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full bg-amber-300 ${
          status === 'held' ? 'animate-pulse' : ''
        }`}
        aria-hidden="true"
      />
      <span className="text-[0.58rem] font-black uppercase tracking-[0.22em] text-amber-100/86">
        {choosingWithKeyboard
          ? (armsOnEnter ? 'Enter para armar · Auto en 5s' : 'Enter para ir · Auto en 5s')
          : status === 'held'
            ? 'Scroll libre'
            : 'Auto en 5s'}
      </span>
      {status === 'resuming' && (
        <span className="relative ml-0.5 h-1 w-10 overflow-hidden rounded-full bg-white/10">
          <span
            key="resume-ring"
            className="live-director-autofollow-ring absolute inset-y-0 left-0 block h-full w-full rounded-full bg-amber-300/82"
          />
        </span>
      )}
    </div>
  );
}

/** Ventana del botón ±: mueve todas las secciones antes o después. La vista la pone en su propia capa y guarda al cerrar. */
export function LiveDirectorSectionOffsetPanel({
  anchor,
  offsetSeconds,
  experimentalTools,
  saveError,
  onOffsetChange,
  onClose,
}: {
  anchor: { top: number; right: number };
  offsetSeconds: number;
  experimentalTools: boolean;
  saveError: string | null;
  onOffsetChange: (offsetSeconds: number) => void;
  onClose: () => void;
}) {
  return (
    <div data-live-director-offset-panel="true" style={{ position: 'fixed', top: anchor.top, right: anchor.right }} className="z-[80] w-[16rem] max-w-[calc(100vw-1rem)] rounded-[1.25rem] border border-white/10 bg-[linear-gradient(180deg,rgba(18,20,22,0.98),rgba(13,15,17,0.98))] p-3 shadow-[0_24px_48px_rgba(0,0,0,0.5)]">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[0.62rem] font-black uppercase tracking-[0.22em] text-white/42">Desfase</p>
          <p className="mt-1 text-[1rem] font-semibold text-white/86">
            {offsetSeconds >= 0 ? '+' : ''}
            {offsetSeconds.toFixed(3)}s
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="ui-pressable-soft flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-black/26 text-white/58 hover:text-white"
          aria-label="Cerrar ajuste de desfase"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => {
            onOffsetChange(offsetSeconds - (experimentalTools ? 0.01 : 0.25));
          }}
          className="ui-pressable-soft flex h-10 items-center justify-center rounded-[0.95rem] border border-white/10 bg-black/28 text-[0.88rem] font-black text-white/76"
          aria-label="Mover secciones antes" title={experimentalTools ? 'Adelantar 10 ms' : 'Adelantar 250 ms'}
        >
          -
        </button>
        <button
          type="button"
          onClick={() => {
            onOffsetChange(0);
          }}
          className="ui-pressable-soft flex h-10 items-center justify-center rounded-[0.95rem] border border-white/10 bg-black/28 text-[0.66rem] font-black uppercase tracking-[0.14em] text-white/68"
        >
          Rein.
        </button>
        <button
          type="button"
          onClick={() => {
            onOffsetChange(offsetSeconds + (experimentalTools ? 0.01 : 0.25));
          }}
          className="ui-pressable-soft flex h-10 items-center justify-center rounded-[0.95rem] border border-white/10 bg-black/28 text-[0.88rem] font-black text-white/76"
          aria-label="Mover secciones despues" title={experimentalTools ? 'Retrasar 10 ms' : 'Retrasar 250 ms'}
        >
          +
        </button>
      </div>
      {experimentalTools && <label className="mt-3 block text-[0.65rem] text-white/55">Desfase en segundos
        <input type="number" aria-label="Desfase preciso de secciones" step="0.001" value={offsetSeconds} onChange={event => { if (event.currentTarget.value !== '') onOffsetChange(Number(event.currentTarget.value)); }} className="mt-1 w-full rounded-lg border border-white/15 bg-black/30 px-2 py-2 text-sm tabular-nums text-white/90"/>
        <span className="mt-2 block leading-relaxed">Ajuste local de 1 ms. No mueve los marcadores a una cuadrícula sin verificar el primer pulso y el compás.</span>
      </label>}
      {saveError && (
        <p className="mt-2 text-[0.64rem] leading-snug text-rose-200/86" role="alert">
          {saveError}
        </p>
      )}
    </div>
  );
}
