// Avisos sueltos del Live Director (guardado de la mezcla, sesión pausada, límite de stems y stems omitidos):
// se dibujan en sus estados y se pulsan sus botones, anotando lo que haría la vista. El HTML y lo anotado se
// comparan con una huella fija sacada del dibujo original de LiveDirectorView.
// LIVE_DIRECTOR_NOTICES_SOURCE apunta a otro archivo con los mismos avisos (por ejemplo el dibujo original
// envuelto con los mismos datos) para comprobar que se comporta igual.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const sourcePath = process.env.LIVE_DIRECTOR_NOTICES_SOURCE;
const { outputFiles } = buildSync({
  ...(sourcePath
    ? { stdin: { contents: readFileSync(sourcePath, 'utf8'), resolveDir: 'src/components/react/live-director', loader: 'tsx', sourcefile: sourcePath } }
    : { entryPoints: ['src/components/react/live-director/LiveDirectorNotices.tsx'] }),
  bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', external: ['react', 'react/jsx-runtime'],
});
const mod = { exports: {} };
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, require);
const {
  LiveDirectorEventMixSaveStatus: MixStatus,
  LiveDirectorSuspensionNotice: Suspension,
  LiveDirectorTrackLimitNotice: TrackLimit,
  LiveDirectorLoadWarningBanner: LoadWarnings,
} = mod.exports;

// Recorre lo que dibuja un componente sin hooks y devuelve sus elementos en orden.
const elements = (node, out = []) => {
  if (node == null || typeof node === 'boolean' || typeof node === 'string' || typeof node === 'number') return out;
  if (Array.isArray(node)) { node.forEach(child => elements(child, out)); return out; }
  if (typeof node.type === 'function') return elements(node.type(node.props), out);
  if (node.type === React.Fragment) return elements(node.props.children, out);
  out.push(node);
  return elements(node.props?.children, out);
};
const buttons = (element) => elements(element).filter(el => el.type === 'button');

// Los avisos se pasan como los pasa LiveDirectorView y se anota lo que harían en la vista.
const log = [];
const effect = (name, ...args) => log.push([name, ...args]);
const html = [];
const render = (element) => { const out = renderToStaticMarkup(element); html.push(out); return out; };

// Guardado de la mezcla del evento.
for (const [eventMixSaveStatus, eventMixSaveNotice] of [['saving', 'Guardando…'], ['saved', 'Guardado'], ['error', 'Mezcla pendiente de guardar. Se reintentará al reconectar.']]) {
  const out = render(React.createElement(MixStatus, { eventMixSaveStatus, eventMixSaveNotice }));
  assert.match(out, new RegExp(`data-live-event-mix-status="${eventMixSaveStatus}"`));
  assert.equal(out.includes('role="alert"'), eventMixSaveStatus === 'error');
  assert.equal(out.includes('✓ '), eventMixSaveStatus === 'saved');
}

// Sesión pausada. Reanudar hace lo mismo que el botón original, también cuando reanudar falla.
for (const fails of [false, true]) {
  const revive = async () => { effect('reviveAfterSuspension'); if (fails) throw new Error('sin audio'); };
  const props = {
    engineSuspensionNotice: { message: 'El sistema pausó el audio.' },
    effect, revive,
    onResume: async () => {
      effect('setBusyMessage', 'Reanudando sesión...');
      try {
        await revive();
        effect('setLoadError', null);
      } catch (error) {
        effect('setLoadError', error instanceof Error ? error.message : 'No se pudo reanudar la sesión.');
      } finally {
        effect('setBusyMessage', null);
      }
    },
    onClose: () => effect('clearSuspensionNotice'),
  };
  const out = render(React.createElement(Suspension, props));
  assert.ok(out.includes('Sesión pausada') && out.includes('El sistema pausó el audio.'));
  const [resume, close] = buttons(React.createElement(Suspension, props));
  log.length = 0;
  await resume.props.onClick();
  close.props.onClick();
  assert.deepEqual(log, [
    ['setBusyMessage', 'Reanudando sesión...'], ['reviveAfterSuspension'],
    ['setLoadError', fails ? 'sin audio' : null], ['setBusyMessage', null], ['clearSuspensionNotice'],
  ]);
  assert.equal(close.props['aria-label'], 'Cerrar aviso de sesión pausada');
}

// Límite de stems.
for (const names of [['Bajo', 'Coros'], ['Bajo', 'Coros', 'Pad', 'Órgano', 'FX']]) {
  const trackLimitNotice = { key: `limite:${names.length}`, names, limit: 14, total: 14 + names.length };
  const props = { trackLimitNotice, effect, onDismiss: () => effect('setDismissedTrackLimitNoticeKey', trackLimitNotice.key) };
  const out = render(React.createElement(TrackLimit, props));
  assert.ok(out.includes(names.length > 3 ? 'Omitidos: Bajo, Coros, Pad +2.' : 'Omitidos: Bajo, Coros.'));
  log.length = 0;
  buttons(React.createElement(TrackLimit, props))[0].props.onClick();
  assert.deepEqual(log, [['setDismissedTrackLimitNoticeKey', trackLimitNotice.key]]);
}

// Stems omitidos al cargar.
const warning = (trackId, reason, extra = {}) => ({ trackId, trackName: trackId.toUpperCase(), reason, message: `fallo ${trackId}`, ...extra });
const cases = [
  { loadWarnings: [warning('bajo', 'decode', { fourCharCode: 'fmt?', playExtension: 'm4a' }), warning('pad', 'open', { osStatus: -50 }), warning('fx', 'cache', { trackName: '' })] },
  { loadWarnings: [warning('click', 'synthetic-click')], browserPlaybackRecommendation: 'Usa Chrome para este ensayo.' },
  { loadWarnings: [warning('voz', 'unsupported-format', { playExtension: 'mp3' }), warning('keys', 'unsupported-format'), warning('a', 'decode'), warning('b', 'decode'), warning('c', 'decode'), warning('d', 'decode')], showTrackLimitNotice: true },
];
for (const testCase of cases) {
  const loadWarnings = testCase.loadWarnings;
  const unsupportedFormatWarnings = loadWarnings.filter(item => item.reason === 'unsupported-format');
  const loadWarningsKey = loadWarnings.map(item => `${item.trackId}:${item.reason}`).join('|');
  const props = {
    loadWarnings,
    showTrackLimitNotice: Boolean(testCase.showTrackLimitNotice),
    hasUnsupportedStemFormat: unsupportedFormatWarnings.length > 0,
    unsupportedFormatWarnings,
    hasRecoveredSyntheticClick: loadWarnings.some(item => item.reason === 'synthetic-click'),
    browserPlaybackRecommendation: testCase.browserPlaybackRecommendation || '',
    effect, loadWarningsKey,
    onDismiss: () => effect('setDismissedLoadWarningKey', loadWarningsKey),
  };
  const out = render(React.createElement(LoadWarnings, props));
  assert.equal(out.includes('top-[6.4rem]'), props.showTrackLimitNotice, 'baja si está el aviso de límite');
  assert.equal(out.includes('+ 2 más…'), loadWarnings.length === 6);
  log.length = 0;
  buttons(React.createElement(LoadWarnings, props))[0].props.onClick();
  assert.deepEqual(log, [['setDismissedLoadWarningKey', loadWarningsKey]]);
}
assert.ok(html.some(out => out.includes('Formato incompatible (2)')));
assert.ok(html.some(out => out.includes('Click recuperado') && out.includes('Usa Chrome para este ensayo.')));
assert.ok(html.some(out => out.includes('Stems omitidos (3)') && out.includes('.m4a (fmt?)') && out.includes('(OSStatus -50)')));

const fingerprint = createHash('sha256').update(html.join('\n')).digest('hex').slice(0, 16);
assert.equal(fingerprint, '6586d44f5f58e33a', 'mismo HTML que el dibujo original de LiveDirectorView');
console.log(`PASS: avisos sueltos (${sourcePath ? 'código comparado' : 'módulo'}).`);
