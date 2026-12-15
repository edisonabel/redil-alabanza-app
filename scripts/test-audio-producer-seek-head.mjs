// Saltos del Live Director, sobre todo hacia atrás y al segundo 0: usa el trabajador de audio y el lector MP4 reales con
// un archivo armado aquí, y un decodificador de mentira que entrega en cada muestra su propia posición. Así se ve que
// cada salto avisa que está listo y que lo que suena, ahí y en los segundos siguientes, es exactamente lo pedido.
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

const pending = new Map();
// Chrome numera la salida contando desde el primer cuadro que recibe tras configurar o vaciar; WebKit respeta cada marca.
let countsFromFirstFrame = true;
class FakeDecoder {
  static isConfigSupported = async () => ({ supported: true });
  constructor({ output }) { this.output = output; this.state = 'unconfigured'; this.decodeQueueSize = 0; this.next = null; }
  configure() { this.state = 'configured'; this.next = null; }
  decode({ timestamp }) {
    const start = Math.round(timestamp * RATE / 1e6), stamp = countsFromFirstFrame ? this.next ?? start : start;
    this.next = stamp + FRAME;
    queueMicrotask(() => {
      if (this.state !== 'configured') return;
      this.output({ timestamp: stamp / RATE * 1e6, numberOfFrames: FRAME, numberOfChannels: 1, copyTo: target => { for (let i = 0; i < FRAME; i += 1) target[i] = start + i; }, close() {} });
    });
  }
  reset() { this.state = 'unconfigured'; this.next = null; }
  close() { this.state = 'closed'; }
  async flush() { this.next = null; }
}
const context = {
  self: { MP4Box, postMessage: message => { if (message.type === 'producer-seek-ready') pending.get(message.seekSerial)?.(message); }, location: { origin: 'http://127.0.0.1', href: 'http://127.0.0.1/workers/AudioProducerWorker.js' } },
  AudioDecoder: FakeDecoder, EncodedAudioChunk: class { constructor(init) { Object.assign(this, init); } },
  Float32Array, Float64Array, Int32Array, Uint8Array, ArrayBuffer, SharedArrayBuffer, Atomics, AbortController, DOMException, URL, TextDecoder, TextEncoder, setTimeout, clearTimeout, performance, console,
};
vm.runInNewContext(source + '\nglobalThis.Pipeline = ProducerTrackPipeline;', context);

async function open(file, retainExtractedSamples, bufferSeconds = 10) {
  const capacity = RATE * bufferSeconds;
  const track = {
    trackIndex: 0, id: 'a', name: 'a', url: 'http://127.0.0.1/a.m4a', sampleRate: RATE, capacity, retainExtractedSamples,
    sampleBuffer: new SharedArrayBuffer(capacity * 4), indexBuffer: new SharedArrayBuffer(64),
  };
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
  for (let i = 0; i < 200 && pipeline.ringWriter.availableRead() < RATE; i += 1) await new Promise(done => setTimeout(done, 5));
  let serial = 0;
  return {
    close: () => pipeline.destroy(),
    /** Consume el búfer como si sonara y devuelve la primera muestra fuera de lugar; null si todo sigue en orden. */
    play: async (startSeconds, seconds) => {
      let position = startSeconds * RATE; const end = position + seconds * RATE, deadline = performance.now() + 8000;
      while (position < end && performance.now() < deadline) {
        const count = Math.min(pipeline.ringWriter.availableRead(), RATE / 4);
        for (let i = 0; i < count; i += 1, position += 1) if (samples[position % capacity] !== position && position >= FRAME) return position / RATE;
        Atomics.store(indices, 0, (Atomics.load(indices, 0) + count) % (capacity * 2));
        await new Promise(done => setTimeout(done, 2));
      }
      return position < end ? `se detuvo en ${position / RATE}` : null;
    },
    /** Salta como lo hace el motor y dice qué quedó listo para sonar; null si nunca avisó. */
    seek: async (seconds, { hardReset, exact }) => {
      serial += 1; const target = seconds * RATE;
      const ready = new Promise(done => { pending.set(serial, done); setTimeout(() => done(null), 1500).unref?.(); });
      pipeline.seekToSample(target, 1, serial, hardReset ? Math.min(target, RATE * 3) : 0, hardReset, exact, false).catch(error => { if (error.name !== 'AbortError') throw error; });
      const message = await ready;
      if (!message) return null;
      const read = Atomics.load(indices, 0);
      const heard = Array.from({ length: 4 }, (_, i) => samples[(read + FRAME * 2 * i) % capacity]);
      return { target: message.targetSample, real: message.realContentReady, heard, buffered: message.availableRead >= RATE / 2 };
    },
  };
}
const expected = (seconds) => ({ target: seconds * RATE, real: true, heard: [0, 1, 2, 3].map(i => seconds * RATE + FRAME * 2 * i), buffered: true });

const back = { hardReset: true, exact: true }, forward = { hardReset: false, exact: true };
// 60 s; una canción de 4 min; y una de 8 min, cuyo índice no cabe en la primera lectura.
for (const [name, seconds, frameBytes] of [['60 s', 60, 300], ['4 min', 240, 400], ['8 min', 480, 400]]) {
  const file = createM4a(seconds, frameBytes);
  countsFromFirstFrame = true;
  for (const retain of [true, false]) {
    const song = await open(file, retain), where = `${name}${retain ? '' : ', sin lector de repuesto'}`;
    assert.deepEqual(await song.seek(24, forward), expected(24), `${where}: adelantar`);
    assert.deepEqual(await song.seek(12, back), expected(12), `${where}: retroceder a otra sección`);
    assert.deepEqual(await song.seek(0, back), expected(0), `${where}: volver al segundo 0`);
    assert.deepEqual(await song.seek(0, back), expected(0), `${where}: volver al segundo 0 otra vez`);
    assert.deepEqual(await song.seek(36, forward), expected(36), `${where}: adelantar después de volver`);
    assert.deepEqual(await song.seek(2, back), expected(2), `${where}: retroceder casi al comienzo`);
    song.close();
  }
  // Safari, iOS y Android reconstruyen el lector y cargan el comienzo con un búfer más corto. En una canción larga esa
  // carga no cabe en el búfer y nadie lo vacía hasta que el salto avisa: el aviso tiene que salir sin esperarla.
  for (countsFromFirstFrame of [true, false]) for (const start of [0, 2, 5, 12]) {
    const song = await open(file, false, 6), where = `${name}, ${countsFromFirstFrame ? 'Android' : 'iPhone'}`;
    await song.seek(24, { hardReset: false, exact: false });
    const ready = await song.seek(start, { hardReset: true, exact: false });
    assert.ok(ready?.real && ready.buffered, `${where}: retroceder al segundo ${start}`);
    // En el 0 el primer cuadro es la marca de ffmpeg, que se descarta.
    assert.deepEqual(ready.heard.slice(1), expected(start).heard.slice(1), `${where}: lo que suena en el segundo ${start}`);
    assert.equal(await song.play(start, 20), null, `${where}: seguir sonando desde el segundo ${start}`);
    song.close();
  }
}
console.log('PASS: cada salto avisa que está listo y suena exactamente desde el segundo pedido.');
process.exit(0);
