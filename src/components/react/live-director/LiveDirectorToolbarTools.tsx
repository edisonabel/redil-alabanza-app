// Grupo derecho de la barra del Live Director: LIVE, canciones (solo en teléfono), Editar, Stems y ayuda (solo en teléfono). Solo dibuja y
// avisa; la vista decide qué se puede usar y hace cada acción. La transmisión la maneja quien monta la vista.
// El dibujo se movió tal cual desde LiveDirectorView.tsx.
import { ListMusic, Pencil, Radio, SlidersVertical } from 'lucide-react';
import { CONTROL_CARD, KeyboardHint } from './LiveDirectorControlBits';

export type LiveDirectorBroadcastState = 'off' | 'checking' | 'occupied' | 'active' | 'unavailable';

export function LiveDirectorToolbarTools({
  isUltraCompactLandscape,
  isToolbarCompactLandscape,
  scaleRem,
  experimentalTools,
  isManualTempoMode,
  showLiveBroadcastControl,
  liveBroadcastState,
  songStripOpen,
  editSongUnavailableReason,
  hasArrangement,
  canUseStemsToolbar,
  isStemsToolbarActive,
  onToggleLiveBroadcast,
  onToggleSongStrip,
  onEditSong,
  onManageStems,
}: {
  isUltraCompactLandscape: boolean;
  isToolbarCompactLandscape: boolean;
  scaleRem: (baseRem: number, minRem: number) => string;
  experimentalTools: boolean;
  isManualTempoMode: boolean;
  showLiveBroadcastControl: boolean;
  liveBroadcastState: LiveDirectorBroadcastState;
  songStripOpen: boolean;
  editSongUnavailableReason: string | null;
  hasArrangement: boolean;
  canUseStemsToolbar: boolean;
  isStemsToolbarActive: boolean;
  onToggleLiveBroadcast: (() => void) | undefined;
  onToggleSongStrip: () => void;
  onEditSong: () => void;
  onManageStems: () => void;
}) {
  return (
    <div data-live-director-control="tools-group" className={`flex items-stretch ${isUltraCompactLandscape ? 'gap-1' : 'gap-1.5'} ${isToolbarCompactLandscape ? 'shrink-0' : 'justify-end'}`}>
      {showLiveBroadcastControl && (
        <button
          type="button"
          onClick={onToggleLiveBroadcast}
          disabled={liveBroadcastState === 'checking' || liveBroadcastState === 'unavailable'}
          aria-pressed={liveBroadcastState === 'active'}
          aria-busy={liveBroadcastState === 'checking' || undefined}
          data-live-director-control="live-broadcast"
          className={`${CONTROL_CARD} group relative ${isUltraCompactLandscape ? 'h-11 px-1.5 text-[0.56rem]' : isToolbarCompactLandscape ? 'h-12 px-2 text-[0.68rem]' : 'h-[var(--ld-control-height)] px-3 text-[0.76rem]'} shrink-0 flex-col font-semibold tracking-[0.16em] disabled:cursor-not-allowed ${liveBroadcastState === 'active'
            ? 'border-emerald-300/55 bg-emerald-500/24 text-emerald-200'
            : liveBroadcastState === 'occupied'
              ? 'border-amber-300/30 bg-amber-300/10 text-amber-100'
              : liveBroadcastState === 'checking'
                ? 'border-cyan-300/28 bg-cyan-300/9 text-cyan-100'
                : liveBroadcastState === 'unavailable'
                  ? 'border-white/7 bg-black/14 text-white/26'
                  : 'text-white/68 hover:border-emerald-300/24 hover:bg-emerald-400/8 hover:text-emerald-50'
          }`}
          style={isToolbarCompactLandscape
            ? { width: scaleRem(isUltraCompactLandscape ? 4.35 : 4.95, 3.75) }
            : { flex: '1 1 0' }}
          aria-label={liveBroadcastState === 'active'
            ? 'Detener transmisión LIVE'
            : liveBroadcastState === 'occupied'
              ? 'LIVE ocupado por otro dispositivo'
              : 'Iniciar transmisión LIVE'}
          title={liveBroadcastState === 'active'
            ? 'Detener transmisión LIVE'
            : liveBroadcastState === 'occupied'
              ? 'Otro dispositivo está enviando LIVE'
              : liveBroadcastState === 'unavailable'
                ? 'LIVE sin conexión'
                : 'Enviar señal LIVE'}
        >
          <Radio className={`${isUltraCompactLandscape ? 'h-3.5 w-3.5' : isToolbarCompactLandscape ? 'h-4 w-4' : 'h-5 w-5'}`} />
          <span className={`${isUltraCompactLandscape ? 'mt-0.5 text-[0.46rem]' : 'mt-1 text-[0.58rem]'} tracking-[0.18em] ${liveBroadcastState === 'active'
            ? 'text-emerald-200'
            : liveBroadcastState === 'occupied'
              ? 'text-amber-100/88'
              : 'text-white/58'
          }`}>
            LIVE
          </span>
        </button>
      )}

      {isUltraCompactLandscape && <button type="button" data-live-director-control="song-strip"
        aria-label={songStripOpen ? 'Ocultar canciones' : 'Mostrar canciones'} aria-pressed={songStripOpen}
        onClick={onToggleSongStrip}
        className={`${CONTROL_CARD} h-11 shrink-0 flex-col px-1.5 font-semibold ${songStripOpen ? 'border-cyan-300/32 bg-cyan-300/10 text-cyan-100' : 'text-white/75 hover:bg-white/5'}`}
        style={{ width: scaleRem(4.35, 3.75) }}><ListMusic className="h-3.5 w-3.5" /><span className="mt-0.5 text-[0.46rem] tracking-[0.12em] text-white/52">CANCIONES</span></button>}
      {/* El motivo va en el contenedor: Safari no muestra el título de un botón deshabilitado. */}
      {experimentalTools && !isManualTempoMode && <span className={`flex ${isToolbarCompactLandscape ? 'shrink-0' : 'flex-1'}`} style={isToolbarCompactLandscape ? { width: scaleRem(isUltraCompactLandscape ? 4.35 : 4.95, 3.75) } : { minWidth: '4rem' }} data-live-director-edit-reason={editSongUnavailableReason ?? undefined}
        title={editSongUnavailableReason ?? `${hasArrangement ? 'Editar arreglo de prueba' : 'Editar canción'} · Shift+E`}><button type="button" data-live-director-control="edit-song" aria-keyshortcuts="Shift+E"
        aria-label="Editar canción" aria-describedby={editSongUnavailableReason ? 'live-director-edit-reason' : undefined}
        disabled={editSongUnavailableReason !== null}
        onClick={onEditSong}
        className={`${CONTROL_CARD} group relative w-full flex-col font-semibold disabled:pointer-events-none disabled:opacity-30 ${isUltraCompactLandscape ? 'h-11 px-1.5' : isToolbarCompactLandscape ? 'h-12 px-2' : 'px-3'} ${hasArrangement ? 'border-cyan-200/40 text-cyan-100' : 'text-white/75 hover:bg-white/5'}`}
        ><Pencil className={isUltraCompactLandscape ? 'h-3.5 w-3.5' : isToolbarCompactLandscape ? 'h-4 w-4' : 'h-5 w-5'}/><span className={`${isUltraCompactLandscape ? 'mt-0.5 text-[0.46rem]' : 'mt-1 text-[0.58rem]'} tracking-[0.18em] text-white/52`}>EDITAR</span><KeyboardHint>⇧ E</KeyboardHint></button>
        {editSongUnavailableReason && <span id="live-director-edit-reason" className="sr-only">{editSongUnavailableReason}</span>}</span>}
      <button
        type="button"
        onClick={onManageStems}
        disabled={!canUseStemsToolbar}
        aria-pressed={isStemsToolbarActive}
        data-live-director-control="stems"
        aria-keyshortcuts="S"
        className={`${CONTROL_CARD} group relative ${isUltraCompactLandscape ? 'h-11 px-1.5 text-[0.56rem]' : isToolbarCompactLandscape ? 'h-12 px-2 text-[0.68rem]' : 'h-[var(--ld-control-height)] px-3 text-[0.76rem]'} shrink-0 flex-col font-semibold tracking-[0.16em] disabled:cursor-not-allowed disabled:text-white/28 ${isStemsToolbarActive
          ? 'border-cyan-300/32 bg-cyan-300/10 text-cyan-100 shadow-[0_0_16px_rgba(103,232,249,0.10)]'
          : 'text-cyan-50 hover:border-cyan-300/22 hover:bg-cyan-300/7'
          }`}
        style={isToolbarCompactLandscape
          ? { width: scaleRem(isUltraCompactLandscape ? 4.35 : 4.95, 3.75) }
          : { flex: showLiveBroadcastControl || experimentalTools ? '1 1 0' : undefined, width: showLiveBroadcastControl || experimentalTools ? undefined : '100%', minWidth: experimentalTools ? '4rem' : undefined }}
        aria-label="Administrar stems"
        title="Administrar stems (S)"
      >
        <SlidersVertical className={`${isUltraCompactLandscape ? 'h-3.5 w-3.5' : isToolbarCompactLandscape ? 'h-4 w-4' : 'h-5 w-5'}`} />
        <span className={`${isUltraCompactLandscape ? 'mt-0.5 text-[0.46rem]' : 'mt-1 text-[0.58rem]'} tracking-[0.18em] text-white/52`}>
          STEMS
        </span>
        <KeyboardHint>S</KeyboardHint>
      </button>
      {/* En el teléfono la tarjeta de la canción (donde va el «?») queda oculta: la ayuda pasa a la barra.
          TutorialHelp lo muestra si hay videos o si quien entra es admin. */}
      {isUltraCompactLandscape && <button type="button" hidden data-live-director-control="tutorials"
        data-tutorial-help="LIVE" data-tutorial-label="el Live Director" aria-label="Ver tutoriales del Live Director"
        className={`${CONTROL_CARD} h-11 shrink-0 flex-col px-1.5 font-semibold text-white/75 hover:bg-white/5 [&[hidden]]:!hidden`}
        style={{ width: scaleRem(3.6, 3.2) }}><span className="text-[0.9rem] leading-none">?</span><span className="mt-0.5 text-[0.46rem] tracking-[0.12em] text-white/52">AYUDA</span></button>}
    </div>
  );
}
