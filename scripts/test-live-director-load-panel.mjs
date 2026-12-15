// Panel de carga del Live Director: toma de LiveDirectorView el bloque que lo muestra, con sus botones conectados
// de verdad, lo dibuja en sus estados y pulsa cada botón con funciones simuladas (no abre, sube ni borra archivos).
// El resultado se compara con una huella fija sacada del dibujo original.
// "BORRAR SESION + R2" elimina todos los stems de la canción: aquí se comprueba que siempre pregunte antes.
// LIVE_DIRECTOR_LOAD_PANEL_VIEW apunta a otra copia de LiveDirectorView.tsx (por ejemplo la anterior a sacar el
// panel) para comprobar que se comporta igual.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const viewPath = process.env.LIVE_DIRECTOR_LOAD_PANEL_VIEW || 'src/components/react/LiveDirectorView.tsx';
const view = readFileSync(viewPath, 'utf8');
const start = '      {!hasProvidedTracks && showLoadPanel && canOpenLoadPanel && (\n';
assert.equal(view.split(start).length, 2, 'la vista muestra el panel con su condición de siempre');
const block = start + view.split(start)[1].split('\n      )}\n')[0] + '\n      )}\n';
const importLine = view.split('\n').find(line => line.includes("from './live-director/LiveDirectorLoadPanel'")) || '';
const scope = ['hasProvidedTracks', 'showLoadPanel', 'canOpenLoadPanel', 'isCompactLandscape', 'hasPersistedSongContext', 'songTitle', 'loaderMode', 'canAddSingleStem', 'busyMessage', 'deletingTrackId',
  'hasSessionTracks', 'currentSessionLabel', 'canToggleTrackLoad', 'activeTracks', 'sessionTracks', 'mappedTrackDetails', 'unmatchedFiles', 'window', 'sequenceFileInputRef', 'folderInputRef',
  'setShowLoadPanel', 'setLoaderMode', 'handleOpenSingleStemPicker', 'handleDeleteStem', 'clearManualSession'];
const { outputFiles } = buildSync({
  stdin: {
    contents: `import { FolderOpen, Upload, X } from 'lucide-react';\n${importLine}\nexport function Block({ ${scope.join(', ')} }: any) {\n  return (<>\n${block}  </>);\n}\n`,
    resolveDir: 'src/components/react', loader: 'tsx', sourcefile: 'bloque-panel-de-carga.tsx',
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

const tracks = [
  { id: 'a', trackName: 'Click', sourceFileName: '01-click.m4a', enabled: true },
  { id: 'b', trackName: 'Piano <2>', sourceFileName: '02-piano.m4a', enabled: false },
  { id: 'c', trackName: 'Voz', sourceFileName: '03-voz.m4a', enabled: true },
];
const log = [];
let confirmAnswer = false;
const note = (name) => (...args) => { log.push([name, ...args]); };
const propsFor = (overrides = {}) => ({
  hasProvidedTracks: false, showLoadPanel: true, canOpenLoadPanel: true, isCompactLandscape: false, hasPersistedSongContext: true, songTitle: 'Providencia', loaderMode: 'folder', canAddSingleStem: true,
  busyMessage: null, deletingTrackId: null, hasSessionTracks: true, currentSessionLabel: 'Carpeta <Providencia>', canToggleTrackLoad: true, activeTracks: [tracks[0], tracks[2]], sessionTracks: tracks,
  mappedTrackDetails: tracks, unmatchedFiles: ['raro <1>.m4a'],
  window: { confirm: (text) => { log.push(['pregunta', text]); return confirmAnswer; } },
  sequenceFileInputRef: { current: { click: note('elegir archivo') } }, folderInputRef: { current: { click: note('elegir carpeta') } },
  setShowLoadPanel: note('setShowLoadPanel'), setLoaderMode: note('setLoaderMode'),
  handleOpenSingleStemPicker: () => { log.push(['agregar stem']); },
  handleDeleteStem: async (id) => { log.push(['eliminar stem', id]); },
  clearManualSession: async () => { log.push(['BORRA LA SESION']); },
  ...overrides,
});
const empty = { hasSessionTracks: false, canAddSingleStem: false, canToggleTrackLoad: false, activeTracks: [], sessionTracks: [], mappedTrackDetails: [], unmatchedFiles: [] };
const html = [];
const render = (overrides) => { const out = renderToStaticMarkup(React.createElement(Block, propsFor(overrides))); html.push(out); return out; };
const buttons = (overrides) => new Map(buttonsOf(Block(propsFor(overrides))).map(button => [nameOf(button), button]));
const press = (name, overrides) => {
  const button = buttons(overrides).get(name);
  assert.ok(button, name);
  log.length = 0;
  button.props.onClick({ type: 'click' });
  return structuredClone(log);
};

// Cuándo se muestra.
for (const hidden of [{ hasProvidedTracks: true }, { showLoadPanel: false }, { canOpenLoadPanel: false }]) assert.equal(render(hidden), '');

// Todos los estados del dibujo, en pantalla grande y en teléfono horizontal.
for (const isCompactLandscape of [false, true]) {
  for (const loaderMode of ['sequence', 'folder']) {
    for (const state of [{}, { canAddSingleStem: false }, empty, { canToggleTrackLoad: false }, { activeTracks: tracks }, { hasPersistedSongContext: false }, { songTitle: '' }]) {
      render({ isCompactLandscape, loaderMode, ...state });
    }
  }
}
const full = render();
assert.ok(['Carga Providencia.', '2 activas de 3', 'Carpeta &lt;Providencia&gt;', 'Piano &lt;2&gt;', 'raro &lt;1&gt;.m4a'].every(text => full.includes(text)));
assert.equal(full.split('>Activa<').length - 1, 2);
assert.equal(full.split('>Omitida<').length - 1, 1);
assert.ok(render({ activeTracks: tracks }).includes('3 pista(s)'));
assert.ok(render({ songTitle: '' }).includes('Carga esta cancion.'));
assert.ok(render({ hasPersistedSongContext: false }).includes('Carga una pista o multitrack.'));
const blank = render(empty);
assert.ok(['Sin sesion', 'Aun no hay audio cargado.', 'Todavia no hay archivos cargados.', 'Todo entro al mixer.'].every(text => blank.includes(text)));
assert.ok(!render({ isCompactLandscape: true }).includes('Archivos sin mapa'));

// Qué botones salen.
const common = ['Cerrar cargador de sesion', 'Secuencia unica', 'Multitrack'];
const removeButtons = tracks.map(track => `Eliminar ${track.sourceFileName} de la sesion y de R2`);
assert.deepEqual([...buttons().keys()], [...common, 'AGREGAR UN STEM', 'REEMPLAZAR CON CARPETA', ...removeButtons, 'BORRAR SESION + R2']);
assert.deepEqual([...buttons({ loaderMode: 'sequence' }).keys()], [...common, 'ELEGIR ARCHIVO', ...removeButtons, 'BORRAR SESION + R2']);
assert.deepEqual([...buttons(empty).keys()], [...common, 'ELEGIR CARPETA']);

// Mientras se sube o se borra algo, no se puede agregar, reemplazar ni eliminar.
const blockable = ['AGREGAR UN STEM', 'REEMPLAZAR CON CARPETA', ...removeButtons];
for (const busy of [{}, { busyMessage: 'Subiendo...' }, { deletingTrackId: 'b' }]) {
  render(busy);
  for (const name of blockable) assert.equal(buttons(busy).get(name).props.disabled, Object.keys(busy).length > 0, `${name} ${JSON.stringify(busy)}`);
}

// Qué hace cada botón.
assert.deepEqual(press('Cerrar cargador de sesion'), [['setShowLoadPanel', false]]);
assert.deepEqual(press('Secuencia unica'), [['setLoaderMode', 'sequence']]);
assert.deepEqual(press('Multitrack'), [['setLoaderMode', 'folder']]);
assert.deepEqual(press('ELEGIR ARCHIVO', { loaderMode: 'sequence' }), [['elegir archivo']]);
assert.deepEqual(press('REEMPLAZAR CON CARPETA'), [['elegir carpeta']]);
assert.deepEqual(press('ELEGIR CARPETA', empty), [['elegir carpeta']]);
assert.deepEqual(press('AGREGAR UN STEM'), [['agregar stem']]);
assert.deepEqual(press(removeButtons[1]), [['eliminar stem', 'b']]);

// Borrar la sesión pregunta antes si la canción está guardada.
const question = (name) => ['pregunta', `¿Borrar la secuencia de ${name}? Se eliminan todos sus stems de la canción y de R2. No se puede deshacer.`];
assert.deepEqual(press('BORRAR SESION + R2'), [question('"Providencia"')], 'si se cancela no borra nada');
assert.deepEqual(press('BORRAR SESION + R2', { songTitle: '' }), [question('esta canción')]);
assert.deepEqual(press('BORRAR SESION + R2', { hasPersistedSongContext: false }), [['BORRA LA SESION']], 'una sesión local no toca la nube y no pregunta');
confirmAnswer = true;
assert.deepEqual(press('BORRAR SESION + R2'), [question('"Providencia"'), ['BORRA LA SESION']], 'si se acepta borra una sola vez');
assert.doesNotMatch(view, /on[A-Z]\w*=\{clearManualSession\}/, 'ningún botón borra la sesión sin pasar por una pregunta');

const fingerprint = createHash('sha256').update(html.join('\n')).digest('hex').slice(0, 16);
assert.equal(fingerprint, 'eea7b8872ee8f411', 'mismo HTML que el dibujo original de LiveDirectorView');
console.log(`PASS: panel de carga (${importLine ? 'componente' : 'dibujo dentro de la vista'}).`);
