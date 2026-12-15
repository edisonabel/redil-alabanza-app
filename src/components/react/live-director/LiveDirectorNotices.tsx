// Avisos sueltos de la pantalla del Live Director: guardado de la mezcla del evento, sesión pausada,
// límite de stems y stems omitidos al cargar. Solo dibujan y avisan; la vista decide cuándo se muestran
// y qué hace cada botón. El dibujo se movió tal cual desde LiveDirectorView.tsx.
import { Activity, AlertTriangle, SlidersVertical, X } from 'lucide-react';
import type { MultitrackEngineLoadWarning } from '../../../services/MultitrackEngine';

type EventMixSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export function LiveDirectorEventMixSaveStatus({ eventMixSaveStatus, eventMixSaveNotice }: { eventMixSaveStatus: EventMixSaveStatus; eventMixSaveNotice: string }) {
  return (
      <div
        className="pointer-events-none absolute bottom-2 right-4 z-[59] flex items-center gap-1.5 text-[0.68rem]"
        data-live-event-mix-status={eventMixSaveStatus}
        role={eventMixSaveStatus === 'error' ? 'alert' : undefined}
        aria-live={eventMixSaveStatus === 'error' ? 'assertive' : 'off'}
      >
        <span className={eventMixSaveStatus === 'error' ? 'rounded-lg bg-rose-950/95 px-3 py-2 text-rose-100' : 'text-white/45'}>
          {eventMixSaveStatus === 'saved' && <span aria-hidden="true">✓ </span>}{eventMixSaveNotice}
        </span>
      </div>
  );
}

export function LiveDirectorSuspensionNotice({ engineSuspensionNotice, onResume, onClose }: {
  engineSuspensionNotice: { message: string };
  onResume: () => void | Promise<void>;
  onClose: () => void;
}) {
  return (
      <div className="pointer-events-none absolute inset-x-0 top-3 z-[58] flex justify-center px-3">
        <div className="pointer-events-auto w-full max-w-md rounded-[1.15rem] border border-emerald-300/22 bg-[linear-gradient(180deg,rgba(13,27,23,0.97),rgba(8,15,14,0.97))] px-4 py-3 shadow-[0_18px_36px_rgba(0,0,0,0.3)]">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[0.8rem] border border-emerald-300/20 bg-emerald-300/10 text-emerald-100">
              <Activity className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[0.68rem] font-black uppercase tracking-[0.22em] text-emerald-100/72">
                Sesión pausada
              </p>
              <p className="mt-0.5 text-[0.86rem] leading-snug text-white/78">
                {engineSuspensionNotice.message}
              </p>
            </div>
            <button
              type="button"
              onClick={onResume}
              className="ui-pressable-soft shrink-0 rounded-[0.85rem] border border-emerald-300/28 bg-emerald-300/12 px-3 py-2 text-[0.72rem] font-black uppercase tracking-[0.16em] text-emerald-50 hover:bg-emerald-300/18"
            >
              Reanudar
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[0.7rem] border border-white/10 bg-white/5 text-white/64 hover:bg-white/10 hover:text-white"
              aria-label="Cerrar aviso de sesión pausada"
              title="Cerrar"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
  );
}

export function LiveDirectorTrackLimitNotice({ trackLimitNotice, onDismiss }: {
  trackLimitNotice: { key: string; names: string[]; limit: number; total: number };
  onDismiss: () => void;
}) {
  return (
      <div className="pointer-events-none absolute inset-x-0 top-3 z-[56] flex justify-center px-3">
        <div className="pointer-events-auto w-full max-w-xl rounded-[1.1rem] border border-sky-300/22 bg-[linear-gradient(180deg,rgba(13,24,29,0.97),rgba(10,17,21,0.97))] px-4 py-3 shadow-[0_18px_36px_rgba(0,0,0,0.3)]">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[0.75rem] border border-sky-300/22 bg-sky-300/10 text-sky-100">
              <SlidersVertical className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[0.72rem] font-black uppercase tracking-[0.22em] text-sky-100/78">
                Más de {trackLimitNotice.limit} stems
              </p>
              <p className="mt-1 text-[0.88rem] leading-snug text-white/80">
                Se cargarán {trackLimitNotice.limit} de {trackLimitNotice.total}. Omitidos: {trackLimitNotice.names.slice(0, 3).join(', ')}{trackLimitNotice.names.length > 3 ? ` +${trackLimitNotice.names.length - 3}` : ''}.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onDismiss()}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[0.7rem] border border-white/10 bg-white/5 text-white/70 hover:bg-white/10 hover:text-white"
              aria-label="Cerrar aviso de limite de stems"
              title="Cerrar"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
  );
}

export function LiveDirectorLoadWarningBanner({
  loadWarnings,
  showTrackLimitNotice,
  hasUnsupportedStemFormat,
  unsupportedFormatWarnings,
  hasRecoveredSyntheticClick,
  browserPlaybackRecommendation,
  onDismiss,
}: {
  loadWarnings: MultitrackEngineLoadWarning[];
  showTrackLimitNotice: boolean;
  hasUnsupportedStemFormat: boolean;
  unsupportedFormatWarnings: MultitrackEngineLoadWarning[];
  hasRecoveredSyntheticClick: boolean;
  browserPlaybackRecommendation: string;
  onDismiss: () => void;
}) {
  return (
      <div className={`pointer-events-none absolute inset-x-0 ${showTrackLimitNotice ? 'top-[6.4rem]' : 'top-3'} z-[55] flex justify-center px-3`}>
        <div className="pointer-events-auto w-full max-w-xl rounded-[1.1rem] border border-amber-300/25 bg-[linear-gradient(180deg,rgba(34,26,12,0.96),rgba(24,18,8,0.96))] px-4 py-3 shadow-[0_18px_36px_rgba(0,0,0,0.3)]">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[0.75rem] border border-amber-300/25 bg-amber-300/10 text-amber-200">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[0.72rem] font-black uppercase tracking-[0.22em] text-amber-200/80">
                {hasUnsupportedStemFormat
                  ? `Formato incompatible (${unsupportedFormatWarnings.length})`
                  : hasRecoveredSyntheticClick
                    ? 'Click recuperado'
                    : `Stems omitidos (${loadWarnings.length})`}
              </p>
              <p className="mt-1 text-[0.88rem] leading-snug text-white/80">
                {hasUnsupportedStemFormat
                  ? 'Hay stems en MP3 que el motor en vivo no puede usar. La sesión continúa con las pistas compatibles.'
                  : hasRecoveredSyntheticClick
                  ? 'Safari no pudo abrir el click original, así que generamos un click estable para mantener la guía.'
                  : 'La sesión cargó sin estos archivos porque el motor no pudo abrirlos:'}
              </p>
              <ul className="mt-2 space-y-1 text-[0.82rem] leading-snug text-white/72">
                {loadWarnings.slice(0, 4).map((warning) => {
                  const ext = warning.playExtension ? `.${warning.playExtension}` : '';
                  const code = warning.fourCharCode
                    ? ` (${warning.fourCharCode})`
                    : warning.osStatus
                      ? ` (OSStatus ${warning.osStatus})`
                      : '';
                  return (
                    <li key={`${warning.trackId}:${warning.reason}`} className="truncate">
                      {warning.reason === 'unsupported-format' ? (
                        <span>
                          <span className="font-semibold text-white/90">{warning.trackName || warning.trackId}</span>
                          <span className="text-white/60">{ext ? ` ${ext}` : ''}: {warning.message}</span>
                        </span>
                      ) : (
                        <>
                          <span className="font-semibold text-white/90">{warning.trackName || warning.trackId}</span>
                          <span className="text-white/60">{ext}{code}</span>
                        </>
                      )}
                    </li>
                  );
                })}
                {loadWarnings.length > 4 && (
                  <li className="text-white/55">+ {loadWarnings.length - 4} más…</li>
                )}
              </ul>
              <p className="mt-2 text-[0.76rem] leading-snug text-amber-100/70">
                {hasUnsupportedStemFormat
                  ? <>Convierte esos stems a <span className="font-semibold">M4A/AAC-LC (.m4a 256 kbps)</span> y vuelve a subirlos.</>
                  : browserPlaybackRecommendation
                    ? browserPlaybackRecommendation
                    : <>Consejo: pasa los stems problemáticos por el conversor y expórtalos como <span className="font-semibold">M4A/AAC-LC · 256 kbps · 48 kHz · Fast Start</span>.</>}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onDismiss()}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[0.7rem] border border-white/10 bg-white/5 text-white/70 hover:bg-white/10 hover:text-white"
              aria-label="Cerrar aviso de stems omitidos"
              title="Cerrar"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
  );
}
