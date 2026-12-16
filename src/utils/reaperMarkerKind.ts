import { REAPER_INSTRUCTION_PATTERN } from './reaperPreparation.js';

// A REAPER marker is either a section (it starts a part of the song: Intro, Verso,
// Coro, Interludio, Outro…) or an instruction (a one-off cue for the band: Baja
// intensidad, Hits, Entra batería…). Instructions never start, end or split a section.
// Markers saved with the [INSTRUCCIÓN] prefix are instructions; markers saved as
// sections with an instruction's name (older projects, «Baja intensidad 2») are too.
const INSTRUCTION_NAMES = new Set([
  'sube intensidad', 'subir intensidad', 'baja intensidad', 'bajar intensidad',
  'pausa', 'corte', 'break', 'hits', 'hit',
  'entra bateria', 'toda la bateria', 'toda la banda', 'entra la banda',
  'sube tono', 'subir tono', 'baja tono', 'bajar tono', 'cambio de tono',
  'suave', 'a capella', 'acapella', 'a cappella', 'swell', 'swells',
  'final grande', 'sostener', 'ultima vez',
  'teclado', 'teclados', 'bajo', 'bateria', 'guitarra', 'guitarras',
  'build', 'drums in', 'all in', 'softly', 'hold', 'last time', 'big ending', 'keys', 'bass', 'drums', 'guitar',
  'cambio de clave', 'fuerte', 'sale bateria', 'sale la bateria', 'todos juntos', 'una vez mas', 'piano',
  'guitarra acustica', 'guitarra electrica', 'key change', 'loud', 'drums out', 'all together', 'one more time',
  'acoustic guitar', 'electric guitar',
]);

const normalize = (value: unknown) => String(value || '')
  .replace(REAPER_INSTRUCTION_PATTERN, '')
  .normalize('NFD')
  .replace(/[̀-ͯ]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim()
  // «Baja intensidad 2», «Hits x2», «Swell b»: the count does not change what it is.
  .replace(/\s+(\d+[a-z]?|x\d+|[a-z])$/, '')
  .trim();

/** True when a marker name is a band instruction, not a song section. */
export const isInstructionMarkerName = (name: unknown) => (
  REAPER_INSTRUCTION_PATTERN.test(String(name || '').trim()) || INSTRUCTION_NAMES.has(normalize(name))
);

/** The cue to speak for an instruction marker (prefix removed). */
export const instructionMarkerCue = (name: unknown) => String(name || '').replace(REAPER_INSTRUCTION_PATTERN, '').trim();
