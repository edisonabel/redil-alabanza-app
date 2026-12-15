// Grupo del centro de la barra del Live Director: volver al inicio, reproducir o pausar (con el conteo hacia la
// siguiente canción) y bajar a la congregación. Solo dibuja y avisa; la vista decide cuándo se puede usar cada botón y
// maneja la reproducción. onTogglePlayback va directo al botón: iOS solo deja iniciar el audio dentro del toque.
// El dibujo se movió tal cual desde LiveDirectorView.tsx.
import { Pause, Play, SkipBack } from 'lucide-react';
import { CONTROL_CARD, CongregationFadeIcon, KeyboardHint } from './LiveDirectorControlBits';

export function LiveDirectorTransportControls({
  isUltraCompactLandscape,
  isToolbarCompactLandscape,
  scaleRem,
  experimentalTools,
  isPlaying,
  isTransportCueBusy,
  restartDisabled,
  restartNeedsPause,
  restartPending,
  playbackDisabled,
  entryCountPending,
  advancePending,
  advanceCountdown,
  nextSongTitle,
  congregationFadeDisabled,
  congregationFadeTargetMuted,
  isCongregationFading,
  onRestart,
  onTogglePlayback,
  onToggleCongregationFade,
}: {
  isUltraCompactLandscape: boolean;
  isToolbarCompactLandscape: boolean;
  scaleRem: (baseRem: number, minRem: number) => string;
  experimentalTools: boolean;
  isPlaying: boolean;
  isTransportCueBusy: boolean;
  restartDisabled: boolean;
  restartNeedsPause: boolean;
  restartPending: boolean;
  playbackDisabled: boolean;
  entryCountPending: boolean;
  advancePending: boolean;
  advanceCountdown: number | null;
  nextSongTitle: string | undefined;
  congregationFadeDisabled: boolean;
  congregationFadeTargetMuted: boolean;
  isCongregationFading: boolean;
  onRestart: () => void;
  onTogglePlayback: () => void;
  onToggleCongregationFade: () => void;
}) {
  return (
    <div
      className={`flex items-stretch ${isToolbarCompactLandscape ? `min-w-0 flex-1 justify-center ${isUltraCompactLandscape ? 'gap-1' : 'gap-1.5'}` : 'w-full shrink-0 justify-center gap-3'}`}
      data-live-director-control="transport-group"
    >
      <button
        type="button"
        onClick={onRestart}
        disabled={restartDisabled}
        aria-busy={isTransportCueBusy || undefined}
        data-live-director-control="return-start"
        aria-pressed={experimentalTools ? restartPending : undefined}
        className={`${CONTROL_CARD} group relative ${isUltraCompactLandscape ? 'h-11 px-3' : isToolbarCompactLandscape ? 'h-12 px-4' : 'h-[var(--ld-control-height)] px-5'} justify-center ${restartPending ? 'border-cyan-200/35 text-cyan-100' : 'text-white/76'} hover:text-white disabled:cursor-not-allowed disabled:text-white/24`}
        style={isToolbarCompactLandscape
          ? { width: scaleRem(isUltraCompactLandscape ? 4.5 : 5.2, 4.15) }
          : { flex: '0 0 22%' }}
        aria-label={!experimentalTools ? 'Volver al inicio' : restartPending ? 'Cancelar regreso al inicio' : isPlaying ? 'Volver al inicio al terminar la sección' : 'Volver al inicio'}
        aria-keyshortcuts={experimentalTools ? 'E' : 'R'}
        title={!experimentalTools ? (restartNeedsPause ? 'Pausa para volver al inicio' : 'Volver al inicio (R)')
          : restartPending ? 'Cancelar regreso al inicio · E' : isPlaying ? 'Volver al inicio con entrada al terminar la sección · E' : 'Volver al inicio · E'}
      >
        <SkipBack className={`${isUltraCompactLandscape ? 'h-5 w-5' : isToolbarCompactLandscape ? 'h-6 w-6' : 'h-7 w-7'}`} />
        <KeyboardHint>{experimentalTools ? 'E' : 'R'}</KeyboardHint>
      </button>

      <button
        type="button"
        onClick={onTogglePlayback}
        disabled={playbackDisabled}
        aria-busy={isTransportCueBusy || undefined}
        data-live-director-control="play-pause"
        className={`${CONTROL_CARD} group relative ${isUltraCompactLandscape ? 'h-11 px-6' : isToolbarCompactLandscape ? 'h-12 px-7' : 'h-[var(--ld-control-height)] px-8'} justify-center border-cyan-300/24 bg-cyan-300/[0.08] text-cyan-100 shadow-[0_0_18px_rgba(103,232,249,0.09)] hover:border-cyan-200/38 hover:bg-cyan-300/[0.11] disabled:cursor-not-allowed disabled:border-white/8 disabled:bg-black/12 disabled:text-white/24`}
        style={isToolbarCompactLandscape
          ? { width: scaleRem(isUltraCompactLandscape ? 7.25 : 8.25, 6.7) }
          : { flex: '0 0 34%' }}
        aria-label={advancePending ? 'Cancelar reproducción automática' : entryCountPending ? 'Cancelar conteo de entrada' : isPlaying ? 'Pausar' : 'Reproducir'}
        aria-keyshortcuts="Space"
        title={advancePending ? 'Cancelar reproducción automática · Espacio' : isPlaying ? 'Pausar · Espacio' : 'Reproducir · Espacio'}
      >
        {advancePending ? (
          <span data-live-event-countdown={advanceCountdown ?? 'preparing'} className="flex min-w-0 max-w-full items-center justify-center gap-2" role="status">
            <span className="text-xl font-semibold tabular-nums">{advanceCountdown ?? '…'}</span>
            <span className="min-w-0 max-w-36 truncate text-left text-[11px] leading-tight">{advanceCountdown !== null ? nextSongTitle : 'Preparando audio'}<span className="block text-[9px] text-cyan-100/60">Cualquier botón cancela</span></span>
          </span>
        ) : isPlaying || entryCountPending ? (
          <Pause className={`${isUltraCompactLandscape ? 'h-[1.45rem] w-[1.45rem]' : isToolbarCompactLandscape ? 'h-7 w-7' : 'h-11 w-11'}`} strokeWidth={2.15} fill="currentColor" />
        ) : (
          <Play className={`ml-0.5 ${isUltraCompactLandscape ? 'h-[1.45rem] w-[1.45rem]' : isToolbarCompactLandscape ? 'h-7 w-7' : 'h-11 w-11'}`} strokeWidth={2.15} fill="currentColor" />
        )}
        {!advancePending && <KeyboardHint>SPACE</KeyboardHint>}
      </button>

      <button
        type="button"
        onClick={onToggleCongregationFade}
        disabled={congregationFadeDisabled}
        aria-pressed={congregationFadeTargetMuted}
        data-live-director-control="fade-out"
        aria-label={congregationFadeTargetMuted
          ? 'Restaurar progresivamente los instrumentos'
          : 'Bajar progresivamente los instrumentos y mantener Click y Guide'}
        title={congregationFadeTargetMuted
          ? 'Restaurar instrumentos · Fade 5s (F)'
          : 'Modo congregación · Instrumentos abajo, Click y Guide activos (F)'}
        aria-keyshortcuts="F"
        className={`${CONTROL_CARD} group relative ${isUltraCompactLandscape ? 'h-11 px-3' : isToolbarCompactLandscape ? 'h-12 px-4' : 'h-[var(--ld-control-height)] px-4'} justify-center disabled:cursor-not-allowed disabled:text-white/24 ${congregationFadeTargetMuted
          ? 'border-cyan-300/32 bg-cyan-300/10 text-cyan-100 shadow-[0_0_16px_rgba(103,232,249,0.10)]'
          : 'text-cyan-100/86 hover:border-cyan-300/26 hover:bg-cyan-300/8'
        }`}
        style={isToolbarCompactLandscape
          ? { width: scaleRem(isUltraCompactLandscape ? 4.5 : 5.2, 4.15) }
          : { flex: '0 0 22%' }}
      >
        <CongregationFadeIcon
          muted={congregationFadeTargetMuted}
          fading={isCongregationFading}
        />
        <KeyboardHint>F</KeyboardHint>
        <span className="sr-only">
          {isCongregationFading
            ? (congregationFadeTargetMuted ? 'Bajando instrumentos' : 'Restaurando instrumentos')
            : (congregationFadeTargetMuted ? 'Instrumentos abajo' : 'Instrumentos normales')}
        </span>
      </button>
    </div>
  );
}
