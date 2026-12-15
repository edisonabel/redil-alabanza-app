// Fader maestro del Live Director: toma de LiveDirectorView el bloque real, con sus conexiones de verdad, lo dibuja en
// sus estados y comprueba a qué queda conectado cada control (volumen, hueco del medidor y «Nivel canción»).
// El resultado se compara con una huella fija sacada del dibujo original.
// LIVE_DIRECTOR_MASTER_FADER_VIEW apunta a otra copia de LiveDirectorView.tsx (por ejemplo la anterior a sacar el
// fader) para comprobar que se comporta igual.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const viewPath = process.env.LIVE_DIRECTOR_MASTER_FADER_VIEW || 'src/components/react/LiveDirectorView.tsx';
const view = readFileSync(viewPath, 'utf8');
const importLine = view.split('\n').find(line => line.includes("from './live-director/LiveDirectorMasterFader'")) || '';
// El fader es lo último de la fila de la mezcla: va justo después de la columna de botones.
const controls = view.indexOf('          <LiveDirectorSectionControls\n');
assert.ok(controls > 0, 'la columna de botones va antes del fader');
const opening = importLine ? '          <LiveDirectorMasterFader\n' : '          <div className="p-0.5">\n';
const closing = importLine ? '\n          </LiveDirectorMasterFader>\n' : '\n          </div>\n';
const rest = view.slice(view.indexOf(opening, controls));
const block = rest.slice(0, rest.indexOf(closing) + closing.length);
assert.ok(rest.startsWith(`${block}        </section>\n`), 'el fader cierra la fila de la mezcla');
const scope = ['isCompactLandscape', 'isUltraCompactLandscape', 'masterVolume', 'hasPlayableSession', 'setMasterMeterTarget', 'setMasterVolumeState', 'suspendNativeMeters', 'resumeNativeMetersSoon',
  'experimentalTools', 'isManualTempoMode', 'selectedMultitrackEngine', 'eventId', 'songId', 'reloadKey', 'songLevel', 'songTitle', 'title', 'isPlaying', 'masterMeterTarget',
  'isReady', 'isSectionSeekBusy', 'isCongregationFading', 'showArrangementEditor', 'LiveDirectorSongLevel'];
const { outputFiles } = buildSync({
  stdin: {
    contents: `import { FaderThumb, PrecisionFaderSurface } from './live-director/ChannelStrip';\n${importLine}\nexport { FaderThumb, PrecisionFaderSurface };
export function Block({ ${scope.join(', ')} }: any) {\n  return (\n${block}  );\n}\n`,
    resolveDir: 'src/components/react', loader: 'tsx', sourcefile: 'bloque-fader-maestro.tsx',
  },
  bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', external: ['react', 'react/jsx-runtime'],
});
const mod = { exports: {} };
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, require);
const { Block, FaderThumb, PrecisionFaderSurface } = mod.exports;

const SongLevel = ({ db, title, compact, playing, disabled }) => React.createElement('i', { 'data-nivel': JSON.stringify({ db, title, compact, playing, disabled }) });
const fn = (name) => Object.assign(() => {}, { label: name });
const engine = { setTrackGroupGain: fn('grupos'), getLevelMeterSnapshot: fn('medidor'), resetLevelMeter: fn('reiniciar') };
const base = {
  isCompactLandscape: false, isUltraCompactLandscape: false, masterVolume: 0.8, hasPlayableSession: true,
  setMasterMeterTarget: fn('hueco'), setMasterVolumeState: fn('volumen'), suspendNativeMeters: fn('pausar medidores'), resumeNativeMetersSoon: fn('reanudar medidores'),
  experimentalTools: true, isManualTempoMode: false, selectedMultitrackEngine: engine, eventId: 'evento', songId: 'cancion', reloadKey: 3,
  songLevel: { db: -2.5, setDb: fn('nivel') }, songTitle: 'Providencia', title: 'Live Director', isPlaying: true, masterMeterTarget: { hueco: true },
  isReady: true, isSectionSeekBusy: false, isCongregationFading: false, showArrangementEditor: false, LiveDirectorSongLevel: SongLevel,
};
const html = [];
const render = (overrides) => { const out = renderToStaticMarkup(React.createElement(Block, { ...base, ...overrides })); html.push(out); return out; };
// Recorre el dibujo sin entrar en los controles: interesa con qué los conecta la vista.
const walk = (node) => {
  if (Array.isArray(node)) return node.flatMap(walk);
  if (!node || typeof node !== 'object') return [];
  if (typeof node.type === 'function' && ![FaderThumb, PrecisionFaderSurface, SongLevel].includes(node.type)) return walk(node.type(node.props));
  return [node, ...walk(node.props?.children)];
};
const parts = (overrides) => {
  const all = walk(Block({ ...base, ...overrides }));
  const only = (test) => { const found = all.filter(test); assert.ok(found.length <= 1); return found[0]; };
  return {
    surface: only(node => node.type === PrecisionFaderSurface), thumb: only(node => node.type === FaderThumb), level: only(node => node.type === SongLevel),
    slot: only(node => node.props['data-live-director-master-meter-slot']),
  };
};

// Todos los estados del dibujo, en pantalla grande, teléfono horizontal y teléfono pequeño.
for (const size of [{}, { isCompactLandscape: true }, { isCompactLandscape: true, isUltraCompactLandscape: true }]) {
  for (const state of [{}, { masterVolume: 0 }, { masterVolume: 1 }, { hasPlayableSession: false }, { experimentalTools: false }]) render({ ...size, ...state });
}
assert.ok(render().includes('>BUS<') && !render({ isCompactLandscape: true }).includes('>BUS<'));
assert.ok(render().includes('aria-label="Master volume"') && render().includes('aria-valuenow="80"'));

// El volumen y los medidores.
const { surface, thumb, slot } = parts();
assert.equal(surface.props.value, 0.8);
assert.equal(surface.props.onChange, base.setMasterVolumeState);
assert.equal(surface.props.onInteractionStart, base.suspendNativeMeters);
assert.equal(surface.props.onInteractionEnd, base.resumeNativeMetersSoon);
assert.equal(surface.props.disabled, false);
assert.equal(parts({ hasPlayableSession: false }).surface.props.disabled, true);
assert.match(thumb.props.className, /(^| )live-director-master-thumb /, 'el arrastre busca la perilla por esta clase');
assert.equal(thumb.props.style.bottom, 'calc(72.4% - 2.175rem)');
assert.equal(slot.props.ref, base.setMasterMeterTarget, 'la vista recibe el hueco donde se dibuja el medidor');

// «Nivel canción»: cuándo sale, con qué se conecta y cuándo empieza de cero (su clave).
const level = parts().level;
assert.equal(level.key, 'evento:cancion:3');
assert.deepEqual({ ...level.props }, {
  db: -2.5, onChange: base.songLevel.setDb, title: 'Providencia', compact: false, playing: true, getMeter: engine.getLevelMeterSnapshot, resetMeter: engine.resetLevelMeter,
  meterTarget: base.masterMeterTarget, disabled: false,
});
assert.equal(parts({ songTitle: '' }).level.props.title, 'Live Director');
for (const busy of [{ isReady: false }, { isSectionSeekBusy: true }, { isCongregationFading: true }, { showArrangementEditor: true }]) assert.equal(parts(busy).level.props.disabled, true);
for (const hidden of [{ experimentalTools: false }, { isManualTempoMode: true }, ...Object.keys(engine).map(name => ({ selectedMultitrackEngine: { ...engine, [name]: undefined } }))]) {
  assert.equal(parts(hidden).level, undefined, JSON.stringify(Object.keys(hidden)));
  assert.ok(parts(hidden).surface, 'el volumen general sale siempre');
}

const fingerprint = createHash('sha256').update(html.join('\n')).digest('hex').slice(0, 16);
assert.equal(fingerprint, 'e81154007ace39bf', 'mismo HTML que el dibujo original de LiveDirectorView');
console.log(`PASS: fader maestro (${importLine ? 'componente' : 'dibujo dentro de la vista'}).`);
