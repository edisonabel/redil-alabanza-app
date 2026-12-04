// REAPER numbers its markers on its own: it splits sections in halves and keeps
// counting. The sheet must follow kind and order, never jump back on a number.
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import vm from 'node:vm';

const { outputFiles } = buildSync({
  stdin: {
    contents: `
      export { alignMarkersToSheetSections, sheetSectionIndexAtTime } from './src/utils/sheetSectionAlignment.ts';
      export { resolveSectionMarkersByIdentity } from './src/utils/sectionMarkerIdentity.ts';
      export { mapTimelineToSheetSections } from './src/utils/rehearsalSequenceMix.js';
      export { applyChordProEventArrangement } from './src/utils/applyChordProEventArrangement.ts';
    `,
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  bundle: true, write: false, format: 'cjs', platform: 'node',
});
const scope = { module: { exports: {} }, exports: {} };
vm.runInNewContext(outputFiles[0].text, scope);
const { alignMarkersToSheetSections, sheetSectionIndexAtTime, resolveSectionMarkersByIdentity, mapTimelineToSheetSections, applyChordProEventArrangement } = scope.module.exports;

// «Solo en Cristo»: the sheet as written, and the REAPER markers as imported.
const sheet = ['Verso 1', 'Pre-Coro 1', 'Coro 1', 'Verso 2', 'Pre-Coro 2', 'Coro 2', 'Interludio', 'Pre-Coro 3', 'Pre-Coro 4', 'Coro 3', 'Outro'];
const reaper = [
  ['Verso 1', 3.69], ['Verso 2', 18.46], ['Pre-Coro 1', 33.23], ['Coro 1', 48], ['Coro 2', 62.77],
  ['Verso 3', 79.38], ['Verso 4', 94.15], ['Pre-Coro 2', 108.92], ['Coro 3', 123.69], ['Coro 4', 138.46],
  ['Interludio', 153.23], ['Interludio 2', 160.62], ['Instrumental', 168], ['Instrumental 2', 175.38],
  ['Pre-Coro 3', 182.77], ['Pre-Coro 4', 197.54], ['Coro 5', 212.31], ['Coro 6', 227.08], ['Tag', 241.85],
  ['Tag 2', 249.23], ['Outro', 252.92], ['Outro 2', 260.31], ['Outro 3', 267.69], ['Outro 4', 275.08], ['Final', 282.46],
].map(([sectionName, startSec], index) => ({ id: `reaper-${index + 1}`, sectionName, startSec }));

const expected = [0, 0, 1, 2, 2, 3, 3, 4, 5, 5, 6, 6, 6, 6, 7, 8, 9, 9, 9, 9, 10, 10, 10, 10, 10];
const aligned = alignMarkersToSheetSections(reaper, sheet);
assert.deepEqual(aligned, expected, 'Solo en Cristo: halves stay, nothing goes back');
for (let index = 1; index < aligned.length; index += 1) assert.ok(aligned[index] >= aligned[index - 1], 'never backwards');

// Lyric monitor: each sheet section starts at its first marker, in order.
const starts = resolveSectionMarkersByIdentity(sheet.map((name) => ({ name })), reaper).map((marker) => marker?.startSec);
assert.deepEqual(starts, [3.69, 33.23, 48, 79.38, 108.92, 123.69, 153.23, 182.77, 197.54, 212.31, 252.92]);

// Ensayo: timeline → sheet.
const timeline = reaper.map((marker) => ({ id: marker.id, name: marker.sectionName, startTime: marker.startSec }));
assert.deepEqual(mapTimelineToSheetSections(timeline, sheet.map((name) => ({ name })), reaper).map((entry) => entry.sheetIndex), expected);

// A later "Verso 2" (after the chorus) is the sheet's next verse.
assert.deepEqual(alignMarkersToSheetSections(
  ['Verso 1', 'Coro', 'Verso 2', 'Coro'].map((sectionName) => ({ sectionName })),
  ['Verso 1', 'Coro', 'Verso 2', 'Verso 3', 'Coro'],
), [0, 1, 2, 4]);
assert.deepEqual(alignMarkersToSheetSections(
  ['Verso 1', 'Coro 1', 'Verso 2', 'Coro 2'].map((sectionName) => ({ sectionName })),
  ['Verso 1', 'Coro', 'Verso 2', 'Verso 3', 'Coro'],
), [0, 1, 2, 4]);

// A chorus after the bridge with only one chorus written is a real repeat.
assert.deepEqual(alignMarkersToSheetSections(
  ['Verso', 'Coro', 'Puente', 'Coro', 'Coro 2'].map((sectionName) => ({ sectionName })),
  ['Verso', 'Coro', 'Puente'],
), [0, 1, 2, 1, 1]);

// Consecutive sheet sections of the same kind are walked one by one.
assert.deepEqual(alignMarkersToSheetSections(
  ['Pre-Coro 3', 'Pre-Coro 4', 'Coro'].map((sectionName) => ({ sectionName })),
  ['Pre-Coro 3', 'Pre-Coro 4', 'Coro'],
), [0, 1, 2]);

// Markers saved from the mp3 editor keep their explicit sheet index.
assert.deepEqual(alignMarkersToSheetSections(
  [{ sectionName: 'Coro 1', sectionIndex: 2 }, { sectionName: 'Verso 2', sectionIndex: 3 }],
  sheet,
), [2, 3]);

// Event arrangement: REAPER "Verso 2" (half of Verso 1) is not the sheet's Verso 2,
// and the two halves print once.
const chordPro = ['[Verso 1]', 'Primera linea', '[Coro 1]', 'Linea del coro', '[Verso 2]', 'Segunda letra'].join('\n');
const arrangementMarkers = [['reaper-1', 'Verso 1'], ['reaper-2', 'Verso 2'], ['reaper-3', 'Coro'], ['reaper-4', 'Verso 3']]
  .map(([id, sectionName]) => ({ id, sectionName }));
const arranged = applyChordProEventArrangement(chordPro, arrangementMarkers, ['reaper-1', 'reaper-2', 'reaper-3', 'reaper-4'].map((sectionId) => ({ sectionId })));
const titles = arranged.split('\n').filter((line) => line.startsWith('['));
assert.equal(titles.length, 3, arranged);
assert.ok(arranged.indexOf('Primera linea') < arranged.indexOf('Linea del coro') && arranged.indexOf('Linea del coro') < arranged.indexOf('Segunda letra'), arranged);

// LIVE: the director announces the sheet section by time, not REAPER's marker number.
assert.equal(sheetSectionIndexAtTime(reaper, sheet, 0), 0, 'count-in shows the first section');
assert.equal(sheetSectionIndexAtTime(reaper, sheet, 20), 0, 'REAPER "Verso 2" is still the sheet Verso 1');
assert.equal(sheetSectionIndexAtTime(reaper, sheet, 70), 2, 'REAPER "Coro 2" is the second half of Coro 1');
assert.equal(sheetSectionIndexAtTime(reaper, sheet, 100), 3, 'REAPER "Verso 4" is the sheet Verso 2');
assert.equal(sheetSectionIndexAtTime(reaper, sheet, 170), 6, 'Instrumental stays on Interludio');
assert.equal(sheetSectionIndexAtTime(reaper.slice().reverse(), sheet, 290), 10, 'unsorted markers still work');

console.log('sheet section alignment: REAPER halves and renumbering follow the sheet without jumping back: ok');
