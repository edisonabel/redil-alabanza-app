// La canción abierta desde el repertorio, en el Live Director: portada, título, pistas activas, avance y mapa de
// secciones. Solo dibuja y avisa. Mientras suena, la vista escribe el tiempo y mueve la barra directamente a través
// de sus dos referencias, sin volver a dibujar.
// El dibujo se movió tal cual desde LiveDirectorView.tsx.
import type { RefObject } from 'react';
import { AudioWaveform, ListMusic, Pause, Play } from 'lucide-react';
import { formatCompact } from '../../../utils/liveDirectorTimeFormat';
import type { LiveDirectorSectionVisual } from '../../../utils/liveDirectorSongSession';

export function LiveDirectorSongOverview({
  isUltraCompactLandscape,
  isCompactLandscape,
  scaleRem,
  songCoverArtUrl,
  songCardTitle,
  songCardMeta,
  currentSessionLabel,
  performerLabel,
  isPlaying,
  isManualTempoMode,
  hasPlayableSession,
  hasTrackSession,
  advancedStreamingActive,
  activeTrackCount,
  enabledTrackCount,
  autoDisabledTrackNames,
  sections,
  sectionTimelineTailDuration,
  playbackTimelineDuration,
  navigationTime,
  navigationDuration,
  progressPercent,
  progressTextRef,
  progressBarRef,
  onCoverClick,
}: {
  isUltraCompactLandscape: boolean;
  isCompactLandscape: boolean;
  scaleRem: (baseRem: number, minRem: number) => string;
  songCoverArtUrl: string | null;
  songCardTitle: string;
  songCardMeta: string;
  currentSessionLabel: string;
  performerLabel: string;
  isPlaying: boolean;
  isManualTempoMode: boolean;
  hasPlayableSession: boolean;
  hasTrackSession: boolean;
  advancedStreamingActive: boolean;
  activeTrackCount: number;
  enabledTrackCount: number;
  autoDisabledTrackNames: string[];
  sections: LiveDirectorSectionVisual[];
  sectionTimelineTailDuration: number;
  playbackTimelineDuration: number;
  navigationTime: number;
  navigationDuration: number;
  progressPercent: number;
  progressTextRef: RefObject<HTMLSpanElement | null>;
  progressBarRef: RefObject<HTMLDivElement | null>;
  onCoverClick: () => void;
}) {
  return (
    <div
      className={`flex h-full items-stretch ${isUltraCompactLandscape ? 'gap-1.5' : isCompactLandscape ? 'gap-2' : 'gap-4'}`}
      style={{
        minHeight: scaleRem(
          isUltraCompactLandscape ? 4.35 : isCompactLandscape ? 6.25 : 11.25,
          isUltraCompactLandscape ? 4.1 : isCompactLandscape ? 5.75 : 10.5,
        ),
      }}
    >
      <button
        type="button"
        onClick={onCoverClick}
        className={`ui-pressable-card group relative flex shrink-0 overflow-hidden rounded-[1.35rem] border border-white/10 bg-[linear-gradient(180deg,rgba(35,37,39,0.98),rgba(24,26,28,0.98))] text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] transition-all duration-200 hover:border-white/20 ${isUltraCompactLandscape ? 'p-1' : isCompactLandscape ? 'p-1.5' : 'p-3'}`}
        style={{ width: scaleRem(isUltraCompactLandscape ? 11.6 : isCompactLandscape ? 13.4 : 15, 9.8) }}
        aria-label={hasPlayableSession ? `Volver al inicio de ${currentSessionLabel}` : 'Abrir cargador de canción'}
      >
        <div className="absolute inset-0 overflow-hidden rounded-[1.05rem]">
          {songCoverArtUrl ? (
            <img
              src={songCoverArtUrl}
              alt={`Portada de ${songCardTitle}`}
              crossOrigin="anonymous"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_top,_rgba(129,221,245,0.16),_transparent_34%),linear-gradient(180deg,rgba(52,57,60,0.94),rgba(20,22,24,0.98))] text-white/52">
              <ListMusic className={isUltraCompactLandscape ? 'h-4 w-4' : isCompactLandscape ? 'h-5 w-5' : 'h-8 w-8'} />
            </div>
          )}
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.06)_0%,rgba(0,0,0,0.08)_22%,rgba(0,0,0,0.18)_44%,rgba(0,0,0,0.7)_78%,rgba(0,0,0,0.92)_100%)]" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,_rgba(255,255,255,0.06),_transparent_34%)]" />
        </div>

        <div className={`relative z-10 mt-auto flex items-end ${isUltraCompactLandscape ? 'min-h-[3.7rem] gap-1' : isCompactLandscape ? 'min-h-[4.85rem] gap-1.5' : 'min-h-[6.1rem] gap-3'}`}>
          <div
            className={`flex shrink-0 items-center justify-center rounded-full border transition-all ${isUltraCompactLandscape ? 'h-5 w-5' : isCompactLandscape ? 'h-6 w-6' : 'h-10 w-10'
              } ${isPlaying
                ? 'border-[#43c477]/65 bg-[#43c477]/12 text-[#63e88f] shadow-[0_0_18px_rgba(67,196,119,0.2)]'
                : 'border-white/10 bg-black/28 text-white/72'
              }`}
          >
            {isPlaying ? <Pause className={`${isUltraCompactLandscape ? 'h-3 w-3' : 'h-3.5 w-3.5'}`} /> : <Play className={`ml-0.5 ${isUltraCompactLandscape ? 'h-3 w-3' : 'h-3.5 w-3.5'}`} />}
          </div>
          <div className="min-w-0 pb-0.5">
            <h2 className={`truncate font-semibold tracking-tight text-white drop-shadow-[0_3px_12px_rgba(0,0,0,0.5)] ${isUltraCompactLandscape ? 'text-[0.82rem]' : isCompactLandscape ? 'text-sm' : 'text-[1.2rem]'}`}>
              {songCardTitle}
            </h2>
            <p className={`truncate text-white/74 drop-shadow-[0_3px_12px_rgba(0,0,0,0.5)] ${isUltraCompactLandscape ? 'text-[0.56rem]' : isCompactLandscape ? 'text-[0.65rem]' : 'mt-0.5 text-[0.72rem]'}`}>{songCardMeta}</p>
          </div>
        </div>
      </button>

      <div className={`min-w-0 flex-1 rounded-[1.5rem] border border-white/8 bg-black/16 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] ${isUltraCompactLandscape ? 'px-2 py-1.5' : isCompactLandscape ? 'px-3 py-2' : 'px-5 py-4'}`}>
        <div className={`flex h-full flex-col justify-center ${isUltraCompactLandscape ? 'gap-1.5' : isCompactLandscape ? 'gap-2.5' : 'gap-5'}`}>
          <div className="flex min-w-0 items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex min-w-0 items-baseline gap-2.5">
                <h1 className={`shrink-0 font-semibold tracking-tight text-white ${isUltraCompactLandscape ? 'text-[0.96rem]' : isCompactLandscape ? 'text-[1.15rem]' : 'text-[1.65rem]'}`}>
                  {currentSessionLabel}
                </h1>
                {performerLabel && (
                  <span className={`min-w-0 truncate font-medium text-white/42 ${isUltraCompactLandscape ? 'text-[0.56rem]' : isCompactLandscape ? 'text-[0.68rem]' : 'text-[0.9rem]'}`}>
                    — {performerLabel}
                  </span>
                )}
                {advancedStreamingActive && (
                  <span
                    className={`inline-flex shrink-0 self-center items-center justify-center rounded-full border border-emerald-300/18 bg-emerald-300/8 text-emerald-200/88 shadow-[0_0_14px_rgba(67,196,119,0.10)] ${isUltraCompactLandscape ? 'h-5 w-5' : 'h-6 w-6'}`}
                    aria-label="Motor avanzado activo"
                    title="Motor avanzado activo"
                  >
                    <AudioWaveform className={isUltraCompactLandscape ? 'h-3 w-3' : 'h-3.5 w-3.5'} aria-hidden="true" />
                  </span>
                )}
              </div>
              <p
                className={`font-medium text-white/58 ${isUltraCompactLandscape ? 'mt-0.5 text-[0.62rem]' : isCompactLandscape ? 'mt-1 text-[0.78rem]' : 'mt-1.5 text-[1rem]'}`}
                title={autoDisabledTrackNames.length > 0 ? `Omitidas por estabilidad: ${autoDisabledTrackNames.join(', ')}` : undefined}
              >
                {isManualTempoMode
                  ? 'Click manual · Pad independiente'
                  : hasTrackSession
                  ? `${activeTrackCount}${enabledTrackCount !== activeTrackCount ? ` de ${enabledTrackCount}` : ''} pistas activas`
                  : 'Sin pistas activas'}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2.5">
            <button
              type="button"
              hidden
              data-tutorial-help="LIVE"
              data-tutorial-label="el Live Director"
              aria-label="Ver tutoriales del Live Director"
              className={`tutorial-help-btn shrink-0 !bg-white/[0.06] !text-white/55 !shadow-none hover:!bg-white/10 hover:!text-white/80 ${isUltraCompactLandscape ? '!h-5 !w-5 !text-[11px]' : isCompactLandscape ? '!h-6 !w-6 !text-[13px]' : '!h-7 !w-7 !text-[14px]'}`}
            >?</button>
            <span ref={progressTextRef} className={`shrink-0 font-semibold tabular-nums tracking-[0.12em] text-white/52 ${isUltraCompactLandscape ? 'text-[0.58rem]' : isCompactLandscape ? 'text-[0.72rem]' : 'text-[0.88rem]'}`}>
              {formatCompact(navigationTime)} / {isManualTempoMode ? 'LIBRE' : formatCompact(navigationDuration)}
            </span>
            </div>
          </div>

          <div className="min-w-0">
            <div className={`${isUltraCompactLandscape ? 'h-1' : isCompactLandscape ? 'h-1.5' : 'h-2.5'} rounded-full bg-black/30`}>
              <div
                ref={progressBarRef}
                className="h-full origin-left rounded-full bg-[linear-gradient(90deg,#43c477_0%,#81ddf5_100%)] shadow-[0_0_14px_rgba(67,196,119,0.16)] transition-transform duration-200 will-change-transform"
                style={{
                  transform: `scaleX(${Math.max(hasTrackSession ? progressPercent / 100 : 0, hasTrackSession ? 0.04 : 0)})`,
                }}
              />
            </div>
            {(sections.length > 0 || sectionTimelineTailDuration > 0) && (
              <div className={`flex w-full overflow-hidden ${isUltraCompactLandscape ? 'h-[2px] mt-0.5 rounded-[1px]' : isCompactLandscape ? 'h-[3px] mt-1 rounded-[2px]' : 'h-1 mt-1.5 rounded-full'} opacity-[0.62]`}>
                {sections.map((sec) => {
                  const duration = sec.endTime - sec.startTime;
                  const widthPercent = navigationDuration > 0 ? (duration / navigationDuration) * 100 : 0;
                  return (
                    <div
                      key={`minimap-${sec.id}`}
                      className="h-full border-r border-[#181a1c] last:border-0"
                      style={{ width: `${widthPercent}%`, backgroundColor: sec.accent }}
                      title={sec.name}
                    />
                  );
                })}
                {sectionTimelineTailDuration > 0 && (
                  <div
                    className="h-full bg-white/14"
                    style={{ width: `${playbackTimelineDuration > 0 ? (sectionTimelineTailDuration / playbackTimelineDuration) * 100 : 0}%` }}
                    title="Audio sin seccion marcada"
                  />
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
