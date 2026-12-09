// Fader maestro del Live Director: volumen general, el hueco donde se dibuja el medidor de salida y, debajo, lo que
// la vista ponga como contenido («Nivel canción»). Solo dibuja y avisa; el volumen y los medidores son de la vista.
// El dibujo se movió tal cual desde LiveDirectorView.tsx.
import type { ReactNode } from 'react';
import { FaderThumb, PrecisionFaderSurface } from './ChannelStrip';

export function LiveDirectorMasterFader({
  isCompactLandscape,
  isUltraCompactLandscape,
  masterVolume,
  disabled,
  meterTargetRef,
  onMasterVolumeChange,
  onInteractionStart,
  onInteractionEnd,
  children,
}: {
  isCompactLandscape: boolean;
  isUltraCompactLandscape: boolean;
  masterVolume: number;
  disabled: boolean;
  meterTargetRef: (element: HTMLDivElement | null) => void;
  onMasterVolumeChange: (volume: number) => void;
  onInteractionStart: () => void;
  onInteractionEnd: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="p-0.5">
      <div className={`relative flex h-full flex-col items-center border border-white/7 bg-[linear-gradient(180deg,rgba(34,35,37,0.92),rgba(26,27,29,0.94))] ${isUltraCompactLandscape ? 'rounded-[1.18rem] px-0.75 pb-0.75 pt-0.85' : isCompactLandscape ? 'rounded-[1.38rem] px-1.25 pb-1.25 pt-0.95' : 'rounded-[1.75rem] px-3 pb-4 pt-3'}`}>
        <div className={`flex items-center justify-center border border-white/8 bg-black/28 text-white/62 ${isUltraCompactLandscape ? 'mb-1 min-h-[1.75rem] min-w-[1.75rem] rounded-[0.95rem]' : isCompactLandscape ? 'mb-1.5 min-h-[2rem] min-w-[2rem] rounded-[1.05rem]' : 'mb-2 h-10 w-10 rounded-full'}`}>
          <span className={`font-black tracking-[0.18em] ${isUltraCompactLandscape ? 'text-[0.54rem]' : isCompactLandscape ? 'text-[0.65rem]' : 'text-[0.82rem]'}`}>M</span>
        </div>

        <div className="relative flex w-full flex-1 items-center justify-center">
          <div className={`relative h-full w-full ${isUltraCompactLandscape ? 'max-w-[5.2rem]' : isCompactLandscape ? 'max-w-[5.95rem]' : 'max-w-[5.8rem]'}`}>
            <div className={`absolute left-1/2 -translate-x-1/2 rounded-full bg-[#050607] ${isUltraCompactLandscape ? 'top-[8%] bottom-[12%] w-[0.5rem]' : isCompactLandscape ? 'top-[7%] bottom-[11%] w-[0.56rem]' : 'top-[4.5%] bottom-[6.5%] w-[0.72rem]'}`} />
            {Array.from({ length: 7 }).map((_, index) => (
              <div
                key={`master-mark-${index}`}
                className="absolute left-1/2 h-[2px] w-[76%] -translate-x-1/2 rounded-full bg-white/18"
                style={{ bottom: `${14 + index * 11}%` }}
              />
            ))}
            <div ref={meterTargetRef} data-live-director-master-meter-slot="true"
              className={`pointer-events-none absolute left-1/2 -translate-x-1/2 ${isUltraCompactLandscape ? 'top-[8%] bottom-[12%] w-[0.5rem]' : isCompactLandscape ? 'top-[7%] bottom-[11%] w-[0.56rem]' : 'top-[4.5%] bottom-[6.5%] w-[0.72rem]'}`} />
            <FaderThumb
              accent="#81ddf5"
              className={`live-director-master-thumb ${isUltraCompactLandscape ? 'h-[1.85rem]' : isCompactLandscape ? 'h-[2.2rem]' : 'h-[4.35rem]'} w-full ${isUltraCompactLandscape ? 'max-w-[5.1rem]' : isCompactLandscape ? 'max-w-[5.85rem]' : 'max-w-[6.1rem]'} transition-[box-shadow] duration-150`}
              style={{
                bottom: `calc(${10 + masterVolume * 78}% - ${isUltraCompactLandscape ? '0.925rem' : isCompactLandscape ? '1.1rem' : '2.175rem'})`,
                boxShadow: '0 14px 24px rgba(0,0,0,0.35), 0 0 20px rgba(115,209,248,0.18)',
              }}
            />
            <PrecisionFaderSurface value={masterVolume} onChange={onMasterVolumeChange} label="Master volume"
              disabled={disabled} onInteractionStart={onInteractionStart} onInteractionEnd={onInteractionEnd}
              className="absolute inset-y-0 left-1/2 z-20 w-full -translate-x-1/2 cursor-ns-resize rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-cyan-200/60"/>

          </div>
        </div>

        <div className={`text-center ${isUltraCompactLandscape ? 'mt-0' : isCompactLandscape ? 'mt-1' : 'mt-4'}`}>
          {!isCompactLandscape && <p className="text-[0.62rem] font-black uppercase tracking-[0.3em] text-white/28">BUS</p>}
          <p className={`font-semibold text-white/90 ${isUltraCompactLandscape ? 'text-[0.78rem]' : isCompactLandscape ? 'text-[0.9rem]' : 'mt-1 text-[1.15rem]'}`}>Master</p>
          {children}
        </div>
      </div>
    </div>
  );
}
