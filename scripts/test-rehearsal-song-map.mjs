// Mapa de la canción por setlist: quitar, agregar, subir el tono de una sección y el acorde de paso.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { buildSync } from 'esbuild';
import {
  applySongMap, buildMarkerRuns, buildPassingChords, buildSongMapAudioPlan, buildSongMapChordPro, defaultSongMap, describeSteps,
  insertSongMapEntry, isOriginalSongMap, mapMarkersToSongMap, normalizeSongMap, normalizeSteps, removeSongMapEntry,
  resolveSongMap, setSongMapKey, setSongMapPassing, setSongMapScope, songMapFromLiveArrangement, songMapIndexForSource, songMapNextChange, songMapPositionAt, songMapToEnd,
} from '../src/utils/rehearsalSongMap.js';

// De Re a Mi: la quinta de Mi es Si.
assert.deepEqual(buildPassingChords('E'), ['Bsus4', 'B']);
assert.deepEqual(buildPassingChords('E', 'dominant7'), ['B7']);
assert.deepEqual(buildPassingChords('E', 'iiV'), ['F#m7', 'B7']);
assert.deepEqual(buildPassingChords('Em', 'iiV'), ['F#m7b5', 'B7'], 'en menor el segundo es semidisminuido');
assert.deepEqual(buildPassingChords('Em'), ['Bsus4', 'B'], 'la quinta de un tono menor es mayor');
assert.deepEqual(buildPassingChords('Cmaj7'), ['Gsus4', 'G'], 'maj no es menor');
assert.deepEqual(buildPassingChords('E', 'none'), []);
assert.deepEqual(buildPassingChords('-'), []);
assert.equal(normalizeSteps(8), -4);
assert.equal(normalizeSteps(-6), 6);
assert.equal(normalizeSteps(-5), -5);
assert.deepEqual([1, 2, 3, 4, 5, -2, 6].map(describeSteps), ['Sube medio tono', 'Sube 1 tono', 'Sube 1 tono y medio', 'Sube 2 tonos', 'Sube 2 tonos y medio', 'Baja 1 tono', 'Sube 3 tonos']);

const sections = [
  { name: 'Verso 1', lines: ['[D]Santo'] }, { name: 'Coro', note: 'Suave', lines: ['[G]Digno [D/F#]es', ''] }, { name: 'Puente', lines: ['[Bm]Rey'] },
];
// Audio: V1, Coro (dos mitades), Puente, Coro.
const runs = buildMarkerRuns([0, 1, 1, 2, 1]);
assert.deepEqual(runs.map((run) => [run.source, run.pass, run.markerIndexes]), [[0, 0, [0]], [1, 0, [1, 2]], [2, 0, [3]], [1, 1, [4]]]);
const original = defaultSongMap(sections, runs);
assert.deepEqual(original.map((entry) => entry.name), ['Verso 1', 'Coro', 'Puente', 'Coro'], 'el último coro es su propia sección');
assert.deepEqual(defaultSongMap(sections, buildMarkerRuns([0, 1])).map((entry) => entry.section), [0, 1, 2], 'marcas incompletas: manda la hoja');
assert.equal(isOriginalSongMap(original, original), true);
assert.deepEqual(buildSongMapAudioPlan(original, runs), { follows: true, plan: null }, 'sin cambios el audio suena de corrido');

// Subir solo el último coro de Re a Mi.
const raised = setSongMapKey(original, 3, { semitones: 2 });
assert.deepEqual(raised.map((entry) => entry.semitones), [0, 0, 0, 2]);
assert.equal(raised[3].passing, 'sus4');
assert.deepEqual(buildSongMapAudioPlan(raised, runs).plan, null, 'cambiar el tono no cambia el orden');
assert.equal(isOriginalSongMap(raised, original), false);
const shown = applySongMap(sections, raised);
assert.deepEqual(shown[2].passingToNext, { passing: 'sus4', semitones: 2 }, 'el paso va al final de la sección anterior');
assert.equal(shown[3].keyChanges, true);
// Solo el coro del medio: la siguiente vuelve al tono y puede llevar su propio paso.
const middle = setSongMapKey(original, 1, { semitones: 2 });
assert.deepEqual(middle.map((entry) => entry.semitones), [0, 2, 0, 0]);
assert.equal(setSongMapPassing(middle, 2, 'dominant7')[2].passing, 'dominant7');
assert.equal(setSongMapPassing(middle, 3, 'dominant7')[3].passing, 'none', 'sin cambio de tono no hay acorde de paso');
assert.equal(songMapToEnd(middle, 1), false);
const toEnd = setSongMapKey(original, 1, { semitones: 2, toEnd: true });
assert.deepEqual(toEnd.map((entry) => entry.semitones), [0, 2, 2, 2]);
assert.equal(songMapToEnd(toEnd, 1), true);
assert.equal(songMapToEnd(original, 1), true, 'al subir una sección, las siguientes se quedan en el tono nuevo');
const twice = setSongMapKey(toEnd, 3, { semitones: 4, toEnd: true });
assert.deepEqual(twice.map((entry) => entry.semitones), [0, 2, 2, 4]);
assert.deepEqual(setSongMapKey(twice, 1, { semitones: 1, toEnd: true }).map((entry) => entry.semitones), [0, 1, 1, 4], 'otra subida más adelante no se pierde');
assert.deepEqual(toEnd.map((entry) => entry.passing !== 'none'), [false, true, false, false], 'un solo acorde de paso');
assert.equal(setSongMapKey(original, 0, { semitones: 2, toEnd: true })[0].passing, 'none', 'la primera sección no tiene de dónde pasar');
assert.equal(setSongMapKey(raised, 3, { semitones: 0 })[3].passing, 'none', 'al volver al tono se va el acorde de paso');

assert.deepEqual(setSongMapScope(toEnd, 1, false).map((entry) => entry.semitones), [0, 2, 0, 0]);
assert.deepEqual(setSongMapScope(middle, 1, true).map((entry) => entry.semitones), [0, 2, 2, 2]);

// Quitar y agregar.
const shorter = removeSongMapEntry(original, 2);
assert.deepEqual(shorter.map((entry) => entry.name), ['Verso 1', 'Coro', 'Coro']);
assert.deepEqual(buildSongMapAudioPlan(shorter, runs).plan.map((item) => [item.markerIndex, item.mapIndex]), [[0, 0], [1, 1], [2, 1], [4, 2]]);
assert.deepEqual(mapMarkersToSongMap(runs, shorter), [0, 1, 1, 1, 2], 'el mp3 entero: lo quitado deja la sección anterior');
assert.deepEqual(removeSongMapEntry([original[0]], 0), [original[0]], 'siempre queda una sección');
const longer = insertSongMapEntry(raised, 3, original[3]);
assert.deepEqual(longer.map((entry) => entry.semitones), [0, 0, 0, 2, 2], 'lo agregado sigue en el tono de ese punto');
assert.equal(new Set(longer.map((entry) => entry.id)).size, 5, 'ids únicos');
assert.equal(insertSongMapEntry(original, -1, original[2])[0].name, 'Puente');
assert.equal(buildSongMapAudioPlan(original, []).follows, false, 'sin tiempos el audio no puede seguir el mapa');

// El audio siguiendo el mapa: V1, Coro (2 mitades), Coro final; sin puente.
const times = [[0, 10], [10, 15], [15, 20], [30, 40]].map(([startTime, endTime]) => ({ startTime, endTime }));
const { plan } = buildSongMapAudioPlan(shorter, runs);
assert.equal(songMapPositionAt(times, 0, 12), 1);
assert.equal(songMapPositionAt(times, 0, 25), 3, 'en lo quitado se muestra lo que sigue');
assert.equal(songMapPositionAt([times[1], times[0], times[1]], 2, 12), 2, 'la segunda pasada no se confunde con la primera');
assert.deepEqual(songMapNextChange(plan, times, 1, 12), { mapIndex: 2, inSec: 8 });
assert.equal(songMapNextChange(plan, times, 3, 31), null);
const live = applySongMap(sections, shorter);
assert.equal(songMapIndexForSource(live, 1, 0), 1);
assert.equal(songMapIndexForSource(live, 1, 2), 2, 'no se devuelve al primer coro');
assert.equal(songMapIndexForSource(live, 2, 1), -1, 'sección quitada');

// Guardar y volver a leer.
const saved = normalizeSongMap(JSON.parse(JSON.stringify({ version: 1, entries: raised })));
assert.deepEqual(saved.entries, raised);
for (const bad of [null, {}, { version: 1, entries: [] }, { version: 1, entries: [raised[0], raised[0]] }, { version: 1, entries: [{ ...raised[0], semitones: 9 }] }, { version: 1, entries: [{ ...raised[0], passing: 'x' }] }]) {
  assert.throws(() => normalizeSongMap(bad));
}
// La letra cambió: se buscan por nombre; si falta una, no se inventa.
const edited = [{ name: 'Intro', lines: [] }, ...sections];
assert.deepEqual(resolveSongMap(raised, edited).map((entry) => entry.section), [1, 2, 3, 2]);
assert.equal(resolveSongMap(raised, sections.slice(0, 2)), null);
assert.equal(resolveSongMap(null, sections), null);

// Desde el arreglo del Live Director: sin puente, coro dos veces.
assert.deepEqual(songMapFromLiveArrangement([0, 1, 2, 1, 2], sections, runs).map((entry) => entry.id), ['s0.0', 's1.0', 's1.0-2']);

// Impresión.
assert.equal(buildSongMapChordPro(sections, raised, 'D'), [
  '[Verso 1]\n[D]Santo', '[Coro|Suave]\n[G]Digno [D/F#]es', '[Puente]\n[Bm]Rey\n\n[Bsus4] [B]', '[Coro|Suave]\n[A]Digno [E/G#]es',
].join('\n\n'));
console.log('ok: mapa de la canción');

// El mapa impreso se vuelve a leer igual: mismas secciones, tono subido y acorde de paso.
const { outputFiles } = buildSync({
  stdin: {
    contents: `export { applyChordProSongMap } from './src/utils/applyChordProEventArrangement.ts';
      export { parseChordProSemantic } from './src/utils/parseChordProSemantic';
      export { resolveSongSheetSemanticBlocks } from './src/utils/resolveSongSheetSemanticBlocks';`,
    resolveDir: process.cwd(), loader: 'ts',
  },
  bundle: true, write: false, format: 'cjs', platform: 'node',
});
const scope = { module: { exports: {} }, exports: {} };
vm.runInNewContext(outputFiles[0].text, scope);
const { applyChordProSongMap, parseChordProSemantic, resolveSongSheetSemanticBlocks } = scope.module.exports;
const sheet = '{title: Prueba}\n{key: D}\n[Verso 1]\n[D]Santo [A]santo\n\n[Coro]\n[G]Digno [D/F#]es\n\n[Puente]\n[Bm]Rey\n';
const printed = applyChordProSongMap(sheet, raised, 'D');
assert.match(printed, /\[Puente\]\n\[Bm\]Rey\n+\[Bsus4\] \[B\]\n+\[Coro\]\n\[A\]Digno \[E\/G#\]es/i);
const blocks = resolveSongSheetSemanticBlocks(parseChordProSemantic(printed), { mode: 'complete' });
assert.deepEqual(Array.from(blocks, (block) => block.fullTitle), ['VERSO 1', 'CORO', 'PUENTE', 'CORO']);
assert.match(JSON.stringify(blocks[2].lines), /Bsus4/, 'el acorde de paso sale en el PDF');
assert.equal(applyChordProSongMap(sheet, null, 'D'), sheet);
console.log('ok: mapa impreso');
