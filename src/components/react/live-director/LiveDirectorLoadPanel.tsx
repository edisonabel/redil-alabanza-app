// Panel de carga del Live Director: elegir una pista única o una carpeta de stems, ver lo cargado y borrarlo.
// Solo dibuja y avisa; la vista abre los selectores de archivos, sube, borra y pregunta antes de borrar.
// El dibujo se movió tal cual desde LiveDirectorView.tsx.
import { FolderOpen, Upload, X } from 'lucide-react';
import type { TrackLoadDetail } from './LiveDirectorTrackLoadDialog';

export function LiveDirectorLoadPanel({
  isCompactLandscape,
  hasPersistedSongContext,
  songTitle,
  loaderMode,
  canAddSingleStem,
  busyMessage,
  deletingTrackId,
  hasSessionTracks,
  currentSessionLabel,
  canToggleTrackLoad,
  activeTrackCount,
  sessionTrackCount,
  mappedTrackDetails,
  unmatchedFiles,
  onClose,
  onLoaderModeChange,
  onPickSequenceFile,
  onPickFolder,
  onAddStem,
  onDeleteStem,
  onClearSession,
}: {
  isCompactLandscape: boolean;
  hasPersistedSongContext: boolean;
  songTitle: string;
  loaderMode: 'sequence' | 'folder';
  canAddSingleStem: boolean;
  busyMessage: string | null;
  deletingTrackId: string | null;
  hasSessionTracks: boolean;
  currentSessionLabel: string;
  canToggleTrackLoad: boolean;
  activeTrackCount: number;
  sessionTrackCount: number;
  mappedTrackDetails: TrackLoadDetail[];
  unmatchedFiles: string[];
  onClose: () => void;
  onLoaderModeChange: (mode: 'sequence' | 'folder') => void;
  onPickSequenceFile: () => void;
  onPickFolder: () => void;
  onAddStem: () => void;
  onDeleteStem: (trackId: string) => void;
  onClearSession: () => void;
}) {
  return (
    <div className={`absolute inset-0 z-[45] flex items-center justify-center bg-black/26 backdrop-blur-[8px] ${isCompactLandscape ? 'px-2 py-2' : 'px-6'}`}>
      <div className={`w-full overflow-y-auto rounded-[2rem] border border-white/10 bg-[linear-gradient(180deg,rgba(17,19,21,0.96),rgba(13,15,16,0.96))] shadow-[0_34px_70px_rgba(0,0,0,0.34)] ${isCompactLandscape ? 'max-h-[calc(100dvh-1rem)] max-w-[46rem] p-3' : 'max-w-[62rem] p-6'}`}>
        <div className={`flex items-start justify-between ${isCompactLandscape ? 'gap-3' : 'gap-6'}`}>
          <div>
            <p className="text-[0.78rem] font-black uppercase tracking-[0.28em] text-cyan-100/62">Cargador de sesion</p>
            <h2 className={`font-semibold tracking-tight text-white ${isCompactLandscape ? 'mt-1 text-[1.35rem]' : 'mt-2 text-[2rem]'}`}>
              {hasPersistedSongContext ? `Carga ${songTitle || 'esta cancion'}.` : 'Carga una pista o multitrack.'}
            </h2>
            <p className={`max-w-3xl leading-relaxed text-white/62 ${isCompactLandscape ? 'mt-1 text-[0.84rem]' : 'mt-3 text-[1rem]'}`}>
              Elige una pista unica, agrega un stem o reemplaza la carpeta multitrack.
            </p>
            <p className={`max-w-3xl text-amber-200/70 ${isCompactLandscape ? 'mt-1 text-[0.7rem]' : 'mt-2 text-[0.82rem]'}`}>
              Formato requerido: <span className="font-semibold">M4A/AAC-LC · 256 kbps · 48 kHz · Fast Start</span>. Convierte MP3, FLAC o ALAC antes de cargar.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="ui-pressable-soft fixed right-4 top-4 z-[70] flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-white/10 bg-black/70 text-white/64 backdrop-blur hover:text-white"
            aria-label="Cerrar cargador de sesion"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className={`mt-4 grid ${isCompactLandscape ? 'grid-cols-1 gap-3' : 'grid-cols-[15rem_minmax(0,1fr)] gap-6'}`}>
          <div className={`rounded-[1.5rem] border border-white/8 bg-black/22 ${isCompactLandscape ? 'grid grid-cols-2 gap-2 p-2' : 'p-3'}`}>
            <button
              type="button"
              onClick={() => onLoaderModeChange('sequence')}
              className={`flex w-full items-center gap-3 rounded-[1.2rem] border text-left transition-all ${loaderMode === 'sequence'
                ? 'border-cyan-300/38 bg-cyan-300/12 text-white'
                : 'border-white/8 bg-white/[0.02] text-white/68'
                } ${isCompactLandscape ? 'px-3 py-3' : 'mb-3 px-4 py-4'}`}
            >
              <Upload className="h-5 w-5" />
              <div>
                <p className="text-sm font-semibold">Secuencia unica</p>
                <p className="mt-1 text-xs text-white/52">Una pista.</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onLoaderModeChange('folder')}
              className={`flex w-full items-center gap-3 rounded-[1.2rem] border text-left transition-all ${loaderMode === 'folder'
                ? 'border-cyan-300/38 bg-cyan-300/12 text-white'
                : 'border-white/8 bg-white/[0.02] text-white/68'
                } ${isCompactLandscape ? 'px-3 py-3' : 'px-4 py-4'}`}
            >
              <FolderOpen className="h-5 w-5" />
              <div>
                <p className="text-sm font-semibold">Multitrack</p>
                <p className="mt-1 text-xs text-white/52">Carpeta de stems.</p>
              </div>
            </button>
          </div>

          <div className={`rounded-[1.5rem] border border-white/8 bg-[linear-gradient(180deg,rgba(28,31,33,0.9),rgba(18,19,21,0.9))] ${isCompactLandscape ? 'p-3' : 'p-5'}`}>
            {loaderMode === 'sequence' ? (
              <div>
                <p className="text-[0.76rem] font-black uppercase tracking-[0.24em] text-white/40">Pista unica</p>
                <p className={`text-white/56 ${isCompactLandscape ? 'mt-2 text-sm' : 'mt-3 text-sm'}`}>
                  Sube una sola pista de playback.
                </p>
                <button
                  type="button"
                  onClick={onPickSequenceFile}
                  className={`ui-pressable-soft mt-3 flex items-center justify-center gap-2 rounded-[1rem] border border-white/10 bg-black/28 text-sm font-semibold tracking-[0.12em] text-white/84 ${isCompactLandscape ? 'h-12 px-4' : 'h-14 px-4'}`}
                >
                  <Upload className="h-4 w-4" />
                  ELEGIR ARCHIVO
                </button>
              </div>
            ) : (
              <div>
                <p className="text-[0.76rem] font-black uppercase tracking-[0.24em] text-white/40">Multitrack</p>
                <p className={`text-white/56 ${isCompactLandscape ? 'mt-2 text-sm' : 'mt-3 text-sm'}`}>
                  {canAddSingleStem
                    ? 'Agrega solo el stem que falta o reemplaza toda la carpeta.'
                    : 'Sube una carpeta con stems.'}
                </p>
                <div className={`mt-3 grid gap-2.5 ${canAddSingleStem && !isCompactLandscape ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  {canAddSingleStem && (
                    <button
                      type="button"
                      onClick={onAddStem}
                      disabled={Boolean(busyMessage || deletingTrackId)}
                      className={`ui-pressable-soft flex w-full items-center justify-center gap-3 rounded-[1.2rem] border border-cyan-300/30 bg-cyan-300/10 text-cyan-50 disabled:cursor-not-allowed disabled:opacity-45 ${isCompactLandscape ? 'h-16 px-4' : 'h-28 px-5'}`}
                    >
                      <Upload className={isCompactLandscape ? 'h-5 w-5' : 'h-7 w-7'} />
                      <span className={`${isCompactLandscape ? 'text-sm' : 'text-base'} font-semibold`}>AGREGAR UN STEM</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onPickFolder}
                    disabled={Boolean(busyMessage || deletingTrackId)}
                    className={`ui-pressable-soft flex w-full items-center justify-center gap-3 rounded-[1.2rem] border border-dashed border-white/16 bg-black/24 text-white/78 disabled:cursor-not-allowed disabled:opacity-45 ${isCompactLandscape ? 'h-16 px-4' : canAddSingleStem ? 'h-28 px-5' : 'h-32 px-6'}`}
                  >
                    <FolderOpen className={isCompactLandscape ? 'h-5 w-5' : 'h-7 w-7'} />
                    <span className={`${isCompactLandscape ? 'text-sm' : 'text-base'} font-semibold`}>
                      {canAddSingleStem ? 'REEMPLAZAR CON CARPETA' : 'ELEGIR CARPETA'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            <div className={`mt-4 grid ${isCompactLandscape ? 'grid-cols-3 gap-2' : 'grid-cols-[minmax(0,0.95fr)_minmax(0,0.55fr)_minmax(0,0.55fr)] gap-4'}`}>
              <div className={`rounded-[1.2rem] border border-white/8 bg-black/24 ${isCompactLandscape ? 'p-3' : 'p-4'}`}>
                <p className="text-[0.68rem] font-black uppercase tracking-[0.2em] text-white/38">Sesion</p>
                <p className={`font-semibold text-white ${isCompactLandscape ? 'mt-2 text-sm' : 'mt-3 text-lg'}`}>
                  {hasSessionTracks ? currentSessionLabel : 'Sin sesion'}
                </p>
                <p className={`text-white/54 ${isCompactLandscape ? 'mt-1 text-[0.78rem]' : 'mt-2 text-sm'}`}>
                  {hasSessionTracks
                    ? canToggleTrackLoad && activeTrackCount !== sessionTrackCount
                      ? `${activeTrackCount} activas de ${sessionTrackCount}`
                      : `${activeTrackCount} pista(s)`
                    : 'Aun no hay audio cargado.'}
                </p>
              </div>
              <div className={`rounded-[1.2rem] border border-white/8 bg-black/24 text-center ${isCompactLandscape ? 'p-3' : 'p-4'}`}>
                <p className="text-[0.68rem] font-black uppercase tracking-[0.2em] text-white/38">Cargadas</p>
                <p className={`font-semibold text-white ${isCompactLandscape ? 'mt-2 text-xl' : 'mt-3 text-3xl'}`}>{activeTrackCount}</p>
              </div>
              <div className={`rounded-[1.2rem] border border-white/8 bg-black/24 text-center ${isCompactLandscape ? 'p-3' : 'p-4'}`}>
                <p className="text-[0.68rem] font-black uppercase tracking-[0.2em] text-white/38">Sin mapa</p>
                <p className={`font-semibold text-white ${isCompactLandscape ? 'mt-2 text-xl' : 'mt-3 text-3xl'}`}>{unmatchedFiles.length}</p>
              </div>
            </div>

            <div className={`mt-4 grid ${isCompactLandscape ? 'grid-cols-1 gap-2' : 'grid-cols-[minmax(0,1fr)_minmax(0,0.88fr)] gap-4'}`}>
                <div className="rounded-[1rem] border border-white/8 bg-black/24 p-3">
                  <p className="text-[0.66rem] font-black uppercase tracking-[0.18em] text-white/38">Pistas cargadas</p>
                  <div className={`${isCompactLandscape ? 'mt-2 max-h-36' : 'mt-3 max-h-32'} space-y-2 overflow-y-auto pr-1`}>
                    {mappedTrackDetails.length > 0 ? (
                      mappedTrackDetails.map((track) => (
                        <div
                          key={`mapped-${track.id}-${track.sourceFileName}`}
                          className={`flex items-center gap-2 rounded-[0.9rem] border px-3 py-2 transition-all ${track.enabled
                            ? 'border-white/6 bg-white/[0.03]'
                            : 'border-white/5 bg-white/[0.018] opacity-65'
                            }`}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-white/88">{track.sourceFileName}</p>
                            <div className="mt-1 flex items-center justify-between gap-3">
                              <p className={`min-w-0 truncate text-[0.72rem] uppercase tracking-[0.16em] ${track.enabled ? 'text-cyan-100/56' : 'text-white/34'}`}>
                                {track.trackName}
                              </p>
                              <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[0.54rem] font-black uppercase tracking-[0.18em] ${track.enabled
                                ? 'border-emerald-300/14 bg-emerald-300/[0.07] text-emerald-100/72'
                                : 'border-white/8 bg-black/20 text-white/46'
                                }`}>
                                {track.enabled ? 'Activa' : 'Omitida'}
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onDeleteStem(track.id)}
                            disabled={Boolean(deletingTrackId || busyMessage)}
                            className="ui-pressable-soft flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-rose-300/16 bg-rose-300/[0.06] text-rose-100/72 hover:border-rose-300/28 hover:bg-rose-300/[0.10] hover:text-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
                            aria-label={`Eliminar ${track.sourceFileName} de la sesion y de R2`}
                            title="Eliminar stem de la sesion y de R2"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      ))
                    ) : (
                      <p className="text-sm leading-relaxed text-white/48">Todavia no hay archivos cargados.</p>
                    )}
                  </div>
                </div>

                {!isCompactLandscape && <div className="rounded-[1rem] border border-white/8 bg-black/24 p-3">
                  <p className="text-[0.66rem] font-black uppercase tracking-[0.18em] text-white/38">Archivos sin mapa</p>
                  <div className="mt-3 max-h-32 space-y-2 overflow-y-auto pr-1">
                    {unmatchedFiles.length > 0 ? (
                      unmatchedFiles.map((fileName) => (
                        <div
                          key={`unmatched-${fileName}`}
                          className="rounded-[0.9rem] border border-amber-200/10 bg-amber-200/[0.04] px-3 py-2"
                        >
                          <p className="truncate text-sm font-semibold text-white/82">{fileName}</p>
                          <p className="mt-1 text-[0.72rem] uppercase tracking-[0.16em] text-amber-100/44">
                            Sin regla
                          </p>
                        </div>
                      ))
                    ) : (
                      <p className="text-sm leading-relaxed text-white/48">Todo entro al mixer.</p>
                    )}
                  </div>
                </div>}
              </div>

            {hasSessionTracks && (
              <div className={`mt-4 flex items-center justify-between rounded-[1.2rem] border border-white/8 bg-black/20 ${isCompactLandscape ? 'gap-2 px-3 py-2' : 'px-4 py-3'}`}>
                <p className={`text-white/58 ${isCompactLandscape ? 'text-[0.76rem]' : 'text-sm'}`}>Borra la sesion y limpia sus archivos de R2.</p>
                <button
                  type="button"
                  onClick={onClearSession}
                  className={`ui-pressable-soft rounded-[0.9rem] border border-white/10 bg-white/6 font-semibold tracking-[0.16em] text-white/82 ${isCompactLandscape ? 'px-3 py-2 text-[0.68rem]' : 'px-4 py-2 text-xs'}`}
                >
                  BORRAR SESION + R2
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
