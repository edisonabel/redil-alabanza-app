// Piezas pequeñas de la pantalla del Live Director: estilo de tarjeta, pista de tecla e ícono de bajar a la
// congregación. Se dibujan a HTML y se comparan con el resultado esperado.
// LIVE_DIRECTOR_CONTROL_BITS_SOURCE apunta a otro archivo con el mismo código (por ejemplo el bloque original
// de LiveDirectorView) para comprobar que dibuja exactamente lo mismo.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const sourcePath = process.env.LIVE_DIRECTOR_CONTROL_BITS_SOURCE;
const { outputFiles } = buildSync({
  ...(sourcePath
    ? { stdin: { contents: readFileSync(sourcePath, 'utf8'), resolveDir: 'src/components/react/live-director', loader: 'tsx', sourcefile: sourcePath } }
    : { entryPoints: ['src/components/react/live-director/LiveDirectorControlBits.tsx'] }),
  bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', external: ['react', 'react/jsx-runtime'],
});
const mod = { exports: {} };
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, require);
const m = mod.exports;

assert.equal(m.CONGREGATION_FADE_MS, 5000, 'la bajada a la congregación dura 5 s');
assert.match(m.CONTROL_CARD, /^ui-pressable-soft flex items-center justify-center rounded-\[1\.55rem\]/);
assert.equal(createHash('sha256').update(m.CONTROL_CARD).digest('hex').slice(0, 16), '61bc2a480569afcc', 'estilo de tarjeta');

const hint = renderToStaticMarkup(React.createElement(m.KeyboardHint, null, 'H'));
assert.match(hint, /^<span class="pointer-events-none absolute right-1\.5 top-1\.5 z-10 [^"]*group-hover:opacity-100">H<\/span>$/);

const icon = (muted, fading) => renderToStaticMarkup(React.createElement(m.CongregationFadeIcon, { muted, fading }));
for (const muted of [false, true]) for (const fading of [false, true]) {
  const html = icon(muted, fading);
  assert.match(html, /^<span class="relative block h-7 w-9" aria-hidden="true"><svg viewBox="0 0 36 28"/);
  assert.equal((html.match(/<path /g) || []).length, 6, 'tres trazos de fondo y tres de relleno');
  assert.ok(html.includes(`clip-path:${muted ? 'inset(0 100% 0 0)' : 'inset(0 0% 0 0)'}`), `recorte muted=${muted}`);
  assert.ok(html.includes('transition-duration:5000ms'), 'la animación dura lo mismo que la bajada');
  assert.equal(html.includes('drop-shadow-[0_0_7px_rgba(129,221,245,0.62)]'), fading, `brillo fading=${fading}`);
}

// Huella del HTML completo: cualquier cambio en lo que se dibuja la mueve.
const fingerprint = createHash('sha256').update([hint, icon(false, false), icon(false, true), icon(true, false), icon(true, true)].join('\n')).digest('hex').slice(0, 16);
assert.equal(fingerprint, 'fe9529cb2d654b0a', 'mismo HTML que el original de LiveDirectorView');
console.log(`PASS: piezas pequeñas del Live Director (${sourcePath ? 'código comparado' : 'módulo'}).`);
