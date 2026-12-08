// Teclado del Live Director: atajos de instrucciones y qué teclas o arrastres se ignoran.
// Movido tal cual desde LiveDirectorView.tsx (sin cambios de comportamiento).

// Instrucciones «se dicen ahora»: toda la fila de encima del espacio (posición física, sirve igual en
// teclado español e inglés). Lógica: Z baja / X sube (con Shift, el tono), C A capella, V última Vez,
// B entra Batería, M Mantener; los instrumentos van juntos con Shift (B N M ,).
export const INSTRUCTION_KEYS: Record<string, string> = {
  KeyZ: 'softly', KeyX: 'build', KeyC: 'a-capella', KeyV: 'last-time', KeyB: 'drums-in', KeyN: 'all-in', KeyM: 'hold',
  Comma: 'break', Period: 'hits', Slash: 'big-ending',
};
export const INSTRUCTION_SHIFT_KEYS: Record<string, string> = {
  KeyZ: 'key-change-down', KeyX: 'key-change-up', KeyC: 'swell', KeyB: 'drums', KeyN: 'bass', KeyM: 'keys', Comma: 'guitar',
};
export const keyCodeLabel = (code: string) => code === 'Comma' ? ',' : code === 'Period' ? '.' : code === 'Slash' ? '-' : code.replace(/^Key/, '');
export const INSTRUCTION_SHORTCUT_LABELS: Record<string, string> = Object.fromEntries([
  ...Object.entries(INSTRUCTION_KEYS).map(([code, key]) => [key, keyCodeLabel(code)]),
  ...Object.entries(INSTRUCTION_SHIFT_KEYS).map(([code, key]) => [key, `⇧${keyCodeLabel(code)}`]),
]);
// Pulsa el botón de la pantalla: mismo comportamiento que con el ratón, incluido cuando está deshabilitado.
export const pressLiveDirectorControl = (selector: string) => {
  const control = document.querySelector<HTMLButtonElement>(selector);
  if (!control || control.disabled) return false;
  control.click(); return true;
};

export const shouldIgnoreDragScrollTarget = (target: EventTarget | null) => {
  return target instanceof Element &&
    Boolean(
      target.closest(
        'button, input, a, label, textarea, select, [role="button"], [role="slider"], [data-no-drag-scroll="true"]',
      ),
    );
};

export const shouldIgnoreKeyboardShortcutTarget = (target: EventTarget | null) => {
  return target instanceof Element &&
    Boolean(
      target.closest(
        'input, textarea, select, button, a, [contenteditable="true"], [role="textbox"], [data-live-director-shortcuts="off"]',
      ),
    );
};

export const shouldIgnoreSectionKeyboardTarget = (target: EventTarget | null) => {
  return target instanceof Element &&
    Boolean(
      target.closest(
        'input, textarea, select, [contenteditable="true"], [role="textbox"], [role="slider"], [data-live-director-shortcuts="off"]',
      ),
    );
};
