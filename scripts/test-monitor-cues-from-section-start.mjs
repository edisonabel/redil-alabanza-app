// El monitor de letras mide cada sección desde su inicio. La «entrada de la voz» (vocalStartSec) ya no existe:
// las canciones que todavía la guardan muestran la primera línea al empezar la sección, sin un cue instrumental antes.
// SPLIT_SECTION_INTO_CUES apunta a otra copia del módulo para comprobar que la prueba falla sin el cambio.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { build } = require('esbuild');
const bundle = await build({
  entryPoints: [process.env.SPLIT_SECTION_INTO_CUES || 'src/utils/splitSectionIntoCues.ts'],
  bundle: true, write: false, format: 'cjs', absWorkingDir: process.cwd(), nodePaths: ['src/utils'],
});
const module = { exports: {} };
new Function('module', 'exports', 'require', bundle.outputFiles[0].text)(module, module.exports, require);
const { splitSectionIntoCues } = module.exports;

const section = { name: 'Verso 1', lines: ['Línea uno', 'Línea dos', '', 'Línea tres', 'Línea cuatro'] };
const timing = { startSec: 50, endSec: 70, cueMarkers: [60] };

const plain = splitSectionIntoCues('cancion', 0, section, timing, 1);
const withOldVocalStart = splitSectionIntoCues('cancion', 0, section, { ...timing, vocalStartSec: 56 }, 1);

assert.ok(plain.every((cue) => cue.type === 'lyrics'), 'sin cue instrumental');
assert.equal(plain[0].estimatedStartSec, 50, 'el cue 1 empieza con la sección');
assert.equal(plain[1]?.estimatedStartSec, 60, 'los cues siguientes respetan sus marcas');
assert.deepEqual(withOldVocalStart, plain, 'una entrada vocal guardada se ignora');

console.log('PASS: el monitor mide los cues desde el inicio de la sección.');
