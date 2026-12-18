// Secciones sin tiempo (startSec: null): Number(null) es 0, así que la app las juntaba todas en 0:00 y marcaba la
// última («Dios muestra su amor»). Sin tiempo no hay marca; un 0 guardado de verdad sí lo es.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';

const { outputFiles } = buildSync({
  stdin: {
    contents: `
      export { readMarkerSeconds, sheetSectionIndexAtTime } from './src/utils/sheetSectionAlignment.ts';
      export { buildLiveDirectorSectionsFromMarkers } from './src/utils/liveDirectorSongSession.ts';
    `,
    resolveDir: process.cwd(), loader: 'ts',
  },
  bundle: true, write: false, format: 'cjs', platform: 'node', define: { 'import.meta.env': '{}' },
});
const mod = { exports: {} };
new Function('module', 'exports', outputFiles[0].text)(mod, mod.exports);
const { readMarkerSeconds, sheetSectionIndexAtTime, buildLiveDirectorSectionsFromMarkers } = mod.exports;

assert.deepEqual([null, undefined, '', '  ', 'x', NaN].map(readMarkerSeconds), Array(6).fill(null));
assert.deepEqual([0, '0', 18.7, '18.7'].map(readMarkerSeconds), [0, 0, 18.7, 18.7]);

const names = ['Intro', 'Verso 1', 'Coro 1', 'Final'];
const markers = (times) => names.map((sectionName, sectionIndex) => ({ id: `s${sectionIndex}`, sectionName, sectionIndex, sectionOccurrence: 1, startSec: times[sectionIndex] }));
const untimed = markers([null, null, null, null]);

// Live Director y aviso de sección en LIVE: ninguna sección inventada.
assert.equal(buildLiveDirectorSectionsFromMarkers(untimed), null);
assert.equal(sheetSectionIndexAtTime(untimed, names, 30), -1);

// Con una sola vacía, las demás quedan en su sitio y la vacía no aparece en 0:00.
const partial = buildLiveDirectorSectionsFromMarkers(markers([0, 18.7, 48.2, null]));
assert.deepEqual(partial.map(section => [section.name, section.startTime]), [['Intro', 0], ['Verso 1', 18.7], ['Coro 1', 48.2]]);
assert.equal(sheetSectionIndexAtTime(markers([0, 18.7, 48.2, null]), names, 5), 0);

// Con todos los tiempos no cambia nada.
assert.deepEqual(buildLiveDirectorSectionsFromMarkers(markers([0, 18.7, 48.2, 90])).map(section => section.startTime), [0, 18.7, 48.2, 90]);

// El modo ensayo usa el mismo lector y no reparte secciones en partes iguales.
const rehearsal = readFileSync('src/components/react/ModoEnsayoCompacto.jsx', 'utf8');
assert.ok(rehearsal.includes('.filter((marker) => readMarkerSeconds(marker?.startSec) !== null)'));
assert.ok(rehearsal.includes("key: 'sin-tiempos'") && !rehearsal.includes('timelineDuration / currentSections.length'));
// Live Director: sin tiempos recibe una lista vacía; con undefined dibujaría sus secciones de ejemplo («Verse 1», «Chorus»…).
const director = readFileSync('src/components/react/ModoEnsayoDirector.jsx', 'utf8');
assert.match(director, /buildLiveDirectorSectionsFromMarkers\(activeSong\?\.sectionMarkers \|\| \[\]\)\) \|\| \[\],/);
console.log('PASS: las secciones sin tiempo no caen en 0:00.');
