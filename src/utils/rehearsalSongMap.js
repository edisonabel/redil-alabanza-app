// Mapa de una canción dentro de una setlist o un evento: qué secciones se tocan, en qué orden, en qué
// tono va cada una y con qué acorde se pasa al tono nuevo. La canción original nunca cambia: el mapa se
// guarda aparte (por setlist y canción) y apunta a las secciones de la hoja.
import { transposeChordToken } from './chordTranspose.js';

export const SONG_MAP_VERSION = 1;
export const SONG_MAP_LIMIT = 80;
const MAX_STEPS = 6;

const normalizeName = (value) => String(value || '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Siempre por el camino corto: +8 semitonos es lo mismo que −4. */
export const normalizeSteps = (value) => {
  const steps = Math.round(Number(value) || 0) % 12;
  if (steps > MAX_STEPS) return steps - 12;
  if (steps < -5) return steps + 12;
  return steps || 0;
};

// ---- Acorde de paso ----
// Para cambiar de tono se prepara la llegada con la quinta (dominante) del tono NUEVO. De Re a Mi: Si.
export const PASSING_OPTIONS = [
  { id: 'sus4', label: 'Quinta con sus4', hint: 'La más usada: el sus4 crea la espera y la quinta la resuelve.' },
  { id: 'dominant7', label: 'Quinta con séptima', hint: 'Directa, con un solo acorde.' },
  { id: 'iiV', label: 'Segundo y quinta', hint: 'Más suave, para cambios lentos.' },
  { id: 'none', label: 'Sin acorde de paso', hint: 'Entra de una vez al tono nuevo.' },
];
const PASSING_IDS = new Set(PASSING_OPTIONS.map((option) => option.id));
export const DEFAULT_PASSING = 'sus4';

/** Acordes que preparan la llegada a `targetKey` («E», «Em»). */
export const buildPassingChords = (targetKey = '', passing = DEFAULT_PASSING) => {
  const match = /^([A-G][#b]?)(m(?!aj))?/.exec(String(targetKey || '').trim());
  if (!match || passing === 'none' || !PASSING_IDS.has(passing)) return [];
  const [, root, minor] = match;
  const fifth = transposeChordToken(root, 7);
  if (passing === 'dominant7') return [`${fifth}7`];
  if (passing === 'iiV') return [`${transposeChordToken(root, 2)}${minor ? 'm7b5' : 'm7'}`, `${fifth}7`];
  return [`${fifth}sus4`, fifth];
};

// ---- Secciones de la hoja ↔ marcas del audio ----
/** Marcas seguidas de una misma sección (dos mitades de un coro) forman una sola pasada. */
export const buildMarkerRuns = (sourceIndexes = []) => {
  const runs = [];
  const passes = new Map();
  sourceIndexes.forEach((source, markerIndex) => {
    const last = runs[runs.length - 1];
    if (last && last.source === source) { last.markerIndexes.push(markerIndex); return; }
    const pass = passes.get(source) || 0;
    passes.set(source, pass + 1);
    runs.push({ source, pass, markerIndexes: [markerIndex] });
  });
  return runs;
};

const entryId = (section, pass) => `s${section}.${pass}`;

/**
 * El mapa de partida: lo que suena en el audio cuando sus marcas cubren toda la hoja (así el último coro
 * es su propia sección y se le puede subir el tono); si no, la hoja tal como está escrita.
 */
export const defaultSongMap = (sections = [], runs = []) => {
  const covered = new Set(runs.map((run) => run.source));
  const fromAudio = runs.length > 0 && runs.length <= SONG_MAP_LIMIT
    && sections.every((_section, index) => covered.has(index))
    && runs.every((run) => sections[run.source]);
  const order = fromAudio ? runs : sections.map((_section, index) => ({ source: index, pass: 0 }));
  return order.map(({ source, pass }) => ({
    id: entryId(source, pass), section: source, pass, name: String(sections[source]?.name || ''), semitones: 0, passing: 'none',
  }));
};

/** El arreglo que el director guardó en el Live Director, como punto de partida del mapa. */
export const songMapFromLiveArrangement = (markerIndexes = [], sections = [], runs = []) => {
  const entries = [];
  let previous = null;
  for (const markerIndex of markerIndexes) {
    const run = runs.find((item) => item.markerIndexes.includes(markerIndex));
    if (!run || !sections[run.source]) return null;
    const continues = previous && previous.run === run && markerIndex === previous.markerIndex + 1;
    previous = { run, markerIndex };
    if (continues) continue;
    entries.push({
      id: entryId(run.source, run.pass), section: run.source, pass: run.pass, name: String(sections[run.source].name || ''), semitones: 0, passing: 'none',
    });
  }
  return entries.length && entries.length <= SONG_MAP_LIMIT ? withUniqueIds(entries) : null;
};

const withUniqueIds = (entries) => {
  const used = new Set();
  return entries.map((entry) => {
    let id = entry.id;
    for (let copy = 2; used.has(id); copy += 1) id = `${entry.id}-${copy}`;
    used.add(id);
    return id === entry.id ? entry : { ...entry, id };
  });
};

// Un acorde de paso solo tiene sentido donde de verdad cambia el tono y hay una sección antes.
const tidy = (entries) => entries.map((entry, index) => {
  const changes = index > 0 && entry.semitones !== entries[index - 1].semitones;
  return changes || entry.passing === 'none' ? entry : { ...entry, passing: 'none' };
});

// ---- Edición (cada función devuelve un mapa nuevo) ----
export const removeSongMapEntry = (entries, index) => (
  entries.length <= 1 ? entries : tidy(entries.filter((_entry, position) => position !== index))
);

/** Pone una sección después de `afterIndex` (−1 = al principio), en el tono en que va la canción ahí. */
export const insertSongMapEntry = (entries, afterIndex, source) => {
  if (entries.length >= SONG_MAP_LIMIT) return entries;
  const neighbor = entries[afterIndex] || entries[0];
  const next = entries.slice();
  next.splice(afterIndex + 1, 0, {
    id: entryId(source.section, source.pass || 0), section: source.section, pass: source.pass || 0, name: source.name, semitones: neighbor?.semitones || 0, passing: 'none',
  });
  return tidy(withUniqueIds(next));
};

/** Cambia el tono de una sección, sola o de ahí en adelante (hasta la siguiente que ya cambiaba de tono). */
export const setSongMapKey = (entries, index, { semitones, toEnd = false, passing } = {}) => {
  const current = entries[index];
  if (!current) return entries;
  const steps = normalizeSteps(semitones ?? current.semitones);
  const nextChange = entries.findIndex((entry, position) => position > index && entry.semitones !== current.semitones);
  return tidy(entries.map((entry, position) => {
    if (position === index) return { ...entry, semitones: steps, passing: passing ?? (entry.passing === 'none' ? DEFAULT_PASSING : entry.passing) };
    return toEnd && position > index && (nextChange < 0 || position < nextChange) ? { ...entry, semitones: steps } : entry;
  }));
};

/** «Solo esta sección» ↔ «De aquí en adelante» sin volver a elegir el tono. */
export const setSongMapScope = (entries, index, toEnd) => {
  const { semitones } = entries[index];
  const before = entries[index - 1]?.semitones || 0;
  let contiguous = true;
  return tidy(entries.map((entry, position) => {
    if (position <= index) return entry;
    if (toEnd) return { ...entry, semitones };
    contiguous = contiguous && entry.semitones === semitones;
    return contiguous ? { ...entry, semitones: before } : entry;
  }));
};

export const setSongMapPassing = (entries, index, passing) => tidy(entries.map((entry, position) => (
  position === index && PASSING_IDS.has(passing) ? { ...entry, passing } : entry
)));

/** ¿El tono de esta sección sigue en la siguiente? Es lo normal: solo no, cuando la siguiente ya tiene otro. */
export const songMapToEnd = (entries, index) => (
  !entries[index + 1] || entries[index + 1].semitones === entries[index].semitones
);

const sameOrder = (left, right) => left.length === right.length
  && left.every((entry, index) => entry.section === right[index].section && entry.pass === right[index].pass);
/** Igual a la canción original: no hace falta guardar nada. */
export const isOriginalSongMap = (entries, original) => sameOrder(entries, original) && entries.every((entry) => entry.semitones === 0);
export const songMapsEqual = (left, right) => sameOrder(left, right)
  && left.every((entry, index) => entry.semitones === right[index].semitones && entry.passing === right[index].passing);

// ---- Guardado ----
/** Valida lo que llega de fuera (servidor o navegador). Lanza si no es un mapa. */
export const normalizeSongMap = (value) => {
  const raw = value && typeof value === 'object' ? value : null;
  if (!raw || raw.version !== SONG_MAP_VERSION || !Array.isArray(raw.entries)) throw new Error('Mapa inválido.');
  if (raw.entries.length < 1 || raw.entries.length > SONG_MAP_LIMIT) throw new Error(`El mapa debe tener entre 1 y ${SONG_MAP_LIMIT} secciones.`);
  const ids = new Set();
  const entries = raw.entries.map((entry) => {
    const id = typeof entry?.id === 'string' ? entry.id : '';
    const name = typeof entry?.name === 'string' ? entry.name : '';
    const { section, pass = 0, semitones = 0, passing = 'none' } = entry || {};
    const valid = id && id.length <= 40 && !ids.has(id) && name.length <= 160
      && Number.isInteger(section) && section >= 0 && section < 500
      && Number.isInteger(pass) && pass >= 0 && pass < 500
      && Number.isInteger(semitones) && Math.abs(semitones) <= MAX_STEPS && PASSING_IDS.has(passing);
    if (!valid) throw new Error('Mapa inválido.');
    ids.add(id);
    return { id, section, pass, name, semitones, passing };
  });
  return { version: SONG_MAP_VERSION, entries: tidy(entries) };
};

/**
 * Casa un mapa guardado con la hoja de hoy. Si la letra se editó y las secciones se corrieron, las busca por
 * nombre; si alguna ya no existe devuelve null y la canción se ve completa, en su orden original.
 */
export const resolveSongMap = (entries, sections = []) => {
  if (!Array.isArray(entries) || !entries.length) return null;
  const names = sections.map((section) => normalizeName(section?.name));
  const resolved = entries.map((entry) => {
    const name = normalizeName(entry.name);
    const section = names[entry.section] === name ? entry.section : names.indexOf(name);
    return section < 0 ? null : section === entry.section ? entry : { ...entry, section };
  });
  return resolved.includes(null) ? null : resolved;
};

/** Las secciones como se van a tocar. Sin mapa, la hoja original con su posición anotada. */
export const applySongMap = (sections = [], entries = null) => (
  entries
    ? entries.map((entry, index) => {
      const next = entries[index + 1];
      return {
        ...sections[entry.section],
        sourceIndex: entry.section,
        mapEntryId: entry.id,
        semitones: entry.semitones,
        keyChanges: index > 0 ? entry.semitones !== entries[index - 1].semitones : entry.semitones !== 0,
        passingToNext: next && next.semitones !== entry.semitones && next.passing !== 'none'
          ? { passing: next.passing, semitones: next.semitones } : null,
      };
    })
    : sections.map((section, sourceIndex) => ({ ...section, sourceIndex, mapEntryId: '', semitones: 0, keyChanges: false, passingToNext: null }))
);

/**
 * Cómo sigue el mapa la secuencia: una lista de marcas en el orden del mapa. `plan` es null cuando el audio ya
 * suena en ese orden, y `follows` es false cuando no se puede (secciones sin tiempos).
 */
export const buildSongMapAudioPlan = (entries, runs = []) => {
  const markerTotal = runs.reduce((total, run) => total + run.markerIndexes.length, 0);
  const plan = [];
  for (const [mapIndex, entry] of entries.entries()) {
    const run = runs.find((item) => item.source === entry.section && item.pass === entry.pass)
      || runs.find((item) => item.source === entry.section);
    if (!run) return { follows: false, plan: null };
    run.markerIndexes.forEach((markerIndex) => plan.push({ id: `${entry.id}:${markerIndex}`, markerIndex, mapIndex }));
  }
  const natural = plan.length === markerTotal && plan.every((item, index) => item.markerIndex === index);
  return { follows: true, plan: natural ? null : plan };
};

/**
 * Qué sección de la hoja se muestra con cada marca cuando el audio suena entero (el mp3 original no salta).
 * Lo que se quitó del mapa deja en pantalla la última sección que sí está.
 */
export const mapMarkersToSongMap = (runs = [], entries = []) => {
  const display = [];
  let shown = 0;
  runs.forEach((run) => {
    let index = entries.findIndex((entry) => entry.section === run.source && entry.pass === run.pass);
    if (index < 0) index = entries.findIndex((entry, position) => position >= shown && entry.section === run.source);
    if (index >= 0) shown = index;
    run.markerIndexes.forEach((markerIndex) => { display[markerIndex] = shown; });
  });
  return display;
};

/**
 * Dónde va el mapa cuando el audio está en pausa: `arranged` son las marcas en el orden del mapa y `cursor` la
 * última que sonó (un coro repetido está dos veces en la lista con el mismo tiempo).
 */
export const songMapPositionAt = (arranged = [], cursor = 0, time = 0) => {
  if (!arranged.length) return -1;
  const current = arranged[cursor];
  if (current && time >= current.startTime - 0.1 && time < current.endTime + 0.05) return cursor;
  const inside = arranged.findIndex((item) => time >= item.startTime - 0.05 && time < item.endTime);
  if (inside >= 0) return inside;
  const next = arranged.findIndex((item) => item.startTime > time);
  return next >= 0 ? next : arranged.length - 1;
};

/** Lo que sigue en el mapa y en cuántos segundos. Las mitades de una misma sección no cuentan como cambio. */
export const songMapNextChange = (plan = [], arranged = [], position = 0, time = 0) => {
  const current = plan[position];
  if (!current || !arranged[position]) return null;
  let inSec = Math.max(0, arranged[position].endTime - Math.max(time, arranged[position].startTime));
  for (let index = position + 1; index < plan.length; index += 1) {
    if (plan[index].mapIndex !== current.mapIndex) return { mapIndex: plan[index].mapIndex, inSec };
    inSec += arranged[index].endTime - arranged[index].startTime;
  }
  return null;
};

/** LIVE anuncia secciones de la hoja original: dónde está esa sección en este mapa, sin devolverse si se puede. */
export const songMapIndexForSource = (sections = [], source = -1, shown = 0) => {
  if (!Number.isInteger(source) || source < 0) return -1;
  if (sections[shown]?.sourceIndex === source) return shown;
  const ahead = sections.findIndex((section, index) => index > shown && section.sourceIndex === source);
  return ahead >= 0 ? ahead : sections.findIndex((section) => section.sourceIndex === source);
};

const describeSteps = (steps) => {
  const size = Math.abs(steps);
  const amount = size === 1 ? 'medio tono' : size % 2 === 0 ? `${size / 2} ${size === 2 ? 'tono' : 'tonos'}` : `${Math.floor(size / 2)} ${size === 3 ? 'tono y medio' : 'tonos y medio'}`;
  return `${steps > 0 ? 'Sube' : 'Baja'} ${amount}`;
};
export { describeSteps };

const transposeLine = (line, steps) => (
  steps ? String(line || '').replace(/\[([^\]]+)\]/g, (_match, chord) => `[${transposeChordToken(chord.trim(), steps)}]`) : String(line || '')
);

/** La hoja con el mapa aplicado, en ChordPro, para imprimir. `songKey` es el tono en que está escrita. */
export const buildSongMapChordPro = (sections = [], entries = [], songKey = '') => (
  applySongMap(sections, entries).map((section) => {
    const note = String(section.note || '').trim();
    const lines = (section.lines || []).map((line) => transposeLine(line, section.semitones));
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    if (section.passingToNext) {
      const target = transposeChordToken(songKey, section.passingToNext.semitones);
      const chords = buildPassingChords(target, section.passingToNext.passing);
      if (chords.length) lines.push('', chords.map((chord) => `[${chord}]`).join(' '));
    }
    return [`[${section.name || 'Sección'}${note ? `|${note}` : ''}]`, ...lines].join('\n');
  }).join('\n\n')
);
