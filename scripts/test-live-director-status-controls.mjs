// Grupo izquierdo de la barra del Live Director (volver, tempo y compás, reloj y PAD): toma de LiveDirectorView el
// bloque real, con sus conexiones de verdad, lo dibuja en sus estados y usa cada botón con funciones simuladas.
// El resultado se compara con una huella fija sacada del dibujo original.
// LIVE_DIRECTOR_STATUS_CONTROLS_VIEW apunta a otra copia de LiveDirectorView.tsx (por ejemplo la anterior a sacar el
// grupo) para comprobar que se comporta igual.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const viewPath = process.env.LIVE_DIRECTOR_STATUS_CONTROLS_VIEW || 'src/components/react/LiveDirectorView.tsx';
const view = readFileSync(viewPath, 'utf8');
const importLine = view.split('\n').find(line => line.includes("from './live-director/LiveDirectorStatusControls'")) || '';
// Es lo primero de la barra de arriba.
const header = '            style={toolbarHeaderStyle}\n          >\n';
assert.equal(view.split(header).length, 2, 'la barra de arriba');
const rest = view.split(header)[1];
const closing = importLine ? '\n            />\n' : '\n            </div>\n';
assert.ok(rest.startsWith(importLine ? '            <LiveDirectorStatusControls\n' : '            <div\n              data-live-director-control="status-group"\n'));
const block = rest.slice(0, rest.indexOf(closing) + closing.length);
const scope = ['isUltraCompactLandscape', 'isToolbarCompactLandscape', 'scaleRem', 'resolvedBackLabel', 'isPlaying', 'setShowBackConfirm', 'exitLiveDirector', 'canTogglePulseSubdivision',
  'canUseGeneratedClick', 'manualTempoTransport', 'openClickMixer', 'clickDigital', 'bpmControlLabel', 'displayedPulseBpm', 'meterLabel', 'isManualTempoMode', 'navigationTime', 'navigationDuration',
  'passiveClockTextRef', 'passiveCompactClockTextRef', 'isPadActive', 'resolvedPadUrl', 'songKey', 'isIOSNativeEngineSurface', 'padHoldRef', 'setPadPlayerNotice', 'setShowPadPlayer', 'setPadByUser',
  'setTimeout', 'clearTimeout'];
const { outputFiles } = buildSync({
  stdin: {
    contents: `import { ChevronLeft } from 'lucide-react';
import { formatClock, formatCompact } from '../../utils/liveDirectorTimeFormat';
import { CONTROL_CARD, KeyboardHint } from './live-director/LiveDirectorControlBits';\n${importLine}\nexport function Block({ ${scope.join(', ')} }: any) {\n  return (\n${block}  );\n}\n`,
    resolveDir: 'src/components/react', loader: 'tsx', sourcefile: 'bloque-grupo-izquierdo.tsx',
  },
  bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', external: ['react', 'react/jsx-runtime', 'lucide-react'],
});
const mod = { exports: {} };
// Los íconos se cambian por su nombre: actualizar lucide-react no debe romper esta prueba.
const icons = new Proxy({}, { get: (_, name) => ({ className, strokeWidth }) => React.createElement('svg', { 'data-icon': String(name), className, strokeWidth }) });
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, (id) => (id === 'lucide-react' ? icons : require(id)));
const { Block } = mod.exports;

const log = [];
const note = (name) => (...args) => { log.push([name, ...args]); };
let timers = new Map();
const toggleTempo = () => { log.push(['cambiar pulso']); };
const openMixer = () => { log.push(['abrir metrónomo']); };
const base = {
  isUltraCompactLandscape: false, isToolbarCompactLandscape: false, scaleRem: (size, min) => `${size}-${min}rem`, resolvedBackLabel: 'Volver al evento', isPlaying: false,
  setShowBackConfirm: note('preguntar si sale'), exitLiveDirector: async () => { log.push(['salir']); },
  canTogglePulseSubdivision: false, canUseGeneratedClick: true, manualTempoTransport: { pulseMultiplier: 1, togglePulseSubdivision: toggleTempo }, openClickMixer: openMixer,
  clickDigital: false, bpmControlLabel: '72 BPM.', displayedPulseBpm: 72, meterLabel: '4/4', isManualTempoMode: false, navigationTime: 75, navigationDuration: 245,
  passiveClockTextRef: { current: null }, passiveCompactClockTextRef: { current: null }, isPadActive: false, resolvedPadUrl: '/pad.m4a', songKey: 'G', isIOSNativeEngineSurface: false,
  padHoldRef: { current: { timer: null, opened: false } }, setPadPlayerNotice: note('aviso del pad'), setShowPadPlayer: note('abrir Pad Player'),
  setPadByUser: (next) => { log.push(['pad', `apagado>${next(false)}`, `encendido>${next(true)}`]); },
  setTimeout: (run, ms) => { const id = `t${timers.size + 1}-${ms}`; timers.set(id, run); return id; }, clearTimeout: (id) => { timers.delete(id); },
};
const html = [];
const render = (overrides) => { const out = renderToStaticMarkup(React.createElement(Block, { ...base, ...overrides })); html.push(out); return out; };
const walk = (node) => {
  if (Array.isArray(node)) return node.flatMap(walk);
  if (!node || typeof node !== 'object') return [];
  if (typeof node.type === 'function') return walk(node.type(node.props));
  return [node, ...walk(node.props?.children)];
};
const control = (name, overrides) => {
  const found = walk(Block({ ...base, ...overrides })).filter(node => node.props['data-live-director-control'] === name);
  assert.equal(found.length, 1, name);
  return found[0];
};
const press = (name, overrides) => { log.length = 0; control(name, overrides).props.onClick({ type: 'click' }); return structuredClone(log); };

// Todos los estados del dibujo, en pantalla grande, teléfono horizontal y teléfono pequeño.
for (const size of [{}, { isToolbarCompactLandscape: true }, { isToolbarCompactLandscape: true, isUltraCompactLandscape: true }]) {
  for (const state of [
    {}, { clickDigital: true }, { meterLabel: '—/—' }, { canUseGeneratedClick: false, displayedPulseBpm: 0 }, { isPadActive: true }, { resolvedPadUrl: '', songKey: '' },
    { canTogglePulseSubdivision: true, isManualTempoMode: true }, { canTogglePulseSubdivision: true, isManualTempoMode: true, manualTempoTransport: { pulseMultiplier: 2 } },
  ]) render({ ...size, ...state });
}

// Reloj: los dos textos y las referencias por las que la vista escribe la hora mientras suena.
const clock = walk(control('clock').props.children).filter(node => node.type === 'span');
assert.equal(clock.length, 2);
assert.ok(clock[0].props.ref === base.passiveClockTextRef && clock[1].props.ref === base.passiveCompactClockTextRef, 'cada texto con su referencia');
assert.ok(render().includes('>01:15<') && render().includes('>1:15 / 4:05<') && render({ isManualTempoMode: true }).includes('>1:15 / LIBRE<'));

// Volver: sonando pregunta, en pausa sale.
assert.deepEqual(press('back'), [['salir']]);
assert.deepEqual(press('back', { isPlaying: true }), [['preguntar si sale', true]]);
assert.equal(control('back').props['aria-label'], 'Volver al evento');

// Tempo: abre el metrónomo o cambia el pulso.
assert.deepEqual(press('bpm'), [['abrir metrónomo']]);
assert.deepEqual(press('bpm', { canTogglePulseSubdivision: true }), [['cambiar pulso']]);
assert.deepEqual([{}, { canUseGeneratedClick: false }, { canUseGeneratedClick: false, canTogglePulseSubdivision: true }].map(state => control('bpm', state).props.disabled), [false, true, false]);

// PAD: un toque lo prende o apaga; mantener 550 ms abre el Pad Player y ese toque ya no cambia el pad.
const pad = (state) => control('pad', state).props;
assert.deepEqual(press('pad'), [['pad', 'apagado>true', 'encendido>false']]);
assert.deepEqual(press('pad', { resolvedPadUrl: '' }), []);
assert.deepEqual([pad().disabled, pad({ resolvedPadUrl: '' }).disabled], [false, true]);
for (const release of ['onPointerUp', 'onPointerLeave']) {
  timers = new Map(); log.length = 0;
  pad().onPointerDown({});
  assert.deepEqual([...timers.keys()], ['t1-550']);
  pad()[release]({});
  assert.equal(timers.size, 0, `${release} cancela la espera`);
  assert.deepEqual(log, []);
}
pad().onPointerDown({});
[...timers.values()][0]();
assert.deepEqual(log, [['aviso del pad', ''], ['abrir Pad Player', true]]);
assert.deepEqual(press('pad'), [], 'el toque que abrió el Pad Player no cambia el pad');
assert.deepEqual(press('pad').length, 1, 'el siguiente toque sí');
timers = new Map();
pad({ isIOSNativeEngineSurface: true }).onPointerDown({});
assert.equal(timers.size, 0, 'en la app de iOS mantener no abre el Pad Player');
let prevented = false;
pad().onContextMenu({ preventDefault: () => { prevented = true; } });
assert.ok(prevented, 'mantener no abre el menú del navegador');

const fingerprint = createHash('sha256').update(html.join('\n')).digest('hex').slice(0, 16);
assert.equal(fingerprint, 'ca5d5eaf9a400e8c', 'mismo HTML que el dibujo original de LiveDirectorView');
console.log(`PASS: grupo izquierdo de la barra (${importLine ? 'componente' : 'dibujo dentro de la vista'}).`);
