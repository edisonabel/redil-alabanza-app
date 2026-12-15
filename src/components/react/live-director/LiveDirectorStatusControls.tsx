// Grupo izquierdo de la barra del Live Director: volver, tempo y compás, reloj y PAD. Solo dibuja y avisa; la vista
// sale, abre el metrónomo y maneja el pad (tocar o mantener). Mientras suena, la vista escribe la hora directamente
// en los dos textos del reloj a través de sus referencias, sin volver a dibujar.
// El dibujo se movió tal cual desde LiveDirectorView.tsx.
import type { RefObject } from 'react';
import { ChevronLeft } from 'lucide-react';
import { formatClock, formatCompact } from '../../../utils/liveDirectorTimeFormat';
import { CONTROL_CARD, KeyboardHint } from './LiveDirectorControlBits';

export function LiveDirectorStatusControls({
  isUltraCompactLandscape,
  isToolbarCompactLandscape,
  scaleRem,
  backLabel,
  canTogglePulseSubdivision,
  canUseGeneratedClick,
  pulseMultiplier,
  clickDigital,
  bpmControlLabel,
  displayedPulseBpm,
  meterLabel,
  isManualTempoMode,
  navigationTime,
  navigationDuration,
  clockTextRef,
  compactClockTextRef,
  isPadActive,
  padAvailable,
  songKey,
  onBack,
  onTempoClick,
  onPadPointerDown,
  onPadPointerEnd,
  onPadClick,
}: {
  isUltraCompactLandscape: boolean;
  isToolbarCompactLandscape: boolean;
  scaleRem: (baseRem: number, minRem: number) => string;
  backLabel: string;
  canTogglePulseSubdivision: boolean;
  canUseGeneratedClick: boolean;
  pulseMultiplier: number;
  clickDigital: boolean;
  bpmControlLabel: string;
  displayedPulseBpm: number;
  meterLabel: string;
  isManualTempoMode: boolean;
  navigationTime: number;
  navigationDuration: number;
  clockTextRef: RefObject<HTMLSpanElement | null>;
  compactClockTextRef: RefObject<HTMLSpanElement | null>;
  isPadActive: boolean;
  padAvailable: boolean;
  songKey: string;
  onBack: () => void;
  onTempoClick: () => void;
  onPadPointerDown: () => void;
  onPadPointerEnd: () => void;
  onPadClick: () => void;
}) {
  return (
    <div
      data-live-director-control="status-group"
      className={`flex items-stretch ${isToolbarCompactLandscape ? `shrink-0 ${isUltraCompactLandscape ? 'gap-1' : 'gap-1.5'}` : 'min-w-0 justify-start gap-1.5 pr-2'}`}
    >
      <button
        type="button"
        onClick={onBack}
        data-live-director-control="back"
        className={`${CONTROL_CARD} group relative ${isUltraCompactLandscape ? 'h-11 w-11 px-1.5' : isToolbarCompactLandscape ? 'h-12 w-12 px-2' : 'h-[var(--ld-control-height)] w-[4.25rem] px-2.5'} shrink-0 items-center justify-center text-white/85 hover:bg-white/6 hover:text-white`}
        style={isToolbarCompactLandscape ? undefined : { flex: '0 0 16%', width: '16%' }}
        aria-label={backLabel}
        aria-keyshortcuts="Escape"
        title={`${backLabel} (Esc)`}
      >
        <ChevronLeft className={`${isUltraCompactLandscape ? 'h-5 w-5' : isToolbarCompactLandscape ? 'h-6 w-6' : 'h-8 w-8'}`} strokeWidth={isToolbarCompactLandscape ? 2.1 : 2.45} />
        <KeyboardHint>ESC</KeyboardHint>
      </button>

      <button
        type="button"
        data-live-director-control="bpm"
        data-pulse-multiplier={canTogglePulseSubdivision ? pulseMultiplier : undefined}
        onClick={onTempoClick}
        disabled={!canTogglePulseSubdivision && !canUseGeneratedClick}
        aria-label={`Metrónomo${clickDigital ? ' digital' : ''} · ${bpmControlLabel} · Compás ${meterLabel === '—/—' ? 'pendiente de confirmar' : meterLabel}`}
        aria-pressed={canTogglePulseSubdivision ? pulseMultiplier === 2 : undefined}
        title={`Metrónomo${clickDigital ? ' digital' : ''} · ${bpmControlLabel} · ${meterLabel === '—/—' ? 'Compás pendiente: abre el metrónomo para confirmarlo' : `Compás ${meterLabel}`}`}
        className={`flex ${isUltraCompactLandscape ? 'h-11 rounded-[0.8rem] px-1 py-0.5' : isToolbarCompactLandscape ? 'h-12 rounded-[1rem] px-1.5 py-1' : 'h-[var(--ld-control-height)] rounded-[1.45rem] px-2 py-3'} shrink-0 appearance-none flex-col items-center justify-center gap-0.5 border bg-black/16 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200/70 ${canTogglePulseSubdivision
          ? pulseMultiplier === 2
            ? 'cursor-pointer border-cyan-300/42 bg-cyan-300/[0.09] shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_0_20px_rgba(103,232,249,0.08)] active:scale-[0.98]'
            : 'cursor-pointer border-white/12 hover:border-cyan-200/28 hover:bg-white/[0.04] active:scale-[0.98]'
          : canUseGeneratedClick ? 'cursor-pointer border-white/12 hover:border-cyan-200/28' : 'cursor-default border-white/8'}`}
        style={isToolbarCompactLandscape
          ? { width: scaleRem(isUltraCompactLandscape ? 3.05 : 3.75, 2.75) }
          : { flex: '0 0 18%', width: '18%' }}
        data-click-digital={clickDigital || undefined}
      >
        <span className={`font-light leading-none tracking-tight ${clickDigital ? 'text-cyan-100' : 'text-white/92'} ${isUltraCompactLandscape ? 'text-[0.95rem]' : isToolbarCompactLandscape ? 'text-[1.18rem]' : 'text-[1.65rem]'}`}>
          {displayedPulseBpm || '--'}
        </span>
        <div className="h-px w-full bg-white/18" />
        <span data-live-director-time-signature="true" data-meter-confirmed={meterLabel !== '—/—'} className={`${isUltraCompactLandscape ? 'text-[0.78rem]' : isToolbarCompactLandscape ? 'text-sm' : 'text-lg'} font-semibold leading-none text-white/85`}>
          {meterLabel}
        </span>
      </button>

      <div
        data-live-director-control="clock"
        className={`${CONTROL_CARD} ${isUltraCompactLandscape ? 'h-11 px-1.5 py-0.5' : isToolbarCompactLandscape ? 'h-12 px-2 py-1' : 'h-[var(--ld-control-height)] px-4 py-3'} shrink-0 flex-col`}
        style={isToolbarCompactLandscape
          ? { width: scaleRem(isUltraCompactLandscape ? 6.15 : 7.05, 5.6) }
          : { flex: '0 0 36%', width: '36%' }}
      >
        <span ref={clockTextRef} className={`font-light leading-none tracking-tight text-white ${isUltraCompactLandscape ? 'text-[1.28rem]' : isToolbarCompactLandscape ? 'text-[1.7rem]' : 'text-[2.65rem]'}`}>
          {formatClock(navigationTime)}
        </span>
        <span ref={compactClockTextRef} className={`font-medium tabular-nums text-white/58 ${isUltraCompactLandscape ? 'text-[0.56rem]' : isToolbarCompactLandscape ? 'text-[0.72rem]' : 'mt-1 text-[0.96rem]'}`}>
          {formatCompact(navigationTime)} / {isManualTempoMode ? 'LIBRE' : formatCompact(navigationDuration)}
        </span>
      </div>

      <button
        type="button"
        onPointerDown={onPadPointerDown}
        onPointerUp={onPadPointerEnd}
        onPointerLeave={onPadPointerEnd}
        onContextMenu={event => event.preventDefault()}
        onClick={onPadClick}
        disabled={!padAvailable}
        aria-pressed={isPadActive}
        data-live-director-control="pad"
        className={`${CONTROL_CARD} group relative ${isUltraCompactLandscape ? 'h-11 px-1 text-[0.6rem]' : isToolbarCompactLandscape ? 'h-12 px-2 text-[0.72rem]' : 'h-[var(--ld-control-height)] px-3 text-[0.84rem]'} shrink-0 flex-col font-semibold tracking-[0.16em] disabled:cursor-not-allowed disabled:text-white/28 ${isPadActive
          ? 'border-cyan-300/32 bg-cyan-300/10 text-cyan-100 shadow-[0_0_16px_rgba(103,232,249,0.10)]'
          : 'text-cyan-100/82 hover:border-cyan-300/22 hover:bg-cyan-300/7'
          }`}
        style={isToolbarCompactLandscape
          ? { width: scaleRem(isUltraCompactLandscape ? 4.35 : 4.8, 3.75) }
          : { flex: '0 0 24%', width: '24%' }}
        aria-label={isPadActive ? `Stop pad for ${songKey}` : `Play pad for ${songKey}`}
        aria-keyshortcuts="P"
        title={padAvailable ? `${isPadActive ? 'Apagar' : 'Activar'} pad (P) · mantener para el Pad Player (Shift+P)` : 'Pad no disponible'}
      >
        <span>PAD</span>
        <span className={`${isUltraCompactLandscape ? 'mt-0.5 text-[0.48rem]' : 'mt-1 text-[0.62rem]'} tracking-[0.2em] text-white/46`}>
          {isPadActive ? 'ACT' : (songKey || '--')}
        </span>
        <KeyboardHint>P</KeyboardHint>
      </button>
    </div>
  );
}
