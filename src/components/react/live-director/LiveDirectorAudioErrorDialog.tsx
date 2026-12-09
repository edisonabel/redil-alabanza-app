// Ventana de error de audio del Live Director: qué pasó, qué hacer y los botones para salir del apuro.
// Solo dibuja y avisa; la vista decide cuándo se muestra, quién puede borrar y qué hace cada botón.
// El dibujo se movió tal cual desde LiveDirectorView.tsx.
import type { LiveDirectorErrorHelp } from '../../../utils/liveDirectorErrorHelp';

export function LiveDirectorAudioErrorDialog({
  audioErrorHelp,
  rawAudioError,
  stoppedWhilePlaying,
  hasTrackSession,
  canUseStemsToolbar,
  canDeleteSession,
  onRetry,
  onReloadPage,
  onExit,
  onManageStems,
  onDeleteSession,
}: {
  audioErrorHelp: LiveDirectorErrorHelp;
  rawAudioError: string;
  stoppedWhilePlaying: boolean;
  hasTrackSession: boolean;
  canUseStemsToolbar: boolean;
  canDeleteSession: boolean;
  onRetry: () => void;
  onReloadPage: () => void;
  onExit: () => void;
  onManageStems: () => void;
  onDeleteSession: () => void;
}) {
  return (
    <div className="absolute inset-0 z-[70] flex items-center justify-center bg-black/24 backdrop-blur-[8px]">
      <div role="alertdialog" aria-modal="true" aria-labelledby="ld-audio-error-title" className="max-w-lg rounded-[1.8rem] border border-rose-300/18 bg-[linear-gradient(180deg,rgba(23,15,17,0.96),rgba(16,12,13,0.96))] px-7 py-6 shadow-[0_30px_60px_rgba(0,0,0,0.32)]">
        <p className="text-[0.8rem] font-black uppercase tracking-[0.28em] text-rose-200/70">{stoppedWhilePlaying ? 'La reproducción se detuvo' : 'Error al cargar la canción'}</p>
        <h2 id="ld-audio-error-title" data-live-director-error-kind={audioErrorHelp.kind} className="mt-2 text-2xl font-semibold text-white">{audioErrorHelp.title}</h2>
        <p className="mt-3 text-base leading-relaxed text-white/70">{audioErrorHelp.explanation}</p>
        <p className="mt-4 text-[0.7rem] font-bold uppercase tracking-[0.2em] text-white/45">Qué hacer</p>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-white/80">
          {audioErrorHelp.steps.map(step => <li key={step}>{step}</li>)}
        </ol>
        {rawAudioError && <details className="mt-3 text-xs text-white/40"><summary className="cursor-pointer">Detalle técnico</summary><p className="mt-1 break-words">{rawAudioError}</p></details>}
        <button
          type="button"
          autoFocus={audioErrorHelp.primary === 'retry'}
          onClick={onRetry}
          className="ui-pressable mt-5 rounded-[1rem] border border-white/10 bg-white/8 px-5 py-3 text-sm tracking-[0.18em] text-white"
        >
          {hasTrackSession ? 'REINTENTAR CARGA' : 'VOLVER AL CARGADOR'}
        </button>
        <button type="button" data-live-director-error-action="reload-page" autoFocus={audioErrorHelp.primary === 'reload-page' || audioErrorHelp.primary === 'sign-in'}
          onClick={onReloadPage}
          className={`ml-3 mt-3 rounded-xl border px-5 py-3 text-sm text-white ${audioErrorHelp.primary === 'reload-page' ? 'border-cyan-200/50 bg-cyan-200/10' : 'border-white/20'}`}>
          Recargar página
        </button>
        <button type="button" onClick={onExit} className="ml-3 mt-3 rounded-xl border border-white/20 px-5 py-3 text-sm text-white">
          Volver
        </button>
        {canUseStemsToolbar && <button type="button" data-live-director-error-action="stems" autoFocus={audioErrorHelp.primary === 'stems'} onClick={onManageStems} className={`ml-3 mt-3 rounded-xl border px-5 py-3 text-sm text-white ${audioErrorHelp.primary === 'stems' ? 'border-cyan-200/50 bg-cyan-200/10' : 'border-white/20'}`}>
          Administrar stems
        </button>}
        {canDeleteSession && <button type="button" data-live-director-error-action="delete"
          onClick={onDeleteSession}
          className="ml-3 mt-3 rounded-xl border border-rose-300/40 bg-rose-500/15 px-5 py-3 text-sm text-rose-100">
          Borrar secuencia
        </button>}
      </div>
    </div>
  );
}
