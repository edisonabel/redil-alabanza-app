// «Baja intensidad», «Hits», «Entra batería»… are band instructions, never song sections,
// even when an older REAPER project saved them as section markers.
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import vm from 'node:vm';

const { outputFiles } = buildSync({
  stdin: {
    contents: `
      export { isInstructionMarkerName } from './src/utils/reaperMarkerKind.ts';
      export { normalizePersistedLiveDirectorSession, buildLiveDirectorSectionsFromMarkers } from './src/utils/liveDirectorSongSession.ts';
      export { repairArrangementWithoutInstructions, resolveArrangement } from './src/utils/liveDirectorArrangement.ts';
      export { parseReaperProject } from './src/utils/reaperProjectParser.js';
    `,
    resolveDir: process.cwd(), loader: 'ts',
  },
  bundle: true, write: false, format: 'cjs', platform: 'node',
});
const scope = { module: { exports: {} }, exports: {}, console };
vm.runInNewContext(outputFiles[0].text, scope);
const { isInstructionMarkerName, normalizePersistedLiveDirectorSession, buildLiveDirectorSectionsFromMarkers, repairArrangementWithoutInstructions, resolveArrangement, parseReaperProject } = scope.module.exports;

const same = (actual, expected, message) => assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected, message);

const instructions = ['Baja intensidad', 'Bajar intensidad', 'Baja intensidad 2', 'Sube intensidad', 'Pausa', 'Hits', 'Entra batería',
  'Toda la banda', 'Toda la batería', 'Sube tono', 'Baja tono', 'Suave', 'A capella', 'Acapella', 'Swell', 'Swells', 'Final grande',
  'Sostener', 'Última vez', 'Teclado', 'Bajo', 'Batería', 'Guitarra', '[INSTRUCCIÓN] Hits', '[instrucción] Pausa'];
const sections = ['Intro', 'Intro 2', 'Verso 1', 'Pre-Coro 2', 'Coro', 'Puente', 'Solo', 'Solo de guitarra', 'Interludio 5', 'Vamp',
  'Exhortación', 'Repetir', 'Tag', 'Outro', 'Final', 'Instrumental 2'];
for (const name of instructions) assert.equal(isInstructionMarkerName(name), true, `${name} is an instruction`);
for (const name of sections) assert.equal(isInstructionMarkerName(name), false, `${name} is a section`);

// «Ante el trono celestial»: two «Baja intensidad» markers were saved as sections.
const markers = [
  ['reaper-13', 'Interludio 5', 169.41], ['reaper-24', 'Baja intensidad 2', 177.35], ['reaper-6', 'Verso 3', 180],
  ['reaper-15', 'Interludio 6', 230.29], ['reaper-14', 'Interludio 7', 240.88], ['reaper-18', 'Baja intensidad', 251.47], ['reaper-7', 'Outro', 262.06],
].map(([id, sectionName, startSec]) => ({ id, sectionName, startSec }));
const session = normalizePersistedLiveDirectorSession({ songId: 'a4ebc447-5517-4d62-872e-e9195c47c45e', sectionMarkers: markers, tracks: [{ id: 'click', name: 'Click', url: 'https://example.test/click.m4a' }], instructionMarkers: [{ id: 'cue-1', name: 'Hits', startSec: 200 }] }, { songId: 'a4ebc447-5517-4d62-872e-e9195c47c45e' });
same(session.sectionMarkers.map((marker) => marker.sectionName), ['Interludio 5', 'Verso 3', 'Interludio 6', 'Interludio 7', 'Outro']);
same(session.instructionMarkers.map((marker) => `${marker.name}@${marker.startSec}`), ['Baja intensidad 2@177.35', 'Hits@200', 'Baja intensidad@251.47']);
const built = buildLiveDirectorSectionsFromMarkers(markers);
same(built.map((section) => section.name), ['Interludio 5', 'Verso 3', 'Interludio 6', 'Interludio 7', 'Outro']);
assert.equal(built.find((section) => section.name === 'Interludio 7').endTime, 262.06, 'Interludio 7 now covers its «Baja intensidad»');

// The event arrangement saved with «Baja intensidad» keeps working without it.
const saved = ['reaper-15', 'reaper-14', 'reaper-18', 'reaper-7'].map((id) => ({ id, sectionId: id }));
const repaired = repairArrangementWithoutInstructions(built, saved, session.instructionMarkers, 0);
same(repaired.map((entry) => entry.sectionId), ['reaper-15', 'reaper-14', 'reaper-7']);
assert.equal(resolveArrangement(built, repaired).length, 3);
// …but an instruction placed after a section that does not contain it means the arrangement must be redone.
assert.equal(repairArrangementWithoutInstructions(built, ['reaper-7', 'reaper-18'].map((id) => ({ id, sectionId: id })), session.instructionMarkers, 0), null);
assert.equal(repairArrangementWithoutInstructions(built, [{ id: 'x', sectionId: 'reaper-99' }], session.instructionMarkers, 0), null);

// RPP import: an unprefixed instruction name goes to instructions.
const rpp = ['<REAPER_PROJECT 0.1 "7.0" 0', 'TEMPO 120 4 4', '  MARKER 1 0 "Intro" 0', '  MARKER 2 8 "Baja intensidad" 0', '  MARKER 3 16 "Verso 1" 0', '  MARKER 4 20 "[INSTRUCCIÓN] Hits" 0', '>'].join('\n');
const project = parseReaperProject(rpp);
same(project.markers.map((marker) => marker.name), ['Intro', 'Verso 1']);
same(project.instructions.map((marker) => marker.name), ['Baja intensidad', 'Hits']);

console.log('REAPER instruction markers: Baja intensidad, Hits… never become sections, old arrangements keep working: ok');
