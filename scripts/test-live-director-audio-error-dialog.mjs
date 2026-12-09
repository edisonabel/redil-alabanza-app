// Ventana de error de audio del Live Director: toma de LiveDirectorView el bloque que la muestra, con sus
// botones conectados de verdad, lo dibuja en todos sus estados y pulsa cada botón anotando lo que haría la
// vista. El resultado se compara con una huella fija sacada del dibujo original.
// LIVE_DIRECTOR_AUDIO_ERROR_VIEW apunta a otra copia de LiveDirectorView.tsx (por ejemplo la anterior a sacar
// la ventana) para comprobar que se comporta igual.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const viewPath = process.env.LIVE_DIRECTOR_AUDIO_ERROR_VIEW || 'src/components/react/LiveDirectorView.tsx';
const view = readFileSync(viewPath, 'utf8');
const start = '      {(loadError || selectedMultitrackEngine.runtimeError) && !showTrackLoadModal && !showStemsActionModal && !showLoadPanel && (\n';
assert.equal(view.split(start).length, 2, 'la vista muestra la ventana con su condición de siempre');
const block = start + view.split(start)[1].split('\n      )}\n')[0] + '\n      )}\n';
const importLine = view.split('\n').find(line => line.includes("from './live-director/LiveDirectorAudioErrorDialog'")) || '';
const scope = ['loadError', 'selectedMultitrackEngine', 'showTrackLoadModal', 'showStemsActionModal', 'showLoadPanel', 'audioErrorHelp', 'rawAudioError', 'hasTrackSession', 'canUseStemsToolbar',
  'hasPersistedSongContext', 'canManagePersistedSongSession', 'hasProvidedTracks', 'canOpenLoadPanel', 'songTitle', 'window',
  'setReloadKey', 'setLoadError', 'setShowLoadPanel', 'exitLiveDirector', 'handleStemsToolbarAction', 'clearManualSession'];
const { outputFiles } = buildSync({
  stdin: {
    contents: `${importLine}\nexport { describeLiveDirectorError } from '../../utils/liveDirectorErrorHelp';\nexport function Block({ ${scope.join(', ')} }: any) {\n  return (<>\n${block}  </>);\n}\n`,
    resolveDir: 'src/components/react', loader: 'tsx', sourcefile: 'bloque-error.tsx',
  },
  bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', external: ['react', 'react/jsx-runtime'],
});
const mod = { exports: {} };
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, require);
const { Block, describeLiveDirectorError } = mod.exports;

const buttonsOf = (node) => {
  if (Array.isArray(node)) return node.flatMap(buttonsOf);
  if (!node || typeof node !== 'object') return [];
  if (typeof node.type === 'function') return buttonsOf(node.type(node.props));
  return [...(node.type === 'button' ? [node] : []), ...buttonsOf(node.props?.children)];
};
const textOf = (node) => renderToStaticMarkup(node).replace(/<[^>]+>/g, '').trim();

// Ayuda fija para la huella: cambiar los textos de liveDirectorErrorHelp no debe romper esta prueba.
const fixedHelp = { kind: 'missing-file', title: 'Título', explanation: 'Explicación', steps: ['Paso uno', 'Paso dos'], primary: 'stems' };
const log = [];
const effect = (name) => (...args) => { log.push([name, ...args]); };
let confirmAnswer = false;
const propsFor = (overrides = {}) => {
  const { message = 'HTTP 404', runtimeError = '', ...rest } = overrides;
  return {
    loadError: runtimeError ? null : message, selectedMultitrackEngine: { runtimeError }, rawAudioError: runtimeError || message,
    audioErrorHelp: fixedHelp,
    showTrackLoadModal: false, showStemsActionModal: false, showLoadPanel: false,
    hasTrackSession: true, canUseStemsToolbar: true, hasPersistedSongContext: true, canManagePersistedSongSession: true, hasProvidedTracks: false, canOpenLoadPanel: true, songTitle: 'Providencia',
    window: { location: { reload: effect('reload') }, confirm: (text) => { log.push(['confirm', text]); return confirmAnswer; } },
    setReloadKey: (update) => { log.push(['setReloadKey', update(7)]); },
    setLoadError: effect('setLoadError'), setShowLoadPanel: effect('setShowLoadPanel'), exitLiveDirector: effect('exitLiveDirector'), clearManualSession: effect('clearManualSession'),
    handleStemsToolbarAction: () => { log.push(['handleStemsToolbarAction']); },
    ...rest,
  };
};
const html = [];
const render = (overrides) => { const out = renderToStaticMarkup(React.createElement(Block, propsFor(overrides))); html.push(out); return out; };
const labels = (overrides) => buttonsOf(Block(propsFor(overrides))).map(textOf);
const press = (label, overrides) => {
  const found = buttonsOf(Block(propsFor(overrides))).filter(button => textOf(button) === label);
  assert.equal(found.length, 1, label);
  log.length = 0;
  found[0].props.onClick({ type: 'click' });
  return structuredClone(log);
};

// Cuándo se muestra: con error de carga o de reproducción, y se aparta para administrar los stems.
for (const hidden of [{ message: '' }, { showTrackLoadModal: true }, { showStemsActionModal: true }, { showLoadPanel: true }]) assert.equal(render(hidden), '');

// Cada tipo de error con su explicación, sus pasos y un solo botón con el foco.
const kinds = new Map();
for (const message of ['Failed to fetch', 'HTTP 401', 'HTTP 403', 'HTTP 404', 'Unable to decode audio data', 'out of memory', 'AudioDecoder is not supported', 'timeout', 'NotAllowedError: user gesture', 'algo raro <b>']) {
  for (const runtimeError of ['', message]) {
    const help = describeLiveDirectorError(message, { duringPlayback: Boolean(runtimeError), offline: false });
    const props = propsFor({ message, runtimeError, audioErrorHelp: help });
    const out = renderToStaticMarkup(React.createElement(Block, props));
    kinds.set(help.kind, help.primary);
    assert.ok(out.includes(`data-live-director-error-kind="${help.kind}"`));
    assert.ok(out.includes(runtimeError ? 'La reproducción se detuvo' : 'Error al cargar la canción'));
    assert.equal(out.split('<li>').length - 1, help.steps.length);
    const focused = buttonsOf(Block(props)).filter(button => button.props.autoFocus).map(textOf);
    assert.deepEqual(focused, [{ retry: 'REINTENTAR CARGA', 'reload-page': 'Recargar página', 'sign-in': 'Recargar página', stems: 'Administrar stems' }[help.primary]]);
  }
}
assert.ok(new Set(kinds.values()).size >= 3, 'se prueban errores con distinto botón recomendado');
for (const primary of ['retry', 'reload-page', 'stems', 'sign-in']) {
  for (const runtimeError of ['', 'fallo <b>']) render({ runtimeError, audioErrorHelp: { ...fixedHelp, primary } });
}
assert.ok(!render({ rawAudioError: '' }).includes('Detalle técnico'));

// Qué botones salen. Borrar exige canción guardada, permiso, pistas propias y sesión cargada: las cuatro.
assert.deepEqual(labels(), ['REINTENTAR CARGA', 'Recargar página', 'Volver', 'Administrar stems', 'Borrar secuencia']);
for (const missing of [{ hasPersistedSongContext: false }, { canManagePersistedSongSession: false }, { hasProvidedTracks: true }, { hasTrackSession: false }]) {
  render(missing);
  assert.ok(!labels(missing).includes('Borrar secuencia'), JSON.stringify(missing));
}
render({ canUseStemsToolbar: false });
assert.ok(!labels({ canUseStemsToolbar: false }).includes('Administrar stems'));

// Qué hace cada botón.
assert.deepEqual(press('REINTENTAR CARGA'), [['setReloadKey', 8]]);
assert.deepEqual(press('VOLVER AL CARGADOR', { hasTrackSession: false }), [['setLoadError', null], ['setShowLoadPanel', true]]);
assert.deepEqual(press('VOLVER AL CARGADOR', { hasTrackSession: false, canOpenLoadPanel: false }), [['setLoadError', null]]);
assert.deepEqual(press('Recargar página'), [['reload']]);
assert.deepEqual(press('Volver'), [['exitLiveDirector']]);
assert.deepEqual(press('Administrar stems'), [['handleStemsToolbarAction']]);
const question = ['confirm', '¿Borrar la secuencia de "Providencia"? Se eliminan todos sus stems de la canción y de R2. No se puede deshacer.'];
assert.deepEqual(press('Borrar secuencia'), [question], 'sin confirmar no borra nada');
confirmAnswer = true;
assert.deepEqual(press('Borrar secuencia'), [question, ['clearManualSession']]);

const fingerprint = createHash('sha256').update(html.join('\n')).digest('hex').slice(0, 16);
assert.equal(fingerprint, 'd43e52eb2fb75f22', 'mismo HTML que el dibujo original de LiveDirectorView');
console.log(`PASS: ventana de error de audio (${importLine ? 'componente' : 'dibujo dentro de la vista'}).`);
