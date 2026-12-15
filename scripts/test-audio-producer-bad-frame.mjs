// Safari rechaza algunos cuadros AAC que Chrome sí decodifica (pasó con un Click de 4 min). El trabajador de audio
// real, con un decodificador de mentira que se cierra en un cuadro dado como lo hace WebKit, tiene que dejar ese cuadro
// en silencio y seguir con el resto del stem. Solo si el decodificador falla una y otra vez sin dar audio avisa
// «decoder-error», que hace que el motor omita el stem.
// AUDIO_PRODUCER_WORKER apunta a otra copia del trabajador para comprobar que la prueba falla sin el arreglo.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const RATE = 48000, FRAME = 1024;
const source = readFileSync(process.env.AUDIO_PRODUCER_WORKER || 'public/workers/AudioProducerWorker.js', 'utf8');
const vendor = { exports: {} };
new Function('module', 'exports', readFileSync('public/vendor/mp4box.all.min.js', 'utf8'))(vendor, vendor.exports);
const MP4Box = vendor.exports;

// M4A progresivo mínimo: índice al comienzo y cuadros AAC de tamaño fijo.
const u16 = (...values) => Buffer.concat(values.map(value => { const b = Buffer.alloc(2); b.writeUInt16BE(value); return b; }));
const u32 = (...values) => Buffer.concat(values.map(value => { const b = Buffer.alloc(4); b.writeUInt32BE(value); return b; }));
const box = (type, ...parts) => { const body = Buffer.concat(parts); return Buffer.concat([u32(body.length + 8), Buffer.from(type), body]); };
const matrix = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
function createM4a(seconds, frameBytes) {
  const count = Math.ceil(seconds * RATE / FRAME), duration = count * FRAME;
  const esds = box('esds', u32(0), Buffer.from([3, 25, 0, 1, 0, 4, 17, 0x40, 0x15, 0, 0, 0, 0, 1, 0xf4, 0, 0, 1, 0xf4, 0, 5, 2, 0x11, 0x88, 6, 1, 2]));
  const moov = (offset) => box('moov',
    box('mvhd', u32(0, 0, 0, RATE, duration, 0x10000), u16(0x100, 0), u32(0, 0), matrix, u32(0, 0, 0, 0, 0, 0, 2)),
    box('trak',
      box('tkhd', u32(7, 0, 0, 1, 0, duration, 0, 0), u16(0, 0, 0x100, 0), matrix, u32(0, 0)),
      box('mdia',
        box('mdhd', u32(0, 0, 0, RATE, duration), u16(0x55c4, 0)), box('hdlr', u32(0, 0), Buffer.from('soun'), u32(0, 0, 0), Buffer.from('a\0')),
        box('minf', box('smhd', u32(0, 0)), box('dinf', box('dref', u32(0, 1), box('url ', u32(1)))),
          box('stbl',
            box('stsd', u32(0, 1), box('mp4a', u32(0), u16(0, 1), u32(0, 0), u16(1, 16, 0, 0), u32(RATE * 65536), esds)),
            box('stts', u32(0, 1, count, FRAME)), box('stsc', u32(0, 1, 1, count, 1)),
            box('stsz', u32(0, 0, count), Buffer.concat(Array.from({ length: count }, () => u32(frameBytes)))), box('stco', u32(0, 1, offset)))))));
  const head = box('ftyp', Buffer.from('M4A '), u32(0), Buffer.from('M4A isom'));
  const frames = Buffer.alloc(count * frameBytes, 0x21);
  frames.write('Lavc', 4); // los archivos de ffmpeg llevan esta marca en el primer cuadro
  return Buffer.concat([head, moov(head.length + moov(0).length + 8), box('mdat', frames)]);
}

let messages = [];
// Cuadros que este «Safari» no puede decodificar: al llegar a uno, avisa el error y queda cerrado, sin audio.
let rejects = () => false;
class FakeWebKitDecoder {
  static isConfigSupported = async () => ({ supported: true });
  constructor({ output, error }) { this.output = output; this.error = error; this.state = 'unconfigured'; this.decodeQueueSize = 0; }
  configure() { this.state = 'configured'; }
  decode({ timestamp }) {
    if (this.state !== 'configured') throw new DOMException('El decodificador está cerrado.', 'InvalidStateError');
    const start = Math.round(timestamp * RATE / 1e6);
    queueMicrotask(() => {
      if (this.state !== 'configured') return;
      if (rejects(start / FRAME)) { this.state = 'closed'; this.error(new DOMException('InternalAudioDecoderCocoa decoding failed', 'EncodingError')); return; }
      this.output({ timestamp, numberOfFrames: FRAME, numberOfChannels: 1, copyTo: target => { for (let i = 0; i < FRAME; i += 1) target[i] = start + i; }, close() {} });
    });
  }
  reset() { if (this.state === 'closed') throw new DOMException('El decodificador está cerrado.', 'InvalidStateError'); this.state = 'unconfigured'; }
  close() { this.state = 'closed'; }
  async flush() {}
}
const context = {
  self: { MP4Box, postMessage: message => { messages.push(message); }, location: { origin: 'http://127.0.0.1', href: 'http://127.0.0.1/workers/AudioProducerWorker.js' } },
  AudioDecoder: FakeWebKitDecoder, EncodedAudioChunk: class { constructor(init) { Object.assign(this, init); } },
  Float32Array, Float64Array, Int32Array, Uint8Array, ArrayBuffer, SharedArrayBuffer, Atomics, AbortController, DOMException, URL, TextDecoder, TextEncoder, setTimeout, clearTimeout, performance, console, queueMicrotask,
};
vm.runInNewContext(source + '\nglobalThis.Pipeline = ProducerTrackPipeline;', context);

/** Toca el stem desde el comienzo y devuelve qué cuadros sonaron bien, cuáles en silencio y cuáles con otra cosa. */
async function play(seconds) {
  messages = [];
  const capacity = RATE * 10;
  const track = {
    trackIndex: 0, id: 'click', name: 'Click', url: 'http://127.0.0.1/click.m4a', sampleRate: RATE, capacity, retainExtractedSamples: true,
    sampleBuffer: new SharedArrayBuffer(capacity * 4), indexBuffer: new SharedArrayBuffer(64),
  };
  const file = createM4a(seconds + 2, 300);
  const pipeline = new context.Pipeline(track, { writePinnedPcm: () => 0, sampleRate: RATE }, 1);
  pipeline.fetcher = {
    abort() {},
    fetchChunk: async (byteStart, size) => {
      const bytes = Uint8Array.from(file.subarray(byteStart, byteStart + (byteStart === 0 ? 65536 : size || 262144)));
      return { bytes, byteStart, nextByteStart: byteStart + bytes.length, endOfFile: byteStart + bytes.length >= file.length };
    },
  };
  pipeline.startLookAhead(1);
  const samples = new Float32Array(track.sampleBuffer), indices = new Int32Array(track.indexBuffer);
  const frames = { good: 0, silent: [], wrong: [] };
  // El primer cuadro es la marca de ffmpeg, que se descarta.
  let position = 0; const end = seconds * RATE, deadline = performance.now() + 15000;
  while (position < end && performance.now() < deadline) {
    const count = Math.floor(Math.min(pipeline.ringWriter.availableRead(), RATE / 4) / FRAME) * FRAME;
    if (count === 0 && pipeline.endOfFileReached === true && pipeline.ringWriter.availableRead() === 0) break;
    for (let f = 0; f < count; f += FRAME, position += FRAME) {
      const frame = position / FRAME;
      if (frame === 0) continue;
      let ok = true, silent = true;
      for (let i = 0; i < FRAME; i += 1) { const v = samples[(position + i) % capacity]; if (v !== position + i) ok = false; if (v !== 0) silent = false; }
      if (ok) frames.good += 1; else if (silent) frames.silent.push(frame); else frames.wrong.push(frame);
    }
    Atomics.store(indices, 0, (Atomics.load(indices, 0) + count) % (capacity * 2));
    await new Promise(done => setTimeout(done, 2));
  }
  frames.reached = position / RATE;
  pipeline.destroy();
  const errors = messages.filter(message => message.type === 'producer-error').map(message => message.code);
  const skipped = messages.filter(message => message.type === 'producer-decoder-frame-skipped').map(message => Math.round(message.fromTimestampUs * RATE / 1e6 / FRAME));
  const firstError = messages.findIndex(message => message.type === 'producer-error');
  const skippedBeforeError = messages.slice(0, firstError < 0 ? messages.length : firstError).filter(message => message.type === 'producer-decoder-frame-skipped').length;
  return { ...frames, errors, skipped, skippedBeforeError };
}

// Un Click con dos cuadros que Safari rechaza: suena entero, menos esos dos cuadros (21 ms cada uno), que quedan en silencio.
rejects = frame => frame === 147 || frame === 409;
let result = await play(20);
assert.deepEqual(result.errors, [], 'un cuadro rechazado no puede hacer que el motor omita el stem');
assert.deepEqual(result.skipped, [147, 409], 'se avisa cada cuadro saltado, uno por uno');
assert.deepEqual(result.silent, [147, 409], 'solo los cuadros rechazados quedan en silencio');
assert.deepEqual(result.wrong, [], 'el resto suena en su lugar exacto');
assert.ok(result.reached >= 20, `el stem sigue sonando hasta el final (${result.reached} s)`);

// Cuadros rechazados seguidos, separados por audio: cada uno se salta y el stem sigue.
rejects = frame => frame >= 200 && frame <= 230 && frame % 3 === 0;
result = await play(10);
assert.deepEqual(result.errors, [], 'varios cuadros malos con audio entre ellos no omiten el stem');
assert.deepEqual(result.silent, result.skipped, 'quedan en silencio exactamente los cuadros saltados');
assert.ok(result.reached >= 10, 'el stem llega al final');
assert.equal(result.skipped.length, 10);
assert.deepEqual(result.wrong, []);

// Un decodificador que ya no da audio: después de unos pocos intentos avisa el error y el motor omite el stem.
rejects = frame => frame >= 300;
result = await play(10);
// (El motor omite el stem con el primer aviso y detiene su lector; aquí nadie lo detiene, así que puede repetirse.)
assert.ok(result.errors.length >= 1 && result.errors.every(code => code === 'decoder-error'), 'un stem que no se puede decodificar se sigue avisando como error');
assert.equal(result.skippedBeforeError, 3, 'tres saltos sin audio antes de rendirse');

console.log('PASS: Safari salta solo el cuadro AAC que rechaza y el stem sigue sonando.');
process.exit(0);
