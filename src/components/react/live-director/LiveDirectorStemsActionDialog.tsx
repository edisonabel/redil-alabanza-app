// Ventana "¿Qué quieres hacer?" de los stems del Live Director: agregar uno, gestionarlos o reemplazarlos todos.
// Solo dibuja y avisa; la vista decide cuándo se muestra, qué se permite y qué hace cada botón.
// El dibujo se movió tal cual desde LiveDirectorView.tsx.
import { FolderOpen, SlidersVertical, Upload, X } from 'lucide-react';

export function LiveDirectorStemsActionDialog({
  useWideTrackLoadModal,
  canAddSingleStem,
  addStemDisabled,
  canManageStemSelection,
  activeTrackCount,
  sessionTrackCount,
  hasSessionTracks,
  currentSessionLabel,
  onClose,
  onAddStem,
  onManageStems,
  onReplaceAll,
}: {
  useWideTrackLoadModal: boolean;
  canAddSingleStem: boolean;
  addStemDisabled: boolean;
  canManageStemSelection: boolean;
  activeTrackCount: number;
  sessionTrackCount: number;
  hasSessionTracks: boolean;
  currentSessionLabel: string;
  onClose: () => void;
  onAddStem: () => void;
  onManageStems: () => void;
  onReplaceAll: () => void;
}) {
  return (
    <div
      className="absolute inset-0 z-[57] flex items-center justify-center bg-black/48 px-4 py-4 backdrop-blur-[10px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="live-director-stems-action-title"
    >
      <div className={`w-full overflow-hidden rounded-[1.75rem] border border-white/10 bg-[linear-gradient(180deg,rgba(18,20,22,0.98),rgba(13,15,17,0.98))] shadow-[0_32px_72px_rgba(0,0,0,0.44)] ${useWideTrackLoadModal ? 'max-w-[58rem]' : 'max-w-[25rem]'}`}>
        <div className={`${useWideTrackLoadModal ? 'px-5 py-4' : 'px-4 py-4'}`}>
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[0.66rem] font-black uppercase tracking-[0.24em] text-cyan-100/58">STEMS</p>
              <h3
                id="live-director-stems-action-title"
                className={`font-semibold tracking-tight text-white ${useWideTrackLoadModal ? 'mt-1 text-[1.28rem]' : 'mt-1 text-[1.08rem]'}`}
              >
                ¿Qué quieres hacer?
              </h3>
              <p className={`max-w-2xl text-white/54 ${useWideTrackLoadModal ? 'mt-1 text-[0.8rem]' : 'mt-1 text-[0.74rem]'}`}>
                Gestiona los stems actuales o carga/reemplaza la secuencia sin recargar la interfaz principal.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="ui-pressable-soft flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-black/26 text-white/58 hover:text-white"
              aria-label="Cerrar opciones de stems"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className={`mt-4 grid ${useWideTrackLoadModal ? `${canAddSingleStem ? 'grid-cols-3' : 'grid-cols-2'} gap-3` : 'grid-cols-1 gap-2.5'}`}>
            {canAddSingleStem && (
              <button
                type="button"
                onClick={onAddStem}
                disabled={addStemDisabled}
                className="ui-pressable-soft group min-h-[8.2rem] rounded-[1.35rem] border border-cyan-300/24 bg-cyan-300/[0.09] p-4 text-left text-cyan-50 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] hover:border-cyan-300/36 hover:bg-cyan-300/[0.13] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-[1rem] border border-cyan-300/24 bg-black/24 text-cyan-100">
                  <Upload className="h-5 w-5" />
                </span>
                <span className="mt-4 block text-[0.96rem] font-semibold tracking-tight text-white">
                  Agregar un stem
                </span>
                <span className="mt-1 block text-[0.74rem] leading-relaxed text-white/56">
                  Sube una sola pista y conserva todos los stems actuales.
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onManageStems}
              disabled={!canManageStemSelection}
              className="ui-pressable-soft group min-h-[8.2rem] rounded-[1.35rem] border border-white/10 bg-white/[0.045] p-4 text-left text-white/82 hover:border-cyan-300/22 hover:bg-white/[0.065] disabled:cursor-not-allowed disabled:border-white/8 disabled:bg-white/[0.025] disabled:text-white/38"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-[1rem] border border-white/10 bg-black/24 text-cyan-100/86">
                <SlidersVertical className="h-5 w-5" />
              </span>
              <span className="mt-4 block text-[0.96rem] font-semibold tracking-tight text-white">
                Gestionar stems
              </span>
              <span className="mt-1 block text-[0.74rem] leading-relaxed text-white/54">
                {canManageStemSelection
                  ? `Prende o apaga pistas antes de aplicar. Ahora: ${activeTrackCount}/${sessionTrackCount} activas.`
                  : 'Disponible cuando la cancion tenga una carpeta multitrack cargada.'}
              </span>
            </button>

            <button
              type="button"
              onClick={onReplaceAll}
              className="ui-pressable-soft group min-h-[8.2rem] rounded-[1.35rem] border border-white/10 bg-white/[0.045] p-4 text-left text-white/82 hover:border-cyan-300/22 hover:bg-white/[0.065]"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-[1rem] border border-white/10 bg-black/24 text-cyan-100/86">
                <FolderOpen className="h-5 w-5" />
              </span>
              <span className="mt-4 block text-[0.96rem] font-semibold tracking-tight text-white">
                Reemplazar todo
              </span>
              <span className="mt-1 block text-[0.74rem] leading-relaxed text-white/52">
                Selecciona otra carpeta y reemplaza la sesión multitrack completa.
              </span>
            </button>
          </div>

          <div className="mt-3 rounded-[1rem] border border-white/8 bg-black/22 px-3 py-2.5">
            <div className="flex items-center justify-between gap-3">
              <p className="truncate text-[0.72rem] font-semibold text-white/74">{currentSessionLabel}</p>
              <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[0.58rem] font-black uppercase tracking-[0.16em] text-white/46">
                {hasSessionTracks ? `${sessionTrackCount} stems` : 'Sin stems'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
