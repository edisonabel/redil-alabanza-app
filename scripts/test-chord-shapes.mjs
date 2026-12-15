// node scripts/test-chord-shapes.mjs — revisa nota por nota el diccionario de acordes (guitarra y piano).
import assert from 'node:assert/strict';
import { parseChord, buildGuitarShapes, buildPianoShapes, fingerShape, CHORD_NOTES } from '../src/utils/chordShapes.js';

const OPEN = [40, 45, 50, 55, 59, 64];
const notesOf = (symbol) => parseChord(symbol).pcs.map((pc) => CHORD_NOTES[pc]).sort().join(' ');
const sameNotes = (symbol, expected) => assert.equal(notesOf(symbol), expected.split(' ').sort().join(' '), symbol);

// 1. Lectura de acordes: las notas exactas.
sameNotes('C', 'C E G');
sameNotes('Cm', 'C D# G');
sameNotes('D2', 'D E A'); // alabanza: "2" = sus2 (sin 3.ª)
sameNotes('Dsus', 'D G A');
sameNotes('A7sus4', 'A D E G');
sameNotes('Gmaj9', 'G B D F# A');
sameNotes('Fmaj7', 'F A C E');
sameNotes('CM7', 'C E G B');
sameNotes('Cadd9', 'C E G D');
sameNotes('Cm(add9)', 'C D# G D');
sameNotes('Em7', 'E G B D');
sameNotes('Bm7b5', 'B D F A');
sameNotes('Bø', 'B D F A');
sameNotes('Bdim', 'B D F');
sameNotes('Bdim7', 'B D F G#');
sameNotes('C6', 'C E G A');
sameNotes('Am6', 'A C E F#');
sameNotes('C6/9', 'C E G A D');
sameNotes('C9', 'C E G A# D');
sameNotes('Cm9', 'C D# G A# D');
sameNotes('C11', 'C E G A# D F');
sameNotes('C13', 'C E G A# D A');
sameNotes('Caug', 'C E G#');
sameNotes('C+', 'C E G#');
sameNotes('C5', 'C G');
sameNotes('Cm(maj7)', 'C D# G B');
sameNotes('E7#9', 'E G# B D G');
sameNotes('Bbmaj7', 'A# D F A');
sameNotes('Ebsus2', 'D# F A#');
assert.equal(parseChord('D/F#').bass, 'F#');
assert.equal(parseChord('Bb/D').bass, 'D');
assert.equal(parseChord('Coro'), null);

// 2. Cada digitación de guitarra: solo notas del acorde (o el bajo), bajo correcto, todas las notas
//    esenciales, ≥3 cuerdas, y cabe en una mano (≤4 dedos, máx. 4 trastes de abertura).
const suffixes = ['', 'm', '7', 'maj7', 'm7', '2', 'sus2', 'sus4', 'sus', '7sus4', 'add9', 'madd9', '6', 'm6', '9', 'maj9', 'm9', 'm7b5', 'dim', 'dim7', 'aug', '5', '11', '13', '69'];
let checked = 0;
const missing = [];
for (const root of CHORD_NOTES) {
  for (const suffix of suffixes) {
    for (const slash of ['', '/3rd']) {
      let symbol = `${root}${suffix}`;
      const base = parseChord(symbol);
      if (slash) {
        const thirdPc = base.pcs.find((pc) => [3, 4].includes((pc - base.rootPc + 12) % 12));
        if (thirdPc === undefined) continue;
        symbol = `${symbol}/${CHORD_NOTES[thirdPc]}`;
      }
      const chord = parseChord(symbol);
      const shapes = buildGuitarShapes(symbol);
      if (!shapes.length) { missing.push(symbol); continue; }
      for (const shape of shapes) {
        const sounding = shape.frets.map((f, i) => (f === 'x' ? null : (OPEN[i] + f) % 12));
        const pcs = sounding.filter((pc) => pc !== null);
        const where = `${symbol} ${shape.frets.join('')}`;
        assert.ok(pcs.length >= 3, `${where}: pocas cuerdas`);
        pcs.forEach((pc) => assert.ok(chord.allowedPcs.includes(pc), `${where}: nota ajena ${CHORD_NOTES[pc]}`));
        chord.requiredPcs.forEach((pc) => assert.ok(pcs.includes(pc), `${where}: falta ${CHORD_NOTES[pc]}`));
        assert.equal(pcs[0], chord.bassPc, `${where}: bajo`);
        const fretted = shape.frets.filter((f) => f !== 'x' && f > 0);
        if (fretted.length) assert.ok(Math.max(...fretted) - Math.min(...fretted) <= 3, `${where}: abertura`);
        assert.ok(fingerShape(shape.frets).playable, `${where}: más de 4 dedos`);
        checked += 1;
      }
      // Piano: las notas de cada voz son exactamente las del acorde (y el bajo abajo).
      for (const voicing of buildPianoShapes(symbol)) {
        const pcs = new Set(voicing.midiNotes.map((m) => m % 12));
        assert.equal(voicing.midiNotes[0] % 12, chord.bass ? chord.bassPc : voicing.midiNotes[0] % 12, `${symbol} piano bajo`);
        chord.pcs.forEach((pc) => assert.ok(pcs.has(pc) || pc === chord.bassPc, `${symbol} piano falta ${CHORD_NOTES[pc]}`));
        pcs.forEach((pc) => assert.ok(chord.allowedPcs.includes(pc), `${symbol} piano nota ajena`));
        assert.ok(Math.max(...voicing.midiNotes) - Math.min(...voicing.midiNotes) <= 31, `${symbol} piano muy abierto`);
      }
    }
  }
}
// Acordes muy cargados (13, 6/9, 11 con barra) pueden no caber en una mano en todos los tonos; el resto sí.
const unexpected = missing.filter((symbol) => !/(13|69|11)/.test(symbol));
assert.deepEqual(unexpected, [], `sin digitación: ${unexpected.join(', ')}`);

// 3. Las formas clásicas van primero.
const first = (symbol) => buildGuitarShapes(symbol)[0].frets.join('');
assert.equal(first('C'), 'x32010');
assert.equal(first('G'), '320003');
assert.equal(first('D/F#'), '2x0232');
assert.equal(first('G/B'), 'x20003');
assert.equal(first('C/E'), '032010');
assert.equal(first('Gmaj9'), '300002');
assert.equal(first('A2'), 'x02200');
assert.equal(first('F'), '133211');
// Bb (sin forma abierta): cejilla de La en el traste 1.
assert.equal(first('Bb'), 'x13331');

// 4. «Nombre sobre todo» en Do: C Csus G Am F Am7 Fmaj9 C/E G/B Gsus — todos con digitación y bajo.
for (const symbol of ['C', 'Csus', 'G', 'Am', 'F', 'Am7', 'Fmaj9', 'C/E', 'G/B', 'Gsus']) {
  const shapes = buildGuitarShapes(symbol);
  assert.ok(shapes.length >= 2, `${symbol}: pocas variaciones`);
  assert.ok(buildPianoShapes(symbol).length >= 1, `${symbol}: piano`);
}
assert.deepEqual(buildPianoShapes('C/E')[0].noteNames, ['E', 'C', 'G']);
assert.deepEqual(buildPianoShapes('Fmaj9')[0].noteNames, ['F', 'A', 'C', 'E', 'G']);

console.log(`ok — ${checked} digitaciones de guitarra revisadas nota por nota; sin digitación (acordes muy cargados): ${missing.length}`);
