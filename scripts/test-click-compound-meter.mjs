// Compound meters (6/8, 9/8, 12/8) click in dotted quarters in both click paths:
// the engine worklet and the virtual click grid. Simple meters are unchanged.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { buildSync } from 'esbuild';

const { outputFiles } = buildSync({ entryPoints: ['src/utils/liveDirectorGeneratedClick.ts'], bundle: true, write: false, format: 'cjs', platform: 'node' });
const scope = { module: { exports: {} }, exports: {} };
vm.runInNewContext(outputFiles[0].text, scope);
const { clickLayerGrid, isCompoundMeter } = scope.module.exports;

const close = (a, b, label) => assert.ok(Math.abs(a - b) < 1e-9, `${label}: ${a} != ${b}`);

assert.equal(isCompoundMeter(6, 8), true);
assert.equal(isCompoundMeter(9, 8), true);
assert.equal(isCompoundMeter(12, 8), true);
assert.equal(isCompoundMeter(3, 8), false);
assert.equal(isCompoundMeter(7, 8), false);
assert.equal(isCompoundMeter(6, 4), false);

// «Gloria en las Alturas»: 60 negras por minuto en 6/8 → compás de 3 s.
const six = clickLayerGrid(60, 6, 8);
close(six[0].period, 3, '6/8 bar');
close(six[2].period, 1.5, '6/8 main pulse is the dotted quarter');
close(six[3].period, .5, '6/8 subdivision is every eighth');
close(six[4].phase, .25, '6/8 fine subdivision sits between eighths');

const twelve = clickLayerGrid(60, 12, 8);
close(twelve[0].period, 6, '12/8 bar');
close(twelve[2].period, 1.5, '12/8 main pulse');

// 4/4 keeps the quarter grid.
const four = clickLayerGrid(120, 4, 4);
close(four[0].period, 2, '4/4 bar');
close(four[2].period, .5, '4/4 quarter');
close(four[3].phase, .25, '4/4 offbeat eighth');

// Engine worklet uses the same grid.
let Processor;
class MockProcessor { constructor() { this.port = { postMessage() {} }; } }
const sandbox = {
  AudioWorkletProcessor: MockProcessor, registerProcessor: (_name, value) => { Processor = value; },
  sampleRate: 48000, currentFrame: 0, Float32Array, Float64Array, Int32Array, SharedArrayBuffer, Atomics, Math, Number, Set, console,
};
vm.runInNewContext(await readFile(new URL('../public/workers/MultitrackWorkletProcessor.js', import.meta.url), 'utf8'), sandbox);
const processor = new Processor();
const capacity = 1024;
processor.configureTrack({
  trackIndex: 0, id: 'click', volume: 1, outputRoute: 'left', capacity, sampleRate: 48000, channelCount: 1, usesSharedMemory: true,
  sampleBuffer: new SharedArrayBuffer(capacity * 4), indexBuffer: new SharedArrayBuffer(8),
});
processor.handleMessage({ type: 'click-samples', samples: [new Float32Array([1]), new Float32Array([1]), new Float32Array([1]), new Float32Array([1])] });
const engineGrid = (numerator, denominator, bpm) => {
  processor.handleMessage({ type: 'track-generated-click', trackIndex: 0, settings: { bpm, originSeconds: 0, numerator, denominator, accentConfirmed: true, levels: [1, 0, 1, 1, 0] } });
  const click = processor.tracks[0].generatedClick;
  return { periods: Array.from(click.periods, (frames) => frames / 48000), phases: Array.from(click.phases, (frames) => frames / 48000) };
};
for (const [numerator, denominator, bpm] of [[6, 8, 60], [12, 8, 60], [4, 4, 120], [3, 4, 90], [7, 8, 120]]) {
  const engine = engineGrid(numerator, denominator, bpm);
  const grid = clickLayerGrid(bpm, numerator, denominator);
  grid.forEach((layer, index) => {
    close(engine.periods[index], layer.period, `${numerator}/${denominator} layer ${index} period`);
    close(engine.phases[index], layer.phase, `${numerator}/${denominator} layer ${index} phase`);
  });
}

console.log('compound meter click: dotted-quarter pulse in 6/8, 9/8 and 12/8, engine and virtual grids agree, simple meters unchanged: ok');
