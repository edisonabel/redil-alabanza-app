import assert from 'node:assert/strict';
import { columnsOfNotes, fitSection, MIN_SECTION_ZOOM } from '../src/utils/sectionFit.js';

// Height of a section of `one` px in one column; two columns halve it.
const tall = (one) => (columns, zoom) => (one / columns) * zoom;

assert.deepEqual(fitSection(tall(500), 600), { columns: 1, zoom: 1 }, 'fits: untouched');
assert.deepEqual(fitSection(tall(1000), 600), { columns: 2, zoom: 1 }, 'too tall: two columns, same text size');
assert.deepEqual(fitSection(tall(1400), 600), { columns: 2, zoom: 0.85 }, 'still too tall: the least reduction that fits');
assert.deepEqual(fitSection(tall(9000), 600), { columns: 2, zoom: MIN_SECTION_ZOOM }, 'never smaller than the limit');
assert.deepEqual(fitSection(tall(1000), 0), { columns: 1, zoom: 1 }, 'no measurable screen: untouched');
assert.deepEqual(fitSection(tall(1000), 600, 1), { columns: 1, zoom: 1 }, 'notes drawn in one column stay in place');
assert.deepEqual(fitSection(tall(500), 600, 2), { columns: 2, zoom: 1 }, 'notes drawn in two columns stay in place');
assert.equal(columnsOfNotes([]), 0);
assert.equal(columnsOfNotes(undefined), 0);
assert.equal(columnsOfNotes([{ p: [] }]), 1, 'notes from before this rule were drawn in one column');
assert.equal(columnsOfNotes([{ p: [], k: 2 }]), 2);
console.log('ok: sección completa en computador');
