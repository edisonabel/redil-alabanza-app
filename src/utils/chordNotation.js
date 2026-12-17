// Cómo se muestran los acordes en Modo ensayo: como están (acordes), en grados
// (I–VII), en números (1–7, estilo Nashville) o en Do-Re-Mi. Grados y números
// dependen del tono en que se ven los acordes; sin tono se dejan como están.

export const CHORD_NOTATIONS = [
  { id: 'chords', label: 'Acordes', icon: 'F#m' },
  { id: 'degrees', label: 'Grados', icon: 'VII' },
  { id: 'numbers', label: 'Números', icon: '375' },
  { id: 'solfege', label: 'Do-Re-Mi', icon: 'do re mi' },
];

const NOTE_INDEX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SOLFEGE = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };
const ROMAN = ['I', 'bII', 'II', 'bIII', 'III', 'IV', '#IV', 'V', 'bVI', 'VI', 'bVII', 'VII'];
const NUMBERS = ['1', 'b2', '2', 'b3', '3', '4', '#4', '5', 'b6', '6', 'b7', '7'];

const noteIndex = (letter, accidental = '') => {
  const base = NOTE_INDEX[letter];
  if (base === undefined) return null;
  const shift = accidental === '#' ? 1 : accidental === 'b' ? -1 : 0;
  return (base + shift + 12) % 12;
};

const parseKey = (key = '') => {
  const match = String(key || '').trim().match(/^([A-G])([#b]?)/);
  return match ? noteIndex(match[1], match[2]) : null;
};

const CHORD_RE = /^([A-G])([#b]?)([^/]*?)(?:\/([A-G])([#b]?))?$/;

const isMinorSuffix = (suffix = '') => /^m(?!aj)/i.test(suffix) && !/^maj/i.test(suffix);

const degreeOf = (letter, accidental, keyIndex, table) => {
  const index = noteIndex(letter, accidental);
  if (index === null || keyIndex === null) return null;
  return table[(index - keyIndex + 12) % 12];
};

/**
 * Devuelve el texto a mostrar para un acorde en la notación pedida.
 * Si no se puede convertir (sin tono, acorde raro), devuelve el acorde tal cual.
 */
export const chordToNotation = (chord = '', notation = 'chords', key = '') => {
  const value = String(chord || '').trim();
  if (!value || notation === 'chords') return value;
  const match = value.match(CHORD_RE);
  if (!match) return value;
  const [, root, accidental = '', suffix = '', bassRoot, bassAccidental = ''] = match;

  if (notation === 'solfege') {
    const bass = bassRoot ? `/${SOLFEGE[bassRoot]}${bassAccidental}` : '';
    return `${SOLFEGE[root]}${accidental}${suffix}${bass}`;
  }

  const keyIndex = parseKey(key);
  if (keyIndex === null) return value;

  if (notation === 'degrees') {
    let degree = degreeOf(root, accidental, keyIndex, ROMAN);
    if (!degree) return value;
    let rest = suffix;
    if (/^(dim|°|o(?![a-z]))/i.test(rest)) {
      degree = degree.toLowerCase();
      rest = `°${rest.replace(/^(dim|°|o)/i, '')}`;
    } else if (isMinorSuffix(rest)) {
      degree = degree.toLowerCase();
      rest = rest.replace(/^(min|m)/i, '');
    }
    const bass = bassRoot ? `/${degreeOf(bassRoot, bassAccidental, keyIndex, ROMAN) || ''}` : '';
    return `${degree}${rest}${bass}`;
  }

  if (notation === 'numbers') {
    const number = degreeOf(root, accidental, keyIndex, NUMBERS);
    if (!number) return value;
    const rest = suffix.replace(/^min/i, 'm');
    const bass = bassRoot ? `/${degreeOf(bassRoot, bassAccidental, keyIndex, NUMBERS) || ''}` : '';
    return `${number}${rest}${bass}`;
  }

  return value;
};
