// Live Director errors must say what happened and what to tap, not only the engine's message.
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import vm from 'node:vm';

const { outputFiles } = buildSync({
  entryPoints: ['src/utils/liveDirectorErrorHelp.ts'], bundle: true, write: false, format: 'cjs', platform: 'node',
});
const scope = { module: { exports: {} }, exports: {}, navigator: { onLine: true } };
vm.runInNewContext(outputFiles[0].text, scope);
const { describeLiveDirectorError: help } = scope.module.exports;

const cases = [
  ['Failed to fetch', 'network', 'retry'],
  ['Load failed', 'network', 'retry'],
  ['JWT expired', 'session', 'reload-page'],
  ['Necesitas el rol Gestor de Secuencias para borrar esta sesion.', 'permission', 'retry'],
  ['Faltan archivos de esta sesión (404/410). Vuelve a subir los stems de esta canción o retira la sesión anterior.', 'missing-file', 'stems'],
  ['track-ready-timeout en "Bass" (index 3): sin datos', 'timeout', 'retry'],
  ['worklet-flush-timeout: audio buffers were not cleared before seek.', 'timeout', 'retry'],
  ['WebCodecs AudioDecoder is not supported in this browser.', 'browser', 'reload-page'],
  ['AudioWorklet is not supported in this browser.', 'browser', 'reload-page'],
  ['decode-error en "Keys": AAC decoder produced PCM with NaN', 'damaged-file', 'retry'],
  ['RangeError: Array buffer allocation failed', 'memory', 'reload-page'],
  ['NotAllowedError: play() failed because the user didn\'t interact', 'audio-blocked', 'retry'],
  ['algo raro', 'unknown', 'retry'],
];
for (const [message, kind, primary] of cases) {
  const result = help(message);
  assert.equal(result.kind, kind, message);
  assert.equal(result.primary, primary, message);
  assert.ok(result.title && result.steps.length >= 1, message);
}
assert.equal(help('algo', { offline: true }).kind, 'network', 'offline always means connection');
assert.equal(help('algo', { duringPlayback: true }).title, 'La reproducción se detuvo');
console.log('live director error help: every failure says what happened and what to tap: ok');
