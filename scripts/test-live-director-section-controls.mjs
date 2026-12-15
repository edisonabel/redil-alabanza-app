// Columna de botones del Live Director (sección anterior y siguiente, mezcla/secciones, grupos y repetir): toma de
// LiveDirectorView el bloque real, con sus botones conectados de verdad, lo dibuja en sus estados y pulsa cada botón
// con funciones simuladas. El resultado se compara con una huella fija sacada del dibujo original.
// LIVE_DIRECTOR_SECTION_CONTROLS_VIEW apunta a otra copia de LiveDirectorView.tsx (por ejemplo la anterior a sacar
// la columna) para comprobar que se comporta igual.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const viewPath = process.env.LIVE_DIRECTOR_SECTION_CONTROLS_VIEW || 'src/components/react/LiveDirectorView.tsx';
const view = readFileSync(viewPath, 'utf8');
// La columna va justo después de la superficie de mezcla o secciones.
const surface = '          {showSectionsPanel && !desktopCombined ? sectionSurface : mixerSurface}\n';
assert.equal(view.split(surface).length, 2, 'la vista muestra la mezcla o las secciones antes de la columna');
const importLine = view.split('\n').find(line => line.includes("from './live-director/LiveDirectorSectionControls'")) || '';
const opening = importLine ? '          <LiveDirectorSectionControls\n' : '          <div className="p-0.5">\n';
const closing = importLine ? '\n          />\n' : '\n          </div>\n';
const rest = view.slice(view.indexOf(opening, view.indexOf(surface)));
const block = rest.slice(0, rest.indexOf(closing) + closing.length);
assert.ok(block.includes('handlePreviousSection') && block.includes('handleNextSection'));
const scope = ['isCompactLandscape', 'isUltraCompactLandscape', 'desktopCombined', 'isManualTempoMode', 'showArrangementEditor', 'showSectionsPanel', 'showMixReturn', 'showGroupsPanel',
  'experimentalTools', 'selectedMultitrackEngine', 'sectionJump', 'hasTrackSession', 'isTransportCueBusy', 'isCongregationFading', 'isPlaying', 'isReady', 'isSectionSeekBusy',
  'handlePreviousSection', 'handleNextSection', 'setSurfaceView', 'startRepeatFromTimeline'];
const { outputFiles } = buildSync({
  stdin: {
    contents: `import { ChevronLeft, ChevronRight, Infinity as InfinityIcon, ListMusic, Repeat1, SlidersVertical } from 'lucide-react';
import { KeyboardHint } from './live-director/LiveDirectorControlBits';\n${importLine}\nexport function Block({ ${scope.join(', ')} }: any) {\n  return (\n${block}  );\n}\n`,
    resolveDir: 'src/components/react', loader: 'tsx', sourcefile: 'bloque-columna-de-botones.tsx',
  },
  bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', external: ['react', 'react/jsx-runtime', 'lucide-react'],
});
const mod = { exports: {} };
// Los íconos se cambian por su nombre: actualizar lucide-react no debe romper esta prueba.
const icons = new Proxy({}, { get: (_, name) => ({ className, size, strokeWidth }) => React.createElement('svg', { 'data-icon': String(name), className, width: size, strokeWidth }) });
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, (id) => (id === 'lucide-react' ? icons : require(id)));
const { Block } = mod.exports;

const buttonsOf = (node) => {
  if (Array.isArray(node)) return node.flatMap(buttonsOf);
  if (!node || typeof node !== 'object') return [];
  if (typeof node.type === 'function') return buttonsOf(node.type(node.props));
  return [...(node.type === 'button' ? [node] : []), ...buttonsOf(node.props?.children)];
};

const log = [];
const note = (name) => (...args) => { log.push([name, ...args]); };
const propsFor = ({ repeat = null, ...overrides } = {}) => ({
  isCompactLandscape: false, isUltraCompactLandscape: false, desktopCombined: false, isManualTempoMode: false, showArrangementEditor: false,
  showSectionsPanel: false, showMixReturn: false, showGroupsPanel: false, experimentalTools: true, selectedMultitrackEngine: { setTrackGroupGain() {} },
  sectionJump: { repeat, cancel: note('cancelar'), exitRepeat: note('salir de la repetición') },
  hasTrackSession: true, isTransportCueBusy: false, isCongregationFading: false, isPlaying: true, isReady: true, isSectionSeekBusy: false,
  handlePreviousSection: () => { log.push(['anterior']); }, handleNextSection: () => { log.push(['siguiente']); },
  // La vista cambia de superficie con una función: se anota a dónde lleva desde cada una.
  setSurfaceView: (next) => { log.push(['superficie', ...['mix', 'sections', 'groups'].map(from => `${from}>${next(from)}`)]); },
  startRepeatFromTimeline: note('repetir'),
  ...overrides,
});
const once = { mode: 'once', exitRequested: false };
const hold = { mode: 'hold', exitRequested: false };
const leaving = { mode: 'hold', exitRequested: true };
const html = [];
const render = (overrides) => { const out = renderToStaticMarkup(React.createElement(Block, propsFor(overrides))); html.push(out); return out; };
const buttons = (overrides) => new Map(buttonsOf(Block(propsFor(overrides))).map(button => [button.props['aria-label'], button]));
const press = (name, overrides) => {
  const button = buttons(overrides).get(name);
  assert.ok(button, name);
  log.length = 0;
  button.props.onClick({ type: 'click' });
  return structuredClone(log);
};

// Todos los estados del dibujo, en pantalla grande, teléfono horizontal y teléfono pequeño.
for (const size of [{}, { isCompactLandscape: true }, { isCompactLandscape: true, isUltraCompactLandscape: true }]) {
  for (const state of [
    {}, { desktopCombined: true, showSectionsPanel: true }, { showSectionsPanel: true, showMixReturn: true }, { showGroupsPanel: true, showMixReturn: true },
    { isManualTempoMode: true }, { experimentalTools: false }, { selectedMultitrackEngine: {} }, { showArrangementEditor: true }, { isPlaying: false },
    { hasTrackSession: false }, { repeat: once }, { repeat: hold }, { repeat: leaving },
  ]) render({ ...size, ...state });
}

// Qué botones salen.
const PREVIOUS = 'Ir a la sección anterior', NEXT = 'Ir a la sección siguiente', SECTIONS = 'Mostrar secciones', MIX = 'Mostrar faders de mezcla';
const GROUPS = 'Mostrar grupos de mezcla', ONCE = 'Repetir sección una vez', HOLD = 'Mantener sección en repetición';
assert.deepEqual([...buttons().keys()], [PREVIOUS, NEXT, SECTIONS, GROUPS, ONCE, HOLD]);
assert.deepEqual([...buttons({ desktopCombined: true }).keys()], [PREVIOUS, NEXT, GROUPS, ONCE, HOLD]);
assert.deepEqual([...buttons({ showMixReturn: true, showGroupsPanel: true }).keys()], [PREVIOUS, NEXT, MIX, 'Volver a mezcla individual', ONCE, HOLD]);
assert.deepEqual([...buttons({ selectedMultitrackEngine: {} }).keys()], [PREVIOUS, NEXT, SECTIONS, ONCE, HOLD]);
for (const basic of [{ experimentalTools: false }, { isManualTempoMode: true }]) {
  assert.deepEqual([...buttons(basic).keys()], [PREVIOUS, NEXT, SECTIONS]);
  assert.ok(render(basic).includes('data-live-director-control-slot="reserved"'), 'sin grupos queda su espacio');
}

// Los atajos G y H pulsan estos botones por su nombre interno, y cada botón anuncia su tecla.
assert.equal(buttons().get(GROUPS).props['data-live-director-control'], 'groups');
assert.equal(buttons().get(HOLD).props['data-live-director-control'], 'repeat-hold');
assert.deepEqual([...buttons().values()].map(button => button.props['aria-keyshortcuts']), ['[', ']', 'Shift+S', 'G', 'R', 'H']);

// Cuándo se bloquea cada uno.
const blocked = (overrides) => [...buttons(overrides)].filter(([, button]) => button.props.disabled).map(([name]) => name);
assert.deepEqual(blocked(), []);
assert.deepEqual(blocked({ hasTrackSession: false }), [PREVIOUS, NEXT]);
assert.deepEqual(blocked({ isTransportCueBusy: true }), [PREVIOUS, NEXT]);
assert.deepEqual(blocked({ isCongregationFading: true }), [PREVIOUS, NEXT, ONCE, HOLD]);
assert.deepEqual(blocked({ showArrangementEditor: true }), [PREVIOUS, NEXT, SECTIONS, GROUPS, ONCE, HOLD]);
for (const stopped of [{ isPlaying: false }, { isReady: false }, { isSectionSeekBusy: true }]) assert.deepEqual(blocked(stopped), [ONCE, HOLD]);
assert.deepEqual(blocked({ isManualTempoMode: true }), [SECTIONS]);

// Cuál aparece encendido.
const lit = (overrides) => [...buttons(overrides)].filter(([, button]) => button.props['aria-pressed']).map(([name]) => name);
assert.deepEqual(lit(), []);
assert.deepEqual(lit({ showSectionsPanel: true, showMixReturn: true }), [MIX]);
assert.deepEqual(lit({ showGroupsPanel: true }), ['Volver a mezcla individual']);
assert.deepEqual(lit({ repeat: once }), [ONCE]);
assert.deepEqual(lit({ repeat: hold }), [HOLD]);
assert.deepEqual(lit({ repeat: leaving }), []);
assert.ok(render({ repeat: leaving }).includes('>Saliendo<') && render({ repeat: hold }).includes('>Hasta salir<'));

// Qué hace cada botón.
assert.deepEqual(press(PREVIOUS), [['anterior']]);
assert.deepEqual(press(NEXT), [['siguiente']]);
assert.deepEqual(press(SECTIONS), [['superficie', 'mix>sections', 'sections>mix', 'groups>mix']]);
assert.deepEqual(press(GROUPS), [['superficie', 'mix>groups', 'sections>groups', 'groups>mix']]);
assert.deepEqual(press(ONCE), [['repetir', 'once']]);
assert.deepEqual(press(ONCE, { repeat: once }), [['cancelar']]);
assert.deepEqual(press(ONCE, { repeat: hold }), [['repetir', 'once']]);
assert.deepEqual(press(HOLD), [['repetir', 'hold']]);
assert.deepEqual(press(HOLD, { repeat: once }), [['repetir', 'hold']]);
assert.deepEqual(press(HOLD, { repeat: hold }), [['salir de la repetición']]);
assert.deepEqual(press(HOLD, { repeat: leaving }), [['repetir', 'hold']]);

const fingerprint = createHash('sha256').update(html.join('\n')).digest('hex').slice(0, 16);
assert.equal(fingerprint, 'dc5454c50d34427c', 'mismo HTML que el dibujo original de LiveDirectorView');
console.log(`PASS: columna de botones (${importLine ? 'componente' : 'dibujo dentro de la vista'}).`);
