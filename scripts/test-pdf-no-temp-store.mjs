// Las rutas que generan PDF en el servidor no deben guardar el documento en un archivo temporal:
// en Netlify, la página que Chromium abre después la puede atender otra instancia donde ese archivo
// no existe. El documento va directo al navegador interno (seedPdfBrowserPayload) y la página lo lee
// con clientToken.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

const routes = [
  ['src/pages/api/chordpro-print-pdf.ts', 'getChordProPdfBrowserStorageKey'],
  ['src/pages/api/chordpro-print-pdf-v2.ts', 'getChordProPdfBrowserStorageKey'],
  ['src/pages/api/chordpro-print-setlist-pdf-v2.ts', 'getChordProSetlistPdfBrowserStorageKey'],
];

for (const [file, keyBuilder] of routes) {
  const source = read(file);
  assert.doesNotMatch(source, /PayloadStore'/, `${file} no debe usar el almacén en disco`);
  assert.doesNotMatch(source, /searchParams\.set\('token'/, `${file} no debe pasar token de disco`);
  assert.match(source, /searchParams\.set\('clientToken', token\)/, `${file} debe abrir la página con clientToken`);
  assert.match(source, new RegExp(`seedPdfBrowserPayload\\(page, [^\\n]*${keyBuilder}\\(token\\), payload\\)`), `${file} debe sembrar el documento`);

  const seedAt = source.indexOf('seedPdfBrowserPayload(page');
  const gotoAt = source.indexOf('page.goto(');
  assert.ok(seedAt > 0 && gotoAt > seedAt, `${file} debe sembrar el documento antes de abrir la página`);
}

const runtime = read('src/lib/server/pdf-browser-runtime.ts');
assert.match(runtime, /evaluateOnNewDocument/, 'el documento se siembra antes de que cargue la página');
assert.match(runtime, /window\.location\.origin === expectedOrigin/, 'solo se siembra en el origen de la app');

assert.match(read('src/lib/chordproPdfBrowserStore.ts'), /export const getChordProPdfBrowserStorageKey = getStorageKey/);
assert.match(read('src/lib/chordproSetlistPdfBrowserStore.ts'), /export const getChordProSetlistPdfBrowserStorageKey = getStorageKey/);

for (const page of ['chordpro-print-pdf', 'chordpro-print-pdf-v2', 'chordpro-print-setlist-pdf-v2']) {
  assert.match(read(`src/pages/render/${page}.astro`), /searchParams\.get\("clientToken"\)/, `${page} debe aceptar clientToken`);
}

console.log('PDF sin archivo temporal: ok');
