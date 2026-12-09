// Grupo del centro de la barra del Live Director (volver al inicio, reproducir o pausar, y bajar a la congregación):
// toma de LiveDirectorView el bloque real, con sus conexiones de verdad, lo dibuja en sus estados, comprueba cada motivo
// de bloqueo y pulsa cada botón con funciones simuladas.
// El resultado se compara con una huella fija sacada del dibujo original.
// LIVE_DIRECTOR_TRANSPORT_CONTROLS_VIEW apunta a otra copia de LiveDirectorView.tsx (por ejemplo la anterior a sacar el
// grupo) para comprobar que se comporta igual.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const viewPath = process.env.LIVE_DIRECTOR_TRANSPORT_CONTROLS_VIEW || 'src/components/react/LiveDirectorView.tsx';
const view = readFileSync(viewPath, 'utf8');
const importLine = view.split('\n').find(line => line.includes("from './live-director/LiveDirectorTransportControls'")) || '';
// Va en la barra de arriba, entre los dos espacios que lo separan de los otros grupos.
const header = view.slice(view.indexOf('            style={toolbarHeaderStyle}\n'));
const gap = '\n            {!isToolbarCompactLandscape && <div aria-hidden="true" />}\n\n';
const parts = header.slice(0, header.indexOf('          </header>\n')).split(gap);
assert.equal(parts.length, 3, 'la barra tiene tres grupos');
const block = parts[1];
assert.ok(block.startsWith(importLine ? '            <LiveDirectorTransportControls\n' : '            <div\n') && (importLine || block.includes('data-live-director-control="transport-group"')));
const backwardSeek = view.match(/^const DISABLE_BACKWARD_SEEK_WHILE_PLAYING = (true|false);$/m);
assert.ok(backwardSeek, 'la regla de no retroceder sonando sigue en la vista');
const scope = ['isUltraCompactLandscape', 'isToolbarCompactLandscape', 'scaleRem', 'experimentalTools', 'isPlaying', 'isReady', 'hasPlayableSession', 'hasTrackSession', 'currentSessionPrepared',
  'isTransportCueBusy', 'isCongregationFading', 'congregationFadeTargetMuted', 'musicalNavigation', 'eventAdvance', 'entryCount', 'nextEventSong', 'showArrangementEditor', 'eventArrangement',
  'handleRestartAtSectionEnd', 'handleReturnToStart', 'handleTogglePlaybackFromGesture', 'handleToggleCongregationFade'];
const { outputFiles } = buildSync({
  stdin: {
    contents: `import { Pause, Play, SkipBack } from 'lucide-react';
import { CONTROL_CARD, CongregationFadeIcon, KeyboardHint } from './live-director/LiveDirectorControlBits';\n${importLine}\n${backwardSeek[0]}
export function Block({ ${scope.join(', ')} }: any) {\n  return (\n${block}  );\n}\n`,
    resolveDir: 'src/components/react', loader: 'tsx', sourcefile: 'bloque-grupo-centro.tsx',
  },
  bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', external: ['react', 'react/jsx-runtime', 'lucide-react'],
});
const mod = { exports: {} };
// Los íconos se cambian por su nombre: actualizar lucide-react no debe romper esta prueba.
const icons = new Proxy({}, { get: (_, name) => ({ className, strokeWidth, fill }) => React.createElement('svg', { 'data-icon': String(name), className, strokeWidth, fill }) });
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, (id) => (id === 'lucide-react' ? icons : require(id)));
const { Block } = mod.exports;

const log = [];
const base = {
  isUltraCompactLandscape: false, isToolbarCompactLandscape: false, scaleRem: (size, min) => `${size}-${min}rem`, experimentalTools: true, isPlaying: false, isReady: true,
  hasPlayableSession: true, hasTrackSession: true, currentSessionPrepared: true, isTransportCueBusy: false, isCongregationFading: false, congregationFadeTargetMuted: false,
  musicalNavigation: { pending: null }, eventAdvance: { pending: false, countdown: null }, entryCount: { pending: false }, nextEventSong: { title: 'Providencia' },
  showArrangementEditor: false, eventArrangement: { loading: false, error: '' },
  handleRestartAtSectionEnd: () => { log.push('inicio al terminar la sección'); }, handleReturnToStart: async () => { log.push('inicio'); },
  handleTogglePlaybackFromGesture: () => { log.push('reproducir o pausar'); }, handleToggleCongregationFade: () => { log.push('congregación'); },
};
const restarting = { musicalNavigation: { pending: { kind: 'restart' } }, isPlaying: true };
const counting = { eventAdvance: { pending: true, countdown: 3 } };
const preparing = { eventAdvance: { pending: true, countdown: null } };
const html = [];
const render = (overrides) => { const out = renderToStaticMarkup(React.createElement(Block, { ...base, ...overrides })); html.push(out); return out; };
const walk = (node) => {
  if (Array.isArray(node)) return node.flatMap(walk);
  if (!node || typeof node !== 'object') return [];
  if (typeof node.type === 'function') return walk(node.type(node.props));
  return [node, ...walk(node.props?.children)];
};
const buttons = (overrides) => walk(Block({ ...base, ...overrides })).filter(node => node.type === 'button').map(node => node.props);
const NAMES = ['return-start', 'play-pause', 'fade-out'];
assert.deepEqual(buttons().map(props => props['data-live-director-control']), NAMES);
const control = (name, overrides) => buttons(overrides)[NAMES.indexOf(name)];
const press = (name, overrides) => { log.length = 0; control(name, overrides).onClick({ type: 'click' }); return [...log]; };
const blocked = (overrides) => buttons(overrides).filter(props => props.disabled).map(props => props['data-live-director-control']);
const label = (name, overrides) => control(name, overrides)['aria-label'];

// Todos los estados del dibujo, en pantalla grande, teléfono horizontal y teléfono pequeño.
for (const size of [{}, { isToolbarCompactLandscape: true }, { isToolbarCompactLandscape: true, isUltraCompactLandscape: true }]) {
  for (const experimentalTools of [true, false]) {
    for (const state of [
      {}, { isPlaying: true }, restarting, counting, preparing, { ...counting, nextEventSong: undefined }, { entryCount: { pending: true } }, { isTransportCueBusy: true }, { currentSessionPrepared: false },
      { congregationFadeTargetMuted: true }, { congregationFadeTargetMuted: true, isCongregationFading: true }, { isCongregationFading: true },
    ]) render({ ...size, experimentalTools, ...state });
  }
}

// Qué bloquea cada botón.
assert.deepEqual(blocked(), []);
assert.deepEqual(blocked({ isPlaying: true }), []);
assert.deepEqual(blocked({ isPlaying: true, experimentalTools: false }), ['return-start'], 'sin herramientas nuevas hay que pausar para volver al inicio');
assert.deepEqual(blocked({ hasPlayableSession: false }), ['return-start']);
assert.deepEqual(blocked({ currentSessionPrepared: false }), ['return-start', 'play-pause']);
assert.deepEqual(blocked({ isTransportCueBusy: true }), NAMES);
assert.deepEqual(blocked({ isCongregationFading: true }), ['return-start'], 'durante la bajada se puede pausar y devolverla');
assert.deepEqual(blocked({ hasTrackSession: false }), ['fade-out']);
assert.deepEqual(blocked({ isReady: false }), ['fade-out']);
for (const state of [{ showArrangementEditor: true }, { eventArrangement: { loading: true, error: '' } }, { eventArrangement: { loading: false, error: 'falló' } }]) {
  assert.deepEqual(blocked(state), ['play-pause']);
  for (const pending of [counting, preparing, { entryCount: { pending: true } }]) assert.deepEqual(blocked({ ...state, ...pending }), [], 'un conteo siempre se puede cancelar');
}

// Qué hace cada uno. Reproducir va directo, sin función en medio: iOS exige iniciar el audio dentro del toque.
assert.deepEqual(press('return-start'), ['inicio al terminar la sección']);
assert.deepEqual(press('return-start', { experimentalTools: false }), ['inicio']);
assert.equal(control('play-pause').onClick, base.handleTogglePlaybackFromGesture);
assert.equal(control('fade-out').onClick, base.handleToggleCongregationFade);

// Lo que dice cada uno.
assert.deepEqual([{}, { isPlaying: true }, { entryCount: { pending: true } }, counting].map(state => label('play-pause', state)), ['Reproducir', 'Pausar', 'Cancelar conteo de entrada', 'Cancelar reproducción automática']);
assert.deepEqual([{}, { isPlaying: true }, restarting, { ...restarting, experimentalTools: false }].map(state => label('return-start', state)),
  ['Volver al inicio', 'Volver al inicio al terminar la sección', 'Cancelar regreso al inicio', 'Volver al inicio']);
assert.deepEqual([{}, restarting, { experimentalTools: false }].map(state => control('return-start', state)['aria-pressed']), [false, true, undefined]);
assert.equal(control('return-start', { isPlaying: true, experimentalTools: false }).title, 'Pausa para volver al inicio');
assert.ok(render().includes('data-icon="Play"') && render({ isPlaying: true }).includes('data-icon="Pause"') && render({ entryCount: { pending: true } }).includes('data-icon="Pause"'));
assert.ok(render(counting).includes('>3<') && render(counting).includes('Providencia') && render(preparing).includes('Preparando audio'));
assert.deepEqual([false, true].map(congregationFadeTargetMuted => control('fade-out', { congregationFadeTargetMuted })['aria-pressed']), [false, true]);

const fingerprint = createHash('sha256').update(html.join('\n')).digest('hex').slice(0, 16);
assert.equal(fingerprint, 'e1403efba77e6635', 'mismo HTML que el dibujo original de LiveDirectorView');
console.log(`PASS: grupo del centro de la barra (${importLine ? 'componente' : 'dibujo dentro de la vista'}).`);
