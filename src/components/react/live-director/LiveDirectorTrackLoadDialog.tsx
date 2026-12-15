// Ventana de gestionar stems del Live Director: prender y apagar pistas, salida L/R y aplicar los cambios.
// Solo dibuja y avisa; la vista guarda la selección, cuida el límite de pistas y decide qué hace cada botón.
// El dibujo se movió tal cual desde LiveDirectorView.tsx.
import { X } from 'lucide-react';
import type { LiveDirectorOutputLayout } from '../../../utils/liveDirectorTrackRouting';

export type TrackLoadDetail = { id: string; trackName: string; sourceFileName: string; enabled: boolean };

export function LiveDirectorTrackLoadDialog({
  useWideTrackLoadModal,
  currentSessionLabel,
  trackLoadGuidanceText,
  mappedTrackDetails,
  pendingEnabledMap,
  pendingEnabledCount,
  sessionTrackCount,
  sessionActiveTrackLimit,
  hasTrackSession,
  outputLayout,
  outputLayoutLabel,
  canOpenLoader,
  onCycleOutputLayout,
  audioOutputLabel,
  onOpenAudioOutput,
  onSafeSelection,
  onToggleTrack,
  onOpenLoader,
  onCancel,
  onApply,
}: {
  useWideTrackLoadModal: boolean;
  currentSessionLabel: string;
  trackLoadGuidanceText: string;
  mappedTrackDetails: TrackLoadDetail[];
  pendingEnabledMap: Record<string, boolean> | null;
  pendingEnabledCount: number;
  sessionTrackCount: number;
  sessionActiveTrackLimit: number;
  hasTrackSession: boolean;
  outputLayout: LiveDirectorOutputLayout;
  outputLayoutLabel: string;
  canOpenLoader: boolean;
  onCycleOutputLayout: () => void;
  audioOutputLabel: string;
  /** Sin él no se muestra el botón: abierto desde Ensayar el Live Director suena siempre en estéreo. */
  onOpenAudioOutput?: () => void;
  onSafeSelection: () => void;
  onToggleTrack: (track: TrackLoadDetail) => void;
  onOpenLoader: () => void;
  onCancel: () => void;
  onApply: () => void;
}) {
  return (
    <div
      className="absolute inset-0 z-[58] flex items-center justify-center bg-black/50 px-4 py-4 backdrop-blur-[10px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="live-director-stems-modal-title"
    >
      <div className={`flex w-full max-h-[calc(100dvh-2rem)] flex-col overflow-hidden rounded-[1.75rem] border border-white/10 bg-[linear-gradient(180deg,rgba(18,20,22,0.98),rgba(13,15,17,0.98))] shadow-[0_32px_72px_rgba(0,0,0,0.44)] ${useWideTrackLoadModal ? 'max-w-[48rem]' : 'max-w-[34rem]'}`}>
        <div className={`shrink-0 border-b border-white/8 ${useWideTrackLoadModal ? 'px-5 py-4' : 'px-4 py-4'}`}>
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[0.66rem] font-black uppercase tracking-[0.24em] text-cyan-100/58">STEMS</p>
              <h3
                id="live-director-stems-modal-title"
                className={`truncate font-semibold tracking-tight text-white ${useWideTrackLoadModal ? 'mt-1 text-[1.18rem]' : 'mt-1 text-[1.05rem]'}`}
              >
                {currentSessionLabel}
              </h3>
              <p className={`max-w-2xl text-white/54 ${useWideTrackLoadModal ? 'mt-1 text-[0.78rem]' : 'mt-1 text-[0.74rem]'}`}>
                {trackLoadGuidanceText}
              </p>
            </div>
            <button
              type="button"
              onClick={onCancel}
              className="ui-pressable-soft flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-black/26 text-white/58 hover:text-white"
              aria-label="Cancelar configuracion de stems"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className={`mt-4 grid gap-2 ${useWideTrackLoadModal ? 'grid-cols-[1fr_1fr_1.35fr_auto] items-stretch' : 'grid-cols-2'}`}>
            <div className="rounded-[1rem] border border-cyan-300/14 bg-cyan-300/[0.07] px-3 py-2.5">
              <p className="text-[0.56rem] font-black uppercase tracking-[0.18em] text-cyan-100/52">Activos</p>
              <p className="mt-0.5 text-[1.15rem] font-semibold leading-none text-cyan-50">
                {pendingEnabledCount}/{sessionTrackCount}
              </p>
            </div>
            <div className="rounded-[1rem] border border-white/8 bg-black/24 px-3 py-2.5">
              <p className="text-[0.56rem] font-black uppercase tracking-[0.18em] text-white/36">Seguro</p>
              <p className="mt-0.5 text-[1.15rem] font-semibold leading-none text-white/88">
                {sessionActiveTrackLimit >= sessionTrackCount ? 'Todos' : sessionActiveTrackLimit}
              </p>
            </div>
            <button
              type="button"
              onClick={onCycleOutputLayout}
              disabled={!hasTrackSession}
              className={`ui-pressable-soft rounded-[1rem] px-3 py-2.5 text-left transition-all disabled:cursor-not-allowed disabled:opacity-40 ${
                outputLayout === 'guide-right'
                  ? 'border border-orange-300/40 bg-orange-400/[0.14] text-orange-50 hover:border-orange-300/60 hover:bg-orange-400/[0.20]'
                  : 'border border-blue-300/40 bg-blue-400/[0.14] text-blue-50 hover:border-blue-300/60 hover:bg-blue-400/[0.20]'
              } ${useWideTrackLoadModal ? '' : 'col-span-2'}`}
              aria-label={`Cambiar distribución de salida. Actual: ${outputLayoutLabel}`}
              title="Toca para invertir Click/Guía y stems entre L/R"
            >
              <p className="text-[0.56rem] font-black uppercase tracking-[0.18em] text-white/55">Salida L/R</p>
              <p className="mt-0.5 text-[0.78rem] font-semibold leading-tight text-white">
                {outputLayoutLabel}
              </p>
            </button>
            <button
              type="button"
              onClick={onSafeSelection}
              className={`ui-pressable-soft rounded-[1rem] border border-white/10 bg-white/[0.05] font-black uppercase tracking-[0.16em] text-white/78 hover:bg-white/[0.08] ${useWideTrackLoadModal ? 'px-4 text-[0.62rem]' : 'col-span-2 px-3 py-2.5 text-[0.62rem]'}`}
            >
              Seleccion segura
            </button>
          </div>
        </div>

        <div className={`min-h-0 flex-1 overflow-y-auto ${useWideTrackLoadModal ? 'px-5 py-4' : 'px-4 py-3'}`}>
          <div className={`grid ${useWideTrackLoadModal ? 'grid-cols-2 gap-2.5' : 'grid-cols-1 gap-2'}`}>
            {mappedTrackDetails.map((track) => {
              const pendingEnabled = pendingEnabledMap ? (pendingEnabledMap[track.id] !== false) : track.enabled;
              return (
                <button
                  key={`toggle-track-load-${track.id}`}
                  type="button"
                  onClick={() => onToggleTrack(track)}
                  aria-pressed={pendingEnabled}
                  className={`group flex w-full items-center gap-3 rounded-[1.05rem] border text-left transition-all ${useWideTrackLoadModal ? 'px-3.5 py-3' : 'px-3 py-3'} ${pendingEnabled
                    ? 'border-cyan-300/18 bg-cyan-300/[0.06] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]'
                    : 'border-white/7 bg-black/22 opacity-72'
                    }`}
                >
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${pendingEnabled ? 'bg-cyan-200 shadow-[0_0_12px_rgba(103,232,249,0.35)]' : 'bg-white/18'}`} />
                    <div className="min-w-0 flex-1">
                      <p className={`truncate font-semibold ${useWideTrackLoadModal ? 'text-[0.92rem]' : 'text-[0.86rem]'} ${pendingEnabled ? 'text-white/92' : 'text-white/58'}`}>
                        {track.sourceFileName}
                      </p>
                      <p className={`mt-0.5 truncate uppercase tracking-[0.16em] ${useWideTrackLoadModal ? 'text-[0.62rem]' : 'text-[0.58rem]'} ${pendingEnabled ? 'text-cyan-100/58' : 'text-white/32'}`}>
                        {track.trackName}
                      </p>
                    </div>
                    <span className={`relative h-7 w-12 shrink-0 rounded-full border transition-all ${pendingEnabled ? 'border-cyan-300/28 bg-cyan-300/16' : 'border-white/10 bg-black/28'}`}>
                      <span className={`absolute top-1 h-5 w-5 rounded-full transition-all ${pendingEnabled ? 'left-6 bg-cyan-100' : 'left-1 bg-white/38'}`} />
                    </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className={`shrink-0 border-t border-white/8 bg-black/16 ${useWideTrackLoadModal ? 'px-5 py-4' : 'px-4 py-3'}`}>
          {onOpenAudioOutput && (
            <button
              type="button"
              onClick={onOpenAudioOutput}
              aria-label={`Salida de audio: ${audioOutputLabel}`}
              className="ui-pressable-soft mb-3 flex w-full items-center justify-between gap-3 rounded-[1rem] border border-white/10 bg-white/[0.04] px-3 py-2.5 text-left hover:bg-white/[0.07]"
            >
              <span className="text-[0.56rem] font-black uppercase tracking-[0.18em] text-white/55">Salida de audio</span>
              <span className="truncate text-[0.78rem] font-semibold text-white/85">{audioOutputLabel}</span>
            </button>
          )}
          <div className="flex items-center gap-3">
            {canOpenLoader && (
              <button
                type="button"
                onClick={onOpenLoader}
                className="ui-pressable-soft h-12 flex-1 rounded-[1rem] border border-white/10 bg-white/[0.04] px-3 text-[0.72rem] font-semibold uppercase tracking-[0.12em] text-white/70 hover:bg-white/[0.07] hover:text-white"
              >
                Agregar / reemplazar
              </button>
            )}
            <button
              type="button"
              onClick={onCancel}
              className="ui-pressable-soft h-12 flex-1 rounded-[1rem] border border-white/10 bg-white/[0.04] text-[0.82rem] font-semibold uppercase tracking-[0.14em] text-white/70 hover:bg-white/[0.07] hover:text-white"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={onApply}
              className="ui-pressable-soft h-12 flex-[1.25] rounded-[1rem] border border-cyan-300/30 bg-cyan-300/[0.12] text-[0.82rem] font-semibold uppercase tracking-[0.14em] text-cyan-50 shadow-[0_0_18px_rgba(103,232,249,0.10)] hover:bg-cyan-300/[0.16]"
            >
              Aplicar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
