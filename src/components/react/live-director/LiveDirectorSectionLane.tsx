// El carril de secciones del Live Director: los bloques grandes que avanzan con la música. Solo dibuja y avisa; la
// vista decide qué hace cada toque y mueve el carril mientras suena.
// El dibujo se movió tal cual desde LiveDirectorView.tsx.
import type { CSSProperties, MouseEvent, PointerEventHandler, RefObject, WheelEventHandler } from 'react';
import { SECTION_WAVE_BAR_WIDTH_PX } from '../../../utils/liveDirectorSectionWave';
import type { LiveDirectorSectionVisual } from '../../../utils/liveDirectorSongSession';
import { clamp, formatCompact } from '../../../utils/liveDirectorTimeFormat';

export type SectionLaneSegment = {
  section: LiveDirectorSectionVisual;
  wavePath: string;
  waveViewBoxWidth: number;
  widthPx: number;
  leftPx: number;
  // Precomputed style variants so the render map doesn't rebuild these
  // objects on every visual-clock tick. `activeStyle` is used when the
  // segment is the currently-playing section; `inactiveStyle` otherwise.
  activeStyle: CSSProperties;
  inactiveStyle: CSSProperties;
};

export function LiveDirectorSectionLane({
  segments,
  activeSectionIndex,
  keyboardSectionIndex,
  armedSectionId,
  armedPreparation,
  progressPx,
  playheadOffsetPx,
  contentWidthPx,
  trailingPaddingPx,
  tailWidthPx,
  experimentalTools,
  isPlaying,
  isSectionSeekBusy,
  isCongregationFading,
  showSectionMap,
  desktopCombined,
  isCompactLandscape,
  isUltraCompactLandscape,
  scrollRef,
  sectionPlayheadsRef,
  onPointerDown,
  onPointerMove,
  onPointerEnd,
  onWheel,
  onSectionClick,
}: {
  segments: SectionLaneSegment[];
  activeSectionIndex: number;
  /** Bloque elegido con las flechas o con un toque mientras suena. */
  keyboardSectionIndex: number | null;
  /** Destino del salto armado y cómo va su preparación. */
  armedSectionId: string | undefined;
  armedPreparation: 'preparing' | 'ready' | null;
  progressPx: number;
  playheadOffsetPx: number;
  contentWidthPx: number;
  trailingPaddingPx: number;
  /** Audio después de la última sección; 0: no hay. */
  tailWidthPx: number;
  experimentalTools: boolean;
  isPlaying: boolean;
  isSectionSeekBusy: boolean;
  isCongregationFading: boolean;
  showSectionMap: boolean;
  desktopCombined: boolean;
  isCompactLandscape: boolean;
  isUltraCompactLandscape: boolean;
  /** La vista desplaza el carril y mueve la marca de cada bloque directamente mientras suena, sin volver a dibujar. */
  scrollRef: RefObject<HTMLDivElement | null>;
  sectionPlayheadsRef: RefObject<Map<string, HTMLDivElement>>;
  onPointerDown: PointerEventHandler<HTMLDivElement>;
  onPointerMove: PointerEventHandler<HTMLDivElement>;
  /** Al soltar y al cancelarse el gesto. */
  onPointerEnd: PointerEventHandler<HTMLDivElement>;
  onWheel: WheelEventHandler<HTMLDivElement>;
  onSectionClick: (event: MouseEvent<HTMLButtonElement>, section: LiveDirectorSectionVisual, index: number) => void;
}) {
  return (
    <>
      <div className="pointer-events-none absolute inset-y-0 left-0 z-20 w-16 bg-[linear-gradient(90deg,rgba(23,24,26,0.96),rgba(23,24,26,0))]" />
      <div className="pointer-events-none absolute inset-y-0 right-0 z-20 w-16 bg-[linear-gradient(270deg,rgba(23,24,26,0.96),rgba(23,24,26,0))]" />
      <div
        className={`pointer-events-none absolute top-3 z-30 w-[4px] -translate-x-1/2 rounded-full bg-white shadow-[0_0_18px_rgba(255,255,255,0.68)] ${
          !showSectionMap ? 'bottom-3' : isUltraCompactLandscape ? 'bottom-[28px]' : isCompactLandscape ? 'bottom-[36px]' : 'bottom-[44px]'
        }`}
        style={{ left: `${playheadOffsetPx}px` }}
      />
      <div
        ref={scrollRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onWheel={onWheel}
        className="hide-scrollbar relative h-full overflow-x-auto overflow-y-hidden"
        style={{
          touchAction: 'pan-x pinch-zoom',
          overscrollBehaviorX: 'contain',
          WebkitOverflowScrolling: 'touch',
        }}
      >
          <div
            className={`relative flex h-full min-h-0 items-stretch gap-[14px] pt-4 ${!showSectionMap ? 'pb-3' : isUltraCompactLandscape ? 'pb-[32px]' : isCompactLandscape ? 'pb-[40px]' : 'pb-[48px]'}`}
            style={{
              width: `${contentWidthPx}px`,
              paddingLeft: `${playheadOffsetPx}px`,
              paddingRight: `${trailingPaddingPx}px`,
            }}
          >
          {segments.map(({
            section,
            wavePath,
            waveViewBoxWidth,
            widthPx,
            leftPx,
            activeStyle,
            inactiveStyle,
          }, index) => {
            const isActive = index === activeSectionIndex;
            const preparedDestination = armedSectionId === section.id && armedPreparation === 'ready';

            return (
              <button
                key={section.id}
                type="button"
                disabled={isCongregationFading}
                aria-busy={isSectionSeekBusy || undefined}
                data-live-chord-section="true"
                data-live-section-preparation={armedSectionId === section.id ? armedPreparation || 'preparing' : undefined}
                data-live-section-index={index}
                data-live-section-start={section.startTime}
                data-live-section-end={section.endTime}
                title={isCongregationFading ? 'Espera a que termine el fade de congregación' : experimentalTools && isPlaying ? `${section.name} · Doble toque para armar el salto al final de la sección actual` : `${section.name} · ${section.startTime.toFixed(3)}–${section.endTime.toFixed(3)} s`}
                onClick={(event) => onSectionClick(event, section, index)}
                aria-label={`${section.name}${experimentalTools && isPlaying ? '. Doble toque para armar salto al terminar la sección actual' : ''}`}
                aria-pressed={armedSectionId === section.id}
                className="relative h-full shrink-0 rounded-[1.55rem] border text-left transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-45"
                style={{ ...(isActive ? activeStyle : inactiveStyle), ...(experimentalTools && (armedSectionId === section.id || keyboardSectionIndex === index) ? { outline: `2px solid ${preparedDestination ? '#6ee7b7' : armedSectionId === section.id ? '#f5cf79' : '#8de7ef'}`, outlineOffset: '-3px' } : {}), ...(preparedDestination ? { borderColor: '#6ee7b7', background: 'linear-gradient(180deg, rgba(16,80,59,.45), rgba(16,28,24,.96))' } : {}) }}
              >
                <div className="absolute inset-0 rounded-[1.5rem] bg-[repeating-linear-gradient(90deg,rgba(255,255,255,0.03)_0px,rgba(255,255,255,0.03)_2px,transparent_2px,transparent_20px)]" />
                <div className="absolute inset-0 rounded-[1.5rem] bg-black/10" />
                <div
                  className="absolute inset-y-0 left-0 w-px bg-white/12"
                  style={{ opacity: isActive ? 0.52 : 0.2 }}
                />
                <svg
                  aria-hidden="true"
                  className={`pointer-events-none absolute left-4 right-4 -translate-y-1/2 overflow-visible ${desktopCombined ? 'top-[82%] h-[18%]' : 'top-[65%] h-[28%]'}`}
                  style={{ width: 'calc(100% - 2rem)' }}
                  viewBox={`0 0 ${waveViewBoxWidth} 100`}
                  preserveAspectRatio="none"
                >
                  <path
                    d={wavePath}
                    fill="none"
                    stroke="rgba(255,255,255,0.72)"
                    strokeWidth={SECTION_WAVE_BAR_WIDTH_PX}
                    strokeLinecap="round"
                    strokeOpacity={isActive ? 0.96 : 0.7}
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                <div className={`absolute left-4 flex items-center gap-2 rounded-[0.8rem] border border-white/8 bg-black/56 px-2.5 py-1.5 ${desktopCombined ? 'top-2' : 'top-4'}`}>
                  <span
                    className={`flex items-center justify-center rounded-full border px-2 font-semibold ${desktopCombined ? 'h-7 min-w-7 text-xs' : 'h-9 min-w-9 text-sm'}`}
                    style={{
                      borderColor: `${section.accent}90`,
                      color: section.accent,
                      backgroundColor: `${section.accent}1c`,
                    }}
                  >
                    {section.shortLabel}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[1rem] font-semibold text-white/92">{section.name}</p>
                    <p className="mt-0.5 text-[0.72rem] uppercase tracking-[0.18em] text-white/50">
                      {formatCompact(section.startTime)} · {Math.max(0, Math.round(section.endTime - section.startTime))}s
                    </p>
                  </div>
                </div>
                <div
                  ref={(element) => {
                    const playheadRefs = sectionPlayheadsRef.current;
                    if (element) {
                      playheadRefs.set(section.id, element);
                    } else {
                      playheadRefs.delete(section.id);
                    }
                  }}
                  className="pointer-events-none absolute inset-y-4 left-0 rounded-[1.2rem] border border-white/0"
                  style={{
                    // transform is composited on the GPU; `left`
                    // was triggering layout on every visual-clock
                    // tick during playback. `will-change: transform`
                    // keeps the playhead on its own layer so the
                    // section card below doesn't repaint.
                    transform: `translate3d(${clamp(progressPx - leftPx - 1, 0, Math.max(0, widthPx - 2))}px, 0, 0)`,
                    width: '2px',
                    backgroundColor: isActive ? `${section.accent}cc` : 'transparent',
                    boxShadow: isActive ? `0 0 14px ${section.accent}66` : 'none',
                    opacity: isActive ? 1 : 0,
                    willChange: isActive ? 'transform' : 'auto',
                    transition: 'background-color 150ms ease, box-shadow 150ms ease, opacity 150ms ease',
                  }}
                />
              </button>
            );
          })}
          {tailWidthPx > 0 && (
            <div
              aria-hidden="true"
              className="relative h-full shrink-0 rounded-[1.55rem] border border-dashed border-white/8 bg-[linear-gradient(180deg,rgba(29,31,33,0.92),rgba(19,20,22,0.96))]"
              style={{ width: `${tailWidthPx}px` }}
              title="Audio sin seccion marcada"
            >
              <div className="absolute inset-0 rounded-[1.5rem] bg-[repeating-linear-gradient(90deg,rgba(255,255,255,0.025)_0px,rgba(255,255,255,0.025)_2px,transparent_2px,transparent_20px)]" />
              <div className="absolute inset-0 rounded-[1.5rem] bg-black/12" />
            </div>
          )}
        </div>
      </div>
    </>
  );
}
