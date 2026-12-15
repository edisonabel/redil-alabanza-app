import assert from 'node:assert/strict';
import { parseChordProToBlocks } from '../src/utils/parseChordProToBlocks.ts';
import { parseChordProSemantic } from '../src/utils/parseChordProSemantic.ts';

const titles = (text) => parseChordProToBlocks(text).map((block) => block.fullTitle);
const lyrics = (text) => parseChordProToBlocks(text).flatMap((block) => block.lines.map((line) => line.lyrics));

// A chord at the start of a line is not the chorus marker "C".
const sheet = `[Coro 1]
[G]Bendito sea el nombre del Señor,
Se [Em]haga tu perfecta
[C]voluntad en mí.
[C]
[Verso 2]
[Em]Cómo he de creer`;
assert.deepEqual(titles(sheet), ['CORO 1', 'VERSO 2']);
assert.deepEqual(lyrics(sheet).slice(0, 3), ['Bendito sea el nombre del Señor,', 'Se haga tu perfecta', 'voluntad en mí.']);

// Real section headers keep working.
assert.deepEqual(titles('[V1]\nHola\n[C]\nAdiós'), ['V1']);
assert.deepEqual(titles('[Coro]\na\n[Chorus 2]\nb\n[Puente]\nc\n[Bridge]\nd\n[Final]\ne\n[Pr]\nf\n[Estribillo]\ng'),
  ['CORO', 'CHORUS 2', 'PUENTE', 'BRIDGE', 'FINAL', 'PR', 'ESTRIBILLO']);
assert.deepEqual(titles('{soc}\nSanto\n{eoc}\nCORO 2\nOtra'), ['CORO 1', 'CORO 2']);

// The semantic parser (preview, PDF, print, ProPresenter, event arrangement) reads the same headers.
const semantic = (text) => parseChordProSemantic(text)
  .map((node) => `${node.nodeType}:${node.fullTitle}:${node.lines.map((line) => line.lyrics).join('/')}`);
assert.deepEqual(semantic('[Verso 1]\nSanto\n[Coro]\n[C]Digno\n[Bridge]\nTodo\n[Final]\nAmén\n[Chorus]\nLuz'), [
  'section:VERSO 1:Santo', 'section:CORO:Digno', 'section:BRIDGE:Todo', 'section:FINAL:Amén', 'section:CHORUS:Luz',
]);
assert.deepEqual(parseChordProSemantic('[Coro]\n[C]Digno')[0].lines[0].chords, [{ position: 0, chord: 'C' }]);
// Chord-only lines stay chords, and an empty "[Coro]" still repeats the earlier chorus.
assert.deepEqual(semantic('[Coro 1]\n[C]\n[C2]\n[Verso 2]\nOtra\n[Coro]'), [
  'section:CORO 1:/', 'section:VERSO 2:Otra', 'reference:CORO:',
]);
assert.equal(parseChordProSemantic('[Coro 1]\nDigno\n[Verso 2]\nOtra\n[Coro]')[2].targetFullTitle, 'CORO 1');
const markers = (text) => parseChordProSemantic(text).map((node) => node.typeMarker);
assert.deepEqual(markers('[Coro]\na\n[Final]\nb'), ['C1', 'Fin']);

// Section names from ChartBuilder charts and our own editor/importer ("Solo", "Repetir")
// are sections in both parsers, not chords.
const extraNames = '[Vamp]\na\n[Refrain 1]\nb\n[Cuenta Inicial]\n[G] [D]\n[Repetir 2]\nc\n[Baje Intensidad]\nd\n[Solo]\n[Em] [C]\n[Post Coro]\ne\n[Post-coro 2]\nf';
const extraTitles = ['VAMP', 'REFRAIN 1', 'CUENTA INICIAL', 'REPETIR 2', 'BAJE INTENSIDAD', 'SOLO', 'POST CORO', 'POST-CORO 2'];
assert.deepEqual(titles(extraNames), extraTitles);
assert.deepEqual(parseChordProSemantic(extraNames).map((node) => `${node.nodeType}:${node.fullTitle}`),
  extraTitles.map((title) => `section:${title}`));
assert.deepEqual(parseChordProToBlocks(extraNames).map((block) => block.typeMarker),
  ['Vp', 'Rf1', 'Ci', 'Rp2', 'Bi', 'So', 'Po', 'Po2']);
// "[Post Coro]" is not a chorus, and an empty "[Vamp]" repeats the earlier vamp.
const vampRepeat = parseChordProSemantic('[Coro 1]\nx\n[Vamp]\ny\n[Post Coro]\nz\n[Vamp]');
assert.equal(vampRepeat[2].kind, 'postchorus');
assert.equal(vampRepeat[3].nodeType, 'reference');
assert.equal(vampRepeat[3].targetFullTitle, 'VAMP');
// Chords that look like these names stay chords.
const lyricChords = (text) => parseChordProToBlocks(text).flatMap((block) => block.lines.flatMap((line) => line.chords.map((item) => item.chord)));
assert.deepEqual(lyricChords('[Verso 1]\n[Sol]Hola [C]mundo [Bb]fin'), ['Sol', 'C', 'Bb']);
assert.deepEqual(parseChordProSemantic('[Verso 1]\n[Sol]Hola [C]mundo').map((node) => node.fullTitle), ['VERSO 1']);

console.log('chordpro blocks: chord headers ok');
