// Columna de botones del Live Director: sección anterior y siguiente, cambiar entre mezcla y secciones, grupos
// y repetir la sección. Solo dibuja y avisa; la vista salta, repite, decide cuándo se bloquea cada botón y
// atiende los atajos de teclado. El dibujo se movió tal cual desde LiveDirectorView.tsx.
import { ChevronLeft, ChevronRight, Infinity as InfinityIcon, ListMusic, Repeat1, SlidersVertical } from 'lucide-react';
import { KeyboardHint } from './LiveDirectorControlBits';

export function LiveDirectorSectionControls({
  isCompactLandscape,
  isUltraCompactLandscape,
  desktopCombined,
  isManualTempoMode,
  showArrangementEditor,
  showSectionsPanel,
  showMixReturn,
  showGroupsPanel,
  canMixGroups,
  canRepeatSections,
  sectionRepeat,
  sectionStepDisabled,
  repeatDisabled,
  onPreviousSection,
  onNextSection,
  onToggleSections,
  onToggleGroups,
  onRepeatOnce,
  onRepeatHold,
}: {
  isCompactLandscape: boolean;
  isUltraCompactLandscape: boolean;
  desktopCombined: boolean;
  isManualTempoMode: boolean;
  showArrangementEditor: boolean;
  showSectionsPanel: boolean;
  showMixReturn: boolean;
  showGroupsPanel: boolean;
  canMixGroups: boolean;
  canRepeatSections: boolean;
  sectionRepeat: { mode: 'once' | 'hold'; exitRequested: boolean } | null;
  sectionStepDisabled: boolean;
  repeatDisabled: boolean;
  onPreviousSection: () => void;
  onNextSection: () => void;
  onToggleSections: () => void;
  onToggleGroups: () => void;
  onRepeatOnce: () => void;
  onRepeatHold: () => void;
}) {
  return (
    <div className="p-0.5">
      <div className={`flex h-full flex-col ${isUltraCompactLandscape ? 'gap-0.75' : isCompactLandscape ? 'gap-1' : 'gap-4'}`}>
        <button
          type="button"
          onClick={onPreviousSection}
          disabled={sectionStepDisabled}
          aria-label="Ir a la sección anterior"
          aria-keyshortcuts="["
          title="Sección anterior ([)"
          className={`group relative ui-pressable-soft flex min-h-0 w-full flex-1 flex-col items-center justify-center rounded-[1.2rem] border border-white/8 bg-black/24 px-1 text-white/62 transition-all disabled:cursor-not-allowed disabled:opacity-35 ${isUltraCompactLandscape ? 'rounded-[1rem]' : ''}`}
        >
          <ChevronLeft className={isUltraCompactLandscape ? 'h-3.5 w-3.5' : isCompactLandscape ? 'h-4 w-4' : 'h-6 w-6'} strokeWidth={2.2} />
          <span className={`${isUltraCompactLandscape ? 'text-[0.42rem]' : isCompactLandscape ? 'text-[0.48rem]' : 'text-[0.6rem]'} mt-1 font-black uppercase tracking-[0.13em]`}>
            Anterior
          </span>
          <span className="pointer-events-none absolute right-1.5 top-1.5 rounded-md border border-white/12 bg-white/8 px-1.5 py-0.5 text-[0.5rem] font-black text-white/72 opacity-0 transition-opacity group-hover:opacity-100">
            [
          </span>
        </button>
        <button
          type="button"
          onClick={onNextSection}
          disabled={sectionStepDisabled}
          aria-label="Ir a la sección siguiente"
          aria-keyshortcuts="]"
          title="Sección siguiente (])"
          className={`group relative ui-pressable-soft flex min-h-0 w-full flex-1 flex-col items-center justify-center rounded-[1.2rem] border border-white/8 bg-black/24 px-1 text-white/62 transition-all disabled:cursor-not-allowed disabled:opacity-35 ${isUltraCompactLandscape ? 'rounded-[1rem]' : ''}`}
        >
          <ChevronRight className={isUltraCompactLandscape ? 'h-3.5 w-3.5' : isCompactLandscape ? 'h-4 w-4' : 'h-6 w-6'} strokeWidth={2.2} />
          <span className={`${isUltraCompactLandscape ? 'text-[0.42rem]' : isCompactLandscape ? 'text-[0.48rem]' : 'text-[0.6rem]'} mt-1 font-black uppercase tracking-[0.13em]`}>
            Siguiente
          </span>
          <span className="pointer-events-none absolute right-1.5 top-1.5 rounded-md border border-white/12 bg-white/8 px-1.5 py-0.5 text-[0.5rem] font-black text-white/72 opacity-0 transition-opacity group-hover:opacity-100">
            ]
          </span>
        </button>
        {!desktopCombined && <>
        <button
          type="button"
          onClick={onToggleSections}
          disabled={isManualTempoMode || showArrangementEditor}
          aria-pressed={showSectionsPanel}
          aria-label={showMixReturn ? 'Mostrar faders de mezcla' : 'Mostrar secciones'}
          aria-keyshortcuts="Shift+S"
          title={`${showMixReturn ? 'Mostrar mezcla' : 'Mostrar secciones'} (Shift+S)`}
          className={`group relative ui-pressable-soft flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-1 rounded-[1.2rem] border transition-all disabled:cursor-not-allowed disabled:opacity-35 ${isUltraCompactLandscape ? 'rounded-[1rem] gap-0.5' : ''
            } ${showSectionsPanel
              ? 'border-cyan-300/34 bg-cyan-300/12 text-cyan-50 shadow-[0_0_20px_rgba(129,221,245,0.14)]'
              : 'border-white/8 bg-black/24 text-white/62'
            }`}
        >
          {showMixReturn ? (
            <SlidersVertical className={isUltraCompactLandscape ? 'h-3 w-3' : isCompactLandscape ? 'h-3.5 w-3.5' : 'h-6 w-6'} />
          ) : (
            <ListMusic className={isUltraCompactLandscape ? 'h-3 w-3' : isCompactLandscape ? 'h-3.5 w-3.5' : 'h-6 w-6'} />
          )}
          <span className={`${isUltraCompactLandscape ? 'text-[0.46rem]' : isCompactLandscape ? 'text-[0.52rem]' : 'text-[0.66rem]'} font-black uppercase tracking-[0.16em]`}>
            {showMixReturn ? 'Mezcla' : 'Secciones'}
          </span>
          <span className="pointer-events-none absolute right-1.5 top-1.5 rounded-md border border-white/12 bg-white/8 px-1.5 py-0.5 text-[0.5rem] font-black text-white/72 opacity-0 transition-opacity group-hover:opacity-100">
            ⇧ S
          </span>
        </button>
        </>}
        {canMixGroups ? <button
          type="button" data-live-director-control="groups"
          disabled={showArrangementEditor}
          onClick={onToggleGroups}
          aria-label={showGroupsPanel ? 'Volver a mezcla individual' : 'Mostrar grupos de mezcla'}
          aria-pressed={showGroupsPanel}
          title={`${showGroupsPanel ? 'Volver a mezcla individual' : 'Grupos de mezcla'} · G`} aria-keyshortcuts="G"
          className={`group relative ui-pressable-soft flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-1 rounded-[1.2rem] border px-1 ${showGroupsPanel ? 'border-cyan-300/34 bg-cyan-300/12 text-cyan-50' : 'border-white/8 bg-black/24 text-white/62'}`}
        >
          <SlidersVertical className={isUltraCompactLandscape ? 'h-3 w-3' : isCompactLandscape ? 'h-3.5 w-3.5' : 'h-6 w-6'} />
          <span className={`${isUltraCompactLandscape ? 'text-[0.46rem]' : isCompactLandscape ? 'text-[0.52rem]' : 'text-[0.66rem]'} font-black uppercase tracking-[0.12em]`}>Grupos</span>
          <KeyboardHint>G</KeyboardHint>
        </button> : <div aria-hidden="true" className="min-h-0 w-full flex-1" data-live-director-control-slot="reserved" />}
        {canRepeatSections && <div data-live-director-repeat-controls="true" className="contents">
          <button type="button" data-live-director-control="repeat-once" aria-label="Repetir sección una vez" aria-keyshortcuts="R" aria-pressed={sectionRepeat?.mode === 'once'}
            disabled={repeatDisabled}
            title="Repetir la sección una vez con conteo de entrada al terminar · R"
            className={`ui-pressable-soft flex min-h-8 w-full flex-1 flex-col items-center justify-center gap-1 rounded-[1.2rem] border px-1 disabled:opacity-30 ${sectionRepeat?.mode === 'once' ? 'border-cyan-200/45 bg-cyan-200/15 text-cyan-100' : 'border-white/15 bg-black/35 text-white/80 hover:bg-white/5'}`}
            onClick={onRepeatOnce}>
            <Repeat1 size={isCompactLandscape ? 24 : 28}/><span className={isCompactLandscape ? 'sr-only' : 'text-[10px] font-semibold'}>Una vez</span><KeyboardHint>R</KeyboardHint>
          </button>
          <button type="button" data-live-director-control="repeat-hold" aria-label="Mantener sección en repetición" aria-pressed={sectionRepeat?.mode === 'hold' && !sectionRepeat.exitRequested}
            disabled={repeatDisabled}
            aria-keyshortcuts="H" title={`${sectionRepeat?.mode === 'hold' ? 'Salir de la repetición al terminar esta pasada' : 'Repetir con conteo de entrada hasta salir'} · H`}
            className={`group relative ui-pressable-soft flex min-h-8 w-full flex-1 flex-col items-center justify-center gap-1 rounded-[1.2rem] border px-1 disabled:opacity-30 ${sectionRepeat?.mode === 'hold' && !sectionRepeat.exitRequested ? 'border-cyan-200/45 bg-cyan-200/15 text-cyan-100' : 'border-white/15 bg-black/35 text-white/80 hover:bg-white/5'}`}
            onClick={onRepeatHold}>
            <InfinityIcon size={isCompactLandscape ? 26 : 30}/><span className={isCompactLandscape ? 'sr-only' : 'text-[10px] font-semibold'}>{sectionRepeat?.exitRequested ? 'Saliendo' : 'Hasta salir'}</span><KeyboardHint>H</KeyboardHint>
          </button>
        </div>}
      </div>
    </div>
  );
}
