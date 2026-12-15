// El mapa de la canción del Live Director: la barra pequeña bajo las secciones que se toca, se arrastra o se mueve con
// las flechas. Solo dibuja y avisa; la vista calcula a qué segundo ir.
// El dibujo se movió tal cual desde LiveDirectorView.tsx.
import type { KeyboardEventHandler, PointerEventHandler, RefObject } from 'react';
import type { GuideInstructionCue } from '../../../utils/liveDirectorGuideCues';
import type { LiveDirectorSectionVisual } from '../../../utils/liveDirectorSongSession';
import { clamp, formatClock } from '../../../utils/liveDirectorTimeFormat';

export function LiveDirectorSectionMinimap({
  segments,
  sections,
  instructions,
  activeSectionIndex,
  activeSectionName,
  preparedSectionId,
  navigationTime,
  navigationDuration,
  hoverTime,
  viewportWidthPct,
  disabled,
  isCompactLandscape,
  isUltraCompactLandscape,
  trackRef,
  viewportRef,
  playheadRef,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onKeyDown,
}: {
  /** Bloques en porcentaje de la canción. */
  segments: Array<{ id: string; leftPct: number; widthPct: number; accent: string; name: string }>;
  /** Las mismas secciones en segundos, para nombrar el punto que se arrastra. */
  sections: LiveDirectorSectionVisual[];
  /** null con un arreglo: sus tiempos ya no son los de la canción. */
  instructions: GuideInstructionCue[] | null;
  activeSectionIndex: number;
  activeSectionName: string | undefined;
  /** Destino de un salto armado con sus stems listos. */
  preparedSectionId: string | undefined;
  navigationTime: number;
  navigationDuration: number;
  /** Segundo bajo el dedo mientras se arrastra; null: no se arrastra. */
  hoverTime: number | null;
  viewportWidthPct: number;
  disabled: boolean;
  isCompactLandscape: boolean;
  isUltraCompactLandscape: boolean;
  trackRef: RefObject<HTMLDivElement | null>;
  /** La vista mueve estas dos marcas directamente mientras suena, sin volver a dibujar. */
  viewportRef: RefObject<HTMLDivElement | null>;
  playheadRef: RefObject<HTMLDivElement | null>;
  onPointerDown: PointerEventHandler<HTMLDivElement>;
  onPointerMove: PointerEventHandler<HTMLDivElement>;
  onPointerUp: PointerEventHandler<HTMLDivElement>;
  onPointerCancel: PointerEventHandler<HTMLDivElement>;
  onKeyDown: KeyboardEventHandler<HTMLDivElement>;
}) {
  return (
    <div
      className={`pointer-events-none absolute left-4 right-4 z-40 ${
        isUltraCompactLandscape ? 'bottom-1 h-[20px]' : isCompactLandscape ? 'bottom-1.5 h-[24px]' : 'bottom-2 h-[28px]'
      }`}
    >
      <div
        ref={trackRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onKeyDown={onKeyDown}
        tabIndex={0}
        data-live-section-minimap="true"
        className="pointer-events-auto relative h-full cursor-pointer overflow-hidden rounded-lg border border-white/10 bg-[#0c0f10] focus-visible:outline-2 focus-visible:outline-cyan-200"
        style={{ touchAction: 'none' }}
        aria-label="Mini-mapa de la canción"
        role="slider"
        aria-valuemin={0}
        aria-valuemax={navigationDuration}
        aria-valuenow={clamp(navigationTime, 0, navigationDuration)}
        aria-valuetext={`${formatClock(navigationTime)} · ${activeSectionName || 'Sin sección'}`}
        aria-disabled={disabled}
      >
        {segments.map((seg, index) => {
          const isActive = index === activeSectionIndex;
          const preparedDestination = preparedSectionId === seg.id;
          return (
            <div
              key={seg.id}
              aria-hidden="true"
              data-minimap-section={seg.id}
              data-minimap-preparation={preparedDestination ? 'ready' : undefined}
              title={`${index + 1}. ${seg.name}`}
              className="absolute inset-y-0 flex items-center justify-center overflow-hidden"
              style={{
                left: `${seg.leftPct}%`,
                width: `${seg.widthPct}%`,
                backgroundColor: preparedDestination ? 'rgba(16, 100, 70, .65)' : `color-mix(in srgb, ${seg.accent} ${isActive ? 15 : 6}%, #0c0f10)`,
                border: preparedDestination ? '1px solid #6ee7b7' : `1px solid color-mix(in srgb, ${seg.accent} ${isActive ? 70 : 35}%, transparent)`,
                borderRadius: '3px',
                transition:
                  'background-color 160ms ease',
              }}
            ><span className={`truncate px-0.5 font-medium leading-none text-white/85 ${isUltraCompactLandscape ? 'text-[10px]' : 'text-[11px]'}`}>{seg.name}</span></div>
          );
        })}
        {/* Instrucciones: marcas finas en tiempo de canción (no en arreglos reordenados). */}
        {navigationDuration > 0 && instructions?.map(cue => <div key={cue.id} aria-hidden="true" data-minimap-instruction={cue.id} title={`Instrucción · ${cue.name}`} className="pointer-events-none absolute top-0 h-[6px] w-[2px] -translate-x-1/2 rounded-b-sm bg-white/60" style={{ left: `${clamp(cue.startSec / navigationDuration, 0, 1) * 100}%` }}/>)}
        {/* Viewport marker: qué rango de la canción está visible
            en la lane grande. */}
        <div
          ref={viewportRef}
          aria-hidden="true"
          className="pointer-events-none absolute -top-[2px] -bottom-[2px] rounded-[6px] border border-white/60 shadow-[0_0_0_1px_rgba(0,0,0,0.45)]"
          style={{
            left: '0px',
            width: `${viewportWidthPct}%`,
            transition: 'transform 120ms ease, width 120ms ease',
          }}
        />
        {/* Playhead global */}
        <div
          ref={playheadRef}
          data-live-minimap-playhead="true"
          aria-hidden="true"
          className="pointer-events-none absolute -top-[4px] -bottom-[4px] left-0 w-[2px] rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)]"
          style={{
            left: '0px',
            transform: 'translate3d(-1px, 0, 0)',
            willChange: 'transform',
          }}
        />
      </div>
      {/* Tooltip que sigue al dedo mientras el usuario arrastra
          en el mini-mapa: muestra nombre de sección + timestamp
          para que el seek ciego se convierta en seek informado. */}
      {hoverTime !== null && navigationDuration > 0 && (() => {
        const hoverPct = clamp(
          (hoverTime / navigationDuration) * 100,
          0,
          100,
        );
        const hoverSection = sections.find(
          (s) =>
            hoverTime >= s.startTime &&
            hoverTime < s.endTime,
        );
        const hoverLabel = hoverSection?.name
          ? hoverSection.name
          : 'Sin sección';
        const hoverAccent = hoverSection?.accent ?? '#f59e0b';
        return (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-[34px] flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/18 bg-black/82 px-2.5 py-1 shadow-[0_10px_24px_rgba(0,0,0,0.55)] backdrop-blur-sm"
            style={{
              left: `${hoverPct}%`,
              maxWidth: '70%',
            }}
          >
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: hoverAccent }}
            />
            <span className="truncate text-[0.62rem] font-black uppercase tracking-[0.18em] text-white/92">
              {hoverLabel}
            </span>
            <span className="text-[0.6rem] font-bold tabular-nums text-white/72">
              {formatClock(hoverTime)}
            </span>
          </div>
        );
      })()}
    </div>
  );
}
