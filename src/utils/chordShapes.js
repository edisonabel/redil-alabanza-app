// Diccionario de acordes para guitarra y piano (Ensayar). Antes era una tabla a mano que solo entendía
// triadas y algunas 7.as: D2, A7sus4, Gmaj9, Cadd9, m7b5, 6/9… salían como el acorde mayor, y en guitarra
// los acordes con barra (D/F#) no llevaban el bajo. Aquí cada acorde se lee nota por nota y las
// digitaciones de guitarra se buscan en todo el mástil: solo se aceptan si suenan exactamente notas del
// acorde, con el bajo correcto, y si caben en una mano (máx. 4 dedos, cejilla incluida).
// `scripts/test-chord-shapes.mjs` revisa los 12 tonos con todos los tipos de acorde.

export const CHORD_NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const ENHARMONIC = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#', Cb: 'B', Fb: 'E', 'E#': 'F', 'B#': 'C' };
const GUITAR_OPEN_MIDI = [40, 45, 50, 55, 59, 64]; // E2 A2 D3 G3 B3 E4

const notePc = (note = '') => {
  const normalized = ENHARMONIC[note] || note;
  return CHORD_NOTES.indexOf(normalized);
};

const normalizeSymbol = (value = '') => String(value || '')
  .trim()
  .replace(/♯/g, '#')
  .replace(/♭/g, 'b')
  .replace(/Δ/g, 'maj')
  .replace(/°/g, 'dim')
  .replace(/ø/g, 'm7b5')
  .replace(/\s+/g, '')
  .replace(/6\/9/g, '69');

/**
 * Lee el sufijo de un acorde y devuelve sus intervalos (semitonos desde la fundamental).
 * `required`: notas que la guitarra no puede omitir; el resto (la 5.ª justa, la 9.ª en un 11/13) es opcional.
 */
export function parseChordSuffix(rawSuffix = '') {
  let s = String(rawSuffix || '').replace(/[()[\],]/g, '');
  let third = 4;
  let fifth = 7;
  let seventh = null;
  let majorSeventh = false;
  const extras = new Set();
  const optional = new Set();
  let sus = null;
  let recognized = true;

  const take = (regex) => {
    const match = s.match(regex);
    if (!match) return null;
    s = s.slice(match[0].length);
    return match;
  };

  if (take(/^(maj|Maj|MAJ|ma(?=\d)|M(?=\d|$))/)) {
    majorSeventh = true;
  } else if (take(/^dim/i)) {
    third = 3; fifth = 6;
    if (take(/^7/)) seventh = 9;
  } else if (take(/^m7b5|^min7b5|^-7b5/)) {
    third = 3; fifth = 6; seventh = 10;
  } else if (take(/^(min|mi|m(?!aj)|-)/)) {
    third = 3;
    if (take(/^(maj|Maj|M|ma)/)) majorSeventh = true;
  } else if (take(/^(aug|\+)/i)) {
    fifth = 8;
  }

  // Número principal: 5, 6, 69, 7, 9, 11, 13, y en alabanza "2"/"4" (= sus2/sus4).
  const degree = take(/^(13|11|9|7|69|6|5|4|2)/);
  if (degree) {
    const n = degree[1];
    if (n === '5') { third = null; }
    if (n === '2') { sus = 2; }
    if (n === '4') { sus = 4; }
    if (n === '6') { extras.add(9); }
    if (n === '69') { extras.add(9); extras.add(14); }
    if (['7', '9', '11', '13'].includes(n)) seventh = seventh ?? (majorSeventh ? 11 : 10);
    if (n === '9') extras.add(14);
    if (n === '11') { extras.add(17); extras.add(14); optional.add(14); if (third === 4) optional.add(4); }
    if (n === '13') { extras.add(21); extras.add(14); optional.add(14); }
  } else if (majorSeventh) {
    // "Cmaj" a secas = mayor; "Cm(maj7)" sin número también lleva la 7.ª mayor.
    if (third === 3) seventh = 11;
  }
  if (majorSeventh && seventh !== null) seventh = 11;

  while (s.length) {
    let match;
    if ((match = take(/^sus(2|4|24)?/i))) {
      sus = match[1] === '2' ? 2 : match[1] === '24' ? 24 : 4;
    } else if ((match = take(/^add(2|4|6|9|11|13)/i))) {
      const n = match[1];
      extras.add({ 2: 14, 9: 14, 4: 17, 11: 17, 6: 9, 13: 21 }[n]);
    } else if ((match = take(/^(b|#)(5|9|11|13)/))) {
      const [, acc, deg] = match;
      if (deg === '5') fifth = acc === 'b' ? 6 : 8;
      else {
        const base = { 9: 14, 11: 17, 13: 21 }[deg];
        extras.add(base + (acc === 'b' ? -1 : 1));
        if (seventh === null) seventh = 10;
      }
    } else if ((match = take(/^(7|9|11|13)/))) {
      // "7sus4" ya pasó; aquí "sus47", "m(add9)7"… raros pero válidos.
      seventh = seventh ?? 10;
      if (match[1] !== '7') extras.add({ 9: 14, 11: 17, 13: 21 }[match[1]]);
    } else if (take(/^(no|omit)3/i)) {
      third = null;
    } else if (take(/^(no|omit)5/i)) {
      fifth = null;
    } else if (take(/^(aug|\+)/i)) {
      fifth = 8;
    } else if (take(/^alt/i)) {
      seventh = seventh ?? 10; extras.add(13); extras.add(15);
    } else {
      recognized = false;
      break;
    }
  }

  if (sus === 2) third = 2;
  else if (sus === 4) third = 5;
  else if (sus === 24) { third = 2; extras.add(17); }

  const intervals = new Set([0]);
  if (third !== null) intervals.add(third);
  if (fifth !== null) intervals.add(fifth);
  if (seventh !== null) intervals.add(seventh);
  extras.forEach((value) => intervals.add(value));
  if (fifth === 7) optional.add(7);
  // Una 11.ª con 3.ª mayor choca: el 11 de dominante se toca sin 3.ª.
  if (intervals.has(17) && third === 4 && !sus && seventh !== null) optional.add(4);

  const sorted = [...intervals].sort((a, b) => a - b);
  return {
    intervals: sorted,
    required: sorted.filter((interval) => !optional.has(interval)),
    recognized,
  };
}

/** `D/F#` → { root: 'D', suffix: '', bass: 'F#', intervals, pcs, ... } o null si no es un acorde. */
export function parseChord(symbol = '') {
  const source = normalizeSymbol(symbol);
  const match = source.match(/^([A-G])([#b]?)([^/]*?)(?:\/([A-G])([#b]?))?$/);
  if (!match) return null;
  const [, letter, accidental = '', suffix = '', bassLetter = '', bassAccidental = ''] = match;
  const root = ENHARMONIC[`${letter}${accidental}`] || `${letter}${accidental}`;
  const bass = bassLetter ? (ENHARMONIC[`${bassLetter}${bassAccidental}`] || `${bassLetter}${bassAccidental}`) : '';
  const rootPc = notePc(root);
  if (rootPc < 0) return null;
  const quality = parseChordSuffix(suffix);
  // Un sufijo que no se entiende («Coro», «Final»…) no es un acorde: mejor no dibujar nada que algo falso.
  if (!quality.recognized) return null;
  const pcs = [...new Set(quality.intervals.map((interval) => (rootPc + interval) % 12))];
  const requiredPcs = [...new Set(quality.required.map((interval) => (rootPc + interval) % 12))];
  const bassPc = bass ? notePc(bass) : rootPc;
  // Notas que pueden sonar: las del acorde y la del bajo (C/B: el Si no es del acorde, pero va abajo).
  const allowedPcs = pcs.includes(bassPc) ? pcs : [...pcs, bassPc];
  return { source, root, suffix, bass, rootPc, bassPc, ...quality, pcs, requiredPcs, allowedPcs };
}

/** Notas del acorde (para mostrar), empezando por la fundamental. */
export const getChordNoteNames = (symbol = '') => {
  const chord = parseChord(symbol);
  return chord ? chord.pcs.map((pc) => CHORD_NOTES[pc]) : [];
};

// ---------- Guitarra ----------

// Formas abiertas clásicas: van primero cuando existen (el buscador las valida igual).
const CLASSIC_GUITAR = {
  C: 'x32010', Cmaj7: 'x32000', C7: 'x32310', Cadd9: 'x32033', C2: 'x30013', Csus2: 'x30013', Csus4: 'x33011', Csus: 'x33011',
  'C/E': '032010', 'C/G': '332010', 'C/B': 'x22010',
  D: 'xx0232', Dm: 'xx0231', D7: 'xx0212', Dm7: 'xx0211', Dmaj7: 'xx0222', D2: 'xx0230', Dsus2: 'xx0230', Dsus4: 'xx0233', Dsus: 'xx0233',
  'D/F#': '2x0232', 'D/A': 'x00232', 'D/C': 'x30232', 'Dsus4/F#': '2x0233', 'D2/F#': '2x0230',
  E: '022100', Em: '022000', E7: '020100', Em7: '022030', Emaj7: '021100', Esus4: '022200', Esus: '022200', E2: '024400', Esus2: '024400',
  'E/G#': '4x2100', 'Em/D': 'xx0000',
  F: '133211', Fm: '133111', Fmaj7: 'xx3210', F2: 'xx3011', 'F/A': 'x03211', 'F/C': 'x33211',
  G: '320003', G7: '320001', Gmaj7: '320002', Gsus4: '330013', Gsus: '330013', G2: '300033', Gsus2: '300033', Gadd9: '320203', Gmaj9: '300002',
  'G/B': 'x20003', 'G/D': 'xx0003',
  A: 'x02220', Am: 'x02210', A7: 'x02020', Am7: 'x02010', Amaj7: 'x02120', A2: 'x02200', Asus2: 'x02200', Asus4: 'x02230', Asus: 'x02230', A7sus4: 'x02030',
  'A/C#': 'x42220', 'A/E': '002220', 'Am/C': 'x32210', 'Am/G': '3x2210', 'Am/E': '002210', 'A2/C#': 'x42200',
  B: 'x24442', Bm: 'x24432', B7: 'x21202', Bm7: 'x20202',
};

const parseShapeString = (shape) => shape.split('').map((char) => (char === 'x' ? 'x' : Number(char)));

const soundingPcs = (frets) => frets
  .map((fret, index) => (fret === 'x' ? null : (GUITAR_OPEN_MIDI[index] + fret) % 12))
  .filter((pc) => pc !== null);

const lowestSoundingPc = (frets) => {
  const index = frets.findIndex((fret) => fret !== 'x');
  return index < 0 ? null : (GUITAR_OPEN_MIDI[index] + frets[index]) % 12;
};

/** Dedos (1–4) y si cabe en una mano. Una cejilla con el índice cubre el traste más bajo. */
export function fingerShape(frets) {
  const fretted = frets.map((fret, index) => ({ fret, index })).filter(({ fret }) => fret !== 'x' && fret > 0);
  const fingers = frets.map(() => '');
  if (!fretted.length) return { fingers, playable: true, fingerCount: 0, barre: false };
  const minFret = Math.min(...fretted.map(({ fret }) => fret));
  const atMin = fretted.filter(({ fret }) => fret === minFret);
  let barre = false;
  let covered = new Set();
  // Cejilla solo cuando hace falta (más de 4 notas pisadas); si no, un dedo por nota, como se enseña.
  if (fretted.length > 4 && atMin.length >= 2) {
    const from = atMin[0].index;
    const to = atMin[atMin.length - 1].index;
    const between = frets.slice(from, to + 1);
    // La cejilla no puede pasar por cuerdas al aire ni apagadas.
    if (between.every((fret) => fret !== 'x' && fret >= minFret)) {
      barre = true;
      for (let i = from; i <= to; i += 1) if (frets[i] === minFret) covered.add(i);
    }
  }
  if (!barre) covered = new Set();
  let next = 1;
  if (barre) { covered.forEach((i) => { fingers[i] = '1'; }); next = 2; }
  const rest = fretted
    .filter(({ index }) => !covered.has(index))
    .sort((a, b) => a.fret - b.fret || a.index - b.index);
  rest.forEach(({ index }) => { fingers[index] = String(next); next += 1; });
  const fingerCount = next - 1;
  return { fingers, playable: fingerCount <= 4, fingerCount, barre };
}

const shapeIsExact = (frets, chord) => {
  const sounding = soundingPcs(frets);
  if (sounding.length < 3) return false;
  if (sounding.some((pc) => !chord.allowedPcs.includes(pc))) return false;
  if (chord.requiredPcs.some((pc) => !sounding.includes(pc))) return false;
  return lowestSoundingPc(frets) === chord.bassPc;
};

const scoreShape = (frets, fingering) => {
  const fretted = frets.filter((fret) => fret !== 'x' && fret > 0);
  const minFret = fretted.length ? Math.min(...fretted) : 0;
  const maxFret = fretted.length ? Math.max(...fretted) : 0;
  const firstSounding = frets.findIndex((fret) => fret !== 'x');
  const lastSounding = frets.length - 1 - [...frets].reverse().findIndex((fret) => fret !== 'x');
  const interiorMutes = frets.slice(firstSounding, lastSounding + 1).filter((fret) => fret === 'x').length;
  const topMutes = frets.length - 1 - lastSounding;
  const sounding = frets.filter((fret) => fret !== 'x').length;
  const opens = frets.filter((fret) => fret === 0).length;
  return minFret * 0.9
    + (maxFret - minFret) * 1.2
    + interiorMutes * 5
    + topMutes * 1.5
    - sounding * 1.4
    + fingering.fingerCount * 0.6
    + (fingering.barre ? -0.5 : 0) // la cejilla de toda la vida (Bb = x13331) antes que formas raras
    + (opens && maxFret > 5 ? 3 : 0);
};

/** Todas las digitaciones exactas y tocables, de la más cómoda a la menos. */
function searchGuitarShapes(chord) {
  const found = new Map();
  for (let start = 1; start <= 12; start += 1) {
    const window = [start, start + 1, start + 2, start + 3];
    const options = GUITAR_OPEN_MIDI.map((open) => {
      const list = ['x'];
      [0, ...window].forEach((fret) => {
        if (chord.allowedPcs.includes((open + fret) % 12)) list.push(fret);
      });
      return list;
    });
    const walk = (index, current) => {
      if (index === 6) {
        if (!shapeIsExact(current, chord)) return;
        // Más de una cuerda apagada entre cuerdas que suenan no se toca limpio.
        const first = current.findIndex((fret) => fret !== 'x');
        const last = 5 - [...current].reverse().findIndex((fret) => fret !== 'x');
        if (current.slice(first, last + 1).filter((fret) => fret === 'x').length > 1) return;
        const fingering = fingerShape(current);
        if (!fingering.playable) return;
        const key = current.join(',');
        if (!found.has(key)) found.set(key, { frets: [...current], fingers: fingering.fingers, barre: fingering.barre, score: scoreShape(current, fingering) });
        return;
      }
      for (const option of options[index]) {
        // Antes de la primera cuerda que suena solo hay cuerdas apagadas; la primera que suena es el bajo.
        const before = current.slice(0, index);
        if (option !== 'x' && before.every((fret) => fret === 'x') && (GUITAR_OPEN_MIDI[index] + option) % 12 !== chord.bassPc) continue;
        current.push(option);
        walk(index + 1, current);
        current.pop();
      }
    };
    walk(0, []);
  }
  return [...found.values()].sort((a, b) => a.score - b.score);
}

const labelShape = (shape) => {
  const fretted = shape.frets.filter((fret) => fret !== 'x' && fret > 0);
  const minFret = fretted.length ? Math.min(...fretted) : 0;
  const maxFret = fretted.length ? Math.max(...fretted) : 0;
  if (shape.frets.includes(0) && maxFret <= 4) return 'Abierto';
  if (shape.barre) return `Cejilla ${minFret}`;
  return `Traste ${minFret}`;
};

const guitarCache = new Map();

/** Hasta 4 digitaciones distintas (en distintas zonas del mástil): { label, frets, fingers }. */
export function buildGuitarShapes(symbol = '', limit = 4) {
  const chord = parseChord(symbol);
  if (!chord) return [];
  const cacheKey = `${chord.root}|${chord.suffix}|${chord.bass}|${limit}`;
  if (guitarCache.has(cacheKey)) return guitarCache.get(cacheKey);

  const picked = [];
  const signatures = new Set();
  const add = (shape, label) => {
    const signature = shape.frets.join(',');
    if (signatures.has(signature)) return;
    signatures.add(signature);
    picked.push({ label: label || labelShape(shape), frets: shape.frets, fingers: shape.fingers });
  };

  const classicKey = `${chord.root}${chord.suffix}${chord.bass ? `/${chord.bass}` : ''}`;
  const classic = CLASSIC_GUITAR[classicKey];
  if (classic) {
    const frets = parseShapeString(classic);
    const fingering = fingerShape(frets);
    if (shapeIsExact(frets, chord) && fingering.playable) {
      add({ frets, fingers: fingering.fingers, barre: fingering.barre }, frets.includes(0) ? 'Abierto' : undefined);
    }
  }

  // Primero las de 4 cuerdas o más (suenan completas); las de 3 solo si no hay otras.
  const allCandidates = searchGuitarShapes(chord);
  const full = allCandidates.filter((shape) => shape.frets.filter((fret) => fret !== 'x').length >= 4);
  const candidates = full.length >= limit ? full : [...full, ...allCandidates.filter((shape) => !full.includes(shape))];
  const minFretOf = (shape) => {
    const fretted = shape.frets.filter((fret) => fret !== 'x' && fret > 0);
    return fretted.length ? Math.min(...fretted) : 0;
  };
  // Variedad: cada nueva digitación en otra zona del mástil (≥ 2 trastes de distancia).
  for (const candidate of candidates) {
    if (picked.length >= limit) break;
    const zone = minFretOf(candidate);
    const tooClose = picked.some((shape) => Math.abs(minFretOf(shape) - zone) < 2);
    if (!tooClose) add(candidate);
  }
  for (const candidate of candidates) {
    if (picked.length >= limit) break;
    add(candidate);
  }

  guitarCache.set(cacheKey, picked);
  return picked;
}

// ---------- Piano ----------

const midiPc = (midi) => ((midi % 12) + 12) % 12;

/**
 * Voz de piano: el bajo (fundamental o la nota tras la barra) abajo y el acorde completo encima,
 * en posición cerrada. `inversion` rota las notas de arriba (0 = fundamental).
 */
export function buildPianoVoicing(symbol = '', inversion = 0) {
  const chord = parseChord(symbol);
  if (!chord) return { midiNotes: [], noteNames: [] };
  const rootMidi = 48 + chord.rootPc + (chord.rootPc >= 9 ? -12 : 0) + 12; // C4..G#4, A3..B3
  // Notas de arriba: fundamental + intervalos, sin la nota del bajo si es un acorde con barra.
  const upperPcs = chord.intervals
    .map((interval) => ({ interval, pc: (chord.rootPc + interval) % 12 }))
    .filter(({ pc }) => !chord.bass || pc !== chord.bassPc);
  let upper = upperPcs.map(({ interval }) => rootMidi + interval);
  const rotation = Math.max(0, Math.min(Number(inversion) || 0, Math.max(upper.length - 1, 0)));
  upper = [...upper.slice(rotation), ...upper.slice(0, rotation).map((midi) => midi + 12)];
  // Cerrar la voz: todo dentro de lo posible en menos de dos octavas desde la primera nota.
  const first = upper[0];
  upper = upper.map((midi) => {
    let value = midi;
    while (value - first >= 19) value -= 12;
    while (value < first) value += 12;
    return value;
  }).sort((a, b) => a - b);

  const midiNotes = [...new Set(upper)];
  if (chord.bass) {
    let bassMidi = 36 + chord.bassPc;
    while (bassMidi >= midiNotes[0]) bassMidi -= 12;
    while (midiNotes[0] - bassMidi > 12) bassMidi += 12;
    midiNotes.unshift(bassMidi);
  }
  return {
    midiNotes,
    noteNames: midiNotes.map((midi) => CHORD_NOTES[midiPc(midi)]),
  };
}

/** Fundamental e inversiones: { label, midiNotes, noteNames }. */
export function buildPianoShapes(symbol = '') {
  const chord = parseChord(symbol);
  if (!chord) return [];
  const count = Math.min(3, chord.intervals.filter((interval) => !chord.bass || (chord.rootPc + interval) % 12 !== chord.bassPc).length);
  return Array.from({ length: Math.max(count, 1) }, (_, inversion) => ({
    label: inversion === 0 ? 'Fundamental' : `Inversión ${inversion}`,
    ...buildPianoVoicing(symbol, inversion),
  }));
}
