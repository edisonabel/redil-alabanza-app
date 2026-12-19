// Avisos que ocupan toda la pantalla en lugar del Live Director: teléfono en vertical y canción requerida.
// La vista decide cuándo salen y conserva el contenedor raíz, que se reutiliza al girar el teléfono.
// El dibujo se movió tal cual desde LiveDirectorView.tsx.
import type { CSSProperties } from 'react';
import { Smartphone } from 'lucide-react';

export function LiveDirectorPortraitNotice({ overlayPaddingStyle }: { overlayPaddingStyle: CSSProperties }) {
  return (
    <>
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,_rgba(86,207,255,0.12),_transparent_34%),linear-gradient(180deg,#232628_0%,#17191b_100%)]" />
      <div className="relative flex h-full items-center justify-center" style={overlayPaddingStyle}>
        <div className="max-w-md rounded-[2rem] border border-white/10 bg-black/30 px-8 py-10 text-center shadow-[0_32px_80px_rgba(0,0,0,0.32)] backdrop-blur-xl">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-[1.75rem] border border-cyan-300/20 bg-cyan-300/8 text-cyan-100 shadow-[0_0_26px_rgba(92,207,230,0.18)]">
            <Smartphone className="h-10 w-10 rotate-90" />
          </div>
          <h2 className="mt-6 text-3xl font-semibold tracking-tight text-white">Modo horizontal obligatorio</h2>
          <p className="mt-3 text-lg leading-relaxed text-white/62">
            Esta superficie de direccion en vivo solo funciona en horizontal para uso en escenario.
            Gira el dispositivo para continuar.
          </p>
          <button
            type="button"
            hidden
            data-tutorial-help="LIVE"
            data-tutorial-label="el Live Director"
            className="tutorial-help-btn mt-6 !h-10 !w-auto grid-flow-col gap-2 !px-4 !bg-white/[0.07] !text-[15px] !font-semibold !text-white/70 hover:!bg-white/10"
          >
            <span aria-hidden="true" className="grid h-5 w-5 place-items-center rounded-full border border-white/30 text-[12px]">?</span>
            Cómo se usa
          </button>
        </div>
      </div>
    </>
  );
}

export function LiveDirectorSongRequiredNotice({ overlayPaddingStyle }: { overlayPaddingStyle: CSSProperties }) {
  return (
    <>
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,_rgba(93,214,240,0.08),_transparent_24%),linear-gradient(180deg,#232526_0%,#222425_46%,#202224_100%)]" />
      <div className="relative flex h-full items-center justify-center" style={overlayPaddingStyle}>
        <div className="max-w-2xl rounded-[2rem] border border-white/10 bg-[linear-gradient(180deg,rgba(17,19,21,0.94),rgba(13,15,16,0.94))] px-8 py-9 text-center shadow-[0_32px_80px_rgba(0,0,0,0.32)] backdrop-blur-xl">
          <p className="text-[0.8rem] font-black uppercase tracking-[0.3em] text-cyan-100/62">Cancion requerida</p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white">
            Live Director solo se abre desde una cancion real de la base de datos.
          </h2>
          <p className="mt-4 text-lg leading-relaxed text-white/62">
            Esta superficie no acepta cargas sueltas. Abrela desde <span className="font-semibold text-white/84">Repertorio</span> en la fila de la cancion que quieras preparar.
          </p>
          <div className="mt-6 rounded-[1.4rem] border border-white/8 bg-black/24 px-5 py-4 text-left">
            <p className="text-[0.74rem] font-black uppercase tracking-[0.24em] text-white/40">Flujo correcto</p>
            <p className="mt-2 text-sm leading-relaxed text-white/60">
              1. Ve a <span className="font-semibold text-white/80">Repertorio</span>.
              2. Busca la cancion.
              3. Pulsa <span className="font-semibold text-white/80">Multitrack</span>.
              4. Desde ahi sube la secuencia o los stems y quedaran guardados bajo esa cancion.
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
