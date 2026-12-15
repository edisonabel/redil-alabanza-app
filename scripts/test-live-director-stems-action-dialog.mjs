// Ventana "¿Qué quieres hacer?" de los stems del Live Director: toma de LiveDirectorView el bloque que la
// muestra, con sus botones conectados de verdad, lo dibuja en todos sus estados y pulsa cada botón con funciones
// simuladas. El resultado se compara con una huella fija sacada del dibujo original.
// LIVE_DIRECTOR_STEMS_ACTION_VIEW apunta a otra copia de LiveDirectorView.tsx (por ejemplo la anterior a sacar
// la ventana) para comprobar que se comporta igual.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const viewPath = process.env.LIVE_DIRECTOR_STEMS_ACTION_VIEW || 'src/components/react/LiveDirectorView.tsx';
const view = readFileSync(viewPath, 'utf8');
const start = '      {showStemsActionModal && canOpenStemsActionModal && (\n';
assert.equal(view.split(start).length, 2, 'la vista muestra la ventana con su condición de siempre');
const block = start + view.split(start)[1].split('\n      )}\n')[0] + '\n      )}\n';
const importLine = view.split('\n').find(line => line.includes("from './live-director/LiveDirectorStemsActionDialog'")) || '';
const scope = ['showStemsActionModal', 'canOpenStemsActionModal', 'useWideTrackLoadModal', 'canAddSingleStem', 'canManageStemSelection', 'busyMessage', 'deletingTrackId',
  'activeTracks', 'sessionTracks', 'hasSessionTracks', 'currentSessionLabel', 'setShowStemsActionModal', 'handleOpenSingleStemPicker', 'handleOpenTrackLoadModal', 'handleOpenStemsLoader'];
const { outputFiles } = buildSync({
  stdin: {
    contents: `import { FolderOpen, SlidersVertical, Upload, X } from 'lucide-react';\n${importLine}\nexport function Block({ ${scope.join(', ')} }: any) {\n  return (<>\n${block}  </>);\n}\n`,
    resolveDir: 'src/components/react', loader: 'tsx', sourcefile: 'bloque-stems.tsx',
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
  || renderToStaticMarkup(button).match(/Agregar un stem|Gestionar stems|Reemplazar todo/)?.[0];

const log = [];
const tracks = (count) => Array.from({ length: count }, (_, index) => ({ id: `t${index}` }));
const propsFor = (overrides = {}) => ({
  showStemsActionModal: true, canOpenStemsActionModal: true, useWideTrackLoadModal: true, canAddSingleStem: true, canManageStemSelection: true, busyMessage: null, deletingTrackId: null,
  activeTracks: tracks(9), sessionTracks: tracks(14), hasSessionTracks: true, currentSessionLabel: 'Carpeta <Providencia>',
  setShowStemsActionModal: (value) => { log.push(['setShowStemsActionModal', value]); },
  handleOpenSingleStemPicker: () => { log.push(['agregar']); },
  handleOpenTrackLoadModal: () => { log.push(['gestionar']); },
  handleOpenStemsLoader: () => { log.push(['reemplazar']); },
  ...overrides,
});
const html = [];
const render = (overrides) => { const out = renderToStaticMarkup(React.createElement(Block, propsFor(overrides))); html.push(out); return out; };
const buttons = (overrides) => new Map(buttonsOf(Block(propsFor(overrides))).map(button => [nameOf(button), button]));

// Cuándo se muestra: al pedirla y solo para quien puede administrar los stems.
assert.equal(render({ showStemsActionModal: false }), '');
assert.equal(render({ canOpenStemsActionModal: false }), '');

// Todos los estados del dibujo, en ancho y en angosto.
for (const useWideTrackLoadModal of [true, false]) {
  for (const canAddSingleStem of [true, false]) {
    for (const canManageStemSelection of [true, false]) {
      const state = { useWideTrackLoadModal, canAddSingleStem, canManageStemSelection };
      const out = render(state);
      const found = buttons(state);
      assert.deepEqual([...found.keys()], ['Cerrar opciones de stems', ...(canAddSingleStem ? ['Agregar un stem'] : []), 'Gestionar stems', 'Reemplazar todo']);
      assert.equal(found.get('Gestionar stems').props.disabled, !canManageStemSelection);
      assert.ok(!found.get('Reemplazar todo').props.disabled);
      assert.equal(out.includes('Ahora: 9/14 activas.'), canManageStemSelection);
      assert.ok(out.includes('14 stems') && out.includes('Carpeta &lt;Providencia&gt;'));
    }
  }
}
assert.ok(render({ hasSessionTracks: false, sessionTracks: [], activeTracks: [], canManageStemSelection: false }).includes('Sin stems'));

// Agregar un stem se bloquea mientras se sube o se borra otro.
assert.equal(buttons().get('Agregar un stem').props.disabled, false);
for (const busy of [{ busyMessage: 'Subiendo...' }, { deletingTrackId: 't1' }]) {
  render(busy);
  assert.equal(buttons(busy).get('Agregar un stem').props.disabled, true, JSON.stringify(busy));
}

// Qué hace cada botón.
for (const [name, expected] of [
  ['Cerrar opciones de stems', ['setShowStemsActionModal', false]], ['Agregar un stem', ['agregar']], ['Gestionar stems', ['gestionar']], ['Reemplazar todo', ['reemplazar']],
]) {
  log.length = 0;
  buttons().get(name).props.onClick({ type: 'click' });
  assert.deepEqual(log, [expected], name);
}

const fingerprint = createHash('sha256').update(html.join('\n')).digest('hex').slice(0, 16);
assert.equal(fingerprint, '8e18b17462f60cff', 'mismo HTML que el dibujo original de LiveDirectorView');
console.log(`PASS: ventana de opciones de stems (${importLine ? 'componente' : 'dibujo dentro de la vista'}).`);
