// Ventana de gestionar stems del Live Director: toma de LiveDirectorView el bloque que la muestra, con sus
// botones y reglas conectados de verdad, lo dibuja en sus estados y pulsa cada botón con funciones simuladas.
// El resultado se compara con una huella fija sacada del dibujo original.
// LIVE_DIRECTOR_TRACK_LOAD_VIEW apunta a otra copia de LiveDirectorView.tsx (por ejemplo la anterior a sacar la
// ventana) para comprobar que se comporta igual.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const viewPath = process.env.LIVE_DIRECTOR_TRACK_LOAD_VIEW || 'src/components/react/LiveDirectorView.tsx';
const view = readFileSync(viewPath, 'utf8');
const start = '      {showTrackLoadModal && canManageStemSelection && (\n';
assert.equal(view.split(start).length, 2, 'la vista muestra la ventana con su condición de siempre');
const block = start + view.split(start)[1].split('\n      )}\n')[0] + '\n      )}\n';
const importLine = view.split('\n').find(line => line.includes("from './live-director/LiveDirectorTrackLoadDialog'")) || '';
const scope = ['showTrackLoadModal', 'canManageStemSelection', 'useWideTrackLoadModal', 'currentSessionLabel', 'trackLoadGuidanceText', 'mappedTrackDetails', 'pendingEnabledMap', 'pendingEnabledCount',
  'sessionTracks', 'sessionActiveTrackLimit', 'hasTrackSession', 'outputLayout', 'outputLayoutLabel', 'isEnsayoMode', 'usesAudioOutputSettings', 'canOpenLoadPanel', 'window',
  'setPendingEnabledMap', 'handleCycleOutputLayout', 'audioOutputLabel', 'handleOpenAudioOutput', 'handleOpenStemsLoader', 'handleCancelTrackLoadModal', 'handleApplyTrackLoadModal'];
const { outputFiles } = buildSync({
  stdin: {
    contents: `import { X } from 'lucide-react';\nimport { stemPriorityRank } from '../../utils/liveDirectorStemPriority';\n${importLine}\nexport function Block({ ${scope.join(', ')} }: any) {\n  return (<>\n${block}  </>);\n}\n`,
    resolveDir: 'src/components/react', loader: 'tsx', sourcefile: 'bloque-gestionar-stems.tsx',
  },
  bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', external: ['react', 'react/jsx-runtime', 'lucide-react'],
});
const mod = { exports: {} };
// Los íconos se cambian por su nombre: actualizar lucide-react no debe romper esta prueba.
const icons = new Proxy({}, { get: (_, name) => ({ className }) => React.createElement('svg', { 'data-icon': String(name), className }) });
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, (id) => (id === 'lucide-react' ? icons : require(id)));
const { Block } = mod.exports;

const buttonsOf = (node) => {
  if (Array.isArray(node)) return node.flatMap(buttonsOf);
  if (!node || typeof node !== 'object') return [];
  if (typeof node.type === 'function') return buttonsOf(node.type(node.props));
  return [...(node.type === 'button' ? [node] : []), ...buttonsOf(node.props?.children)];
};
const nameOf = (button) => button.props['aria-label']
  || renderToStaticMarkup(button).replace(/<\/p>/g, '|').replace(/<[^>]+>/g, '').split('|')[0].trim();

const sessionTracks = [
  { id: 'a', name: 'Efectos FX', sourceFileName: '05-fx.m4a' },
  { id: 'b', name: 'Piano', sourceFileName: '04-piano.m4a' },
  { id: 'c', name: 'Guía', sourceFileName: '02-guia.m4a' },
  { id: 'd', name: 'Click', sourceFileName: '01-click.m4a' },
  { id: 'e', name: 'Piano <2>', sourceFileName: '06-piano-2.m4a', enabled: false },
];
const log = [];
const propsFor = (overrides = {}) => {
  const props = {
    showTrackLoadModal: true, canManageStemSelection: true, useWideTrackLoadModal: true, currentSessionLabel: 'Carpeta <Providencia>', trackLoadGuidanceText: 'Texto de ayuda', sessionTracks,
    pendingEnabledMap: { a: true, b: true, c: true, d: true, e: false }, sessionActiveTrackLimit: 10, hasTrackSession: true, outputLayout: 'guide-left', outputLayoutLabel: 'CLICK+GUÍA L · STEMS R',
    isEnsayoMode: false, usesAudioOutputSettings: true, canOpenLoadPanel: true, window: { alert: (text) => { log.push(['alert', text]); } },
    setPendingEnabledMap: (next) => { log.push(['seleccion', next]); },
    handleCycleOutputLayout: () => { log.push(['salida']); },
    audioOutputLabel: 'Multicanal · BlackHole 16ch', handleOpenAudioOutput: () => { log.push(['salida de audio']); }, handleOpenStemsLoader: () => { log.push(['cargador']); },
    handleCancelTrackLoadModal: () => { log.push(['cancelar']); }, handleApplyTrackLoadModal: () => { log.push(['aplicar']); },
    ...overrides,
  };
  return {
    mappedTrackDetails: props.sessionTracks.map(track => ({ id: track.id, trackName: track.name, sourceFileName: track.sourceFileName, enabled: track.enabled !== false })),
    pendingEnabledCount: props.pendingEnabledMap ? Object.values(props.pendingEnabledMap).filter(Boolean).length : 4,
    ...props,
  };
};
const html = [];
const render = (overrides) => { const out = renderToStaticMarkup(React.createElement(Block, propsFor(overrides))); html.push(out); return out; };
const buttons = (overrides) => buttonsOf(Block(propsFor(overrides)));
const press = (name, overrides) => {
  const found = buttons(overrides).filter(button => nameOf(button) === name);
  assert.ok(found.length >= 1, name);
  log.length = 0;
  found[0].props.onClick({ type: 'click' });
  return structuredClone(log);
};
const pressed = (overrides) => buttons(overrides).filter(button => 'aria-pressed' in button.props).map(button => button.props['aria-pressed']);

// Cuándo se muestra.
assert.equal(render({ showTrackLoadModal: false }), '');
assert.equal(render({ canManageStemSelection: false }), '');

// Dibujo en ancho y angosto, con las dos salidas y con o sin selección pendiente.
for (const useWideTrackLoadModal of [true, false]) {
  for (const outputLayout of ['guide-left', 'guide-right']) {
    for (const pendingEnabledMap of [propsFor().pendingEnabledMap, { a: false, b: true, c: false, d: true, e: true }, null]) render({ useWideTrackLoadModal, outputLayout, pendingEnabledMap });
  }
}
const full = render();
assert.ok(full.includes('4/5') && full.includes('Todos') && full.includes('Piano &lt;2&gt;') && full.includes('Carpeta &lt;Providencia&gt;') && full.includes('Texto de ayuda'));
assert.ok(render({ sessionActiveTrackLimit: 5 }).includes('Todos'));
assert.ok(!render({ sessionActiveTrackLimit: 3 }).includes('Todos'));
assert.deepEqual(pressed(), [true, true, true, true, false]);
assert.deepEqual(pressed({ pendingEnabledMap: { a: false } }), [false, true, true, true, true], 'lo que no está en la selección cuenta como prendido');
assert.deepEqual(pressed({ pendingEnabledMap: null }), [true, true, true, true, false], 'sin selección pendiente se ve lo guardado');
render({ hasTrackSession: false });
const outputButton = (overrides) => buttons(overrides).find(button => nameOf(button).startsWith('Cambiar distribución de salida. Actual: CLICK+GUÍA L'));
assert.equal(outputButton().props.disabled, false);
assert.equal(outputButton({ hasTrackSession: false }).props.disabled, true);

// "Agregar / reemplazar" sale solo fuera del ensayo y con permiso de cargar.
const hasLoader = (overrides) => buttons(overrides).some(button => nameOf(button) === 'Agregar / reemplazar');
assert.equal(hasLoader(), true);
for (const hidden of [{ isEnsayoMode: true }, { canOpenLoadPanel: false }]) {
  render(hidden);
  assert.equal(hasLoader(hidden), false, JSON.stringify(hidden));
}

// Botones simples.
assert.deepEqual(press('Cancelar configuracion de stems'), [['cancelar']]);
assert.deepEqual(press('Cancelar'), [['cancelar']]);
assert.deepEqual(press('Aplicar'), [['aplicar']]);
// Ajustes › Salida de audio se abre desde aquí y muestra el modo y el aparato.
assert.deepEqual(press('Salida de audio: Multicanal · BlackHole 16ch'), [['salida de audio']]);
assert.deepEqual(press('Agregar / reemplazar'), [['cargador']]);
assert.deepEqual(press('Cambiar distribución de salida. Actual: CLICK+GUÍA L · STEMS R'), [['salida']]);

// Selección segura: click, guía y lo más importante hasta el límite; a igual importancia gana la primera.
assert.deepEqual(press('Seleccion segura', { sessionActiveTrackLimit: 3 }), [['seleccion', { a: false, b: true, c: true, d: true, e: false }]]);
assert.deepEqual(press('Seleccion segura', { sessionActiveTrackLimit: 1 }), [['seleccion', { a: false, b: false, c: false, d: true, e: false }]]);
assert.deepEqual(press('Seleccion segura'), [['seleccion', { a: true, b: true, c: true, d: true, e: true }]]);
assert.deepEqual(press('Seleccion segura', { pendingEnabledMap: null }), []);

// Interruptor de cada pista.
const before = propsFor().pendingEnabledMap;
assert.deepEqual(press('06-piano-2.m4a'), [['seleccion', { ...before, e: true }]]);
assert.deepEqual(press('04-piano.m4a'), [['seleccion', { ...before, b: false }]]);
assert.deepEqual(before, { a: true, b: true, c: true, d: true, e: false }, 'no modifica la selección anterior');
assert.deepEqual(press('06-piano-2.m4a', { sessionActiveTrackLimit: 5 }), [['seleccion', { ...before, e: true }]], 'justo hasta el límite se puede');
assert.deepEqual(press('06-piano-2.m4a', { sessionActiveTrackLimit: 4 }), [['alert', 'Para estabilidad, no cargues más de 4 stems. Desactiva uno antes de activar otro.']]);
assert.deepEqual(press('04-piano.m4a', { sessionActiveTrackLimit: 4 }), [['seleccion', { ...before, b: false }]], 'en el límite se puede apagar');
assert.deepEqual(press('01-click.m4a', { pendingEnabledMap: { a: false, b: false, c: false, d: true, e: false } }), [], 'la última pista prendida no se apaga');
assert.deepEqual(press('04-piano.m4a', { pendingEnabledMap: null }), []);

// Abierto desde Ensayar suena siempre en estéreo: no se muestra el botón de salida de audio.
assert.ok(!buttons({ isEnsayoMode: true, usesAudioOutputSettings: false }).some(button => nameOf(button).startsWith('Salida de audio')), 'en Ensayar no hay botón de salida de audio');

const fingerprint = createHash('sha256').update(html.join('\n')).digest('hex').slice(0, 16);
// Cambió al agregar el botón «Salida de audio» al pie de la ventana.
assert.equal(fingerprint, '1ef4ef7f424e4c74', 'mismo HTML que el dibujo de la ventana de stems');
console.log(`PASS: ventana de gestionar stems (${importLine ? 'componente' : 'dibujo dentro de la vista'}).`);
