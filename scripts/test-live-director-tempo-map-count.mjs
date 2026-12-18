// Medley (Oh Noche Divina / Santo por siempre): the count before a section follows the REAPER tempo map,
// 78 · 6/8 at first and 146 · 4/4 after the change, not the song's first tempo.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const out = await build({ stdin: { contents: `
  export * from './src/utils/liveDirectorSongSession.ts';
  export { entryCountPlan } from './src/utils/liveDirectorEntryCount.ts';
  export { guideCountPulse } from './src/utils/liveDirectorGuideCounts.ts';`, resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent' });
const m = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const session = { reaperTiming: { source: 'reaper-rpp', tempo: 78, meter: '6/8', unoSeconds: 4.001, tempoMap: [
  { timeSeconds: 0, tempo: 78, linear: false, meter: '6/8' },
  { timeSeconds: 4.001, tempo: 78, linear: false, meter: '6/8' }, // anchor at UNO: not a change
  { timeSeconds: 308.582207791085, tempo: 146, linear: false, meter: '4/4' },
] } };
const stretches = m.resolveLiveDirectorTempoStretches(session);
assert.equal(stretches.length, 2, 'an anchor with the same tempo joins its stretch');
assert.deepEqual(stretches.map(s => [s.bpm, `${s.meter.numerator}/${s.meter.denominator}`]), [[78, '6/8'], [146, '4/4']]);
assert.equal(m.resolveLiveDirectorTempoStretches({ reaperTiming: { ...session.reaperTiming, tempoMap: session.reaperTiming.tempoMap.slice(0, 2) } }), null, 'one tempo: no map');
assert.equal(m.resolveLiveDirectorTempoStretches({ reaperTiming: { source: 'reaper-rpp', tempo: 78, meter: '6/8' } }), null, 'old sessions without tempoMap');

const early = m.tempoStretchAt(stretches, 120), late = m.tempoStretchAt(stretches, 330);
assert.equal(early.bpm, 78); assert.equal(late.bpm, 146);
assert.equal(m.tempoStretchAt(stretches, 308.4).bpm, 146, 'a section marked a hair before the change counts in the new tempo');
assert.equal(m.tempoStretchAt(stretches, 300).bpm, 78);

const six = m.entryCountPlan(early.bpm, early.meter, null, 1), four = m.entryCountPlan(late.bpm, late.meter, null, 1);
assert.deepEqual(six.steps.map(s => s.label), [1, 2, 3, 1, 2, 3], '6/8 part counts 1 2 3 – 1 2 3');
assert.deepEqual(four.steps.map(s => s.label), [1, 2, 3, 4], '4/4 part counts 1 2 3 4');
assert.ok(Math.abs(four.beatSeconds - 60 / 146) < 1e-9, '4/4 part counts at 146 BPM');

// The recorded guide's pulse is taken only from counts inside the section's stretch.
const counts = [{ entry: 60, spacing: .38, onsets: [] }, { entry: 120, spacing: .38, onsets: [] }, { entry: 200, spacing: .38, onsets: [] }, { entry: 340, spacing: .41, onsets: [] }];
assert.equal(m.guideCountPulse(counts), .38);
assert.equal(m.guideCountPulse(counts, { start: late.start, end: late.end }), .41);
assert.equal(m.guideCountPulse(counts.slice(0, 3), { start: late.start, end: late.end }), null, 'no recorded count there: count at the stretch tempo');
console.log('Live Director count follows the REAPER tempo map (78 · 6/8 → 146 · 4/4)');
