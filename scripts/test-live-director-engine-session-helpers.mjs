// Ayudantes del Live Director entre la sesión guardada y el motor: tiempo compartido del motor, mapa de
// salidas por pista y sesión que carga el motor.
// LIVE_DIRECTOR_ENGINE_SESSION_HELPERS_SOURCE apunta a otro archivo con el mismo código (por ejemplo el bloque
// original de LiveDirectorView) para comprobar que se comporta igual.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';

const sourcePath = process.env.LIVE_DIRECTOR_ENGINE_SESSION_HELPERS_SOURCE;
const { outputFiles } = buildSync({
  ...(sourcePath
    ? { stdin: { contents: readFileSync(sourcePath, 'utf8'), resolveDir: 'src/utils', loader: 'ts', sourcefile: sourcePath } }
    : { entryPoints: ['src/utils/liveDirectorEngineSessionHelpers.ts'] }),
  bundle: true, write: false, format: 'cjs', platform: 'node',
});
const mod = { exports: {} };
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, () => { throw new Error('sin dependencias externas'); });
const m = mod.exports;
const plain = (value) => JSON.parse(JSON.stringify(value));

// Tiempo compartido: lee el tiempo solo cuando el contador está quieto y par; si el motor está escribiendo
// (contador impar o que cambia) reintenta hasta 3 veces y se queda con la última lectura.
const telemetry = (sequenceValues, times) => {
  const sequence = new Int32Array(1);
  let reads = 0;
  const steps = [...sequenceValues];
  sequence[0] = steps.shift();
  const currentTime = {};
  Object.defineProperty(currentTime, 0, { get: () => { const value = times[Math.min(reads, times.length - 1)]; reads += 1; if (steps.length) sequence[0] = steps.shift(); return value; } });
  return { telemetry: { sequence, currentTime }, reads: () => reads };
};
let t = telemetry([4], [12.5]);
assert.equal(m.readStableStreamingTelemetryTime(t.telemetry), 12.5, 'lectura estable');
assert.equal(t.reads(), 1, 'una sola lectura si el contador está quieto');
t = telemetry([3, 3, 3, 3], [1, 2, 3]);
assert.equal(m.readStableStreamingTelemetryTime(t.telemetry), 3, 'contador impar: tres intentos, gana el último');
assert.equal(t.reads(), 3);
t = telemetry([2, 4, 4, 4], [7, 8]);
assert.equal(m.readStableStreamingTelemetryTime(t.telemetry), 8, 'el contador cambió durante la lectura: reintenta');
assert.equal(t.reads(), 2);
assert.equal(m.readStableStreamingTelemetryTime(telemetry([0], [0]).telemetry), 0);
assert.equal(m.readStableStreamingTelemetryTime(telemetry([0], [NaN]).telemetry), 0, 'NaN cuenta como 0');

// Mapa de salidas por pista, en las dos disposiciones.
const tracks = [
  { id: 'guide', name: 'Guide', sourceFileName: '02-guide.m4a' },
  { id: 'click', name: 'Click', sourceFileName: '01-click.m4a' },
  { id: 'bass', name: 'Bass', sourceFileName: 'bass.m4a' },
  { id: 'keys', name: 'Keys', sourceFileName: 'keys.m4a', outputRoute: 'left' },
  { id: 'guia-es', name: 'Guía', sourceFileName: 'guia.m4a', outputRoute: 'stereo' },
];
const routes = {
  defecto: plain(m.buildTrackOutputRouteMap(tracks)),
  guideLeft: plain(m.buildTrackOutputRouteMap(tracks, 'guide-left')),
  guideRight: plain(m.buildTrackOutputRouteMap(tracks, 'guide-right')),
  vacio: plain(m.buildTrackOutputRouteMap([])),
};
assert.deepEqual(routes.defecto, routes.guideLeft, 'por defecto la guía va a la izquierda');
assert.deepEqual(Object.keys(routes.guideRight), tracks.map(track => track.id), 'una salida por pista, en orden');
assert.deepEqual(routes.vacio, {});
for (const route of Object.values(routes.guideRight)) assert.ok(['left', 'right', 'stereo'].includes(route));

// Sesión que carga el motor.
const full = {
  songId: 'song-1', songTitle: 'Providencia', mode: 'folder', guideMode: 'voice', padKitId: 'warm',
  sectionMarkers: [{ id: 'm1', startSec: 12 }], instructionMarkers: [{ id: 'i1' }],
  reaperTiming: { source: 'reaper-rpp', tempo: 72 }, clickPreference: { enabled: true, levels: [1, 0, 0, 0, 0], updatedAt: 1 },
  unmatchedFiles: ['otro.m4a'], sectionOffsetSeconds: '1.5', extraNoUsado: true,
  tracks: [
    { id: 'guide', name: 'Guide', url: 'u1', iosUrl: 'i1', nativeUrl: 'n1', optimizedUrl: 'o1', cafUrl: 'c1', pcmUrl: 'p1',
      volume: 0.8, isMuted: false, sourceFileName: 'guide.m4a', activityEnvelope: [0, 1], outputRoute: 'left', otroCampo: 1 },
    { id: 'bass', name: 'Bass', url: 'u2', volume: 0.5, isMuted: true, enabled: false, sourceFileName: 'bass.m4a' },
    { id: 'keys', name: 'Keys', url: 'u3', volume: 1, enabled: true },
  ],
};
const resolved = plain(m.toResolvedSession(full));
assert.equal(resolved.sessionLabel, 'Providencia');
assert.equal(resolved.sectionOffsetSeconds, 1.5);
assert.deepEqual(resolved.objectUrls, []);
assert.deepEqual(resolved.unmatchedFiles, ['otro.m4a']);
assert.equal('extraNoUsado' in resolved, false, 'solo pasan los campos que usa el motor');
assert.deepEqual(resolved.tracks.map(track => track.enabled), [true, false, true], 'activa salvo que diga false');
assert.equal('otroCampo' in resolved.tracks[0], false);
const bare = plain(m.toResolvedSession({ songId: 's', tracks: [], sectionOffsetSeconds: 'abc' }));
assert.equal(bare.sessionLabel, 'Saved Session');
assert.equal(bare.sectionOffsetSeconds, 0);
assert.deepEqual(bare.unmatchedFiles, []);
assert.equal(plain(m.toResolvedSession({ songId: 's', tracks: [] })).sectionOffsetSeconds, 0);

// Huella de todo lo calculado: cualquier diferencia con el original la mueve.
const fingerprint = createHash('sha256').update(JSON.stringify({ routes, resolved, bare })).digest('hex').slice(0, 16);
assert.equal(fingerprint, '9d3721b22ef1036e', 'mismo resultado que el original de LiveDirectorView');
console.log(`PASS: ayudantes de sesión y motor (${sourcePath ? 'código comparado' : 'módulo'}).`);
