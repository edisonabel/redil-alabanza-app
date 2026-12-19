// Grupo derecho de la barra del Live Director (LIVE, canciones, Editar y Stems): toma de LiveDirectorView el bloque
// real, con sus conexiones de verdad, lo dibuja en sus estados y pulsa cada botón con funciones simuladas.
// El resultado se compara con una huella fija sacada del dibujo original.
// LIVE_DIRECTOR_TOOLBAR_TOOLS_VIEW apunta a otra copia de LiveDirectorView.tsx (por ejemplo la anterior a sacar el
// grupo) para comprobar que se comporta igual.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const viewPath = process.env.LIVE_DIRECTOR_TOOLBAR_TOOLS_VIEW || 'src/components/react/LiveDirectorView.tsx';
const view = readFileSync(viewPath, 'utf8');
const importLine = view.split('\n').find(line => line.includes("from './live-director/LiveDirectorToolbarTools'")) || '';
// Es lo último de la barra de arriba.
const header = view.slice(view.indexOf('            style={toolbarHeaderStyle}\n'));
const toolbar = header.slice(0, header.indexOf('          </header>\n'));
const opening = importLine ? '            <LiveDirectorToolbarTools\n' : '            <div data-live-director-control="tools-group" ';
assert.equal(toolbar.split(opening).length, 2, 'el grupo derecho está en la barra');
const block = toolbar.slice(toolbar.indexOf(opening));
assert.equal(block.split(importLine ? '\n            />\n' : '\n            </div>\n').slice(1).join(''), '', 'y la cierra');
const scope = ['isUltraCompactLandscape', 'isToolbarCompactLandscape', 'scaleRem', 'experimentalTools', 'isManualTempoMode', 'showLiveBroadcastControl', 'liveBroadcastState', 'onToggleLiveBroadcast',
  'showPhoneSongStrip', 'setShowPhoneSongStrip', 'editSongUnavailableReason', 'arrangementEntries', 'setShowArrangementEditor', 'setSurfaceView', 'handleStemsToolbarAction', 'canUseStemsToolbar',
  'isStemsToolbarActive'];
const { outputFiles } = buildSync({
  stdin: {
    contents: `import { ListMusic, Pencil, Radio, SlidersVertical } from 'lucide-react';
import { CONTROL_CARD, KeyboardHint } from './live-director/LiveDirectorControlBits';\n${importLine}\nexport function Block({ ${scope.join(', ')} }: any) {\n  return (\n${block}  );\n}\n`,
    resolveDir: 'src/components/react', loader: 'tsx', sourcefile: 'bloque-grupo-derecho.tsx',
  },
  bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', external: ['react', 'react/jsx-runtime', 'lucide-react'],
});
const mod = { exports: {} };
// Los íconos se cambian por su nombre: actualizar lucide-react no debe romper esta prueba.
const icons = new Proxy({}, { get: (_, name) => ({ className }) => React.createElement('svg', { 'data-icon': String(name), className }) });
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, (id) => (id === 'lucide-react' ? icons : require(id)));
const { Block } = mod.exports;

const log = [];
const base = {
  isUltraCompactLandscape: false, isToolbarCompactLandscape: false, scaleRem: (size, min) => `${size}-${min}rem`, experimentalTools: true, isManualTempoMode: false,
  showLiveBroadcastControl: true, liveBroadcastState: 'off', onToggleLiveBroadcast: () => { log.push(['LIVE']); },
  showPhoneSongStrip: false, setShowPhoneSongStrip: (next) => { log.push(['canciones', next(false), next(true)]); },
  editSongUnavailableReason: null, arrangementEntries: null, setShowArrangementEditor: (value) => { log.push(['editor', value]); }, setSurfaceView: (value) => { log.push(['superficie', value]); },
  handleStemsToolbarAction: () => { log.push(['stems']); }, canUseStemsToolbar: true, isStemsToolbarActive: false,
};
const phone = { isToolbarCompactLandscape: true, isUltraCompactLandscape: true };
const html = [];
const render = (overrides) => { const out = renderToStaticMarkup(React.createElement(Block, { ...base, ...overrides })); html.push(out); return out; };
const walk = (node) => {
  if (Array.isArray(node)) return node.flatMap(walk);
  if (!node || typeof node !== 'object') return [];
  if (typeof node.type === 'function') return walk(node.type(node.props));
  return [node, ...walk(node.props?.children)];
};
const buttons = (overrides) => walk(Block({ ...base, ...overrides })).filter(node => node.type === 'button');
const names = (overrides) => buttons(overrides).map(node => node.props['data-live-director-control']);
const control = (name, overrides) => {
  const found = buttons(overrides).filter(node => node.props['data-live-director-control'] === name);
  assert.equal(found.length, 1, name);
  return found[0].props;
};
const press = (name, overrides) => { log.length = 0; control(name, overrides).onClick({ type: 'click' }); return structuredClone(log); };

// Todos los estados del dibujo, en pantalla grande, teléfono horizontal y teléfono pequeño.
for (const size of [{}, { isToolbarCompactLandscape: true }, phone]) {
  for (const state of [
    ...['off', 'checking', 'occupied', 'active', 'unavailable'].map(liveBroadcastState => ({ liveBroadcastState })), { showPhoneSongStrip: true }, { editSongUnavailableReason: 'Pausa para editar la canción.' },
    { arrangementEntries: [] }, { isStemsToolbarActive: true }, { canUseStemsToolbar: false }, { showLiveBroadcastControl: false }, { experimentalTools: false }, { isManualTempoMode: true },
    { showLiveBroadcastControl: false, experimentalTools: false },
  ]) render({ ...size, ...state });
}

// Qué botones salen, y en qué orden.
assert.deepEqual(names(), ['live-broadcast', 'edit-song', 'stems']);
assert.deepEqual(names(phone), ['live-broadcast', 'song-strip', 'edit-song', 'stems', 'tutorials']);
// La ayuda nace oculta (TutorialHelp la muestra si hay videos) y abre los tutoriales del Live Director.
assert.deepEqual([control('tutorials', phone).hidden, control('tutorials', phone)['data-tutorial-help']], [true, 'LIVE']);
for (const hidden of [{ experimentalTools: false }, { isManualTempoMode: true }]) assert.deepEqual(names(hidden), ['live-broadcast', 'stems']);
assert.deepEqual(names({ showLiveBroadcastControl: false }), ['edit-song', 'stems']);

// LIVE: solo se bloquea mientras revisa o sin conexión; ocupado se puede pulsar para pedir el control.
assert.deepEqual(press('live-broadcast'), [['LIVE']]);
assert.deepEqual(['off', 'checking', 'occupied', 'active', 'unavailable'].map((liveBroadcastState) => {
  const props = control('live-broadcast', { liveBroadcastState });
  return [props.disabled, props['aria-pressed'], props['aria-label']];
}), [
  [false, false, 'Iniciar transmisión LIVE'], [true, false, 'Iniciar transmisión LIVE'], [false, false, 'LIVE ocupado por otro dispositivo'],
  [false, true, 'Detener transmisión LIVE'], [true, false, 'Iniciar transmisión LIVE'],
]);

// Canciones, Editar y Stems.
assert.deepEqual(press('song-strip', phone), [['canciones', true, false]]);
assert.deepEqual([false, true].map(showPhoneSongStrip => control('song-strip', { ...phone, showPhoneSongStrip })['aria-pressed']), [false, true]);
assert.deepEqual(press('edit-song'), [['editor', true], ['superficie', 'sections']]);
assert.equal(control('edit-song').disabled, false);
assert.equal(control('edit-song', { editSongUnavailableReason: 'Pausa' }).disabled, true);
assert.match(render({ editSongUnavailableReason: 'Pausa' }), /<span id="live-director-edit-reason" class="sr-only">Pausa<\/span>/, 'el motivo se puede leer');
assert.ok(render({ arrangementEntries: [] }).includes('Editar arreglo de prueba') && render().includes('title="Editar canción · Shift+E"'));
assert.deepEqual(press('stems'), [['stems']]);
assert.deepEqual([true, false].map(canUseStemsToolbar => control('stems', { canUseStemsToolbar }).disabled), [false, true]);
assert.deepEqual([true, false].map(isStemsToolbarActive => control('stems', { isStemsToolbarActive })['aria-pressed']), [true, false]);

// El botón de ayuda se añadió después, solo en el teléfono pequeño: quitándolo, el dibujo sigue siendo idéntico al original.
const helpButton = /<button type="button" hidden="" data-live-director-control="tutorials"[^>]*>.*?<\/button>/g;
const fingerprint = createHash('sha256').update(html.join('\n').replace(helpButton, '')).digest('hex').slice(0, 16);
assert.equal(fingerprint, '0736cbe056988343', 'mismo HTML que el dibujo original de LiveDirectorView');
console.log(`PASS: grupo derecho de la barra (${importLine ? 'componente' : 'dibujo dentro de la vista'}).`);
