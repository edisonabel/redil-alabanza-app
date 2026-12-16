// La barra del panel de secciones del Live Director (sección que suena, salto o repetición, instrucciones de la guía,
// arreglo, desfase y mapa): toma de LiveDirectorView el bloque real, con sus conexiones de verdad, lo dibuja en sus
// estados y pulsa cada botón con funciones simuladas. El resultado se compara con una huella fija sacada del dibujo
// original. LIVE_DIRECTOR_SECTION_BAR_VIEW apunta a otra copia de LiveDirectorView.tsx (por ejemplo la anterior a sacar
// esta pieza) para comprobar que se comporta igual.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const viewPath = process.env.LIVE_DIRECTOR_SECTION_BAR_VIEW || 'src/components/react/LiveDirectorView.tsx';
const view = readFileSync(viewPath, 'utf8');
const importLine = view.split('\n').find(line => line.includes("from './live-director/LiveDirectorSectionBar'")) || '';
const START = /<div data-live-director-section-surface="true"[^\n]*\n/;
const END = '              {!experimentalTools && nextSectionPreview && ';
assert.equal(view.split(START).length, 2);
const block = view.split(START)[1].split(END)[0];
assert.ok(block.length < 12000, 'solo la barra');
const scope = ['experimentalTools', 'isPlaying', 'activeSection', 'selectedJumpSection', 'resolvedSections', 'activeTracks', 'sectionJump', 'dynamicGuide', 'instructionMenuAnchor', 'eventAdvance', 'arrangementEntries',
  'arrangement', 'sectionLaneMinimapSegments', 'showSectionMap', 'offsetButtonRef', 'armSectionFromTimeline', 'sectionCountEnabled', 'countIntoSectionFromTimeline', 'setInstructionMenuAnchor', 'setGuideRetryKey', 'showOffsetModal', 'handleCloseOffsetModal',
  'handleOpenOffsetModal', 'toggleSectionMap'];
const { outputFiles } = buildSync({
  stdin: {
    contents: `import { ArrowRight, Headphones, Map as MapIcon, Megaphone, X } from 'lucide-react';\nimport { createPortal } from 'react-dom';\nimport { GUIDE_INSTRUCTION_OPTIONS } from '../../utils/guideSectionCatalog';\nimport { INSTRUCTION_SHORTCUT_LABELS } from '../../utils/liveDirectorKeyboard';\n${importLine}\nexport { GUIDE_INSTRUCTION_OPTIONS };\nexport function Block({ ${scope.join(', ')} }: any) {\n  return (<>\n${block}  </>);\n}\n`,
    resolveDir: 'src/components/react', loader: 'tsx', sourcefile: 'bloque-barra-secciones.tsx',
  },
  bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', external: ['react', 'react-dom', 'react/jsx-runtime', 'lucide-react'],
});
const mod = { exports: {} };
// Los íconos se cambian por su nombre, y la capa aparte por una etiqueta que dice dónde iría.
const icons = new Proxy({}, { get: (_, name) => ({ className, size }) => React.createElement('svg', { 'data-icon': String(name), width: size, className }) });
const dom = { createPortal: (child, target) => React.createElement('capa-aparte', { destino: target }, child) };
new Function('module', 'exports', 'require', 'document', 'window', outputFiles[0].text)(
  mod, mod.exports, (id) => ({ 'lucide-react': icons, 'react-dom': dom })[id] || require(id), { body: 'cuerpo' }, { innerWidth: 1000 },
);
const { Block, GUIDE_INSTRUCTION_OPTIONS } = mod.exports;

const log = [];
const note = (name) => (...args) => { log.push([name, ...args.map(arg => (arg?.type === 'click' ? 'evento' : arg))]); };
const verse = { id: 'v', name: 'Verso', startTime: 12, endTime: 24 };
const chorus = { id: 'c', name: 'Coro', startTime: 24, endTime: 36 };
const offsetButtonRef = { current: null };
const jump = { armed: null, repeat: null, notice: '', preparation: null, cancel: note('cancelar') };
const guide = { status: 'ready', error: '', nextInstruction: null, speak: note('decir') };
const base = {
  experimentalTools: true, isPlaying: false, activeSection: verse, selectedJumpSection: null, resolvedSections: [verse, chorus, verse], activeTracks: [1, 2, 3, 4, 5], sectionJump: jump, dynamicGuide: guide,
  instructionMenuAnchor: null, eventAdvance: { notice: '' }, arrangementEntries: null, arrangement: { index: 0, notice: '' }, sectionLaneMinimapSegments: [{}], showSectionMap: false, offsetButtonRef,
  armSectionFromTimeline: note('armar'),
  // Sin mapa de REAPER no hay «Parar y contar»: la barra queda igual que antes.
  sectionCountEnabled: false, countIntoSectionFromTimeline: note('parar y contar'),
  // Los cambios que dependen del valor anterior se anotan con lo que harían cerrado y abierto.
  setInstructionMenuAnchor: (value) => { log.push(['menú', typeof value === 'function' ? [value(null), value({ top: 1, right: 1 })] : value]); },
  setGuideRetryKey: (value) => { log.push(['reintentar', value(4)]); },
  showOffsetModal: false, handleCloseOffsetModal: async () => { log.push(['cerrar desfase']); }, handleOpenOffsetModal: () => { log.push(['abrir desfase']); }, toggleSectionMap: note('mapa'),
};
const html = [];
const render = (overrides) => { const out = renderToStaticMarkup(React.createElement(Block, { ...base, ...overrides })); html.push(out); return out; };
const text = (overrides) => render(overrides).replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');
const walk = (node) => {
  if (Array.isArray(node)) return node.flatMap(walk);
  if (!node || typeof node !== 'object') return [];
  if (typeof node.type === 'function') return walk(node.type(node.props));
  return [node, ...walk(node.props?.children)];
};
const nodes = (overrides) => walk(Block({ ...base, ...overrides }));
const click = { type: 'click', currentTarget: { getBoundingClientRect: () => ({ bottom: 100, right: 900 }) } };
const press = (label, overrides) => {
  const found = nodes(overrides).filter(node => node.type === 'button' && node.props['aria-label'] === label);
  assert.equal(found.length, 1, label);
  log.length = 0; found[0].props.onClick(click); return structuredClone(log);
};

// En reposo, sin secciones, y sin las herramientas nuevas (solo nombre, avisos, desfase y mapa).
assert.equal(text(), '|Secciones|Verso|±|');
assert.equal(text({ activeSection: null, sectionLaneMinimapSegments: [] }), '|Secciones|—|±|');
const armed = { sectionJump: { ...jump, armed: { section: chorus }, notice: 'Coro armado', preparation: 'preparing' } };
const ready = { sectionJump: { ...armed.sectionJump, preparation: 'ready' } };
assert.ok(!render({ ...armed, experimentalTools: false }).includes('Cancelar salto'));

// Salto armado: manda sobre la repetición y sobre la sección elegida.
assert.equal(text(armed), '|Secciones|Verso|Coro|Precargando…|±|Coro armado|');
assert.equal(text(ready), '|Secciones|Verso|Coro|Listo · 5/5|±|Coro armado|');
const repeat = { completed: 2, exitRequested: false };
assert.ok(text({ sectionJump: { ...ready.sectionJump, repeat }, selectedJumpSection: chorus, isPlaying: true }).startsWith('|Secciones|Verso|Coro|Listo'));
assert.deepEqual(press('Cancelar salto de sección', armed), [['cancelar', 'evento']]);

// Repetición.
assert.ok(render({ sectionJump: { ...jump, repeat } }).includes('data-live-repeat-count="2"'));
assert.deepEqual([{ repeat }, { repeat, preparation: 'preparing' }, { repeat: { ...repeat, exitRequested: true }, preparation: 'preparing' }].map(state => text({ sectionJump: { ...jump, ...state } }).split('|')[3]),
  ['× 2', 'Preparando…', 'Sale al terminar']);

// Sección elegida con las flechas: solo sonando y si no es la que ya suena.
const chosen = { selectedJumpSection: chorus, isPlaying: true };
assert.deepEqual(press('Armar salto', chosen), [['armar', 'c']]);
render(chosen);
for (const hidden of [{ isPlaying: false }, { selectedJumpSection: { ...verse } }, { experimentalTools: false }]) assert.ok(!render({ ...chosen, ...hidden }).includes('Armar salto'));

// Guía automática: estados, próxima instrucción y reintento.
const guideState = (state) => ({ dynamicGuide: { ...guide, ...state } });
for (const status of ['off', 'loading', 'ready', 'error']) {
  assert.ok(render(guideState({ status })).includes(`data-guide-state="${status}"`));
  assert.equal(nodes(guideState({ status })).find(node => node.props['data-live-director-control'] === 'guide-instructions').props.disabled, status !== 'ready');
}
assert.ok(render(guideState({ status: 'error', error: 'Sin voces' })).includes('title="Sin voces"'));
assert.deepEqual(press('Reintentar guía automática', guideState({ status: 'error' })), [['reintentar', 5]]);
assert.ok(text(guideState({ nextInstruction: { name: 'Suave' } })).includes('Próx. instrucción · |Suave|'));

// Menú de instrucciones: en su propia capa, y solo con la guía lista.
const open = { instructionMenuAnchor: { top: 90, right: 24 } };
assert.ok(render(open).includes('<capa-aparte destino="cuerpo"><div role="menu" aria-label="Instrucciones" data-guide-instruction-menu="true" style="position:fixed;top:90px;right:24px"'));
assert.ok(!render({ ...open, ...guideState({ status: 'loading' }) }).includes('capa-aparte'));
assert.deepEqual(press('Instrucciones'), [['menú', [{ top: 106, right: 100 }, null]]]);
const items = nodes(open).filter(node => node.props.role === 'menuitem');
assert.ok(items.length > 10);
assert.deepEqual(items.map(node => { log.length = 0; node.props.onClick(click); return structuredClone(log); }), GUIDE_INSTRUCTION_OPTIONS.map(option => [['decir', option.label], ['menú', null]]));

// Avisos del evento y del arreglo.
assert.ok(text({ eventAdvance: { notice: 'Sigue: Otra' } }).includes('|Sigue: Otra|'));
const arranged = { arrangementEntries: [], arrangement: { index: 1, notice: '' } };
assert.ok(text(arranged).includes('|Arreglo 2/3|'));
assert.ok(text({ ...arranged, arrangement: { index: 2, notice: 'Arreglo pausado por salto' }, ...armed }).endsWith('|Arreglo 3/3 · Pausado|±|Coro armado. Arreglo pausado por salto|'));
assert.ok(!render({ arrangement: { index: 2, notice: 'Arreglo pausado' } }).includes('Arreglo'));
render({ ...arranged, eventAdvance: { notice: 'Sigue: Otra' }, experimentalTools: false });

// Desfase y mapa.
assert.deepEqual([press('Abrir ajuste de desfase'), press('Abrir ajuste de desfase', { showOffsetModal: true })], [[['abrir desfase']], [['cerrar desfase']]]);
assert.equal(nodes().find(node => node.props['aria-label'] === 'Abrir ajuste de desfase').props.ref, offsetButtonRef, 'la ventana de desfase se coloca junto a este botón');
render({ showSectionMap: true });
assert.deepEqual([press('Mostrar mapa de secciones'), press('Ocultar mapa de secciones', { showSectionMap: true })], [[['mapa', 'evento']], [['mapa', 'evento']]]);

const fingerprint = createHash('sha256').update(html.join('\n')).digest('hex').slice(0, 16);
assert.equal(fingerprint, 'fb3189ab4072e6b8', 'mismo HTML que el dibujo original de LiveDirectorView');
console.log(`PASS: barra del panel de secciones (${importLine ? 'componente' : 'dibujo dentro de la vista'}).`);
