// Piezas pequeñas de la pantalla del Live Director: el estilo de las tarjetas de control, la pista de tecla
// que aparece al pasar el mouse y el ícono de bajar a la congregación (con su duración).
// Movido tal cual desde LiveDirectorView.tsx.

export const CONGREGATION_FADE_MS = 5000;

export const CONTROL_CARD =
  'ui-pressable-soft flex items-center justify-center rounded-[1.55rem] border border-white/8 bg-[linear-gradient(180deg,rgba(26,27,29,0.96),rgba(17,18,20,0.96))] shadow-[inset_0_1px_0_rgba(255,255,255,0.03),0_24px_40px_rgba(0,0,0,0.25)] transition-all duration-200';

export function KeyboardHint({ children }: { children: string }) {
  return (
    <span className="pointer-events-none absolute right-1.5 top-1.5 z-10 rounded-md border border-white/12 bg-black/58 px-1.5 py-0.5 text-[0.5rem] font-black leading-none text-white/76 opacity-0 shadow-sm transition-opacity group-hover:opacity-100">
      {children}
    </span>
  );
}

export function CongregationFadeIcon({ muted, fading }: { muted: boolean; fading: boolean }) {
  const fillClip = muted ? 'inset(0 100% 0 0)' : 'inset(0 0% 0 0)';

  return (
    <span className="relative block h-7 w-9" aria-hidden="true">
      <svg viewBox="0 0 36 28" className="absolute inset-0 h-full w-full text-white/28">
        <path
          d="M4 4 C10 4 12 8 17 13 C22 18 26 21 32 22"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path d="M4 4 C10 4 12 8 17 13 C22 18 26 21 32 22 L32 24 L4 24 Z" fill="currentColor" opacity="0.2" />
        <path d="M4 24 H32" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
      <svg
        viewBox="0 0 36 28"
        className={`absolute inset-0 h-full w-full text-cyan-200 ${fading ? 'drop-shadow-[0_0_7px_rgba(129,221,245,0.62)]' : ''}`}
        style={{
          clipPath: fillClip,
          transitionProperty: 'clip-path',
          transitionDuration: `${CONGREGATION_FADE_MS}ms`,
          transitionTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)',
        }}
      >
        <path
          d="M4 4 C10 4 12 8 17 13 C22 18 26 21 32 22"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path d="M4 4 C10 4 12 8 17 13 C22 18 26 21 32 22 L32 24 L4 24 Z" fill="currentColor" opacity="0.34" />
        <path d="M4 24 H32" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    </span>
  );
}
