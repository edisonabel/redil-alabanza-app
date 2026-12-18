// Avisos de pantalla completa del Live Director (teléfono en vertical y canción requerida): toma de
// LiveDirectorView las dos condiciones reales, las dibuja y compara con una huella fija del dibujo original.
// LIVE_DIRECTOR_FULL_SCREEN_NOTICES_VIEW apunta a otra copia de LiveDirectorView.tsx (por ejemplo la anterior a
// sacar los avisos) para comprobar que se comporta igual.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const viewPath = process.env.LIVE_DIRECTOR_FULL_SCREEN_NOTICES_VIEW || 'src/components/react/LiveDirectorView.tsx';
const view = readFileSync(viewPath, 'utf8');
const start = '\n  if (isPortrait) {\n    return (\n';
const end = '\n  return (\n    <div ref={liveDirectorRootRef}';
assert.equal(view.split(start).length, 2, 'la vista muestra primero el aviso de teléfono en vertical');
assert.equal(view.split(end).length, 2, 'después de los avisos viene el Director');
assert.ok(view.indexOf(start) < view.indexOf(end));
const block = view.slice(view.indexOf(start), view.indexOf(end));
const importLine = view.split('\n').find(line => line.includes("from './live-director/LiveDirectorFullScreenNotices'")) || '';
const scope = ['isPortrait', 'requiresSongContext', 'hasPersistedSongContext', 'shellClassName', 'overlayPaddingStyle'];
const { outputFiles } = buildSync({
  stdin: {
    contents: `import { Smartphone } from 'lucide-react';\n${importLine}\nexport function Block({ ${scope.join(', ')} }: any) {${block}\n  return 'DIRECTOR';\n}\n`,
    resolveDir: 'src/components/react', loader: 'tsx', sourcefile: 'bloque-avisos-de-pantalla-completa.tsx',
  },
  bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', external: ['react', 'react/jsx-runtime', 'lucide-react'],
});
const mod = { exports: {} };
// Los íconos se cambian por su nombre: actualizar lucide-react no debe romper esta prueba.
const icons = new Proxy({}, { get: (_, name) => ({ className }) => React.createElement('svg', { 'data-icon': String(name), className }) });
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, (id) => (id === 'lucide-react' ? icons : require(id)));
const { Block } = mod.exports;

const propsFor = (overrides) => ({
  isPortrait: false, requiresSongContext: true, hasPersistedSongContext: true, shellClassName: 'contenedor raiz',
  overlayPaddingStyle: { paddingTop: '11px', paddingRight: '12px', paddingBottom: '13px', paddingLeft: '14px' }, ...overrides,
});
const render = (overrides) => renderToStaticMarkup(React.createElement(Block, propsFor(overrides)));

// Cuándo sale cada uno. El del teléfono en vertical gana siempre.
const portrait = render({ isPortrait: true });
const songRequired = render({ hasPersistedSongContext: false });
assert.ok(portrait.includes('Modo horizontal obligatorio') && portrait.includes('data-icon="Smartphone"') && !portrait.includes('Cancion requerida'));
assert.ok(songRequired.includes('Cancion requerida') && songRequired.includes('Flujo correcto') && !songRequired.includes('Modo horizontal'));
for (const requiresSongContext of [true, false]) {
  for (const hasPersistedSongContext of [true, false]) {
    assert.equal(render({ isPortrait: true, requiresSongContext, hasPersistedSongContext }), portrait);
    assert.equal(render({ requiresSongContext, hasPersistedSongContext }), requiresSongContext && !hasPersistedSongContext ? songRequired : 'DIRECTOR');
  }
}

// El contenedor raíz es un <div> de la propia vista, como el del Director: así React lo reutiliza al girar el teléfono.
for (const overrides of [{ isPortrait: true }, { hasPersistedSongContext: false }]) {
  const root = Block(propsFor(overrides));
  assert.equal(root.type, 'div');
  assert.equal(root.props.className, 'contenedor raiz');
}
for (const html of [portrait, songRequired]) assert.ok(html.includes('style="padding-top:11px;padding-right:12px;padding-bottom:13px;padding-left:14px"'));

// El botón de tutoriales («?») se añadió después: nace oculto y solo sale en el aviso de teléfono en vertical.
// Quitándolo, el dibujo tiene que seguir siendo idéntico al original.
const helpButton = /<button type="button" hidden="" data-tutorial-help="LIVE"[^>]*>.*?<\/button>/g;
assert.deepEqual([portrait, songRequired].map(html => (html.match(helpButton) || []).length), [1, 0]);
const fingerprint = createHash('sha256').update(`${portrait.replace(helpButton, '')}\n${songRequired}`).digest('hex').slice(0, 16);
assert.equal(fingerprint, '8f023752b3221429', 'mismo HTML que el dibujo original de LiveDirectorView');
console.log(`PASS: avisos de pantalla completa (${importLine ? 'componente' : 'dibujo dentro de la vista'}).`);
