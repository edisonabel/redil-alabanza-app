// Ventanas de confirmación del Live Director: elegir la guía de la canción, volver a descargar la sesión
// y salir mientras suena. Solo dibujan y avisan; la vista decide cuándo se abren y qué hace cada botón.
// El dibujo se movió tal cual desde LiveDirectorView.tsx.

type GuideMode = 'recorded' | 'dynamic';

export function LiveDirectorGuideChooserDialog({ guideMode, dynamicGuideStatus, dynamicGuideError, guideModeNotice, onChoose, onClose }: {
  guideMode: GuideMode;
  dynamicGuideStatus: 'off' | 'loading' | 'ready' | 'error';
  dynamicGuideError: string;
  guideModeNotice: string;
  onChoose: (mode: GuideMode) => void;
  onClose: () => void;
}) {
  return (
      <div className="absolute inset-0 z-[60] flex items-center justify-center bg-black/58 px-5 backdrop-blur-[6px]"
        role="dialog" aria-modal="true" aria-labelledby="live-director-guide-title" data-live-director-guide-chooser={guideMode}
        onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } }}>
        <div className="w-full max-w-md rounded-[1.6rem] border border-white/12 bg-[linear-gradient(180deg,rgba(22,24,26,0.98),rgba(16,18,20,0.98))] px-6 py-6 shadow-[0_32px_72px_rgba(0,0,0,0.42)]">
          <h3 id="live-director-guide-title" className="text-[1.2rem] font-semibold tracking-tight text-white">Guía de esta canción</h3>
          <div className="mt-4 grid gap-2" role="radiogroup" aria-label="Tipo de guía">
            {([
              ['recorded', 'Guía grabada', 'Suena la pista Guide. La voz automática solo habla al saltar de sección y en las instrucciones.'],
              ['dynamic', 'Guía dinámica', 'Silencia la pista Guide. La voz automática anuncia cada sección antes de que entre y dice las instrucciones.'],
            ] as const).map(([mode, title, detail]) => (
              <button key={mode} type="button" role="radio" aria-checked={guideMode === mode} autoFocus={guideMode === mode}
                onClick={() => { onChoose(mode); }}
                className={`ui-pressable-soft rounded-[1rem] border px-4 py-3 text-left ${guideMode === mode ? 'border-cyan-300/50 bg-cyan-300/12' : 'border-white/12 bg-white/4 hover:bg-white/8'}`}>
                <span className="block text-[0.95rem] font-semibold text-white">{title}</span>
                <span className="mt-0.5 block text-[0.8rem] leading-snug text-white/60">{detail}</span>
              </button>
            ))}
          </div>
          <p role="status" className="mt-3 min-h-[1.25rem] text-[0.78rem] text-white/55">
            {dynamicGuideStatus === 'loading' ? 'Preparando la voz automática…' : dynamicGuideStatus === 'error' ? `La voz automática no está disponible: ${dynamicGuideError}` : guideModeNotice}
          </p>
          <button type="button" onClick={() => onClose()}
            className="ui-pressable-soft mt-2 w-full rounded-[1rem] border border-white/12 bg-white/4 px-4 py-3 text-[0.92rem] font-semibold text-white/86 hover:bg-white/8">
            Cerrar
          </button>
        </div>
      </div>
  );
}

export function LiveDirectorRedownloadConfirmDialog({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: () => void }) {
  return (
      <div className="absolute inset-0 z-[60] flex items-center justify-center bg-black/58 px-5 backdrop-blur-[6px]"
        role="dialog" aria-modal="true" aria-labelledby="live-director-redownload-title"
        onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onCancel(); } }}>
        <div className="w-full max-w-sm rounded-[1.6rem] border border-white/12 bg-[linear-gradient(180deg,rgba(22,24,26,0.98),rgba(16,18,20,0.98))] px-6 py-6 shadow-[0_32px_72px_rgba(0,0,0,0.42)]">
          <p className="text-[0.68rem] font-black uppercase tracking-[0.28em] text-emerald-200/82">Sesión cargada</p>
          <h3 id="live-director-redownload-title" className="mt-2 text-[1.25rem] font-semibold tracking-tight text-white">¿Volver a descargar la sesión?</h3>
          <p className="mt-2 text-[0.88rem] leading-relaxed text-white/60">
            Ya está guardada en este equipo. Vuelve a descargarla solo para refrescarla: se revisan los stems y se bajan los que falten o hayan cambiado.
          </p>
          <div className="mt-5 flex items-center gap-3">
            <button type="button" autoFocus onClick={() => onCancel()}
              className="ui-pressable-soft flex-1 rounded-[1rem] border border-white/12 bg-white/4 px-4 py-3 text-[0.92rem] font-semibold text-white/86 hover:bg-white/8">
              Cancelar
            </button>
            <button type="button" onClick={() => { onConfirm(); }}
              className="ui-pressable-soft flex-1 rounded-[1rem] border border-cyan-300/38 bg-cyan-300/12 px-4 py-3 text-[0.92rem] font-semibold text-cyan-50 hover:bg-cyan-300/18">
              Volver a descargar
            </button>
          </div>
        </div>
      </div>
  );
}

export function LiveDirectorBackConfirmDialog({ exitLabel, onCancel, onExit }: { exitLabel: string; onCancel: () => void; onExit: () => void }) {
  return (
      <div
        className="absolute inset-0 z-[60] flex items-center justify-center bg-black/58 backdrop-blur-[6px] px-5"
        role="dialog"
        aria-modal="true"
        aria-labelledby="live-director-back-confirm-title"
      >
        <div className="w-full max-w-sm rounded-[1.6rem] border border-white/12 bg-[linear-gradient(180deg,rgba(22,24,26,0.98),rgba(16,18,20,0.98))] px-6 py-6 shadow-[0_32px_72px_rgba(0,0,0,0.42)]">
          <p className="text-[0.68rem] font-black uppercase tracking-[0.28em] text-amber-200/82">
            La cancion sigue sonando
          </p>
          <h3
            id="live-director-back-confirm-title"
            className="mt-2 text-[1.25rem] font-semibold tracking-tight text-white"
          >
            ¿Salir del Live Director?
          </h3>
          <p className="mt-2 text-[0.88rem] leading-relaxed text-white/60">
            Si sales ahora, la reproduccion se detiene. Toca Cancelar para seguir dirigiendo.
          </p>
          <div className="mt-5 flex items-center gap-3">
            <button
              type="button"
              onClick={() => onCancel()}
              className="ui-pressable-soft flex-1 rounded-[1rem] border border-white/12 bg-white/4 px-4 py-3 text-[0.92rem] font-semibold text-white/86 hover:bg-white/8"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                onExit();
              }}
              className="ui-pressable-soft flex-1 rounded-[1rem] border border-amber-300/38 bg-amber-300/12 px-4 py-3 text-[0.92rem] font-semibold text-amber-50 hover:bg-amber-300/18"
            >
              {exitLabel}
            </button>
          </div>
        </div>
      </div>
  );
}
