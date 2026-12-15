// El proxy de audio solo trae audio del dominio del equipo y de Google Drive, no espera para siempre a
// una fuente que no contesta, y auto-markers deja de leer apenas el audio pasa el límite.
import assert from 'node:assert/strict';
import {
  fetchAllowedMediaUrl,
  isAllowedMediaUrl,
} from '../src/lib/server/media-proxy-security.ts';
import { readBlobWithLimit } from '../src/lib/server/read-blob-with-limit.ts';

// Orígenes permitidos
assert.equal(isAllowedMediaUrl('https://stems.alabanzaredilestadio.com/a/guia.mp3'), true);
assert.equal(isAllowedMediaUrl('https://drive.google.com/uc?export=download&id=abc'), true);
assert.equal(isAllowedMediaUrl('https://drive.usercontent.google.com/download?id=abc'), true);
assert.equal(isAllowedMediaUrl('https://pub-123.r2.dev/otro-bucket.mp3'), false, 'ningún bucket público ajeno');
assert.equal(isAllowedMediaUrl('http://stems.alabanzaredilestadio.com/a.mp3'), false, 'solo https');
assert.equal(isAllowedMediaUrl('https://stems.alabanzaredilestadio.com.evil.com/a.mp3'), false);

const realFetch = globalThis.fetch;
try {
  // Una fuente que nunca contesta se corta en el límite de espera.
  globalThis.fetch = (_url, init) => new Promise((_resolve, reject) => {
    init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true });
  });
  const started = Date.now();
  await assert.rejects(
    fetchAllowedMediaUrl('https://stems.alabanzaredilestadio.com/lento.mp3', {}, 60),
    /did not answer in time/,
  );
  assert.ok(Date.now() - started < 2000, 'se corta en el límite, no espera más');

  // Una vez que llegan los encabezados, el audio sigue bajando aunque tarde más que el límite.
  globalThis.fetch = async (_url, init) => {
    const body = new ReadableStream({
      async start(controller) {
        await new Promise((resolve) => setTimeout(resolve, 120));
        if (init.signal.aborted) return controller.error(init.signal.reason);
        controller.enqueue(new Uint8Array([1, 2, 3]));
        controller.close();
      },
    });
    return new Response(body, { status: 200, headers: { 'content-type': 'audio/mpeg' } });
  };
  const response = await fetchAllowedMediaUrl('https://stems.alabanzaredilestadio.com/largo.mp3', {}, 60);
  assert.equal((await response.arrayBuffer()).byteLength, 3);

  // Una redirección hacia un bucket ajeno se rechaza.
  globalThis.fetch = async () => new Response(null, { status: 302, headers: { location: 'https://pub-1.r2.dev/x.mp3' } });
  await assert.rejects(
    fetchAllowedMediaUrl('https://stems.alabanzaredilestadio.com/redirige.mp3'),
    /redirect host not allowed/,
  );
} finally {
  globalThis.fetch = realFetch;
}

// auto-markers: lee completo lo que cabe y corta lo que se pasa, aunque no haya Content-Length.
const streamOf = (chunks) => new Response(new ReadableStream({
  pull(controller) {
    const next = chunks.shift();
    if (next) controller.enqueue(next); else controller.close();
  },
}), { headers: { 'content-type': 'audio/mpeg' } });

const small = await readBlobWithLimit(streamOf([new Uint8Array(4), new Uint8Array(4)]), 10);
assert.equal(small.size, 8);
assert.equal(small.type, 'audio/mpeg');

let pulledAfterLimit = 0;
const endless = new Response(new ReadableStream({
  pull(controller) {
    pulledAfterLimit += 1;
    controller.enqueue(new Uint8Array(4));
  },
}));
await assert.rejects(readBlobWithLimit(endless, 10, 'Audio excede 25MB'), /Audio excede 25MB/);
assert.ok(pulledAfterLimit <= 4, 'deja de leer apenas se pasa del límite');

console.log('Proxy de audio y límite de auto-markers: ok');
