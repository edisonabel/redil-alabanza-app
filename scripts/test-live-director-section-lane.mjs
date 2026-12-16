// El carril de secciones del Live Director (los bloques grandes que avanzan con la música): toma de LiveDirectorView el
// bloque real, con sus conexiones de verdad, lo dibuja en sus estados y comprueba toques, gestos y marcas. El resultado
// se compara con una huella fija sacada del dibujo original. LIVE_DIRECTOR_SECTION_LANE_VIEW apunta a otra copia de
// LiveDirectorView.tsx (por ejemplo la anterior a sacar esta pieza) para comprobar que se comporta igual.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const viewPath = process.env.LIVE_DIRECTOR_SECTION_LANE_VIEW || 'src/components/react/LiveDirectorView.tsx';
const view = readFileSync(viewPath, 'utf8');
const importLine = view.split('\n').find(line => line.includes("from './live-director/LiveDirectorSectionLane'")) || '';
const START = '              <div className="relative min-h-0 flex-1 overflow-hidden bg-black/12">\n';
const END = '\n\n                {/* Whole-song overview';
assert.equal(view.split(START).length, 2);
const block = view.split(START)[1].split(END)[0];
const handlers = ['handleSectionsPointerDown', 'handleSectionsPointerMove', 'handleSectionsPointerUp', 'triggerUserScrollSections'];
const scope = ['sectionLaneSegments', 'activeSectionIndex', 'keyboardSectionIndex', 'sectionJump', 'sectionLaneProgressPx', 'sectionLanePlayheadOffsetPx', 'sectionLaneContentWidth', 'sectionLaneTrailingPaddingPx', 'sectionLaneTailWidthPx',
  'experimentalTools', 'isPlaying', 'isSectionSeekBusy', 'isCongregationFading', 'showSectionMap', 'desktopCombined', 'isCompactLandscape', 'isUltraCompactLandscape', 'sectionsLaneScrollRef', 'passiveSectionPlayheadRefs', ...handlers,
  'sectionsGestureExceededDragThresholdRef', 'lastSectionTapRef', 'isUserScrollingSectionsRef', 'keyboardSectionIndexRef', 'setKeyboardSectionIndex', 'scheduleSectionsAutoFollowResume', 'armSectionFromTimeline', 'arrangementEntries', 'arrangement', 'handleSectionSeek', 'performance',
  'sectionCountEnabled', 'entryCount', 'sectionCountIdRef', 'countIntoSection'];
const { outputFiles } = buildSync({
  stdin: {
    contents: `import { clamp, formatCompact } from '../../utils/liveDirectorTimeFormat';\nimport { SECTION_WAVE_BAR_WIDTH_PX } from '../../utils/liveDirectorSectionWave';\n${importLine}\nexport function Block({ ${scope.join(', ')} }: any) {\n  return (<>\n${block}\n  </>);\n}\n`,
    resolveDir: 'src/components/react', loader: 'tsx', sourcefile: 'bloque-carril.tsx',
  },
  bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', external: ['react', 'react-dom', 'react/jsx-runtime'],
});
const mod = { exports: {} };
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, require);
const { Block } = mod.exports;

const sections = ['Intro', 'Verso', 'Coro'].map((name, i) => ({ id: `s${i}`, name, shortLabel: name[0], startTime: i * 10, endTime: (i + 1) * 10 + i / 4, accent: ['#111111', '#222222', '#333333'][i] }));
const segments = sections.map((section, i) => ({
  section, wavePath: `M${i} 96V4`, waveViewBoxWidth: 100 + i, widthPx: 200, leftPx: i * 214, activeStyle: { width: '200px', borderColor: section.accent }, inactiveStyle: { width: '200px', borderColor: '#000000' },
}));
const noop = () => {};
const base = {
  sectionLaneSegments: segments, activeSectionIndex: 1, keyboardSectionIndex: null, sectionJump: { armed: null, preparation: null },
  sectionLaneProgressPx: 264, sectionLanePlayheadOffsetPx: 150, sectionLaneContentWidth: 1200, sectionLaneTrailingPaddingPx: 321, sectionLaneTailWidthPx: 0,
  experimentalTools: true, isPlaying: false, isSectionSeekBusy: false, isCongregationFading: false, showSectionMap: false, desktopCombined: false, isCompactLandscape: false, isUltraCompactLandscape: false,
  sectionsLaneScrollRef: { current: null }, passiveSectionPlayheadRefs: { current: new Map() }, ...Object.fromEntries(handlers.map(name => [name, () => name])),
  sectionsGestureExceededDragThresholdRef: { current: false }, lastSectionTapRef: { current: null }, isUserScrollingSectionsRef: { current: false }, keyboardSectionIndexRef: { current: null },
  setKeyboardSectionIndex: noop, scheduleSectionsAutoFollowResume: noop, armSectionFromTimeline: noop, arrangementEntries: null, arrangement: { focus: noop }, handleSectionSeek: noop, performance: { now: () => 0 },
  // Sin mapa de REAPER, tocar parado solo ubica (sin cuenta), como siempre.
  sectionCountEnabled: false, entryCount: { pending: false, cancel: noop }, sectionCountIdRef: { current: null }, countIntoSection: noop,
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
const blocks = (overrides) => nodes(overrides).filter(node => node.type === 'button');

// Gestos: exactamente los de la vista; soltar y cancelar terminan igual.
render();
const scroller = nodes().find(node => node.props.onWheel).props;
assert.deepEqual(['onPointerDown', 'onPointerMove', 'onPointerUp', 'onPointerCancel', 'onWheel'].map(name => scroller[name]), [0, 1, 2, 2, 3].map(i => base[handlers[i]]));
assert.equal(scroller.ref, base.sectionsLaneScrollRef);
assert.deepEqual(blocks().map(node => [node.key, node.props['data-live-section-index'], node.props['data-live-section-start'], node.props['data-live-section-end']]), [['s0', 0, 0, 10], ['s1', 1, 10, 20.25], ['s2', 2, 20, 30.5]]);

// Toques: [bloque, momento, detail]. Devuelve lo que pidió la vista y cómo quedan sus marcas.
const tap = (overrides, ...taps) => {
  const calls = []; let now = 0;
  const log = (name) => (...args) => { calls.push([name, ...args].join(' ')); };
  const state = {
    ...overrides, sectionsGestureExceededDragThresholdRef: { current: overrides.dragged || false }, lastSectionTapRef: { current: null }, isUserScrollingSectionsRef: { current: false }, keyboardSectionIndexRef: { current: null },
    setKeyboardSectionIndex: log('elige'), scheduleSectionsAutoFollowResume: log('sigue luego'), armSectionFromTimeline: log('arma'), arrangement: { focus: log('enfoca') }, handleSectionSeek: log('salta'), performance: { now: () => now },
  };
  for (const [index, time, detail = 1] of taps) { now = time; blocks(state)[index].props.onClick({ detail }); }
  return [calls.join(', '), state.isUserScrollingSectionsRef.current, state.keyboardSectionIndexRef.current, state.lastSectionTapRef.current?.id, state.sectionsGestureExceededDragThresholdRef.current];
};
const live = { isPlaying: true };
assert.deepEqual(tap({}, [2, 0]), ['salta 20', false, null, undefined, false], 'en pausa, salta');
assert.deepEqual(tap({ arrangementEntries: [] }, [1, 0]), ['enfoca s1, salta 10', false, null, undefined, false], 'con un arreglo, primero lo enfoca');
assert.deepEqual(tap({ ...live, experimentalTools: false }, [1, 0]), ['salta 10', false, null, undefined, false], 'sin las herramientas, salta también sonando');
assert.deepEqual(tap({ dragged: true }, [1, 0]), ['', false, null, undefined, false], 'un arrastre no es un toque');
assert.deepEqual(tap({ dragged: true }, [1, 0], [1, 10]), ['salta 10', false, null, undefined, false], 'el siguiente toque sí cuenta');
// Con mapa de REAPER, en pausa: tocar una sección cuenta y entra en ella; tocar la misma durante la cuenta la cancela.
{
  const reaper = []; const counting = { current: null };
  const withMap = { sectionCountEnabled: true, sectionCountIdRef: counting, countIntoSection: (section) => { reaper.push(`cuenta ${section.id}`); counting.current = section.id; },
    entryCount: { get pending() { return counting.current !== null; }, cancel: () => { reaper.push('cancela'); counting.current = null; } } };
  assert.equal(tap(withMap, [1, 0])[0], '', 'no salta: cuenta');
  assert.deepEqual(reaper, ['cuenta s1']);
  tap(withMap, [1, 0]); assert.deepEqual(reaper, ['cuenta s1', 'cancela'], 'la misma sección cancela la cuenta');
  tap(withMap, [1, 0]); tap(withMap, [2, 0]); assert.deepEqual(reaper.slice(2), ['cuenta s1', 'cuenta s2'], 'otra sección reinicia hacia esa');
  assert.equal(tap({ ...live, ...withMap }, [2, 0])[0], 'elige 2, sigue luego', 'sonando, tocar solo elige (el salto o «Parar y contar» van aparte)');
}
assert.deepEqual(tap(live, [2, 1000]), ['elige 2, sigue luego', true, 2, 's2', false], 'sonando, un toque solo elige');
assert.deepEqual(tap(live, [2, 1000], [2, 1499]), ['elige 2, sigue luego, arma s2', true, 2, undefined, false], 'dos toques arman el salto');
assert.deepEqual(tap(live, [2, 1000], [2, 1500]), ['elige 2, sigue luego, elige 2, sigue luego', true, 2, 's2', false], 'dos toques lentos no');
assert.deepEqual(tap(live, [2, 1000], [1, 1100]), ['elige 2, sigue luego, elige 1, sigue luego', true, 1, 's1', false], 'ni en bloques distintos');
assert.deepEqual(tap(live, [0, 0, 0]), ['arma s0', false, null, undefined, false], 'con el teclado arma de una vez');
for (const busy of [{ isSectionSeekBusy: true }, { isCongregationFading: true }]) assert.deepEqual(tap({ ...live, ...busy }, [0, 0, 0], [0, 10]), ['', false, null, undefined, false]);

// Lo que anuncia cada bloque.
const says = (overrides) => { render(overrides); const { props } = blocks(overrides)[2]; return [props.disabled, props['aria-busy'], props.title, props['aria-label']]; };
assert.deepEqual(says(), [false, undefined, 'Coro · 20.000–30.500 s', 'Coro']);
assert.deepEqual(says(live), [false, undefined, 'Coro · Doble toque para armar el salto al final de la sección actual', 'Coro. Doble toque para armar salto al terminar la sección actual']);
assert.deepEqual(says({ ...live, experimentalTools: false, isSectionSeekBusy: true }), [false, true, 'Coro · 20.000–30.500 s', 'Coro']);
assert.deepEqual(says({ isCongregationFading: true }), [true, undefined, 'Espera a que termine el fade de congregación', 'Coro']);

// Sección que suena, la elegida y el destino de un salto.
const look = (overrides) => { render(overrides); return blocks(overrides).map(({ props }) => [props.style.borderColor, props.style.outline, props['data-live-section-preparation'], props['aria-pressed']]); };
const plain = (color) => [color, undefined, undefined, false];
const armed = (preparation) => ({ sectionJump: { armed: { section: sections[2] }, preparation } });
assert.deepEqual(look(), [plain('#000000'), plain('#222222'), plain('#000000')]);
assert.deepEqual(look({ activeSectionIndex: -1 })[1], plain('#000000'));
assert.deepEqual(look({ keyboardSectionIndex: 0 })[0], ['#000000', '2px solid #8de7ef', undefined, false]);
assert.deepEqual(look({ keyboardSectionIndex: 0, experimentalTools: false })[0], plain('#000000'));
assert.deepEqual(look(armed('preparing'))[2], ['#000000', '2px solid #f5cf79', 'preparing', true]);
assert.deepEqual(look(armed(null))[2], ['#000000', '2px solid #f5cf79', 'preparing', true]);
assert.deepEqual(look(armed('ready')), [plain('#000000'), plain('#222222'), ['#6ee7b7', '2px solid #6ee7b7', 'ready', true]]);

// La marca de cada bloque: la vista la recibe por su id, la suelta al desmontarse y nunca se sale del bloque.
const playheads = (overrides) => nodes(overrides).filter(node => typeof node.props.ref === 'function').map(node => node.props);
const map = base.passiveSectionPlayheadRefs.current;
playheads().forEach((props, i) => props.ref(`marca ${i}`));
assert.deepEqual([...map], [['s0', 'marca 0'], ['s1', 'marca 1'], ['s2', 'marca 2']]);
playheads()[1].ref(null);
assert.deepEqual([...map.keys()], ['s0', 's2']);
assert.deepEqual(playheads().map(({ style }) => [style.transform, style.opacity, style.willChange]), [['translate3d(198px, 0, 0)', 0, 'auto'], ['translate3d(49px, 0, 0)', 1, 'transform'], ['translate3d(0px, 0, 0)', 0, 'auto']]);

// Medidas, audio sin sección al final y tamaños de pantalla.
const track = nodes().find(node => node.props.style?.paddingLeft).props.style;
assert.deepEqual(track, { width: '1200px', paddingLeft: '150px', paddingRight: '321px' });
assert.doesNotMatch(render(), /Audio sin seccion marcada/);
assert.match(render({ sectionLaneTailWidthPx: 77 }), /width:77px" title="Audio sin seccion marcada"|title="Audio sin seccion marcada"[^>]*width:77px|width:77px[^>]*Audio sin seccion marcada/);
render({ sectionLaneSegments: [] });
for (const size of [{}, { desktopCombined: true }, { isCompactLandscape: true }, { isCompactLandscape: true, isUltraCompactLandscape: true }]) for (const showSectionMap of [false, true]) render({ ...size, showSectionMap });

const fingerprint = createHash('sha256').update(html.join('\n')).digest('hex').slice(0, 16);
assert.equal(fingerprint, 'e78e1f30b066165c', 'mismo HTML que el dibujo original de LiveDirectorView');
console.log(`PASS: carril de secciones (${importLine ? 'componente' : 'dibujo dentro de la vista'}).`);
