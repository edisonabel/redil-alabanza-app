// La barra del panel de secciones del Live Director: la sección que suena, el salto o la repetición en marcha, las
// instrucciones de la guía, el arreglo, y los botones de desfase y mapa. Solo dibuja y avisa.
// El dibujo se movió tal cual desde LiveDirectorView.tsx.
import type { Dispatch, RefObject, SetStateAction } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Headphones, Hourglass, Map as MapIcon, Megaphone, X } from 'lucide-react';
import type { useLiveDirectorDynamicGuide } from '../../../hooks/useLiveDirectorDynamicGuide';
import type { JumpSection, SectionJumpController } from '../../../hooks/useLiveDirectorSectionJump';
import { GUIDE_INSTRUCTION_OPTIONS } from '../../../utils/guideSectionCatalog';
import { INSTRUCTION_SHORTCUT_LABELS } from '../../../utils/liveDirectorKeyboard';

/** Dónde va el menú de instrucciones; null: cerrado. Se abre en su propia capa porque el panel recorta lo que sobra. */
type InstructionMenuAnchor = { top: number; right: number } | null;

export function LiveDirectorSectionBar({
  experimentalTools,
  isPlaying,
  activeSection,
  selectedJumpSection,
  sectionCount,
  activeTrackCount,
  sectionJump,
  dynamicGuide,
  instructionMenuAnchor,
  eventNotice,
  hasArrangement,
  arrangement,
  hasSectionMap,
  showSectionMap,
  offsetButtonRef,
  onArmSection,
  onCountIntoSection,
  onInstructionMenuChange,
  onRetryGuide,
  onOffsetClick,
  onToggleSectionMap,
}: {
  experimentalTools: boolean;
  isPlaying: boolean;
  activeSection: JumpSection | null;
  selectedJumpSection: JumpSection | null;
  sectionCount: number;
  activeTrackCount: number;
  sectionJump: Pick<SectionJumpController, 'armed' | 'repeat' | 'notice' | 'preparation' | 'cancel'>;
  dynamicGuide: Pick<ReturnType<typeof useLiveDirectorDynamicGuide>, 'status' | 'error' | 'nextInstruction' | 'speak'>;
  instructionMenuAnchor: InstructionMenuAnchor;
  eventNotice: string;
  hasArrangement: boolean;
  arrangement: { index: number; notice: string };
  hasSectionMap: boolean;
  showSectionMap: boolean;
  offsetButtonRef: RefObject<HTMLButtonElement | null>;
  onArmSection: (sectionId: string) => void;
  /** «Parar y contar» (solo con mapa de REAPER): detiene la canción, cuenta y entra en la sección. */
  onCountIntoSection?: (sectionId: string) => void;
  onInstructionMenuChange: Dispatch<SetStateAction<InstructionMenuAnchor>>;
  onRetryGuide: () => void;
  onOffsetClick: () => void;
  onToggleSectionMap: () => void;
}) {
  return (
    <div data-live-director-section-controls="true" data-live-repeat-count={sectionJump.repeat?.completed ?? 0} className="relative z-40 flex h-11 shrink-0 items-center gap-2 border-b border-white/5 px-3 text-xs text-white/60">
      <span className="shrink-0 text-[0.58rem] font-semibold uppercase tracking-[0.16em] text-white/35">Secciones</span>
      <span className="min-w-0 truncate font-medium text-white/80">{activeSection?.name || '—'}</span>
      {experimentalTools && <>
        {sectionJump.armed ? <span role="status" title={sectionJump.notice} className="flex min-w-0 items-center gap-1.5 text-amber-100/90">
          <ArrowRight size={13} className="shrink-0"/><span className="truncate">{sectionJump.armed.section.name}</span>
          <span aria-label={sectionJump.preparation === 'ready' ? 'Stems listos' : 'Preparando stems'} className={`flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-[10px] font-bold ${sectionJump.preparation === 'ready' ? 'bg-emerald-300/15 text-emerald-200' : 'animate-pulse text-amber-200'}`}>
            <span className={`h-2 w-2 rounded-full ${sectionJump.preparation === 'ready' ? 'bg-emerald-300' : 'bg-amber-200'}`}/>
            {sectionJump.preparation === 'ready' ? `Listo · ${activeTrackCount}/${activeTrackCount}` : 'Precargando…'}
          </span>
          <button type="button" aria-label="Cancelar salto de sección" onClick={sectionJump.cancel} className="flex h-8 w-7 shrink-0 items-center justify-center rounded-lg hover:bg-white/5"><X size={14}/></button>
        </span> : sectionJump.repeat ? <span role="status" title={sectionJump.notice} className="min-w-0 truncate text-cyan-100/70">{sectionJump.repeat.exitRequested ? 'Sale al terminar' : sectionJump.preparation === 'preparing' ? 'Preparando…' : `× ${sectionJump.repeat.completed}`}</span>
        : selectedJumpSection && isPlaying && (selectedJumpSection.id !== activeSection?.id || onCountIntoSection) ? <span className="flex min-w-0 items-center gap-1 text-white/65"><span className="truncate">{selectedJumpSection.name}</span>
          {selectedJumpSection.id !== activeSection?.id && <button type="button" aria-label="Armar salto" title="Armar salto al terminar la sección actual" onClick={() => onArmSection(selectedJumpSection.id)} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-cyan-100 hover:bg-white/5"><ArrowRight size={17}/></button>}
          {onCountIntoSection && <button type="button" data-live-director-control="count-into-section" aria-label={`Parar y contar hacia ${selectedJumpSection.name}`} aria-keyshortcuts="Shift+Enter" title="Parar ya, contar al tempo y entrar justo al inicio de la sección · Shift+Enter" onClick={() => onCountIntoSection(selectedJumpSection.id)} className="flex h-8 shrink-0 items-center gap-1 rounded-lg border border-amber-200/30 px-2 text-[11px] font-semibold text-amber-100 hover:bg-amber-200/10"><Hourglass size={14}/>Parar y contar</button>}
        </span>
        : null}
        <span className="flex-1"/>
        {dynamicGuide.nextInstruction && <span data-live-director-control="next-instruction" title="Próxima instrucción de la guía" className="min-w-0 truncate text-[10px] text-white/50">Próx. instrucción · <span className="text-white/75">{dynamicGuide.nextInstruction.name}</span></span>}
        <button type="button" data-live-director-control="guide-instructions" aria-label="Instrucciones" aria-haspopup="menu" aria-expanded={Boolean(instructionMenuAnchor)} disabled={dynamicGuide.status !== 'ready'} aria-keyshortcuts="I" title={dynamicGuide.status === 'ready' ? 'Decir una instrucción ahora · I (o directo con Z X C V B N M , . -)' : 'Disponible con la guía automática'} onClick={event => { const rect = event.currentTarget.getBoundingClientRect(); onInstructionMenuChange(open => open ? null : { top: rect.bottom + 6, right: window.innerWidth - rect.right }); }} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/35 hover:bg-white/5 hover:text-white/80 disabled:opacity-40 disabled:hover:bg-transparent"><Megaphone size={14}/></button>
        {instructionMenuAnchor && dynamicGuide.status === 'ready' && createPortal(<div role="menu" aria-label="Instrucciones" data-guide-instruction-menu="true" style={{ position: 'fixed', top: instructionMenuAnchor.top, right: instructionMenuAnchor.right }} className="z-[80] w-[27rem] max-w-[calc(100vw-1rem)] rounded-xl border border-white/10 bg-[#17181a] p-2 shadow-[0_14px_32px_rgba(0,0,0,0.4)]">
          <p className="px-2 pb-1.5 pt-0.5 text-[0.58rem] font-semibold uppercase tracking-[0.16em] text-white/35">Instrucciones · se dicen ahora</p>
          <div className="grid grid-cols-3 gap-1">{GUIDE_INSTRUCTION_OPTIONS.map(option => <button key={option.key} type="button" role="menuitem" data-guide-instruction={option.key} aria-keyshortcuts={INSTRUCTION_SHORTCUT_LABELS[option.key]?.replace('⇧', 'Shift+')} onClick={() => { dynamicGuide.speak(option.label); onInstructionMenuChange(null); }} className="flex min-w-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1.5 text-left text-xs text-white/75 hover:bg-white/5 hover:text-white"><span className="min-w-0 flex-1 truncate">{option.label}</span>{INSTRUCTION_SHORTCUT_LABELS[option.key] && <kbd className="shrink-0 rounded border border-white/12 px-1 font-sans text-[0.58rem] font-bold text-white/45">{INSTRUCTION_SHORTCUT_LABELS[option.key]}</kbd>}</button>)}</div>
        </div>, document.body)}
        {dynamicGuide.status === 'error' ? <button type="button" data-live-director-control="guide-status" data-guide-state="error" aria-label="Reintentar guía automática" title={dynamicGuide.error || 'Reintentar guía automática'} onClick={onRetryGuide} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-amber-200/75"><Headphones size={14}/></button>
        : <span data-live-director-control="guide-status" data-guide-state={dynamicGuide.status} role="img" aria-label={dynamicGuide.status === 'loading' ? 'Preparando guía automática' : dynamicGuide.status === 'off' ? 'Guía grabada' : 'Guía automática'} title={dynamicGuide.status === 'loading' ? 'Preparando guía automática' : dynamicGuide.status === 'off' ? 'Guía grabada' : 'Cuenta en español solo al armar un salto que omite o vuelve a una sección'} className={`flex h-8 w-5 shrink-0 items-center justify-center text-white/30 ${dynamicGuide.status === 'loading' ? 'animate-pulse' : ''}`}><Headphones size={13}/></span>}
      </>}
      {eventNotice && <span role="status" title={eventNotice} className="min-w-0 truncate text-[10px] text-cyan-100/60">{eventNotice}</span>}
      {hasArrangement && <span data-live-director-control="arrangement-status" title={arrangement.notice || 'Arreglo de prueba'} className="min-w-0 truncate text-[10px] text-cyan-100/60">Arreglo {arrangement.index + 1}/{sectionCount}{arrangement.notice.startsWith('Arreglo pausado') ? ' · Pausado' : ''}</span>}
      <button ref={offsetButtonRef} type="button" aria-label="Abrir ajuste de desfase" title="Ajustar marcadores con precisión" onClick={onOffsetClick} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/35 hover:bg-white/5 hover:text-white/80">±</button>
      {hasSectionMap && <button type="button" data-live-director-control="section-map" aria-pressed={showSectionMap}
        aria-label={showSectionMap ? 'Ocultar mapa de secciones' : 'Mostrar mapa de secciones'} title={showSectionMap ? 'Ocultar mapa de secciones' : 'Mostrar mapa de secciones'}
        onClick={onToggleSectionMap}
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg hover:bg-white/5 ${showSectionMap ? 'bg-white/8 text-cyan-100/90' : 'text-white/35 hover:text-white/80'}`}><MapIcon size={14}/></button>}
      <span className="sr-only" role="status" aria-live="polite">{[sectionJump.notice, hasArrangement ? arrangement.notice : ''].filter(Boolean).join('. ')}</span>
    </div>
  );
}
