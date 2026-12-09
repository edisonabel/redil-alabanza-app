// Letreros grandes del Live Director (conteo de entrada, cuenta regresiva del evento y preparación de la
// sesión): se dibujan en sus estados y se pulsan sus botones. El HTML se compara con una huella fija sacada
// del dibujo original de LiveDirectorView.
// LIVE_DIRECTOR_OVERLAYS_SOURCE apunta a otro archivo con los mismos letreros (por ejemplo el dibujo
// original envuelto con los mismos datos) para comprobar que se comporta igual.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const sourcePath = process.env.LIVE_DIRECTOR_OVERLAYS_SOURCE;
const { outputFiles } = buildSync({
  ...(sourcePath
    ? { stdin: { contents: readFileSync(sourcePath, 'utf8'), resolveDir: 'src/components/react/live-director', loader: 'tsx', sourcefile: sourcePath } }
    : { entryPoints: ['src/components/react/live-director/LiveDirectorOverlays.tsx'] }),
  bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', external: ['react', 'react/jsx-runtime'],
});
const mod = { exports: {} };
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, require);
const { LiveDirectorEntryCountOverlay: EntryCount, LiveDirectorEventAdvanceOverlay: EventAdvance, LiveDirectorPreparationOverlay: Preparation } = mod.exports;

const buttons = (node) => {
  if (Array.isArray(node)) return node.flatMap(buttons);
  if (!node || typeof node !== 'object') return [];
  return [...(node.type === 'button' ? [node] : []), ...buttons(node.props?.children)];
};
const html = [];
const render = (Component, props) => { const out = renderToStaticMarkup(React.createElement(Component, props)); html.push(out); return out; };
let cancelled = [];
const cancel = (...args) => { cancelled.push(args); };

// Conteo de entrada: el botón de cancelar solo está mientras el conteo sigue pendiente.
for (const beat of [1, 4, 'ENTRA']) {
  for (const pending of [true, false]) {
    for (const notice of ['', 'Conteo sin voz.']) {
      const props = { songTitle: 'Providencia', entryCount: { beat, pending, notice, cancel } };
      const out = render(EntryCount, props);
      assert.ok(out.includes(`data-live-entry-count="${beat}"`) && out.includes('Entrada · Providencia') && out.includes(`Entrada: ${beat}`));
      assert.equal(out.includes('Conteo sin voz.'), Boolean(notice));
      const found = buttons(EntryCount(props));
      assert.equal(found.length, pending ? 1 : 0);
      cancelled = [];
      found.forEach(button => button.props.onClick({ type: 'click' }));
      assert.deepEqual(cancelled, pending ? [[]] : [], 'cancela una vez y sin pasar el evento');
    }
  }
}

// Cuenta regresiva a la siguiente canción del evento.
for (const nextEventSong of [{ title: 'Todo lo pagó' }, undefined]) {
  for (const countdown of [5, 1, 0]) {
    const props = { nextEventSong, eventAdvance: { countdown, cancel } };
    const out = render(EventAdvance, props);
    assert.ok(out.includes(`data-live-event-countdown-large="true">${countdown}</div>`));
    assert.ok(out.includes(`${nextEventSong?.title ?? ''} en ${countdown} segundos.`));
    const found = buttons(EventAdvance(props));
    cancelled = [];
    found.forEach(button => button.props.onClick({ type: 'click' }));
    assert.deepEqual(cancelled, [[]], 'cancela una vez y sin pasar el evento');
  }
}

// Preparación de la sesión.
const base = { sessionPreparationPending: false, busyMessage: 'Guardando…', songTitle: 'Providencia', isIOSNativeEngineSurface: false, useStreamingEngine: false, isInitializingSession: false, loadProgress: null };
const message = (out) => out.match(/text-\[1\.18rem\] font-semibold text-white">([^<]*)</)[1];
const prepare = (overrides) => render(Preparation, { ...base, ...overrides });
assert.equal(message(prepare({})), 'Guardando…');
assert.equal(message(prepare({ busyMessage: null, sessionPreparationPending: true })), 'Preparando Providencia…');
assert.equal(message(prepare({ busyMessage: null, sessionPreparationPending: true, songTitle: '' })), 'Preparando canción…');
assert.equal(message(prepare({ isInitializingSession: true, loadProgress: { loaded: 3, total: 14 } })), 'Cargando audio 3/14...');
assert.equal(message(prepare({ isInitializingSession: true, useStreamingEngine: true, loadProgress: { loaded: 3, total: 14 } })), 'Preparando motor 3/14...');
assert.equal(message(prepare({ isInitializingSession: true, useStreamingEngine: true, isIOSNativeEngineSurface: true, loadProgress: { loaded: 3, total: 14 } })), 'Preparando motor Apple 3/14...');
for (const [loaded, total, width, text] of [[0, 14, '4%', '0% — 14 stems restantes'], [7, 14, '50%', '50% — 7 stems restantes'], [13, 14, null, '93% — 1 stem restante<'], [14, 14, '100%', '100% — 0 stems restantes'], [16, 14, '100%', '100% — -2 stems restantes']]) {
  const out = prepare({ loadProgress: { loaded, total } });
  assert.ok(out.includes('role="progressbar"') && out.includes(text), `progreso ${loaded}/${total}`);
  if (width) assert.ok(out.includes(`width:${width};`), `ancho ${loaded}/${total}`);
}
for (const overrides of [{ loadProgress: { loaded: 0, total: 0 } }, { loadProgress: { loaded: -1, total: 14 } }, { sessionPreparationPending: true, loadProgress: { loaded: 7, total: 14 } }]) {
  const out = prepare(overrides);
  assert.ok(out.includes('live-director-indeterminate') && !out.includes('role="progressbar"'), 'sin total fiable no muestra porcentaje');
}

const fingerprint = createHash('sha256').update(html.join('\n')).digest('hex').slice(0, 16);
assert.equal(fingerprint, '7096b63b5de29514', 'mismo HTML que el dibujo original de LiveDirectorView');
console.log(`PASS: letreros grandes (${sourcePath ? 'código comparado' : 'módulo'}).`);
