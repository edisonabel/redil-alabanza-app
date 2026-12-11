// Canales digitales del Live Director: nivel recordado en el equipo, cómo se reconoce una pista de guía o de
// click y el metrónomo preparado para un cambio de canción.
// LIVE_DIRECTOR_VIRTUAL_CHANNELS_SOURCE apunta a otro archivo con el mismo código (por ejemplo el bloque
// original de LiveDirectorView) para comprobar que se comporta igual.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { buildSync } from 'esbuild';

const sourcePath = process.env.LIVE_DIRECTOR_VIRTUAL_CHANNELS_SOURCE;
const { outputFiles } = buildSync({
  ...(sourcePath
    ? { stdin: { contents: readFileSync(sourcePath, 'utf8'), resolveDir: 'src/utils', loader: 'ts', sourcefile: sourcePath } }
    : { entryPoints: ['src/utils/liveDirectorVirtualChannels.ts'] }),
  bundle: true, write: false, format: 'cjs', platform: 'node',
});

const store = new Map();
let storageThrows = false;
const localStorage = {
  getItem: (key) => { if (storageThrows) throw new Error('bloqueado'); return store.has(key) ? store.get(key) : null; },
  setItem: (key, value) => store.set(key, String(value)),
};
const scope = { module: { exports: {} }, exports: {}, localStorage };
vm.runInNewContext(outputFiles[0].text, scope);
const m = scope.module.exports;
const plain = (value) => JSON.parse(JSON.stringify(value));
const same = (actual, expected, label) => assert.deepEqual(plain(actual), expected, label);

// Ids y clave de almacenamiento: otras partes del equipo ya guardaron con estos nombres.
assert.equal(m.VIRTUAL_GUIDE_TRACK_ID, '__virtual-guide__');
assert.equal(m.VIRTUAL_CLICK_TRACK_ID, '__virtual-click__');
assert.equal(m.VIRTUAL_LEVELS_STORAGE_KEY, 'redil:live-director:virtual-levels:v1');
const defaults = { guide: { volume: 0.85, muted: false }, click: { volume: 0.5, muted: false } };
same(m.DEFAULT_VIRTUAL_LEVELS, defaults, 'niveles por defecto');

// Nivel recordado.
const saveLevels = (value) => store.set(m.VIRTUAL_LEVELS_STORAGE_KEY, typeof value === 'string' ? value : JSON.stringify(value));
same(m.readVirtualLevels(), defaults, 'sin nada guardado');
saveLevels({ guide: { volume: 0.3, muted: true }, click: { volume: 1, muted: false } });
same(m.readVirtualLevels(), { guide: { volume: 0.3, muted: true }, click: { volume: 1, muted: false } }, 'guardado válido');
saveLevels({ guide: { volume: 1.5, muted: 'true' }, click: { volume: -0.1, muted: 1 } });
same(m.readVirtualLevels(), defaults, 'volumen fuera de 0..1 y muted que no es true');
saveLevels({ guide: { volume: '0.4' }, click: { volume: null } });
same(m.readVirtualLevels(), { guide: { volume: 0.4, muted: false }, click: { volume: 0, muted: false } }, 'texto numérico y null');
saveLevels({ guide: { volume: 0 } });
same(m.readVirtualLevels(), { guide: { volume: 0, muted: false }, click: defaults.click }, 'solo la guía');
saveLevels('{roto');
assert.equal(m.readVirtualLevels(), m.DEFAULT_VIRTUAL_LEVELS, 'JSON roto devuelve los de por defecto');
storageThrows = true;
assert.equal(m.readVirtualLevels(), m.DEFAULT_VIRTUAL_LEVELS, 'almacenamiento bloqueado');
storageThrows = false;
store.clear();

// Pistas de guía y de click, por id o nombre, con o sin tildes.
const guide = [
  [{ id: 'guide' }, true], [{ name: 'Guía' }, true], [{ name: 'GUIA vocal' }, true], [{ id: 'x', name: 'Click / Guide' }, true],
  [{ name: 'Cues' }, true], [{ name: 'Cue' }, true], [{ id: 'cues-02-cues', name: 'Cues' }, true], [{ name: 'Click + Cues' }, true],
  [{ name: 'Guides' }, false], [{ name: 'guidance' }, false], [{}, false], [{ id: 'aguia' }, false],
  [{ name: 'Rescue' }, false], [{ name: 'Cuesta abajo' }, false], [{ name: 'Cuerdas' }, false],
];
for (const [track, expected] of guide) assert.equal(m.isGuideLikeTrack(track), expected, `guía ${JSON.stringify(track)}`);
const click = [
  [{ id: 'click' }, true], [{ name: 'Metrónomo' }, true], [{ name: 'metronome' }, true], [{ name: 'click-track' }, true],
  [{ name: 'Clicks' }, false], [{ name: 'Clicker' }, false], [{}, false], [{ name: 'metronomos' }, false],
];
for (const [track, expected] of click) assert.equal(m.isClickLikeTrack(track), expected, `click ${JSON.stringify(track)}`);

// Metrónomo preparado para el cambio de canción.
const SONG = 'song-1';
const session = (clickPreference) => ({ songId: SONG, tracks: [], ...(clickPreference ? { clickPreference } : {}) });
const reaper = { clickGrid: { bpm: 72, originSeconds: 1.5 }, timeSignature: { numerator: 6, denominator: 8 } };
same(m.preparedVirtualClick(SONG, session(), reaper),
  { bpm: 72, originSeconds: 1.5, numerator: 6, denominator: 8, accentConfirmed: true, levels: [0.65, 0, 0.7, 0.35, 0] },
  'REAPER sin preferencia: niveles por defecto');
const songPref = { enabled: true, levels: [1, 0, 1, 0, 0], updatedAt: 5, bpm: 100, originSeconds: 0.2, numerator: 3, denominator: 4, accentConfirmed: true };
same(m.preparedVirtualClick(SONG, session(songPref), null),
  { bpm: 100, originSeconds: 0.2, numerator: 3, denominator: 4, accentConfirmed: true, levels: [1, 0, 1, 0, 0] },
  'sin REAPER usa el metrónomo guardado en la canción');
same(m.preparedVirtualClick(SONG, session(songPref), reaper),
  { bpm: 72, originSeconds: 1.5, numerator: 6, denominator: 8, accentConfirmed: true, levels: [1, 0, 1, 0, 0] },
  'REAPER manda en el pulso; los niveles son los guardados');
store.set(`live-director:click:${SONG}`, JSON.stringify({ enabled: true, levels: [0.2, 0.2, 0.2, 0.2, 0.2], updatedAt: 10, bpm: 120, originSeconds: 0 }));
same(m.preparedVirtualClick(SONG, session(songPref), null),
  { bpm: 120, originSeconds: 0, numerator: 4, denominator: 4, accentConfirmed: false, levels: [0.2, 0.2, 0.2, 0.2, 0.2] },
  'gana la preferencia más reciente del equipo');
store.clear();
same(m.preparedVirtualClick(SONG, session(songPref), { clickGrid: { bpm: 72, originSeconds: 1 } }),
  { bpm: 100, originSeconds: 0.2, numerator: 3, denominator: 4, accentConfirmed: true, levels: [1, 0, 1, 0, 0] },
  'REAPER sin compás no cuenta');
assert.equal(m.preparedVirtualClick(SONG, session(), null), null, 'sin nada guardado');
assert.equal(m.preparedVirtualClick(SONG, session({ enabled: true, levels: [1, 1, 1, 1, 1], updatedAt: 1, bpm: 90 }), null), null, 'sin origen');
assert.equal(m.preparedVirtualClick(SONG, session(), { clickGrid: { bpm: 500, originSeconds: 0 }, timeSignature: { numerator: 4, denominator: 4 } }), null, 'tempo imposible');

console.log(`PASS: canales digitales (${sourcePath ? 'código comparado' : 'módulo'}).`);
