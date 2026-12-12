// Salida multicanal: cada stem cae en su canal fijo según su nombre, el canal elegido a mano gana, y los ajustes
// guardados con valores raros vuelven a la tabla fija.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { build } = require('esbuild');
const bundle = await build({ entryPoints: ['src/utils/audioOutputChannels.ts'], bundle: true, write: false, format: 'cjs' });
const module = { exports: {} };
new Function('module', 'exports', 'require', bundle.outputFiles[0].text)(module, module.exports, require);
const {
  classifyAudioOutputStem, resolveAudioOutputChannel, normalizeAudioOutputSettings, audioOutputStemKey,
  DEFAULT_AUDIO_OUTPUT_SETTINGS, AUDIO_OUTPUT_CATEGORIES,
} = module.exports;

// Nombres reales de MultiTracks, Loop Community y de los stems del repertorio.
const expected = {
  click: ['Click', 'click-01-click', 'Click.m4a', 'Metrónomo'],
  guide: ['Guide', 'Guía', 'Cues', 'cues-02-cues'],
  drums: ['Drums', 'Batería', 'Kick', 'Snare', 'Drum Kit', 'Overheads', 'Toms'],
  percussion: ['Percussion', 'Perc', 'Perc Loop', 'Shaker', 'Tambourine', 'Loop', 'Claps'],
  bass: ['Bass', 'Bajo', 'Synth Bass', 'Sub Bass', '808'],
  keys: ['Keys', 'Piano', 'Synth', 'Rhodes', 'Organ', 'Teclados'],
  pads: ['Pad', 'Pads', 'Atmosphere', 'Ambient Pad', 'Swells'],
  electric: ['Electric Guitar', 'EG 1', 'Lead Gtr', 'Guitarra Eléctrica', 'Guitars'],
  acoustic: ['Acoustic Guitar', 'AG', 'Guitarra Acústica', 'Acoustic'],
  vocals: ['Vocals', 'Lead Vocal', 'Voz', 'Voces', 'Vox'],
  backing: ['BGV', 'BGVs', 'Coros', 'Choir', 'Harmony', 'Backing Vocals', 'Background Vocals', 'background-vocals-16-background-vocals', 'Alto', 'Tenor'],
  other: ['Strings', 'FX', 'Brass', 'Orchestra', 'Rise'],
};
for (const [category, names] of Object.entries(expected)) {
  for (const name of names) assert.equal(classifyAudioOutputStem({ id: name.toLowerCase().replace(/\s+/g, '-'), name }), category, name);
}

// La tabla fija: 1 Click · 2 Guía · 3 Batería … 12 Otros.
assert.deepEqual(AUDIO_OUTPUT_CATEGORIES.map(({ channel }) => channel), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
const settings = normalizeAudioOutputSettings(null);
assert.equal(resolveAudioOutputChannel({ name: 'Click' }, settings), 1);
assert.equal(resolveAudioOutputChannel({ name: 'Guide' }, settings), 2);
assert.equal(resolveAudioOutputChannel({ name: 'Bass' }, settings), 5);
assert.equal(resolveAudioOutputChannel({ name: 'Strings' }, settings), 12);

// Cambiar el canal de un tipo, o el de un stem por su nombre (gana el del stem).
const custom = normalizeAudioOutputSettings({
  mode: 'multichannel', categoryChannels: { keys: 14 }, stemChannels: { [audioOutputStemKey({ name: 'Strings' })]: 13 },
});
assert.equal(resolveAudioOutputChannel({ name: 'Piano' }, custom), 14);
assert.equal(resolveAudioOutputChannel({ name: 'Strings' }, custom), 13);
assert.equal(resolveAudioOutputChannel({ id: 'strings-07', name: 'Strings.m4a' }, custom), 13, 'el nombre guardado no depende del archivo');
assert.equal(resolveAudioOutputChannel({ name: 'Click' }, custom), 1, 'el click no se mueve si nadie lo cambia');

// Ajustes dañados vuelven a la tabla fija y al modo estéreo.
const broken = normalizeAudioOutputSettings({ mode: 'raro', categoryChannels: { click: 0, guide: 40, bass: 'x' }, stemChannels: { a: 99, '': 3 } });
assert.equal(broken.mode, 'stereo');
assert.deepEqual(broken.categoryChannels, DEFAULT_AUDIO_OUTPUT_SETTINGS.categoryChannels);
assert.deepEqual(broken.stemChannels, {});

console.log('PASS: cada stem va a su canal fijo y el canal elegido a mano se respeta.');
