// Las canciones del evento en el Live Director (portadas, círculos de transición, agregar canción y guardar para
// ensayo): toma de LiveDirectorView el bloque real, con sus conexiones de verdad, lo dibuja en sus estados y llama a
// cada acción con funciones simuladas. El resultado se compara con una huella fija sacada del dibujo original.
// LIVE_DIRECTOR_EVENT_QUEUE_VIEW apunta a otra copia de LiveDirectorView.tsx (por ejemplo la anterior a sacar la
// lista) para comprobar que se comporta igual.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const viewPath = process.env.LIVE_DIRECTOR_EVENT_QUEUE_VIEW || 'src/components/react/LiveDirectorView.tsx';
const view = readFileSync(viewPath, 'utf8');
const importLine = view.split('\n').find(line => line.includes("from './live-director/LiveDirectorEventQueue'")) || '';
// Es lo que muestra la franja de canciones cuando se abre desde un evento.
const strip = view.slice(view.indexOf('        <section data-live-director-song-strip='));
const section = strip.slice(0, strip.indexOf('\n        </section>\n'));
assert.equal(section.split('\n            {isEnsayoMode ? (\n').length, 2);
assert.equal(section.split('\n            ) : (\n').length, 2, 'la franja tiene dos dibujos: evento y una canción');
const block = section.split('\n            {isEnsayoMode ? (\n')[1].split('\n            ) : (\n')[0];
assert.ok(block.startsWith(importLine ? '              <LiveDirectorEventQueue\n' : '              <div className="flex h-full items-center">\n'));
const scope = ['isUltraCompactLandscape', 'isCompactLandscape', 'experimentalTools', 'ensayoSlotSongs', 'activeQueueSongId', 'currentQueueSongId', 'songCoverArtUrl', 'queueSongCoverArtMap', 'musicalNavigation',
  'showSongTransitions', 'songTransitions', 'openTransitionFrom', 'setOpenTransitionFrom', 'preparedTransitionUnavailable', 'changeSongTransition', 'canAddQueueSong', 'onAddQueueSong', 'setShowManualTempoModal',
  'showRehearsalSaveCard', 'rehearsalDownload', 'setShowRedownloadConfirm', 'handleMusicalQueueSelect', 'eventAdvanceRef', 'entryCount', 'handleReturnToStart', 'usesEventMixPersistence', 'eventMixFlushRef',
  'onSelectQueueSong', 'onRemoveQueueSong'];
const { outputFiles } = buildSync({
  stdin: {
    contents: `import { Fragment } from 'react';
import { EnsayoQueueAddCard, EnsayoQueueCard, EnsayoQueueSaveCard } from './live-director/EnsayoQueueCard';
import { SongTransitionControl } from './live-director/SongTransitionControl';
import { DEFAULT_SONG_TRANSITION } from '../../utils/liveDirectorSongTransitions';
${importLine}\nexport const parts = { EnsayoQueueAddCard, EnsayoQueueCard, EnsayoQueueSaveCard, SongTransitionControl };
export function Block({ ${scope.join(', ')} }: any) {\n  return (\n${block}\n  );\n}\n`,
    resolveDir: 'src/components/react', loader: 'tsx', sourcefile: 'bloque-lista-evento.tsx',
  },
  bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', external: ['react', 'react-dom', 'react/jsx-runtime', 'lucide-react'],
});
const mod = { exports: {} };
// Los íconos se cambian por su nombre: actualizar lucide-react no debe romper esta prueba.
const icons = new Proxy({}, { get: (_, name) => ({ className }) => React.createElement('svg', { 'data-icon': String(name), className }) });
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, (id) => (id === 'lucide-react' ? icons : require(id)));
const { Block, parts } = mod.exports;

const log = [];
const note = (name) => (...args) => { log.push([name, ...args]); };
const songs = [
  { id: 'a', title: 'Providencia', subtitle: 'G' }, { id: 'b', title: 'Majestad', artworkUrl: 'https://ejemplo.test/b.jpg' },
  { id: 'c', title: 'Hosanna' }, { id: 'm', title: 'Libre', kind: 'manual-tempo' }, { id: 'd', title: 'Cerca' },
];
const base = {
  isUltraCompactLandscape: false, isCompactLandscape: false, experimentalTools: true, ensayoSlotSongs: songs, activeQueueSongId: 'a', currentQueueSongId: 'a', songCoverArtUrl: 'https://ejemplo.test/activa.jpg',
  queueSongCoverArtMap: { a: 'https://ejemplo.test/a-mapa.jpg', b: 'https://ejemplo.test/b-mapa.jpg', c: 'https://ejemplo.test/c-mapa.jpg' }, musicalNavigation: { pending: null },
  showSongTransitions: true, songTransitions: { b: { mode: 'stay', continuePad: true } }, openTransitionFrom: null, setOpenTransitionFrom: note('círculo'), preparedTransitionUnavailable: undefined,
  changeSongTransition: note('transición'), canAddQueueSong: true, onAddQueueSong: note('agregar'), setShowManualTempoModal: note('ventana'), showRehearsalSaveCard: true,
  rehearsalDownload: { state: { phase: 'idle' }, start: async () => { log.push(['descargar']); }, cancel: note('cancelar descarga') }, setShowRedownloadConfirm: note('confirmar descarga'),
  handleMusicalQueueSelect: (song) => { log.push(['cambio musical', song.id]); }, eventAdvanceRef: { current: { cancel: note('cancela avance') } }, entryCount: { cancel: note('cancela conteo') },
  handleReturnToStart: async () => { log.push(['inicio']); }, usesEventMixPersistence: true, eventMixFlushRef: { current: note('guarda mezcla') }, onSelectQueueSong: note('abre'), onRemoveQueueSong: note('quita'),
};
const pending = (id, phase, kind = 'song') => ({ musicalNavigation: { pending: { id, kind, phase, title: id, boundary: null } } });
const download = (state) => ({ rehearsalDownload: { ...base.rehearsalDownload, state } });
const html = [];
const render = (overrides) => { html.push(renderToStaticMarkup(React.createElement(Block, { ...base, ...overrides }))); };
// Las tarjetas y los círculos se dejan como piezas sueltas, para mirar qué reciben.
const walk = (node) => {
  if (Array.isArray(node)) return node.flatMap(walk);
  if (!node || typeof node !== 'object') return [];
  if (typeof node.type === 'function') return walk(node.type(node.props));
  return [node, ...walk(node.props?.children)];
};
const all = (type, overrides) => walk(Block({ ...base, ...overrides })).filter(node => node.type === type);
const cards = (overrides) => all(parts.EnsayoQueueCard, overrides);
const card = (id, overrides) => cards(overrides).find(node => node.props.song.id === id).props;
const circles = (overrides) => all(parts.SongTransitionControl, overrides).map(node => node.props);
const run = (action) => { log.length = 0; action(); return structuredClone(log); };

// Todos los estados del dibujo, en pantalla grande, teléfono horizontal y teléfono pequeño.
for (const size of [{}, { isCompactLandscape: true }, { isCompactLandscape: true, isUltraCompactLandscape: true }]) {
  for (const state of [
    {}, { experimentalTools: false, showSongTransitions: false }, { activeQueueSongId: 'c', currentQueueSongId: 'c' }, { songCoverArtUrl: null, queueSongCoverArtMap: {} }, pending('b', 'preparing'), pending('b', 'ready'),
    pending('a', 'ready', 'restart'), { canAddQueueSong: false }, { onAddQueueSong: undefined }, { showRehearsalSaveCard: false }, { onRemoveQueueSong: undefined }, { ensayoSlotSongs: songs.slice(0, 1) },
    download({ phase: 'resolving' }), download({ phase: 'downloading', progress: 0.4, held: false }), download({ phase: 'downloading', progress: 0.4, held: true }), download({ phase: 'saved', totalBytes: 5e7 }),
    download({ phase: 'error', message: 'Sin espacio' }),
  ]) render({ ...size, ...state });
}

// Tocar una canción: con las herramientas nuevas, el cambio musical; sin ellas, guarda la mezcla y la abre.
assert.deepEqual(run(() => card('b').onClick()), [['cambio musical', 'b']]);
assert.deepEqual(run(() => card('a').onClick()), [['cancela avance'], ['cancela conteo'], ['inicio']]);
const old = { experimentalTools: false };
assert.deepEqual(run(() => card('b', old).onClick()), [['cancela avance'], ['cancela conteo'], ['guarda mezcla'], ['abre', 'b']]);
assert.deepEqual(run(() => card('a', old).onClick()), [['cancela avance'], ['cancela conteo'], ['inicio']]);
assert.deepEqual(run(() => card('b', { ...old, usesEventMixPersistence: false, eventAdvanceRef: { current: null } }).onClick()), [['cancela conteo'], ['abre', 'b']]);
assert.deepEqual(run(() => card('b', { ...old, onSelectQueueSong: undefined }).onClick()), [['cancela avance'], ['cancela conteo'], ['guarda mezcla']]);

// Qué recibe cada portada. La clave fija evita que React la vuelva a crear al cambiar de canción.
assert.deepEqual(cards().map(node => [node.key, node.props.queueNumber, node.props.active]), [['a', 1, true], ['b', 2, false], ['c', 3, false], ['m', 4, false], ['d', 5, false]]);
assert.deepEqual(walk(Block(base)).filter(node => node.type === React.Fragment).map(node => node.key), ['a', 'b', 'c', 'm', 'd']);
assert.deepEqual(cards().map(node => node.props.coverUrl), ['https://ejemplo.test/activa.jpg', 'https://ejemplo.test/b.jpg', 'https://ejemplo.test/c-mapa.jpg', undefined, undefined]);
assert.deepEqual(cards(pending('b', 'ready')).map(node => node.props.queued), [undefined, 'ready', undefined, undefined, undefined]);
assert.deepEqual(cards(pending('a', 'ready', 'restart')).map(node => node.props.queued), Array(5).fill(undefined));
// Solo se quitan las de click y pad.
assert.deepEqual(cards().map(node => Boolean(node.props.onRemove)), [false, false, false, true, false]);
assert.deepEqual(run(() => card('m').onRemove()), [['quita', 'm']]);

// Círculos: entre dos canciones con pistas, nunca junto a una de click y pad.
assert.deepEqual(circles().map(props => [props.fromSongId, props.fromTitle, props.toTitle, props.current, props.open]), [['a', 'Providencia', 'Majestad', true, false], ['b', 'Majestad', 'Hosanna', false, false]]);
assert.deepEqual(circles().map(props => props.transition), [{ mode: 'cue', continuePad: false }, { mode: 'stay', continuePad: true }]);
assert.deepEqual(circles({ activeQueueSongId: '', currentQueueSongId: 'b', openTransitionFrom: 'b', preparedTransitionUnavailable: 'No disponible' })
  .map(props => [props.current, props.open, props.preparedUnavailableReason]), [[false, false, 'No disponible'], [true, true, 'No disponible']]);
assert.deepEqual(circles({ showSongTransitions: false }), []);
const next = { mode: 'autolink', continuePad: false };
assert.deepEqual(run(() => { const circle = circles()[1]; circle.onOpenChange(true); circle.onOpenChange(false); circle.onChange(next); }), [['círculo', 'b'], ['círculo', null], ['transición', 'b', next]]);

// Agregar canción y guardar para ensayo.
assert.deepEqual(run(() => all(parts.EnsayoQueueAddCard)[0].props.onClick()), [['ventana', true]]);
const save = (state) => all(parts.EnsayoQueueSaveCard, download(state))[0].props;
assert.deepEqual(run(() => save({ phase: 'idle' }).onSave()), [['descargar']]);
assert.deepEqual(run(() => save({ phase: 'error', message: 'x' }).onSave()), [['descargar']]);
assert.deepEqual(run(() => save({ phase: 'saved', totalBytes: 1 }).onSave()), [['confirmar descarga', true]], 'ya cargada, se confirma antes');
assert.deepEqual(run(() => save({ phase: 'resolving' }).onCancel()), [['cancelar descarga']]);

const fingerprint = createHash('sha256').update(html.join('\n')).digest('hex').slice(0, 16);
assert.equal(fingerprint, '84e3c21ce1d864ca', 'mismo HTML que el dibujo original de LiveDirectorView');
console.log(`PASS: canciones del evento (${importLine ? 'componente' : 'dibujo dentro de la vista'}).`);
