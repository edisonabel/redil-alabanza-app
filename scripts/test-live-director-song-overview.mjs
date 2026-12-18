// La canción abierta desde el repertorio, en el Live Director (portada, título, pistas, avance y mapa de secciones):
// toma de LiveDirectorView el bloque real, con sus conexiones de verdad, lo dibuja en sus estados y toca la portada con
// funciones simuladas. El resultado se compara con una huella fija sacada del dibujo original.
// LIVE_DIRECTOR_SONG_OVERVIEW_VIEW apunta a otra copia de LiveDirectorView.tsx (por ejemplo la anterior a sacar la
// tarjeta) para comprobar que se comporta igual.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const viewPath = process.env.LIVE_DIRECTOR_SONG_OVERVIEW_VIEW || 'src/components/react/LiveDirectorView.tsx';
const view = readFileSync(viewPath, 'utf8');
const importLine = view.split('\n').find(line => line.includes("from './live-director/LiveDirectorSongOverview'")) || '';
// Es lo que muestra la franja de canciones cuando no se abre desde un evento.
const strip = view.slice(view.indexOf('        <section data-live-director-song-strip='));
const section = strip.slice(0, strip.indexOf('\n        </section>\n'));
assert.equal(section.split('\n            {isEnsayoMode ? (\n').length, 2);
assert.equal(section.split('\n            ) : (\n').length, 2, 'la franja tiene dos dibujos: evento y una canción');
const block = section.split('\n            ) : (\n')[1].replace(/\)\}\n          <\/div>$/, '\n');
assert.ok(block.startsWith(importLine ? '              <LiveDirectorSongOverview\n' : '              <div\n') && !block.includes(')}\n          </div>'));
const scope = ['isUltraCompactLandscape', 'isCompactLandscape', 'scaleRem', 'songCoverArtUrl', 'songCardTitle', 'songCardMeta', 'currentSessionLabel', 'performerLabel', 'isPlaying', 'isManualTempoMode',
  'hasPlayableSession', 'hasTrackSession', 'advancedStreamingActive', 'activeTracks', 'enabledSessionTracks', 'autoDisabledTrackNames', 'resolvedSections', 'sectionTimelineTailDuration',
  'playbackTimelineDuration', 'navigationTime', 'navigationDuration', 'progressPercent', 'passiveProgressTextRef', 'passiveProgressBarRef', 'handleReturnToStart', 'canOpenLoadPanel', 'setShowLoadPanel'];
const { outputFiles } = buildSync({
  stdin: {
    contents: `import { AudioWaveform, ListMusic, Pause, Play } from 'lucide-react';
import { formatCompact } from '../../utils/liveDirectorTimeFormat';\n${importLine}\nexport function Block({ ${scope.join(', ')} }: any) {\n  return (\n${block}  );\n}\n`,
    resolveDir: 'src/components/react', loader: 'tsx', sourcefile: 'bloque-una-cancion.tsx',
  },
  bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', external: ['react', 'react/jsx-runtime', 'lucide-react'],
});
const mod = { exports: {} };
// Los íconos se cambian por su nombre: actualizar lucide-react no debe romper esta prueba.
const icons = new Proxy({}, { get: (_, name) => ({ className }) => React.createElement('svg', { 'data-icon': String(name), className }) });
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, (id) => (id === 'lucide-react' ? icons : require(id)));
const { Block } = mod.exports;

const log = [];
const tracks = (count) => Array.from({ length: count }, (_, index) => ({ id: `p${index}` }));
const base = {
  isUltraCompactLandscape: false, isCompactLandscape: false, scaleRem: (size, min) => `${size}-${min}rem`, songCoverArtUrl: null, songCardTitle: 'Providencia', songCardMeta: 'Redil · G',
  currentSessionLabel: 'Sesión Providencia', performerLabel: 'Redil', isPlaying: false, isManualTempoMode: false, hasPlayableSession: true, hasTrackSession: true, advancedStreamingActive: true,
  activeTracks: tracks(8), enabledSessionTracks: tracks(8), autoDisabledTrackNames: [], sectionTimelineTailDuration: 20, playbackTimelineDuration: 200, navigationTime: 50, navigationDuration: 200, progressPercent: 25,
  resolvedSections: [{ id: 'a', name: 'Intro', startTime: 0, endTime: 30, accent: '#111111' }, { id: 'b', name: 'Coro', startTime: 30, endTime: 180, accent: '#222222' }],
  passiveProgressTextRef: { current: null }, passiveProgressBarRef: { current: null },
  handleReturnToStart: async () => { log.push(['inicio']); }, canOpenLoadPanel: true, setShowLoadPanel: (value) => { log.push(['cargador', value]); },
};
const empty = { hasPlayableSession: false, hasTrackSession: false, activeTracks: [], enabledSessionTracks: [], progressPercent: 0, navigationTime: 0, navigationDuration: 0, playbackTimelineDuration: 0 };
const html = [];
const render = (overrides) => { const out = renderToStaticMarkup(React.createElement(Block, { ...base, ...overrides })); html.push(out); return out; };
const walk = (node) => {
  if (Array.isArray(node)) return node.flatMap(walk);
  if (!node || typeof node !== 'object') return [];
  if (typeof node.type === 'function') return walk(node.type(node.props));
  return [node, ...walk(node.props?.children)];
};
const one = (test, overrides) => { const found = walk(Block({ ...base, ...overrides })).filter(test); assert.equal(found.length, 1); return found[0]; };
const isHelp = (node) => node.props['data-tutorial-help'] !== undefined;
const cover = (overrides) => one(node => node.type === 'button' && !isHelp(node), overrides).props;
const press = (overrides) => { log.length = 0; cover(overrides).onClick({ type: 'click' }); return structuredClone(log); };

// Todos los estados del dibujo, en pantalla grande, teléfono horizontal y teléfono pequeño.
for (const size of [{}, { isCompactLandscape: true }, { isCompactLandscape: true, isUltraCompactLandscape: true }]) {
  for (const state of [
    {}, { isPlaying: true }, { songCoverArtUrl: 'https://ejemplo.test/portada.jpg' }, { performerLabel: '' }, { advancedStreamingActive: false }, empty, { isManualTempoMode: true, hasTrackSession: false },
    { activeTracks: tracks(6), enabledSessionTracks: tracks(8), autoDisabledTrackNames: ['Pad', 'Shaker'] }, { sectionTimelineTailDuration: 0 }, { resolvedSections: [] }, { resolvedSections: [], sectionTimelineTailDuration: 0 },
    { progressPercent: 0 }, { progressPercent: 100, navigationTime: 200 },
  ]) render({ ...size, ...state });
}

// Portada: vuelve al inicio; sin canción abre el cargador, si se puede.
assert.deepEqual(press(), [['inicio']]);
assert.deepEqual(press(empty), [['cargador', true]]);
assert.deepEqual(press({ ...empty, canOpenLoadPanel: false }), []);
assert.deepEqual([{}, empty].map(state => cover(state)['aria-label']), ['Volver al inicio de Sesión Providencia', 'Abrir cargador de canción']);

// Avance: los dos elementos que la vista actualiza directamente mientras suena, y de dónde parten.
const { passiveProgressTextRef, passiveProgressBarRef } = base;
const text = one(node => node.props.ref === passiveProgressTextRef);
const bar = one(node => node.props.ref === passiveProgressBarRef);
assert.equal(text.type, 'span');
assert.equal(renderToStaticMarkup(text).replace(/<[^>]+>/g, ''), '0:50 / 3:20');
assert.ok(render({ isManualTempoMode: true }).includes('>0:50 / LIBRE<'));
assert.equal(bar.type, 'div');
const scale = (overrides) => one(node => node.props.ref === passiveProgressBarRef, overrides).props.style.transform;
assert.deepEqual([scale(), scale({ progressPercent: 0 }), scale({ progressPercent: 0, hasTrackSession: false })], ['scaleX(0.25)', 'scaleX(0.04)', 'scaleX(0)']);

// Pistas y mapa de secciones.
assert.ok(render().includes('>8 pistas activas<') && render(empty).includes('>Sin pistas activas<'));
assert.ok(render({ activeTracks: tracks(6), autoDisabledTrackNames: ['Pad'] }).includes('title="Omitidas por estabilidad: Pad">6 de 8 pistas activas<'));
const map = (overrides) => walk(Block({ ...base, ...overrides })).filter(node => node.type === 'div' && node.props.title).map(node => [node.props.title, node.props.style.width]);
assert.deepEqual(map(), [['Intro', '15%'], ['Coro', '75%'], ['Audio sin seccion marcada', '10%']]);
assert.deepEqual(map({ resolvedSections: [], sectionTimelineTailDuration: 0 }), []);

// El botón de tutoriales («?») se añadió después, oculto y junto al tiempo: quitándolo (con el <div> que los agrupa),
// el dibujo sigue siendo idéntico al original.
assert.deepEqual([one(isHelp).props.hidden, one(isHelp).props['data-tutorial-help']], [true, 'LIVE']);
const helpGroup = /<div class="flex shrink-0 items-center gap-2\.5"><button type="button" hidden="" data-tutorial-help="LIVE"[^>]*>\?<\/button>(<span [^>]*>[^<]*<\/span>)<\/div>/g;
const original = html.map((out) => { assert.equal(out.match(helpGroup)?.length, 1); return out.replace(helpGroup, '$1'); });
const fingerprint = createHash('sha256').update(original.join('\n')).digest('hex').slice(0, 16);
assert.equal(fingerprint, '0bb30cc04bb5ac52', 'mismo HTML que el dibujo original de LiveDirectorView');
console.log(`PASS: tarjeta de una canción (${importLine ? 'componente' : 'dibujo dentro de la vista'}).`);
