import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// DOM mínimo: lo justo para Element.closest con selectores de etiqueta y de atributo.
class FakeElement {
  constructor(tag, attrs = {}, parent = null) {
    this.tag = tag;
    this.attrs = attrs;
    this.parent = parent;
  }
  matchesSimple(selector) {
    const sel = selector.trim();
    const attr = sel.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/);
    if (attr) {
      const [, name, value] = attr;
      return Object.hasOwn(this.attrs, name) && (value === undefined || this.attrs[name] === value);
    }
    return this.tag === sel;
  }
  closest(selectorList) {
    const selectors = selectorList.split(',');
    for (let node = this; node; node = node.parent) {
      if (selectors.some((selector) => node.matchesSimple(selector))) return node;
    }
    return null;
  }
}
globalThis.Element = FakeElement;

const modulePath = process.env.LIVE_DIRECTOR_KEYBOARD_MODULE || '../src/utils/liveDirectorKeyboard.ts';
const keyboard = await import(modulePath);
const {
  INSTRUCTION_KEYS,
  INSTRUCTION_SHIFT_KEYS,
  INSTRUCTION_SHORTCUT_LABELS,
  pressLiveDirectorControl,
  shouldIgnoreDragScrollTarget,
  shouldIgnoreKeyboardShortcutTarget,
  shouldIgnoreSectionKeyboardTarget,
} = keyboard;

// Teclas de instrucciones (fila de encima del espacio).
assert.deepEqual(INSTRUCTION_KEYS, {
  KeyZ: 'softly', KeyX: 'build', KeyC: 'a-capella', KeyV: 'last-time', KeyB: 'drums-in', KeyN: 'all-in', KeyM: 'hold',
  Comma: 'break', Period: 'hits', Slash: 'big-ending',
});
assert.deepEqual(INSTRUCTION_SHIFT_KEYS, {
  KeyZ: 'key-change-down', KeyX: 'key-change-up', KeyC: 'swell', KeyB: 'drums', KeyN: 'bass', KeyM: 'keys', Comma: 'guitar',
});
assert.deepEqual(INSTRUCTION_SHORTCUT_LABELS, {
  softly: 'Z', build: 'X', 'a-capella': 'C', 'last-time': 'V', 'drums-in': 'B', 'all-in': 'N', hold: 'M',
  break: ',', hits: '.', 'big-ending': '-',
  'key-change-down': '⇧Z', 'key-change-up': '⇧X', swell: '⇧C', drums: '⇧B', bass: '⇧N', keys: '⇧M', guitar: '⇧,',
});

// Qué destinos ignoran los atajos y el arrastre.
const body = new FakeElement('body');
const panel = new FakeElement('div', {}, body);
const at = (tag, attrs = {}, parent = panel) => new FakeElement(tag, attrs, parent);
const cases = [
  // [destino, ignora arrastre, ignora atajos globales, ignora atajos de sección]
  ['fondo', panel, false, false, false],
  ['input', at('input'), true, true, true],
  ['textarea', at('textarea'), true, true, true],
  ['select', at('select'), true, true, true],
  ['botón', at('button'), true, true, false],
  ['ícono dentro de botón', at('svg', {}, at('button')), true, true, false],
  ['enlace', at('a'), true, true, false],
  ['label', at('label'), true, false, false],
  ['role=button', at('div', { role: 'button' }), true, false, false],
  ['slider', at('div', { role: 'slider' }), true, false, true],
  ['editable', at('div', { contenteditable: 'true' }), false, true, true],
  ['role=textbox', at('div', { role: 'textbox' }), false, true, true],
  ['zona sin arrastre', at('div', { 'data-no-drag-scroll': 'true' }), true, false, false],
  ['atajos apagados', at('div', { 'data-live-director-shortcuts': 'off' }), false, true, true],
  ['dentro de atajos apagados', at('span', {}, at('div', { 'data-live-director-shortcuts': 'off' })), false, true, true],
];
for (const [name, target, drag, shortcut, section] of cases) {
  assert.equal(shouldIgnoreDragScrollTarget(target), drag, `arrastre: ${name}`);
  assert.equal(shouldIgnoreKeyboardShortcutTarget(target), shortcut, `atajos: ${name}`);
  assert.equal(shouldIgnoreSectionKeyboardTarget(target), section, `secciones: ${name}`);
}
for (const notElement of [null, undefined, {}, 'input']) {
  assert.equal(shouldIgnoreDragScrollTarget(notElement), false);
  assert.equal(shouldIgnoreKeyboardShortcutTarget(notElement), false);
  assert.equal(shouldIgnoreSectionKeyboardTarget(notElement), false);
}

// Pulsar un botón de la pantalla desde el teclado: igual que con el ratón.
let clicks = 0;
const controls = {
  '[data-x="enabled"]': { disabled: false, click: () => { clicks += 1; } },
  '[data-x="disabled"]': { disabled: true, click: () => { clicks += 100; } },
};
globalThis.document = { querySelector: (selector) => controls[selector] || null };
assert.equal(pressLiveDirectorControl('[data-x="enabled"]'), true);
assert.equal(clicks, 1);
assert.equal(pressLiveDirectorControl('[data-x="disabled"]'), false, 'un botón deshabilitado no se pulsa');
assert.equal(pressLiveDirectorControl('[data-x="missing"]'), false);
assert.equal(clicks, 1);

// LiveDirectorView usa el módulo y ya no tiene copias propias.
if (!process.env.LIVE_DIRECTOR_KEYBOARD_MODULE) {
  const view = await readFile(new URL('../src/components/react/LiveDirectorView.tsx', import.meta.url), 'utf8');
  assert.match(view, /\} from '\.\.\/\.\.\/utils\/liveDirectorKeyboard';/);
  assert.doesNotMatch(
    view,
    /const (INSTRUCTION_KEYS|INSTRUCTION_SHIFT_KEYS|INSTRUCTION_SHORTCUT_LABELS|keyCodeLabel|pressLiveDirectorControl|shouldIgnoreDragScrollTarget|shouldIgnoreKeyboardShortcutTarget|shouldIgnoreSectionKeyboardTarget)\b/,
  );
}

console.log('Live Director keyboard checks passed.');
