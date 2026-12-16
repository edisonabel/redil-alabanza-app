// Versificación de la Reina-Valera (eBible.org/spaRV1909). Solo índices, sin texto bíblico.
import books from './bibleBooks.json' with { type: 'json' };

const fold = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const bookKey = text => fold(text).replace(/[.\s]/g, '');
const lookup = new Map();
for (const [book, [abbreviations]] of Object.entries(books)) {
  for (const name of [book, ...abbreviations.split(' ')]) lookup.set(bookKey(name), book);
}

export function parsePassage(input) {
  const match = fold(input).match(/^([123]?\s*[a-z.]+)\s*(?:(\d{1,3})(?:\s*[:,]\s*(\d{1,3})(?:\s*[-–—]\s*(\d{1,3}))?)?)?$/);
  if (!match) return null;
  const book = lookup.get(bookKey(match[1]));
  if (!book) return null;
  if (!match[2]) return {book, label:book};
  const chapter = Number(match[2]);
  const max = books[book][1][chapter - 1];
  const first = match[3] ? Number(match[3]) : 1;
  const last = match[4] ? Number(match[4]) : match[3] ? first : max;
  if (!max || first < 1 || last < first || last > max) return null;
  const range = match[3] ? ':' + first + (last === first ? '' : '-' + last) : '';
  return {book, chapter, first, last, label:book + ' ' + chapter + range};
}

export function overlaps(a, b) {
  return Boolean(a && b && a.book === b.book && (!a.chapter || !b.chapter ||
    (a.chapter === b.chapter && a.first <= b.last && b.first <= a.last)));
}

export function parseReferences(value) {
  const result = new Set();
  for (const part of String(value || '').split(/[;\n]|,\s*(?=[123]?\s*[a-záéíóú])/i)) {
    if (!part.trim()) continue;
    const ref = parsePassage(part);
    if (!ref?.chapter) return null;
    result.add(ref.label);
  }
  return Array.from(result);
}

export function passageUrl(label) {
  return 'https://www.biblegateway.com/passage/?search=' + encodeURIComponent(label) + '&version=RVR1960';
}

const themes = new Map();
for (const label of ['Amor','Fidelidad','Bondad','Misericordia','Sabiduría','Palabra','Santidad','Soberanía','Gracia','Providencia','Poder','Justicia','Gloria']) {
  for (const suffix of ['', ' de Dios', ' del Señor', ' de Cristo']) themes.set(fold(label + suffix),label);
}
for (const [name, label] of Object.entries({
  'espitiru santo':'Espíritu Santo', 'espiritu santo':'Espíritu Santo',
  'sacrificio de cristo':'Cruz', 'sangre de jesus':'Cruz', 'humillacion de cristo':'Humillación',
  'libertad en cristo':'Libertad', 'gran comision':'Misión', 'agua de vida eterna':'Vida eterna',
  'suficiente':'Suficiencia', 'fe':'Fe',
})) themes.set(name,label);

export function splitThemes(value) {
  const parts = String(value || '').split(/[/,;–—-]/).map(x=>x.trim()).filter(Boolean);
  const unique = new Map();
  for (const part of parts) {
    const label = themes.get(fold(part)) || part[0].toLocaleUpperCase('es') + part.slice(1).toLocaleLowerCase('es');
    unique.set(fold(label),label);
  }
  return Array.from(unique.values());
}
