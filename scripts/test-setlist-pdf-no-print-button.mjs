// El PDF del setlist lo hace el servidor pintando la página como pantalla, así que «print:hidden» no aplica: la
// página tiene que saber que es una exportación y no dibujar el botón «Imprimir», que quedaba estampado en la
// primera hoja. Abierta en el navegador para imprimir, el botón sigue.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { build } = require('esbuild');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const bundle = await build({
  entryPoints: ['src/components/react/ChordProSetlistPdfDocument.tsx'], bundle: true, write: false, format: 'cjs',
  platform: 'node', jsx: 'automatic', external: ['react', 'react-dom', 'react/jsx-runtime'], loader: { '.css': 'empty' },
  define: { 'import.meta.env': '{"PUBLIC_SUPABASE_URL":"https://x.supabase.co","PUBLIC_SUPABASE_ANON_KEY":"x"}' },
});
const mod = { exports: {} };
new Function('module', 'exports', 'require', bundle.outputFiles[0].text)(mod, mod.exports, require);
const Document = mod.exports.default;

const payload = {
  title: 'Modo Ensayo', subtitle: 'setlist', fileName: 'setlist.pdf',
  songs: [{
    id: 'a', order: 1, title: 'Canción de prueba', artist: 'Redil', fileName: 'prueba.pdf', metadata: {},
    chordProText: '{title: Prueba}\n[Verso 1]\n[D]Hola [G]mundo',
    sheetOptions: { renderMode: 'chords-lyrics', columnCount: 2, density: 'condensed', styleMode: 'condensado', showSongMap: true, showSectionDividers: true },
  }],
};
const html = (props) => renderToStaticMarkup(React.createElement(Document, { payload, ...props }));
assert.match(html({}), />Imprimir</, 'abierta en el navegador muestra el botón');
assert.doesNotMatch(html({ hidePrintAction: true }), />Imprimir</, 'el PDF del servidor no lleva el botón');
assert.doesNotMatch(html({ autoPrint: true }), />Imprimir</);

// La ruta del servidor marca la exportación y la página se lo pasa al documento.
const api = readFileSync('src/pages/api/chordpro-print-setlist-pdf-v2.ts', 'utf8');
assert.match(api, /searchParams\.set\('pdfExport', '1'\)/);
const page = readFileSync('src/pages/render/chordpro-print-setlist-pdf-v2.astro', 'utf8');
assert.match(page, /hidePrintAction=\{pdfExport\}/);

console.log('PASS: el PDF del setlist sale sin el botón «Imprimir».');
