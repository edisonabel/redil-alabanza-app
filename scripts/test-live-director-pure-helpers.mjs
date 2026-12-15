import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const helpersDir = process.env.LIVE_DIRECTOR_HELPERS_DIR || '../src/utils';
const { clamp, formatClock, formatCompact } = await import(`${helpersDir}/liveDirectorTimeFormat.ts`);
const { STEM_PRIORITY_RULES, stemPriorityRank, isCongregationCueTrack, mixerRoleRank } = await import(
  `${helpersDir}/liveDirectorStemPriority.ts`
);

// Reloj del Live Director.
assert.equal(formatClock(0), '00:00');
assert.equal(formatClock(5.9), '00:05');
assert.equal(formatClock(65), '01:05');
assert.equal(formatClock(340.2), '05:40');
assert.equal(formatClock(3725), '62:05');
assert.equal(formatClock(-3), '00:00');
assert.equal(formatCompact(0), '0:00');
assert.equal(formatCompact(28.7), '0:28');
assert.equal(formatCompact(340), '5:40');
assert.equal(formatCompact(-1), '0:00');

// Límites numéricos (volúmenes y posiciones).
assert.equal(clamp(0.5), 0.5);
assert.equal(clamp(-0.2), 0);
assert.equal(clamp(1.4), 1);
assert.equal(clamp(7, 0, 10), 7);
assert.equal(clamp(12, 0, 10), 10);
assert.equal(clamp(-5, -2, 2), -2);

// Orden de importancia de las pistas: click → guía → batería → bajo → voz → coros
// → teclados → guitarras → pads → efectos → el resto.
const rank = (name) => stemPriorityRank({ name });
assert.equal(STEM_PRIORITY_RULES.length, 10);
assert.equal(rank('Click'), 0);
assert.equal(rank('Metronomo'), 0);
assert.equal(rank('Guía'), 1);
assert.equal(rank('Guide'), 1);
assert.equal(rank('Count-in'), 1);
assert.equal(rank('Drums'), 2);
assert.equal(rank('Batería'), 2);
assert.equal(rank('Percussion'), 2);
assert.equal(rank('Bass'), 3);
assert.equal(rank('Bajo'), 3);
assert.equal(rank('Lead Vocal'), 4);
assert.equal(rank('Coros'), 5);
assert.equal(rank('Piano'), 6);
assert.equal(rank('Keys'), 6);
assert.equal(rank('Guitarra Eléctrica'), 7);
assert.equal(rank('Pad tonal'), 8);
assert.equal(rank('Strings'), 8);
assert.equal(rank('FX'), 9);
assert.equal(rank('Loop 1'), 10);
assert.equal(stemPriorityRank({}), 10);
assert.equal(stemPriorityRank({ label: 'Click', name: 'Bass' }), 0, 'gana la regla más importante');
assert.equal(stemPriorityRank({ id: 'track-guide-2' }), 1, 'también mira el id');

// Click y guía son las pistas que oye solo el equipo (no la congregación).
assert.equal(isCongregationCueTrack({ name: 'Click' }), true);
assert.equal(isCongregationCueTrack({ name: 'Guide' }), true);
assert.equal(isCongregationCueTrack({ name: 'Drums' }), false);

// En el mezclador: click primero, luego guía, luego todo lo demás igual.
assert.equal(mixerRoleRank({ name: 'Click' }), 0);
assert.equal(mixerRoleRank({ name: 'Guide' }), 1);
assert.equal(mixerRoleRank({ name: 'Drums' }), 2);
assert.equal(mixerRoleRank({ name: 'Loop 1' }), 2);

// LiveDirectorView usa estos módulos y ya no tiene copias propias.
if (!process.env.LIVE_DIRECTOR_HELPERS_DIR) {
  const view = await readFile(new URL('../src/components/react/LiveDirectorView.tsx', import.meta.url), 'utf8');
  assert.match(view, /import \{ clamp, formatClock, formatCompact \} from '\.\.\/\.\.\/utils\/liveDirectorTimeFormat';/);
  assert.match(view, /from '\.\.\/\.\.\/utils\/liveDirectorStemPriority';/);
  assert.doesNotMatch(view, /const (clamp|formatClock|formatCompact) =/);
  assert.doesNotMatch(view, /function (stemPriorityRank|isCongregationCueTrack|mixerRoleRank)\(/);
  assert.doesNotMatch(view, /STEM_PRIORITY_RULES/);
}

console.log('Live Director pure helper checks passed.');
