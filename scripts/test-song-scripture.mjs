import assert from 'node:assert/strict';
import { splitThemes, parsePassage, parseReferences, overlaps, passageUrl } from '../src/utils/songScripture.js';

assert.deepEqual(splitThemes('Fe / Fidelidad de Dios - fidelidad / Fe'), ['Fe','Fidelidad']);
assert.deepEqual(splitThemes('Amor de Cristo-Amor de Dios / Bondad de Dios'), ['Amor','Bondad']);
assert.deepEqual(splitThemes('Espítiru Santo / Soberania'), ['Espíritu Santo','Soberanía']);
assert(!splitThemes('Fidelidad').includes('Fe'));
assert.deepEqual(parseReferences('Ef. 4:1–6; Juan 17:20-23, Ef 4:1-6'), ['Efesios 4:1-6','Juan 17:20-23']);
assert.deepEqual(parseReferences('salmo 23; 1 Co 13:4; 2Ti 3:16'), ['Salmos 23','1 Corintios 13:4','2 Timoteo 3:16']);
assert.deepEqual(parseReferences(''), []);
for (const bad of ['Jn 3:0','Romanos 8:39-40','Juan 22','Romanos 8:37-32','3 Reyes 3','Lucas','Juan 3:16; inválido']) {
  assert.equal(parseReferences(bad),null,bad);
}
for (const [a,b,expected] of [
 ['Sal 23:4','Salmos 23:1-6',true], ['Salmo 23','Salmos 23:1',true],
 ['Ro 8','Romanos 8:31-39',true],['Romanos 8:35-39','Ro 8:31-35',true],
 ['Ef 4:5','Efesios 4:1-6',true],['Efesios 4:7','Efesios 4:1-6',false],
 ['Juan','1 Juan 3:1',false],['Juan 1:1','Juan 1:14',false],
 ['Éxodo','Ex 15:11',true],['1 Jn 4:8','1 Juan 4:8-10',true],
 ['Juan 1','Juan 11',false],['','Juan 11',false],
]) assert.equal(overlaps(parsePassage(a),parsePassage(b)),expected,a+' / '+b);
assert.equal(new URL(passageUrl('Salmos 23:1-6')).searchParams.get('version'),'RVR1960');
console.log('Temas y pasajes OK');
