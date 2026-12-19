// Los videos de tutoriales: nombre imposible de adivinar, código reconocible y limpieza sin perder el actual.
import assert from 'node:assert/strict';
import { outdatedTutorialKeys, tutorialCodeFromKey, tutorialVideoKey } from '../src/lib/tutorial-video-keys.js';

const key = tutorialVideoKey('INI-05', 'mp4');
assert.match(key, /^tutoriales\/INI-05-[a-f0-9]{32}\.mp4$/);
assert.notEqual(key, tutorialVideoKey('INI-05', 'mp4'));
assert.equal(tutorialCodeFromKey(key), 'INI-05');
assert.equal(tutorialCodeFromKey('tutoriales/REP-03.mov'), 'REP-03');
for (const other of ['tutoriales/INI-05-copia.mp4', 'tutoriales/notas.txt', 'otra/INI-05.mp4', '', null]) {
  assert.equal(tutorialCodeFromKey(other), null);
}

const objects = [
  { Key: 'tutoriales/PP-01.mov', LastModified: '2026-12-01T00:00:00Z' },
  { Key: tutorialVideoKey('PP-01', 'mp4', 'a'.repeat(32)), LastModified: '2026-12-18T00:00:00Z' },
  { Key: tutorialVideoKey('PP-02', 'mp4', 'b'.repeat(32)), LastModified: '2026-11-01T00:00:00Z' },
];
assert.deepEqual(outdatedTutorialKeys(objects, 'PP-01'), ['tutoriales/PP-01.mov']);
assert.deepEqual(outdatedTutorialKeys(objects, 'PP-02'), []);
assert.deepEqual(outdatedTutorialKeys(undefined, 'PP-01'), []);
console.log('Videos de tutoriales: nombres y limpieza correctos.');
