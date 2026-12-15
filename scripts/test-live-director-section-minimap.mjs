// El mapa de la canción del Live Director (la barra pequeña bajo las secciones): toma de LiveDirectorView el bloque
// real, con sus conexiones de verdad, lo dibuja en sus estados y comprueba gestos y marcas. El resultado se compara con
// una huella fija sacada del dibujo original. LIVE_DIRECTOR_SECTION_MINIMAP_VIEW apunta a otra copia de
// LiveDirectorView.tsx (por ejemplo la anterior a sacar esta pieza) para comprobar que se comporta igual.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const viewPath = process.env.LIVE_DIRECTOR_SECTION_MINIMAP_VIEW || 'src/components/react/LiveDirectorView.tsx';
const view = readFileSync(viewPath, 'utf8');
const importLine = view.split('\n').find(line => line.includes("from './live-director/LiveDirectorSectionMinimap'")) || '';
const START = '                {showSectionMap && sectionLaneMinimapSegments.length > 0 && (\n';
const END = '\n                )}\n';
assert.equal(view.split(START).length, 2);
const block = START + view.split(START)[1].split(END)[0] + END;
const refs = ['minimapTrackRef', 'sectionsMinimapViewportRef', 'passiveMinimapPlayheadRef'];
const handlers = ['handleMinimapPointerDown', 'handleMinimapPointerMove', 'handleMinimapPointerUp', 'handleMinimapPointerCancel', 'handleMinimapKeyDown'];
const scope = ['showSectionMap', 'sectionLaneMinimapSegments', 'navigationSections', 'guideInstructions', 'arrangementEntries', 'activeSectionIndex', 'activeSection', 'sectionJump', 'navigationTime', 'navigationDuration',
  'minimapHoverTime', 'sectionLaneMinimapViewport', 'isReady', 'isCongregationFading', 'isTransportCueBusy', 'isCompactLandscape', 'isUltraCompactLandscape', ...refs, ...handlers];
const { outputFiles } = buildSync({
  stdin: {
    contents: `import { clamp, formatClock } from '../../utils/liveDirectorTimeFormat';\n${importLine}\nexport function Block({ ${scope.join(', ')} }: any) {\n  return (<>\n${block}  </>);\n}\n`,
    resolveDir: 'src/components/react', loader: 'tsx', sourcefile: 'bloque-mapa.tsx',
  },
  bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', external: ['react', 'react-dom', 'react/jsx-runtime'],
});
const mod = { exports: {} };
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, require);
const { Block } = mod.exports;

const sections = ['Intro', 'Verso', 'Coro'].map((name, i) => ({ id: `s${i}`, name, startTime: i * 10, endTime: (i + 1) * 10, accent: ['#111111', '#222222', '#333333'][i] }));
const base = {
  showSectionMap: true, navigationSections: sections, sectionLaneMinimapSegments: sections.map((section, i) => ({ id: section.id, name: section.name, accent: section.accent, leftPct: i * 25, widthPct: 25 })),
  guideInstructions: [{ id: 'cue-1', name: 'Hits', startSec: 10 }, { id: 'cue-2', name: 'Suave', startSec: 90 }], arrangementEntries: null, activeSectionIndex: 1, activeSection: sections[1],
  sectionJump: { armed: null, preparation: null }, navigationTime: 12, navigationDuration: 40, minimapHoverTime: null, sectionLaneMinimapViewport: { leftPct: 7, widthPct: 30 },
  isReady: true, isCongregationFading: false, isTransportCueBusy: false, isCompactLandscape: false, isUltraCompactLandscape: false,
  ...Object.fromEntries(refs.map(name => [name, { current: null }])), ...Object.fromEntries(handlers.map(name => [name, () => name])),
};
const html = [];
const render = (overrides) => { const out = renderToStaticMarkup(React.createElement(Block, { ...base, ...overrides })); html.push(out); return out; };
const walk = (node) => {
  if (Array.isArray(node)) return node.flatMap(walk);
  if (!node || typeof node !== 'object') return [];
  if (typeof node.type === 'function') return walk(node.type(node.props));
  return [node, ...walk(node.props?.children)];
};
const nodes = (overrides) => walk(Block({ ...base, ...overrides }));
const slider = (overrides) => nodes(overrides).find(node => node.props.role === 'slider').props;

// Cerrado o sin secciones no sale.
assert.equal(render({ showSectionMap: false }), '');
assert.equal(render({ sectionLaneMinimapSegments: [] }), '');

// Gestos y marcas: exactamente los de la vista, que mueve las marcas directamente mientras suena.
render();
assert.deepEqual(['onPointerDown', 'onPointerMove', 'onPointerUp', 'onPointerCancel', 'onKeyDown'].map(name => slider()[name]), handlers.map(name => base[name]));
const viewportMark = nodes().find(node => node.props.style?.width === '30%');
assert.ok(viewportMark, 'la marca de lo visible mide lo que dice la vista');
assert.equal(slider().ref, base.minimapTrackRef);
assert.equal(viewportMark.props.ref, base[refs[1]]);
assert.equal(nodes().find(node => node.props['data-live-minimap-playhead']).props.ref, base.passiveMinimapPlayheadRef);

// Lo que anuncia y cuándo se apaga.
const spoken = (overrides) => { render(overrides); const props = slider(overrides); return [props['aria-valuenow'], props['aria-valuemax'], props['aria-valuetext'], props['aria-disabled']]; };
assert.deepEqual(spoken(), [12, 40, '00:12 · Verso', false]);
assert.deepEqual(spoken({ navigationTime: 55, activeSection: null }), [40, 40, '00:55 · Sin sección', false]);
for (const off of [{ isReady: false }, { isCongregationFading: true }, { isTransportCueBusy: true }]) assert.equal(spoken(off)[3], true);

// Sección que suena y destino de un salto: solo cuando sus stems están listos.
const prepared = (sectionJump) => { render({ sectionJump }); return nodes({ sectionJump }).filter(node => node.props['data-minimap-preparation']).map(node => node.props['data-minimap-section']); };
assert.deepEqual([
  prepared({ armed: { section: sections[2] }, preparation: 'ready' }), prepared({ armed: { section: sections[2] }, preparation: 'preparing' }), prepared({ armed: null, preparation: 'ready' }),
], [['s2'], [], []]);
assert.deepEqual(nodes().filter(node => node.props['data-minimap-section']).map(node => [node.key, /15%/.test(node.props.style.backgroundColor)]), [['s0', false], ['s1', true], ['s2', false]]);
render({ activeSectionIndex: -1 });

// Instrucciones: en su tiempo, nunca fuera de la barra, y sin salir con un arreglo (aunque esté vacío).
const cues = (overrides) => { render(overrides); return nodes(overrides).filter(node => node.props['data-minimap-instruction']).map(node => [node.key, node.props.title, node.props.style.left]); };
assert.deepEqual(cues(), [['cue-1', 'Instrucción · Hits', '25%'], ['cue-2', 'Instrucción · Suave', '100%']]);
assert.deepEqual([cues({ arrangementEntries: [] }), cues({ navigationDuration: 0 }), cues({ guideInstructions: [] })], [[], [], []]);

// Etiqueta que sigue al dedo, también en el segundo 0 y donde no hay sección.
const label = (overrides) => render(overrides).split('-top-[34px]')[1]?.replace(/^[^>]*left:([\d.]+%)[^>]*>/, '$1|').replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');
assert.deepEqual([null, 0, 10, 35, 50].map(minimapHoverTime => label({ minimapHoverTime })), [undefined, '0%|Intro|00:00|', '25%|Verso|00:10|', '87.5%|Sin sección|00:35|', '100%|Sin sección|00:50|']);
assert.equal(label({ minimapHoverTime: 5, navigationDuration: 0 }), undefined);

// Teléfono.
for (const size of [{ isCompactLandscape: true }, { isCompactLandscape: true, isUltraCompactLandscape: true }]) render({ ...size, minimapHoverTime: 3 });

const fingerprint = createHash('sha256').update(html.join('\n')).digest('hex').slice(0, 16);
assert.equal(fingerprint, 'ef98d2c4d184af53', 'mismo HTML que el dibujo original de LiveDirectorView');
console.log(`PASS: mapa de la canción (${importLine ? 'componente' : 'dibujo dentro de la vista'}).`);
